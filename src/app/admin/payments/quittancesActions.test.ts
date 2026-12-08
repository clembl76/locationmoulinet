// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/session', () => ({
  getSession: vi.fn().mockResolvedValue({ sub: 'admin', role: 'admin' }),
}))
vi.mock('@/lib/adminData', () => ({ getRentsForLeaseYear: vi.fn() }))
vi.mock('@/lib/quittance', () => ({
  getQuittanceData: vi.fn(),
  generateQuittancePdf: vi.fn(),
  createGmailDraft: vi.fn(),
}))
vi.mock('@/lib/pendingQuittances', () => ({
  getPendingQuittanceRents: vi.fn(),
  markQuittanceIssued: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { getRentsForLeaseYear, type RentRecord } from '@/lib/adminData'
import { getQuittanceData, generateQuittancePdf, createGmailDraft, type QuittanceData } from '@/lib/quittance'
import { getPendingQuittanceRents, markQuittanceIssued, type PendingQuittanceRent } from '@/lib/pendingQuittances'
import { revalidatePath } from 'next/cache'
import { generateQuittancesForMonthsAction, generatePendingQuittancesAction } from '@/app/admin/payments/quittancesActions'

const qData = { apartment_number: '7', tenant_last_name: 'Nguyen' } as QuittanceData

function rent(month: number, amount_received: number | null, amount_expected = 650): RentRecord {
  return {
    id: `rent-${month}`, lease_id: 'lease-1', year: 2026, month, amount_expected, is_prorata: false,
    prorata_days: null, days_in_month: 31, amount_received, received_at: null, notes: null, written_off_at: null,
  }
}

function pending(id: string, lease_id: string, month: number, amount_received: number): PendingQuittanceRent {
  return { rent_id: id, lease_id, year: 2026, month, amount_received, apartment_number: lease_id === 'lease-1' ? '7' : '3', tenant_name: 'X' }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(getQuittanceData).mockResolvedValue(qData)
  vi.mocked(generateQuittancePdf).mockImplementation(async (_d, year, month) => ({
    pdfBytes: new Uint8Array([1]),
    filename: `${year}-${String(month).padStart(2, '0')}_Quittance_7-NGUYEN.pdf`,
  }))
  vi.mocked(createGmailDraft).mockResolvedValue('draft-1')
  vi.mocked(markQuittanceIssued).mockResolvedValue(undefined)
})

describe('generateQuittancesForMonthsAction — marquage quittance_issued_at', () => {
  it('marque un loyer reçu après génération réussie', async () => {
    vi.mocked(getRentsForLeaseYear).mockResolvedValue([rent(12, 650)])
    const res = await generateQuittancesForMonthsAction('lease-1', '7', 2026, [12])
    expect(res).toEqual([{ month: 12, ok: true, filename: '2026-12_Quittance_7-NGUYEN.pdf' }])
    expect(markQuittanceIssued).toHaveBeenCalledWith('rent-12')
    expect(revalidatePath).toHaveBeenCalledWith('/admin/payments')
  })

  it('ne marque pas un loyer non reçu (montant attendu utilisé)', async () => {
    vi.mocked(getRentsForLeaseYear).mockResolvedValue([rent(12, null, 700)])
    const res = await generateQuittancesForMonthsAction('lease-1', '7', 2026, [12])
    expect(res[0].ok).toBe(true)
    expect(generateQuittancePdf).toHaveBeenCalledWith(qData, 2026, 12, 700)
    expect(markQuittanceIssued).not.toHaveBeenCalled()
  })

  it('ne marque pas un loyer au montant reçu nul', async () => {
    vi.mocked(getRentsForLeaseYear).mockResolvedValue([rent(12, 0)])
    await generateQuittancesForMonthsAction('lease-1', '7', 2026, [12])
    expect(markQuittanceIssued).not.toHaveBeenCalled()
  })

  it('ne marque pas si la création du brouillon échoue', async () => {
    vi.mocked(getRentsForLeaseYear).mockResolvedValue([rent(12, 650)])
    vi.mocked(createGmailDraft).mockRejectedValueOnce(new Error('Gmail indisponible'))
    const res = await generateQuittancesForMonthsAction('lease-1', '7', 2026, [12])
    expect(res).toEqual([{ month: 12, ok: false, error: 'Gmail indisponible' }])
    expect(markQuittanceIssued).not.toHaveBeenCalled()
  })

  it('renvoie un avertissement (sans échec) si le marquage échoue', async () => {
    vi.mocked(getRentsForLeaseYear).mockResolvedValue([rent(11, 650), rent(12, 650)])
    vi.mocked(markQuittanceIssued).mockRejectedValueOnce(new Error('colonne absente'))
    const res = await generateQuittancesForMonthsAction('lease-1', '7', 2026, [11, 12])
    expect(res[0]).toEqual({ month: 11, ok: true, filename: '2026-11_Quittance_7-NGUYEN.pdf', warning: 'Loyer non marqué comme quittancé : colonne absente' })
    expect(res[1]).toEqual({ month: 12, ok: true, filename: '2026-12_Quittance_7-NGUYEN.pdf' })
    expect(console.error).toHaveBeenCalled()
  })

  it('signale un mois sans loyer et continue', async () => {
    vi.mocked(getRentsForLeaseYear).mockResolvedValue([rent(12, 650)])
    const res = await generateQuittancesForMonthsAction('lease-1', '7', 2026, [11, 12])
    expect(res[0]).toEqual({ month: 11, ok: false, error: 'Aucun loyer enregistré pour ce mois' })
    expect(res[1].ok).toBe(true)
  })
})

describe('generatePendingQuittancesAction', () => {
  it('génère avec le montant reçu, marque chaque loyer et revalide la page', async () => {
    vi.mocked(getPendingQuittanceRents).mockResolvedValue([
      pending('r1', 'lease-1', 12, 820.5),
      pending('r2', 'lease-2', 12, 400),
    ])
    const res = await generatePendingQuittancesAction(['r1', 'r2'])

    expect(getPendingQuittanceRents).toHaveBeenCalledWith(['r1', 'r2'])
    expect(generateQuittancePdf).toHaveBeenCalledWith(qData, 2026, 12, 820.5)
    expect(generateQuittancePdf).toHaveBeenCalledWith(qData, 2026, 12, 400)
    expect(createGmailDraft).toHaveBeenCalledTimes(2)
    expect(markQuittanceIssued).toHaveBeenNthCalledWith(1, 'r1')
    expect(markQuittanceIssued).toHaveBeenNthCalledWith(2, 'r2')
    expect(res.generated.map(g => g.rent_id)).toEqual(['r1', 'r2'])
    expect(res.generated[0].filename).toBe('2026-12_Quittance_7-NGUYEN.pdf')
    expect(res.failures).toEqual([])
    expect(revalidatePath).toHaveBeenCalledWith('/admin/payments')
  })

  it('ne lit les données du bail qu\'une fois par bail', async () => {
    vi.mocked(getPendingQuittanceRents).mockResolvedValue([
      pending('r1', 'lease-1', 12, 650),
      pending('r2', 'lease-1', 1, 650),
      pending('r3', 'lease-2', 12, 400),
    ])
    await generatePendingQuittancesAction(['r1', 'r2', 'r3'])
    expect(getQuittanceData).toHaveBeenCalledTimes(2)
  })

  it('un loyer déjà quittancé (absent de la liste en attente) n\'est pas régénéré', async () => {
    vi.mocked(getPendingQuittanceRents).mockResolvedValue([pending('r2', 'lease-1', 12, 650)])
    const res = await generatePendingQuittancesAction(['r1', 'r2'])
    expect(createGmailDraft).toHaveBeenCalledTimes(1)
    expect(res.generated.map(g => g.rent_id)).toEqual(['r2'])
  })

  it('en cas d\'échec : ne marque pas, continue avec les suivants et renvoie le motif', async () => {
    vi.mocked(getPendingQuittanceRents).mockResolvedValue([
      pending('r1', 'lease-1', 12, 650),
      pending('r2', 'lease-2', 12, 400),
    ])
    vi.mocked(createGmailDraft).mockRejectedValueOnce(new Error('invalid_grant'))
    const res = await generatePendingQuittancesAction(['r1', 'r2'])

    expect(markQuittanceIssued).toHaveBeenCalledTimes(1)
    expect(markQuittanceIssued).toHaveBeenCalledWith('r2')
    expect(res.generated.map(g => g.rent_id)).toEqual(['r2'])
    expect(res.failures).toEqual([{ ...pending('r1', 'lease-1', 12, 650), error: 'invalid_grant' }])
    expect(console.error).toHaveBeenCalled()
  })

  it('signale les données du bail introuvables', async () => {
    vi.mocked(getQuittanceData).mockResolvedValue(null)
    vi.mocked(getPendingQuittanceRents).mockResolvedValue([pending('r1', 'lease-1', 12, 650)])
    const res = await generatePendingQuittancesAction(['r1'])
    expect(res.failures[0].error).toBe('Données du bail introuvables')
    expect(generateQuittancePdf).not.toHaveBeenCalled()
  })

  it('compte en échec un loyer dont le brouillon est créé mais le marquage refusé', async () => {
    vi.mocked(getPendingQuittanceRents).mockResolvedValue([pending('r1', 'lease-1', 12, 650)])
    vi.mocked(markQuittanceIssued).mockRejectedValueOnce(new Error('timeout'))
    const res = await generatePendingQuittancesAction(['r1'])
    expect(res.generated).toEqual([])
    expect(res.failures[0].error).toContain('Brouillon Gmail créé (2026-12_Quittance_7-NGUYEN.pdf)')
    expect(res.failures[0].error).toContain('timeout')
  })

  it('un message d\'erreur non-Error devient « Erreur inconnue »', async () => {
    vi.mocked(getPendingQuittanceRents).mockResolvedValue([pending('r1', 'lease-1', 12, 650)])
    vi.mocked(generateQuittancePdf).mockRejectedValueOnce('boom')
    const res = await generatePendingQuittancesAction(['r1'])
    expect(res.failures[0].error).toBe('Erreur inconnue')
  })

  it('ne fait rien quand aucun loyer n\'est en attente', async () => {
    vi.mocked(getPendingQuittanceRents).mockResolvedValue([])
    const res = await generatePendingQuittancesAction([])
    expect(res).toEqual({ generated: [], failures: [] })
    expect(createGmailDraft).not.toHaveBeenCalled()
  })
})
