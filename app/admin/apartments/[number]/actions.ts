'use server'

import { denyUnlessAdmin } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { getQuittanceData, generateQuittancePdf, createGmailDraft, getQuittanceCautionData, generateQuittanceCautionPdf, createGmailDraftCaution, getAttestationData, generateAttestationPdf, createGmailDraftAttestation, createCalendarPreavisEvent, createGmailDraftPreavis, sendTenantListEmail, moveTenantFolderToArchive, createGmailDraftEdlEntree, getAttestationLoyerCafData, generateAttestationLoyerCafPdf, createGmailDraftAttestationLoyerCaf } from '@/lib/quittance'
import { runSqlAdmin } from '@/lib/adminData'
import { markQuittanceIssued } from '@/lib/pendingQuittances'
import { sql, sqlInt, sqlUuid } from '@/lib/sqlSafe'
import { revalidatePath } from 'next/cache'

export async function savePreavisAction(
  leaseId: string,
  aptNumber: string,
  moveOutDate: string
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('savePreavisAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()

    // 1. Mettre à jour move_out_inspection_date ET end_date
    // notice_given_at n'est renseignée qu'au premier préavis (pas écrasée si la date est modifiée ensuite)
    const { data: currentLease } = await admin
      .from('leases')
      .select('notice_given_at')
      .eq('id', leaseId)
      .single()

    const updatePayload: Record<string, unknown> = {
      move_out_inspection_date: moveOutDate,
      end_date: moveOutDate,
    }
    if (!currentLease?.notice_given_at) {
      const today = new Date()
      updatePayload.notice_given_at =
        `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    }

    const { error } = await admin
      .from('leases')
      .update(updatePayload)
      .eq('id', leaseId)
    if (error) throw new Error(error.message)

    // 2. Générer le loyer prorata du mois de départ
    try {
      const d = new Date(moveOutDate + 'T12:00:00')
      const year = d.getFullYear()
      const month = d.getMonth() + 1
      const moveOutDay = d.getDate()
      const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()

      // Récupérer le loyer CC, la caution et les infos locataire/logement depuis le bail
      const leaseRows = await runSqlAdmin<{
        rent_including_charges: number
        deposit: number | null
        tenant_email: string | null
        tenant_first_name: string | null
        tenant_last_name: string | null
        tenant_title: string | null
        tenant_phone: string | null
        building_address: string
        building_short_name: string
      }>(
        sql`SELECT l.rent_including_charges, l.deposit,
                t.email AS tenant_email,
                t.first_name AS tenant_first_name,
                t.last_name AS tenant_last_name,
                t.title AS tenant_title,
                t.phone AS tenant_phone,
                b.address AS building_address,
                b.short_name AS building_short_name
         FROM leases l
         JOIN apartments a ON a.id = l.apartment_id
         JOIN buildings b ON b.id = a.building_id
         LEFT JOIN lease_tenants lt ON lt.lease_id = l.id
         LEFT JOIN tenants t ON t.id = lt.tenant_id
         WHERE l.id = ${sqlUuid(leaseId)}
         LIMIT 1`
      )
      const rentCC = leaseRows[0]?.rent_including_charges ?? 0

      if (rentCC > 0) {
        const amount = Math.round((moveOutDay / daysInMonth) * rentCC * 100) / 100

        // Upsert : mettre à jour si le loyer du mois existe déjà, sinon créer
        const existing = await runSqlAdmin<{ id: string }>(
          sql`SELECT id FROM rents WHERE lease_id = ${sqlUuid(leaseId)} AND year = ${sqlInt(year)} AND month = ${sqlInt(month)} LIMIT 1`
        )

        if (existing[0]) {
          await admin
            .from('rents')
            .update({
              amount_expected: amount,
              is_prorata: true,
              prorata_days: moveOutDay,
              days_in_month: daysInMonth,
            })
            .eq('id', existing[0].id)
        } else {
          await admin
            .from('rents')
            .insert({
              lease_id: leaseId,
              year,
              month,
              amount_expected: amount,
              is_prorata: true,
              prorata_days: moveOutDay,
              days_in_month: daysInMonth,
            })
        }
      }
      // Brouillon Gmail de confirmation préavis (best-effort)
      if (leaseRows[0]?.tenant_email) {
        createGmailDraftPreavis({
          tenantEmail: leaseRows[0].tenant_email,
          aptNumber,
          buildingShortName: leaseRows[0].building_short_name,
          buildingAddress: leaseRows[0].building_address,
          endDate: moveOutDate,
          moveOutDate,
          prorataAmount: rentCC > 0 ? Math.round((moveOutDay / daysInMonth) * rentCC * 100) / 100 : 0,
          deposit: leaseRows[0].deposit,
        }).catch(() => { /* non-bloquant */ })
      }
      // Email liste locataires — sortie (best-effort)
      if (leaseRows[0]?.tenant_last_name) {
        sendTenantListEmail({
          changedTenantTitle: leaseRows[0].tenant_title,
          changedTenantFirstName: leaseRows[0].tenant_first_name ?? '',
          changedTenantLastName: leaseRows[0].tenant_last_name,
          changedTenantPhone: leaseRows[0].tenant_phone,
          changedTenantEmail: leaseRows[0].tenant_email,
          aptNumber,
          moveType: 'sortie',
          moveDate: moveOutDate,
        }).catch(() => { /* non-bloquant */ })
      }
    } catch (e) {
      // Non-bloquant — le préavis est enregistré même si le loyer échoue
      console.error(`[savePreavisAction] loyer prorata ou e-mails en échec (bail ${leaseId})`, e)
    }

    // 3. Créer l'événement calendrier (best-effort)
    try {
      await createCalendarPreavisEvent({ leaseId, aptNumber, moveOutDate })
    } catch {
      // Non-bloquant
    }

    revalidatePath(`/admin/apartments/${aptNumber}`)
    revalidatePath('/admin/apartments')
    revalidatePath('/admin')
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export type EditableLeaseDateField = 'move_in_inspection_date' | 'signing_date' | 'end_date'

// Le type TypeScript ne contrôle rien à l'exécution : la colonne est vérifiée ici.
const EDITABLE_LEASE_DATE_FIELDS: readonly string[] = ['move_in_inspection_date', 'signing_date', 'end_date']

export async function updateLeaseDateAction(
  leaseId: string,
  aptNumber: string,
  field: EditableLeaseDateField,
  value: string
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('updateLeaseDateAction')
  if (denied) return denied
  if (!EDITABLE_LEASE_DATE_FIELDS.includes(field)) return { ok: false, error: 'Champ non modifiable' }
  try {
    const admin = createAdminClient()
    const { error } = await admin
      .from('leases')
      .update({ [field]: value })
      .eq('id', leaseId)
    if (error) throw new Error(error.message)
    revalidatePath(`/admin/apartments/${aptNumber}`)
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export type QuittanceActionResult =
  | { ok: true; filename: string; draftId: string; warning?: string }
  | { ok: false; error: string }

export async function markReceivedAndGenerateQuittance(
  rentId: string,
  leaseId: string,
  aptNumber: string,
  year: number,
  month: number
): Promise<QuittanceActionResult> {
  const denied = await denyUnlessAdmin('markReceivedAndGenerateQuittance')
  if (denied) return denied
  try {
    // 1. Récupérer le montant attendu
    const admin = createAdminClient()
    const { data: rentRow, error: fetchErr } = await admin
      .from('rents')
      .select('amount_expected')
      .eq('id', rentId)
      .single()

    if (fetchErr || !rentRow) throw new Error('Loyer introuvable')
    const amountExpected = rentRow.amount_expected as number

    // 2. Marquer comme encaissé
    const now = new Date()
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    const { error: updateErr } = await admin
      .from('rents')
      .update({ amount_received: amountExpected, received_at: todayStr })
      .eq('id', rentId)

    if (updateErr) throw new Error(updateErr.message)

    // 3. Générer le PDF quittance
    const qData = await getQuittanceData(leaseId)
    if (!qData) throw new Error('Données du bail introuvables')

    const { pdfBytes, filename } = await generateQuittancePdf(qData, year, month, amountExpected)

    // 4. Créer le brouillon Gmail
    const draftId = await createGmailDraft(qData, year, month, pdfBytes, filename)

    revalidatePath(`/admin/apartments/${aptNumber}`)
    revalidatePath('/admin')

    // 5. Marquer la quittance comme générée (le brouillon existe déjà : un échec ne l'annule pas)
    try {
      await markQuittanceIssued(rentId)
    } catch (e) {
      console.error('[markReceivedAndGenerateQuittance] marquage quittance_issued_at impossible', { rentId, leaseId, year, month }, e)
      return { ok: true, filename, draftId, warning: `Loyer non marqué comme quittancé : ${e instanceof Error ? e.message : 'Erreur inconnue'}` }
    }
    revalidatePath('/admin/payments')

    return { ok: true, filename, draftId }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

// Passe un loyer impayé en irrécouvrable (on ne recevra jamais l'argent) : il reste impayé
// mais ne génère plus d'action « loyer à payer ». value=false annule.
export async function setRentWrittenOffAction(
  rentId: string,
  aptNumber: string,
  value: boolean
): Promise<{ ok: boolean; error?: string; writtenOffAt?: string | null }> {
  const denied = await denyUnlessAdmin('setRentWrittenOffAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const now = new Date()
    const writtenOffAt = value
      ? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      : null
    // Garde-fou : un loyer déjà encaissé ne peut pas être irrécouvrable
    const { data, error } = await admin
      .from('rents')
      .update({ written_off_at: writtenOffAt })
      .eq('id', rentId)
      .is('amount_received', null)
      .select('id')
    if (error) throw new Error(error.message)
    if (!data || data.length === 0) throw new Error('Loyer introuvable ou déjà encaissé')
    revalidatePath(`/admin/apartments/${aptNumber}`)
    revalidatePath('/admin')
    revalidatePath('/admin/actions')
    return { ok: true, writtenOffAt }
  } catch (e) {
    console.error(`[setRentWrittenOffAction] loyer ${rentId} (appt ${aptNumber}) :`, e)
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export async function updateRentNotesAction(
  rentId: string,
  aptNumber: string,
  notes: string
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('updateRentNotesAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { error } = await admin
      .from('rents')
      .update({ notes: notes.trim() === '' ? null : notes.trim() })
      .eq('id', rentId)
    if (error) throw new Error(error.message)
    revalidatePath(`/admin/apartments/${aptNumber}`)
    return { ok: true }
  } catch (e) {
    console.error(`[updateRentNotesAction] loyer ${rentId} (appt ${aptNumber}) :`, e)
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export async function generateQuittanceCautionAction(
  leaseId: string,
  aptNumber: string
): Promise<QuittanceActionResult> {
  const denied = await denyUnlessAdmin('generateQuittanceCautionAction')
  if (denied) return denied
  try {
    const data = await getQuittanceCautionData(leaseId)
    if (!data) throw new Error('Données du bail introuvables')
    if (!data.caution_amount) throw new Error('Montant de caution introuvable (champ deposit du bail)')

    const { pdfBytes, filename } = await generateQuittanceCautionPdf(data)
    const draftId = await createGmailDraftCaution(data, pdfBytes, filename)

    revalidatePath(`/admin/apartments/${aptNumber}`)
    return { ok: true, filename, draftId }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export async function updateInsuranceAttestationAction(
  leaseId: string,
  aptNumber: string,
  value: boolean
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('updateInsuranceAttestationAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { error } = await admin
      .from('leases')
      .update({ insurance_attestation: value })
      .eq('id', leaseId)
    if (error) throw new Error(error.message)
    revalidatePath(`/admin/apartments/${aptNumber}`)
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

function todayStr(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export async function updateEdlSentAction(
  leaseId: string,
  aptNumber: string,
  value: boolean
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('updateEdlSentAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { error } = await admin
      .from('leases')
      .update({ edl_sent_at: value ? todayStr() : null })
      .eq('id', leaseId)
    if (error) throw new Error(error.message)
    revalidatePath(`/admin/apartments/${aptNumber}`)
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export async function updateMoveInDateConfirmedAction(
  leaseId: string,
  aptNumber: string,
  value: boolean
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('updateMoveInDateConfirmedAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { error } = await admin
      .from('leases')
      .update({ move_in_date_confirmed_at: value ? todayStr() : null })
      .eq('id', leaseId)
    if (error) throw new Error(error.message)
    revalidatePath(`/admin/apartments/${aptNumber}`)
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export async function updateListingPublishedAction(
  leaseId: string,
  aptNumber: string,
  value: boolean
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('updateListingPublishedAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { error } = await admin
      .from('leases')
      .update({ listing_published_at: value ? todayStr() : null })
      .eq('id', leaseId)
    if (error) throw new Error(error.message)
    revalidatePath(`/admin/apartments/${aptNumber}`)
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export async function updateDocusignUrlsAction(
  leaseId: string,
  aptNumber: string,
  leaseUrl: string | null,
  edlUrl: string | null
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('updateDocusignUrlsAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { error } = await admin
      .from('leases')
      .update({ docusign_lease_url: leaseUrl || null, docusign_edl_url: edlUrl || null })
      .eq('id', leaseId)
    if (error) throw new Error(error.message)
    revalidatePath(`/admin/apartments/${aptNumber}`)
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export async function updateDepositPaidAction(
  leaseId: string,
  aptNumber: string,
  value: boolean
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('updateDepositPaidAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { error } = await admin
      .from('leases')
      .update({ deposit_paid: value })
      .eq('id', leaseId)
    if (error) throw new Error(error.message)
    revalidatePath(`/admin/apartments/${aptNumber}`)
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export async function generateAttestationAction(
  leaseId: string,
  aptNumber: string
): Promise<QuittanceActionResult> {
  const denied = await denyUnlessAdmin('generateAttestationAction')
  if (denied) return denied
  try {
    const data = await getAttestationData(leaseId)
    if (!data) throw new Error('Données du bail introuvables')

    const { pdfBytes, filename } = await generateAttestationPdf(data)
    const draftId = await createGmailDraftAttestation(data, pdfBytes, filename)

    revalidatePath(`/admin/apartments/${aptNumber}`)
    return { ok: true, filename, draftId }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export async function generateAttestationLoyerCafAction(
  leaseId: string,
  aptNumber: string,
  tenantIsUpToDate: boolean
): Promise<QuittanceActionResult> {
  const denied = await denyUnlessAdmin('generateAttestationLoyerCafAction')
  if (denied) return denied
  try {
    const data = await getAttestationLoyerCafData(leaseId, tenantIsUpToDate)
    if (!data) throw new Error('Données du bail introuvables')

    const { pdfBytes, filename } = await generateAttestationLoyerCafPdf(data)
    const draftId = await createGmailDraftAttestationLoyerCaf(data, pdfBytes, filename)

    revalidatePath(`/admin/apartments/${aptNumber}`)
    return { ok: true, filename, draftId }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export type EdlEntreeEmailActionResult =
  | { ok: true }
  | { ok: false; error: string }

export async function generateEdlEntreeEmailAction(
  tenantEmail: string | null
): Promise<EdlEntreeEmailActionResult> {
  const denied = await denyUnlessAdmin('generateEdlEntreeEmailAction')
  if (denied) return denied
  try {
    if (!tenantEmail) throw new Error('Email locataire introuvable')
    await createGmailDraftEdlEntree(tenantEmail)
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export async function updateEdlSignedAction(
  leaseId: string,
  aptNumber: string,
  value: boolean
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('updateEdlSignedAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { error } = await admin
      .from('leases')
      .update({ edl_signed: value })
      .eq('id', leaseId)
    if (error) throw new Error(error.message)
    revalidatePath(`/admin/apartments/${aptNumber}`)
    revalidatePath('/admin/apartments')
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export async function updateDepositReturnedAction(
  leaseId: string,
  aptNumber: string,
  value: boolean
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('updateDepositReturnedAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { error } = await admin
      .from('leases')
      .update({ deposit_returned: value })
      .eq('id', leaseId)
    if (error) throw new Error(error.message)
    revalidatePath(`/admin/apartments/${aptNumber}`)
    revalidatePath('/admin/apartments')
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export async function archiveLeaseAction(
  leaseId: string,
  aptNumber: string
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('archiveLeaseAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { error } = await admin
      .from('leases')
      .update({ status: 'archived' })
      .eq('id', leaseId)
    if (error) throw new Error(error.message)

    // Déplacer le dossier Drive vers Archive (best-effort, non-bloquant)
    const tenantRows = await runSqlAdmin<{ last_name: string }>(sql`
      SELECT t.last_name FROM lease_tenants lt
      JOIN tenants t ON t.id = lt.tenant_id
      WHERE lt.lease_id = ${sqlUuid(leaseId)} LIMIT 1
    `).catch(e => {
      console.error(`[archiveLeaseAction] locataire introuvable, dossier Drive non archivé (bail ${leaseId})`, e)
      return [] as { last_name: string }[]
    })
    if (tenantRows[0]?.last_name) {
      moveTenantFolderToArchive(aptNumber, tenantRows[0].last_name).catch(() => { /* non-bloquant */ })
    }

    revalidatePath(`/admin/apartments/${aptNumber}`)
    revalidatePath('/admin/apartments')
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

// Désactive / réactive temporairement l'appartement comme vacant : il reste visible sur le
// site vitrine (« Indisponible ») mais ne peut plus recevoir de visites ni de candidatures.
export async function updateTemporarilyUnavailableAction(
  apartmentId: string,
  aptNumber: string,
  value: boolean
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('updateTemporarilyUnavailableAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { error } = await admin
      .from('apartments')
      .update({ temporarily_unavailable: value })
      .eq('id', apartmentId)
    if (error) throw new Error(error.message)
    revalidatePath(`/admin/apartments/${aptNumber}`)
    revalidatePath('/')
    revalidatePath(`/apartments/${aptNumber}`)
    revalidatePath('/visiter')
    revalidatePath('/candidater')
    revalidatePath('/recap')
    return { ok: true }
  } catch (e) {
    console.error(`[updateTemporarilyUnavailableAction] apt ${aptNumber} (${apartmentId}) value=${value}`, e)
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}
