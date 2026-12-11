'use server'

import { denyUnlessAdmin } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { runSqlAdmin } from '@/lib/adminData'
import { sql, sqlUuid } from '@/lib/sqlSafe'
import { moveCandidateFolderToTenants, generateBailAndUploadToDrive, triggerCandidateAcceptedWebhook, createGmailDraftCandidateAccepted, createGoogleContacts, uploadCandidateDocuments } from '@/lib/quittance'
import { revalidatePath } from 'next/cache'
import { parseAmountInput, checkCandidateConsistency } from '@/lib/tenantAttributes'

// ── Calcul du loyer du 1er mois au prorata depuis la date de signature ───────

function computeFirstMonthRent(signingDate: string, rentCC: number): number {
  const sd = new Date(signingDate + 'T12:00:00')
  const year = sd.getFullYear()
  const month = sd.getMonth() + 1
  const signingDay = sd.getDate()
  const dim = new Date(Date.UTC(year, month, 0)).getUTCDate() // jours dans le mois
  const isProrata = signingDay > 1
  const prorataDays = dim - signingDay + 1
  return isProrata
    ? Math.round((prorataDays / dim) * rentCC * 100) / 100
    : rentCC
}

// ── Attributs collectés à la source + contrôle de cohérence (spec 11/12/2026 §7.3 / §7.5) ──

type CandidateAttributesRow = {
  nationality: string | null
  birth_country: string | null
  nationality_source: string | null
  studies_type: string | null
  studies_institution: string | null
  studies_program: string | null
  employment_type: string | null
  monthly_income_eur: number | string | null
  scholarship_status: string | null
  scholarship_amount_year_eur: number | string | null
  scholarship_level: string | null
  g_relationship: string | null
  g_monthly_income_eur: number | string | null
  has_guarantor: boolean
  rent_including_charges: number | string | null
  candidate_docs: number
  guarantor_docs: number
}

async function getCandidateAttributes(applicationId: string): Promise<CandidateAttributesRow | null> {
  const rows = await runSqlAdmin<CandidateAttributesRow>(sql`
    SELECT
      c.nationality, c.birth_country, c.nationality_source,
      c.studies_type, c.studies_institution, c.studies_program, c.employment_type,
      c.monthly_income_eur, c.scholarship_status, c.scholarship_amount_year_eur, c.scholarship_level,
      cg.relationship AS g_relationship, cg.monthly_income_eur AS g_monthly_income_eur,
      (cg.id IS NOT NULL) AS has_guarantor,
      a.rent_including_charges,
      (SELECT COUNT(*) FROM candidate_documents d WHERE d.application_id = ca.id AND d.owner = 'candidate')::int AS candidate_docs,
      (SELECT COUNT(*) FROM candidate_documents d WHERE d.application_id = ca.id AND d.owner = 'guarantor')::int AS guarantor_docs
    FROM candidate_applications ca
    JOIN candidates c ON c.id = ca.candidate_id
    JOIN apartments a ON a.id = ca.apartment_id
    LEFT JOIN candidate_guarantors cg ON cg.candidate_id = c.id
    WHERE ca.id = ${sqlUuid(applicationId)}
    LIMIT 1
  `)
  return rows[0] ?? null
}

/** Incohérences du dossier, préfixées pour être affichées parmi les avertissements de l'action. */
function consistencyWarnings(row: CandidateAttributesRow): string[] {
  return checkCandidateConsistency({
    candidate: row,
    guarantor: row.has_guarantor ? { monthly_income_eur: row.g_monthly_income_eur } : null,
    rentIncludingCharges: row.rent_including_charges,
    candidateDocumentCount: row.candidate_docs,
    guarantorDocumentCount: row.guarantor_docs,
  }).map(issue => `Contrôle de cohérence : ${issue}`)
}

function toAmount(v: number | string | null): number | null {
  return v === null || v === '' ? null : Number(v)
}

// ── Mettre à jour le statut candidat (+ visiteur si lié) ─────────────────────

export async function updateApplicationStatusAction(
  applicationId: string,
  candidateStatus: 'accepted' | 'rejected' | 'withdrawn',
  visitorId: string | null,
): Promise<{ ok: boolean; error?: string; warnings?: string[] }> {
  const denied = await denyUnlessAdmin('updateApplicationStatusAction')
  if (denied) return denied
  const warnings: string[] = []
  const errMsg = (e: unknown) => e instanceof Error ? e.message : 'erreur inconnue'
  try {
    const admin = createAdminClient()

    // Statut candidature (+ accepted_at si on passe en accepted, pour le tableau de bord des actions)
    const applicationUpdate: Record<string, unknown> = { status: candidateStatus }
    if (candidateStatus === 'accepted') {
      applicationUpdate.accepted_at = new Date().toISOString()
    }
    const { error: aErr } = await admin
      .from('candidate_applications')
      .update(applicationUpdate)
      .eq('id', applicationId)
    if (aErr) throw new Error(aErr.message)

    // Statut visiteur lié (best-effort)
    if (visitorId && (candidateStatus === 'accepted' || candidateStatus === 'rejected')) {
      const visitorStatus = candidateStatus === 'accepted' ? 'confirmed' : 'cancelled'
      await admin.from('visitors').update({ status: visitorStatus }).eq('id', visitorId)
    }

    // Contrôle de cohérence à la validation du dossier (§7.3) : signale, ne bloque pas
    if (candidateStatus === 'accepted') {
      try {
        const attrs = await getCandidateAttributes(applicationId)
        if (attrs) warnings.push(...consistencyWarnings(attrs))
        else warnings.push('Contrôle de cohérence impossible : candidature introuvable.')
      } catch (e) {
        console.error(`[updateApplicationStatusAction] contrôle de cohérence ${applicationId}:`, e)
        warnings.push(`Contrôle de cohérence échoué : ${errMsg(e)}`)
      }
    }

    // Génération du PDF bail au moment où le candidat est retenu (best-effort)
    if (candidateStatus === 'accepted') {
      type BailRow = {
        candidate_id: string
        title: string | null
        first_name: string
        last_name: string
        email: string | null
        phone: string | null
        birth_date: string | null
        birth_place: string | null
        address: string | null
        family_status: string | null
        desired_signing_date: string | null
        apartment_number: string
        building_short_name: string
        building_address: string
        rent_including_charges: number | null
        rent_excluding_charges: number | null
        charges: number | null
        g_title: string | null
        g_first_name: string | null
        g_last_name: string | null
        g_email: string | null
        g_phone: string | null
        g_birth_date: string | null
        g_birth_place: string | null
        g_address: string | null
      }
      const rows = await runSqlAdmin<BailRow>(sql`
        SELECT
          c.id AS candidate_id,
          c.title, c.first_name, c.last_name, c.email, c.phone,
          c.birth_date::date::text, c.birth_place, c.address, c.family_status,
          ca.desired_signing_date::date::text,
          a.number AS apartment_number,
          b.short_name AS building_short_name,
          b.address AS building_address,
          a.rent_including_charges, a.rent_excluding_charges, a.charges,
          cg.title AS g_title, cg.first_name AS g_first_name, cg.last_name AS g_last_name,
          cg.email AS g_email, cg.phone AS g_phone,
          cg.birth_date::text AS g_birth_date, cg.birth_place AS g_birth_place, cg.address AS g_address
        FROM candidates c
        JOIN candidate_applications ca ON ca.candidate_id = c.id
        JOIN apartments a ON a.id = ca.apartment_id
        JOIN buildings b ON b.id = a.building_id
        LEFT JOIN candidate_guarantors cg ON cg.candidate_id = c.id
        WHERE ca.id = ${sqlUuid(applicationId)}
        LIMIT 1
      `)
      const row = rows[0]
      if (row) {
        const signingDate = row.desired_signing_date ?? new Date().toISOString().slice(0, 10)
        const endDateObj = new Date(signingDate + 'T12:00:00')
        endDateObj.setFullYear(endDateObj.getFullYear() + 1)
        endDateObj.setDate(endDateObj.getDate() - 1)
        const endDate = `${endDateObj.getFullYear()}-${String(endDateObj.getMonth() + 1).padStart(2, '0')}-${String(endDateObj.getDate()).padStart(2, '0')}`
        const rentCC = row.rent_including_charges ?? 0

        // Les 4 actions suivantes sont indépendantes (best-effort) : l'échec de l'une ne doit
        // ni bloquer les autres, ni rester silencieux — chaque échec est ajouté à `warnings`.
        let filename: string | undefined
        let webViewLink: string | undefined

        // 1. Génération du PDF bail
        try {
          const result = await generateBailAndUploadToDrive({
            aptNumber: row.apartment_number,
            signingDate,
            endDate,
            rentCC,
            rentHC: row.rent_excluding_charges,
            charges: row.charges,
            deposit: rentCC,
            tenantTitle: row.title,
            tenantFirstName: row.first_name,
            tenantLastName: row.last_name,
            tenantEmail: row.email,
            tenantPhone: row.phone,
            tenantBirthDate: row.birth_date,
            tenantBirthPlace: row.birth_place,
            tenantAddress: row.address,
            tenantFamilyStatus: row.family_status,
            guarantorTitle: row.g_title,
            guarantorFirstName: row.g_first_name,
            guarantorLastName: row.g_last_name,
            guarantorEmail: row.g_email,
            guarantorPhone: row.g_phone,
            guarantorBirthDate: row.g_birth_date,
            guarantorBirthPlace: row.g_birth_place,
            guarantorAddress: row.g_address,
          })
          filename = result.filename
          webViewLink = result.webViewLink
          if (result.irlWarning) warnings.push(result.irlWarning)
        } catch (e) {
          warnings.push(`Génération du bail échouée : ${errMsg(e)}`)
        }

        // 2. Notification Make.com : candidat accepté + bail généré (indépendant du bail ci-dessus)
        try {
          const webhookResult = await triggerCandidateAcceptedWebhook({
            apartmentNumber: row.apartment_number,
            candidateFirstName: row.first_name,
            candidateLastName: row.last_name,
            candidateEmail: row.email,
            candidatePhone: row.phone,
            hasGuarantor: !!row.g_last_name,
            guarantorFirstName: row.g_first_name,
            guarantorLastName: row.g_last_name,
            guarantorEmail: row.g_email,
            signingDate,
            endDate,
            rentCC,
            filename: filename ?? '',
            webViewLink,
          })
          if (!webhookResult.ok) warnings.push(`Webhook Make.com échoué : ${webhookResult.error ?? 'erreur inconnue'}`)
        } catch (e) {
          warnings.push(`Webhook Make.com échoué : ${errMsg(e)}`)
        }

        // 3. Brouillon Gmail de confirmation au candidat (indépendant du bail ci-dessus)
        try {
          await createGmailDraftCandidateAccepted({
            candidateEmail: row.email ?? '',
            aptNumber: row.apartment_number,
            buildingShortName: row.building_short_name,
            buildingAddress: row.building_address,
            moveInDate: signingDate,
            rentCC,
            firstMonthRent: computeFirstMonthRent(signingDate, rentCC),
            deposit: rentCC,
            hasGuarantor: !!row.g_last_name,
          })
        } catch (e) {
          warnings.push(`Brouillon Gmail échoué : ${errMsg(e)}`)
        }

        // 4. Création des contacts Google (indépendant des 3 actions ci-dessus)
        try {
          await createGoogleContacts({
            candidateFirstName: row.first_name,
            candidateLastName: row.last_name,
            candidateEmail: row.email,
            candidatePhone: row.phone,
            apartmentNumber: row.apartment_number,
            guarantorFirstName: row.g_first_name,
            guarantorLastName: row.g_last_name,
            guarantorEmail: row.g_email,
            guarantorPhone: row.g_phone,
          })
        } catch (e) {
          warnings.push(`Création des contacts Google échouée : ${errMsg(e)}`)
        }
      }
    }

    revalidatePath(`/admin/mise-en-location/candidats/${applicationId}`)
    revalidatePath('/admin/mise-en-location')
    return { ok: true, warnings: warnings.length ? warnings : undefined }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

// ── Créer locataire + bail depuis la candidature ("Bail signé") ───────────────

export type SignLeaseResult =
  | { ok: true; warnings?: string[] }
  | { ok: false; error: string }

export async function signLeaseAction(opts: {
  applicationId: string
  candidateId: string
  aptNumber: string
  visitorId: string | null
  desiredSigningDate: string | null
  // Candidat
  candidateTitle: string | null
  candidateFirstName: string
  candidateLastName: string
  candidateEmail: string | null
  candidatePhone: string | null
  candidateBirthDate: string | null
  candidateBirthPlace: string | null
  candidateAddress: string | null
  candidateFamilyStatus: string | null
  // Garant
  guarantorTitle: string | null
  guarantorFirstName: string | null
  guarantorLastName: string | null
  guarantorEmail: string | null
  guarantorPhone: string | null
  guarantorBirthDate: string | null
  guarantorBirthPlace: string | null
  guarantorAddress: string | null
}): Promise<SignLeaseResult> {
  const denied = await denyUnlessAdmin('signLeaseAction')
  if (denied) return denied
  const warnings: string[] = []
  try {
    const admin = createAdminClient()

    // 1. Récupérer l'apartment_id + loyers depuis la candidature
    const { data: appRow, error: appErr } = await admin
      .from('candidate_applications')
      .select('apartment_id, apartments(rent_including_charges, rent_excluding_charges, charges)')
      .eq('id', opts.applicationId)
      .single()
    if (appErr || !appRow) throw new Error('Candidature introuvable')
    const apartmentId = appRow.apartment_id as string
    const aptData = appRow.apartments as unknown as {
      rent_including_charges: number
      rent_excluding_charges: number
      charges: number
    } | null
    const rentCC = aptData?.rent_including_charges ?? 0

    // 1b. Attributs saisis par le candidat, relus en base (copie champ à champ, §7.5) + contrôle de
    // cohérence à la signature (§7.3), au cas où le dossier aurait été validé sans contrôle.
    const attrs = await getCandidateAttributes(opts.applicationId)
    if (!attrs) throw new Error('Candidature introuvable')
    warnings.push(...consistencyWarnings(attrs))

    // 2. Créer le locataire
    const { data: tenant, error: tErr } = await admin
      .from('tenants')
      .insert({
        title: opts.candidateTitle || null,
        first_name: opts.candidateFirstName,
        last_name: opts.candidateLastName,
        email: opts.candidateEmail,
        phone: opts.candidatePhone,
        birth_date: opts.candidateBirthDate || null,
        birth_place: opts.candidateBirthPlace || null,
        address: opts.candidateAddress || null,
        family_status: opts.candidateFamilyStatus || null,
        nationality: attrs.nationality,
        birth_country: attrs.birth_country,
        nationality_source: attrs.nationality_source,
      })
      .select('id')
      .single()
    if (tErr) throw new Error(tErr.message)
    const tenantId = tenant.id as string

    // 3. Créer le bail
    const signingDate = opts.desiredSigningDate || new Date().toISOString().slice(0, 10)
    const endDateObj = new Date(signingDate + 'T12:00:00')
    endDateObj.setFullYear(endDateObj.getFullYear() + 1)
    endDateObj.setDate(endDateObj.getDate() - 1)
    const endDate = `${endDateObj.getFullYear()}-${String(endDateObj.getMonth() + 1).padStart(2, '0')}-${String(endDateObj.getDate()).padStart(2, '0')}`
    const { data: lease, error: lErr } = await admin
      .from('leases')
      .insert({
        apartment_id: apartmentId,
        candidate_application_id: opts.applicationId,
        signing_date: signingDate,
        move_in_inspection_date: signingDate,
        end_date: endDate,
        duration: '1 an',
        rent_excluding_charges: aptData?.rent_excluding_charges ?? null,
        charges: aptData?.charges ?? null,
        rent_including_charges: rentCC || null,
        deposit: rentCC || null,
        residency_type: 'Principale',
        lease_type: 'Classique',
        status: 'active',
      })
      .select('id')
      .single()
    if (lErr) throw new Error(lErr.message)
    const leaseId = lease.id as string

    // 4. Lier locataire au bail, avec la photo études / travail / bourse à la signature
    const { error: ltErr } = await admin
      .from('lease_tenants')
      .insert({
        lease_id: leaseId,
        tenant_id: tenantId,
        studies_institution: attrs.studies_institution,
        studies_type: attrs.studies_type,
        studies_program: attrs.studies_program,
        employment_type: attrs.employment_type,
        monthly_income_eur: toAmount(attrs.monthly_income_eur),
        scholarship_status: attrs.scholarship_status,
        scholarship_amount_year_eur: toAmount(attrs.scholarship_amount_year_eur),
        scholarship_level: attrs.scholarship_level,
      })
    if (ltErr) throw new Error(ltErr.message)

    // 5. Créer le garant si présent (lien + revenu individuel copiés du dossier candidat)
    if (opts.guarantorLastName) {
      const { error: gErr } = await admin.from('guarantors').insert({
        relationship: attrs.g_relationship,
        monthly_income_eur: toAmount(attrs.g_monthly_income_eur),
        tenant_id: tenantId,
        title: opts.guarantorTitle || null,
        first_name: opts.guarantorFirstName || '',
        last_name: opts.guarantorLastName,
        email: opts.guarantorEmail || null,
        phone: opts.guarantorPhone || null,
        birth_date: opts.guarantorBirthDate || null,
        birth_place: opts.guarantorBirthPlace || null,
        address: opts.guarantorAddress || null,
      })
      if (gErr) {
        console.error(`[signLeaseAction] création du garant (candidature ${opts.applicationId}) :`, gErr)
        warnings.push(`Création du garant échouée : ${gErr.message}`)
      }
    }

    // 6. Générer la ligne de loyer du 1er mois (prorata depuis signing_date)
    if (rentCC > 0) {
      const sd = new Date(signingDate + 'T12:00:00')
      const year = sd.getFullYear()
      const month = sd.getMonth() + 1
      const signingDay = sd.getDate()
      const dim = new Date(Date.UTC(year, month, 0)).getUTCDate() // jours dans le mois
      const isProrata = signingDay > 1
      const prorataDays = dim - signingDay + 1
      const amount = isProrata
        ? Math.round((prorataDays / dim) * rentCC * 100) / 100
        : rentCC

      await admin.from('rents').insert({
        lease_id: leaseId,
        year,
        month,
        amount_expected: amount,
        is_prorata: isProrata,
        prorata_days: isProrata ? prorataDays : null,
        days_in_month: dim,
      })
      // Non-bloquant : si l'insert échoue (ex. doublon), on ignore
    }

    // 8. Marquer candidature comme signée (signed_at alimente la date de création
    // des actions attestation d'assurance/caution/EDL sur le tableau de bord des actions)
    await admin
      .from('candidate_applications')
      .update({ status: 'signed', signed_at: new Date().toISOString() })
      .eq('id', opts.applicationId)

    // 9. Mettre à jour le statut visiteur si lié
    if (opts.visitorId) {
      await admin.from('visitors').update({ status: 'confirmed' }).eq('id', opts.visitorId)
    }

    // 10. Déplacer le dossier Drive candidat → locataires (best-effort, mais signalé si échec)
    try {
      await moveCandidateFolderToTenants({
        aptNumber: opts.aptNumber,
        candidateLastName: opts.candidateLastName,
      })
    } catch (e) {
      warnings.push(`Déplacement du dossier Drive échoué : ${e instanceof Error ? e.message : 'erreur inconnue'}`)
    }

    revalidatePath(`/admin/mise-en-location/candidats/${opts.applicationId}`)
    revalidatePath('/admin/mise-en-location')
    revalidatePath(`/admin/apartments/${opts.aptNumber}`)
    revalidatePath('/admin/apartments')
    revalidatePath('/admin')
    return { ok: true, warnings: warnings.length ? warnings : undefined }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

// ── Édition au clic — "Demande de bail" / "Candidat" / "Garant" ─────────────
// 4 actions génériques (une par table), chacune avec sa propre liste blanche de champs
// autorisés — même principe que updateLeaseDateAction (fiche appartement).

function editResult(error: unknown): { ok: false; error: string } {
  return { ok: false, error: error instanceof Error ? error.message : 'Erreur inconnue' }
}

function revalidateCandidatePage(applicationId: string) {
  revalidatePath(`/admin/mise-en-location/candidats/${applicationId}`)
  revalidatePath('/admin/mise-en-location')
}

// Le type TypeScript ne contrôle rien à l'exécution : la colonne est vérifiée par chaque action.
const PERSON_FIELDS: readonly string[] =
  ['title', 'first_name', 'last_name', 'email', 'phone', 'birth_date', 'birth_place', 'address']
// Attributs collectés à la source (spec 11/12/2026 §7) — mêmes colonnes que tenants / lease_tenants.
const CANDIDATE_ATTRIBUTE_FIELDS: readonly string[] = [
  'nationality', 'birth_country', 'studies_type', 'studies_institution', 'studies_program',
  'employment_type', 'monthly_income_eur', 'scholarship_status', 'scholarship_amount_year_eur', 'scholarship_level',
]
const GUARANTOR_ATTRIBUTE_FIELDS: readonly string[] = ['relationship', 'monthly_income_eur']
const AMOUNT_FIELDS: readonly string[] = ['monthly_income_eur', 'scholarship_amount_year_eur']

/** Valeur à écrire : vide → null ; montant validé (sinon erreur explicite plutôt qu'une erreur SQL). */
function fieldValue(field: string, value: string): { ok: true; value: string | number | null } | { ok: false; error: string } {
  if (!value) return { ok: true, value: null }
  if (!AMOUNT_FIELDS.includes(field)) return { ok: true, value }
  const n = parseAmountInput(value)
  return n === null ? { ok: false, error: 'Montant invalide (ex. 1 200,50)' } : { ok: true, value: n }
}
const APPLICATION_FIELDS: readonly string[] = ['apartment_id', 'desired_signing_date', 'created_at']
const VISITOR_FIELDS: readonly string[] =
  ['visit_date', 'visit_time', 'studies_at', 'desired_duration_months', 'total_income', 'comments']

type PersonEditableField =
  | 'title' | 'first_name' | 'last_name' | 'email' | 'phone' | 'birth_date' | 'birth_place' | 'address'

export type CandidateEditableField =
  | PersonEditableField
  | 'nationality' | 'birth_country' | 'studies_type' | 'studies_institution' | 'studies_program'
  | 'employment_type' | 'monthly_income_eur' | 'scholarship_status' | 'scholarship_amount_year_eur' | 'scholarship_level'

export async function updateCandidateFieldAction(
  candidateId: string,
  field: CandidateEditableField,
  value: string,
  applicationId: string,
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('updateCandidateFieldAction')
  if (denied) return denied
  if (!PERSON_FIELDS.includes(field) && !CANDIDATE_ATTRIBUTE_FIELDS.includes(field)) {
    return { ok: false, error: 'Champ non modifiable' }
  }
  const parsed = fieldValue(field, value)
  if (!parsed.ok) return parsed
  try {
    const admin = createAdminClient()
    const { error } = await admin
      .from('candidates')
      .update({ [field]: parsed.value })
      .eq('id', candidateId)
    if (error) throw new Error(error.message)
    revalidateCandidatePage(applicationId)
    return { ok: true }
  } catch (e) {
    return editResult(e)
  }
}

export type GuarantorEditableField = PersonEditableField | 'relationship' | 'monthly_income_eur'

export async function updateGuarantorFieldAction(
  guarantorId: string,
  field: GuarantorEditableField,
  value: string,
  applicationId: string,
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('updateGuarantorFieldAction')
  if (denied) return denied
  if (!PERSON_FIELDS.includes(field) && !GUARANTOR_ATTRIBUTE_FIELDS.includes(field)) {
    return { ok: false, error: 'Champ non modifiable' }
  }
  const parsed = fieldValue(field, value)
  if (!parsed.ok) return parsed
  try {
    const admin = createAdminClient()
    const { error } = await admin
      .from('candidate_guarantors')
      .update({ [field]: parsed.value })
      .eq('id', guarantorId)
    if (error) throw new Error(error.message)
    revalidateCandidatePage(applicationId)
    return { ok: true }
  } catch (e) {
    return editResult(e)
  }
}

export type ApplicationEditableField = 'apartment_id' | 'desired_signing_date' | 'created_at'

export async function updateApplicationFieldAction(
  applicationId: string,
  field: ApplicationEditableField,
  value: string,
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('updateApplicationFieldAction')
  if (denied) return denied
  if (!APPLICATION_FIELDS.includes(field)) return { ok: false, error: 'Champ non modifiable' }
  try {
    const admin = createAdminClient()
    const { error } = await admin
      .from('candidate_applications')
      .update({ [field]: value || null })
      .eq('id', applicationId)
    if (error) throw new Error(error.message)
    revalidateCandidatePage(applicationId)
    return { ok: true }
  } catch (e) {
    return editResult(e)
  }
}

export type VisitorEditableField =
  | 'visit_date' | 'visit_time' | 'studies_at' | 'desired_duration_months' | 'total_income' | 'comments'

export async function updateVisitorFieldAction(
  visitorId: string,
  field: VisitorEditableField,
  value: string,
  applicationId: string,
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('updateVisitorFieldAction')
  if (denied) return denied
  if (!VISITOR_FIELDS.includes(field)) return { ok: false, error: 'Champ non modifiable' }
  try {
    const admin = createAdminClient()
    const { error } = await admin
      .from('visitors')
      .update({ [field]: value || null })
      .eq('id', visitorId)
    if (error) throw new Error(error.message)
    revalidateCandidatePage(applicationId)
    return { ok: true }
  } catch (e) {
    return editResult(e)
  }
}

// ── Ajouter un document — section "Documents" ────────────────────────────────
// Réutilise uploadCandidateDocuments (même logique/dossiers Drive que le dépôt initial via
// /candidater), puis référence le document dans candidate_documents comme au dépôt initial.

export type DocumentOwner = 'candidate' | 'guarantor'

export async function addCandidateDocumentAction(
  formData: FormData
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('addCandidateDocumentAction')
  if (denied) return denied
  try {
    const applicationId = (formData.get('applicationId') as string | null)?.trim()
    const owner = formData.get('owner') as DocumentOwner | null
    const aptNumber = (formData.get('aptNumber') as string | null)?.trim()
    const candidateLastName = (formData.get('candidateLastName') as string | null)?.trim()
    const file = formData.get('file') as File | null

    if (!applicationId || !aptNumber || !candidateLastName) {
      return { ok: false, error: 'Candidature introuvable.' }
    }
    if (owner !== 'candidate' && owner !== 'guarantor') {
      return { ok: false, error: 'Merci de préciser le destinataire (candidat ou garant).' }
    }
    if (!file || file.size === 0) {
      return { ok: false, error: 'Merci de sélectionner un fichier.' }
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const fileEntry = { name: file.name, type: file.type || 'application/octet-stream', buffer }

    const { candidateUrls, guarantorUrls } = await uploadCandidateDocuments({
      aptNumber,
      candidateLastName,
      candidateFiles: owner === 'candidate' ? [fileEntry] : [],
      guarantorFiles: owner === 'guarantor' ? [fileEntry] : [],
    })
    const driveUrl = (owner === 'candidate' ? candidateUrls[0] : guarantorUrls[0]) || null

    const admin = createAdminClient()
    const { error } = await admin.from('candidate_documents').insert({
      application_id: applicationId,
      owner,
      file_name: file.name,
      drive_url: driveUrl,
    })
    if (error) throw new Error(error.message)

    revalidateCandidatePage(applicationId)
    return { ok: true }
  } catch (e) {
    return editResult(e)
  }
}
