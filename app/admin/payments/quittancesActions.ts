'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth'
import { getRentsForLeaseYear } from '@/lib/adminData'
import { getQuittanceData, generateQuittancePdf, createGmailDraft, type QuittanceData } from '@/lib/quittance'
import { getPendingQuittanceRents, markQuittanceIssued, type PendingQuittanceRent } from '@/lib/pendingQuittances'

export type QuittanceMonthResult =
  | { month: number; ok: true; filename: string; warning?: string }
  | { month: number; ok: false; error: string }

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Erreur inconnue'
}

export async function generateQuittancesForMonthsAction(
  leaseId: string,
  aptNumber: string,
  year: number,
  months: number[],
): Promise<QuittanceMonthResult[]> {
  await requireAdmin('generateQuittancesForMonthsAction')
  const qData = await getQuittanceData(leaseId)
  if (!qData) return months.map(m => ({ month: m, ok: false, error: 'Données du bail introuvables' }))

  const rents = await getRentsForLeaseYear(leaseId, year)
  const rentByMonth = new Map(rents.map(r => [r.month, r]))

  const results: QuittanceMonthResult[] = []

  for (const month of months) {
    const rent = rentByMonth.get(month)
    if (!rent) {
      results.push({ month, ok: false, error: 'Aucun loyer enregistré pour ce mois' })
      continue
    }
    let filename: string
    try {
      const amount = rent.amount_received ?? rent.amount_expected
      const generated = await generateQuittancePdf(qData, year, month, amount)
      filename = generated.filename
      await createGmailDraft(qData, year, month, generated.pdfBytes, filename)
    } catch (e) {
      results.push({ month, ok: false, error: errorMessage(e) })
      continue
    }

    // Seul un loyer reçu est marqué quittancé : un mois non reçu redeviendra
    // « à générer » à sa réception, avec le montant réellement reçu.
    if (rent.amount_received != null && rent.amount_received > 0) {
      try {
        await markQuittanceIssued(rent.id)
      } catch (e) {
        console.error('[generateQuittancesForMonthsAction] marquage quittance_issued_at impossible', { rentId: rent.id, leaseId, year, month }, e)
        results.push({ month, ok: true, filename, warning: `Loyer non marqué comme quittancé : ${errorMessage(e)}` })
        continue
      }
    }
    results.push({ month, ok: true, filename })
  }

  revalidatePath('/admin/payments')
  return results
}

export async function getRentsForYearAction(
  leaseId: string,
  year: number,
): Promise<{ month: number; amount_expected: number; amount_received: number | null; is_prorata: boolean }[]> {
  await requireAdmin('getRentsForYearAction')
  const rents = await getRentsForLeaseYear(leaseId, year)
  return rents.map(r => ({
    month: r.month,
    amount_expected: r.amount_expected,
    amount_received: r.amount_received,
    is_prorata: r.is_prorata,
  }))
}

// ─── Génération groupée des quittances en attente ────────────────────────────

export type PendingQuittanceFailure = PendingQuittanceRent & { error: string }

export type PendingQuittancesResult = {
  generated: (PendingQuittanceRent & { filename: string })[]
  failures: PendingQuittanceFailure[]
}

/**
 * Génère la quittance (PDF + brouillon Gmail, comme le flux manuel) de chaque loyer
 * confirmé par l'utilisateur et encore en attente, puis renseigne quittance_issued_at.
 * Un loyer déjà quittancé entre-temps est ignoré ; un échec n'empêche pas les suivants.
 */
export async function generatePendingQuittancesAction(rentIds: string[]): Promise<PendingQuittancesResult> {
  await requireAdmin('generatePendingQuittancesAction')
  const pending = await getPendingQuittanceRents(rentIds)

  const qDataByLease = new Map<string, QuittanceData | null>()
  const result: PendingQuittancesResult = { generated: [], failures: [] }

  for (const rent of pending) {
    let filename: string
    try {
      if (!qDataByLease.has(rent.lease_id)) qDataByLease.set(rent.lease_id, await getQuittanceData(rent.lease_id))
      const qData = qDataByLease.get(rent.lease_id)
      if (!qData) throw new Error('Données du bail introuvables')
      const generated = await generateQuittancePdf(qData, rent.year, rent.month, rent.amount_received)
      filename = generated.filename
      await createGmailDraft(qData, rent.year, rent.month, generated.pdfBytes, filename)
    } catch (e) {
      console.error('[generatePendingQuittancesAction] génération de la quittance impossible', { rentId: rent.rent_id, year: rent.year, month: rent.month }, e)
      result.failures.push({ ...rent, error: errorMessage(e) })
      continue
    }

    try {
      await markQuittanceIssued(rent.rent_id)
      result.generated.push({ ...rent, filename })
    } catch (e) {
      console.error('[generatePendingQuittancesAction] marquage quittance_issued_at impossible', { rentId: rent.rent_id }, e)
      result.failures.push({
        ...rent,
        error: `Brouillon Gmail créé (${filename}) mais loyer non marqué comme quittancé : ${errorMessage(e)}. Supprimer le brouillon en double avant de relancer.`,
      })
    }
  }

  revalidatePath('/admin/payments')
  return result
}
