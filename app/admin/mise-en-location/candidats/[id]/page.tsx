import { notFound } from 'next/navigation'
import {
  getCandidateDetail,
  getCandidateGuarantor,
  getCandidateDocuments,
  getCandidateApartmentOptions,
} from '@/lib/adminData'
import { getSession } from '@/lib/session'
import { CANDIDATE_STATUS_LABELS } from '@/lib/candidateStatus'
import CandidateActions from './CandidateActions'
import EditableRow from './EditableRow'
import AddDocumentForm from './AddDocumentForm'
import {
  NATIONALITIES,
  COUNTRIES,
  STUDIES_TYPES,
  EMPLOYMENT_TYPES,
  GUARANTOR_RELATIONSHIPS,
  SCHOLARSHIP_LEVELS,
  checkCandidateConsistency,
} from '@/lib/tenantAttributes'

export const dynamic = 'force-dynamic'

function fmtDate(d: string | null) {
  if (!d) return '—'
  return new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', {
    day: 'numeric', month: 'long', year: 'numeric',
  })
}

function fmtIncome(n: number) {
  return `${Number(n).toLocaleString('fr-FR')} €/mois`
}

function fmtDuration(months: number) {
  if (!months) return '—'
  if (months < 12) return `${months} mois`
  const years = Math.floor(months / 12)
  const rem = months % 12
  if (rem === 0) return years === 1 ? '1 an' : `${years} ans`
  return `${years} an${years > 1 ? 's' : ''} et ${rem} mois`
}

const TITLE_OPTIONS = [
  { value: '', label: '—' },
  { value: 'M.', label: 'M.' },
  { value: 'Mme', label: 'Mme' },
]

// Listes du formulaire candidat ; une valeur déjà enregistrée hors liste reste affichée et sélectionnable.
function listOptions(values: readonly string[], current: string | null) {
  const all = current && !values.includes(current) ? [current, ...values] : values
  return [{ value: '', label: '—' }, ...all.map(v => ({ value: v, label: v }))]
}

const EMPLOYMENT_OPTIONS = [{ value: '', label: '—' }, ...EMPLOYMENT_TYPES]
const SCHOLARSHIP_OPTIONS = [
  { value: '', label: '—' },
  { value: 'oui', label: 'Oui' },
  { value: 'non', label: 'Non' },
  { value: 'non trouvee', label: 'Non trouvée (pas de justificatif)' },
]

function amountText(v: number | string | null): string | null {
  return v === null || v === '' ? null : String(v)
}

const STATUS_COLORS: Record<string, string> = {
  pending:   'bg-blue-50 text-blue-700 border-blue-200',
  accepted:  'bg-green-50 text-green-700 border-green-200',
  rejected:  'bg-red-50 text-red-700 border-red-200',
  withdrawn: 'bg-gray-100 text-gray-600 border-gray-200',
  signed:    'bg-green-100 text-green-800 border-green-300',
}

export default async function CandidateDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const session = await getSession()
  const isViewer = session?.role === 'viewer'
  const [detail, docs, apartmentOptions] = await Promise.all([
    getCandidateDetail(id),
    getCandidateDocuments(id),
    getCandidateApartmentOptions(),
  ])

  if (!detail) notFound()

  const guarantor = await getCandidateGuarantor(detail.candidate_id)

  const candidateDocs = docs.filter(d => d.owner === 'candidate')
  const guarantorDocs = docs.filter(d => d.owner === 'guarantor')
  const canEdit = !isViewer
  const applicationId = detail.application_id

  // Contrôle de cohérence (spec 11/12/2026 §7.3) : signale, ne bloque rien
  const consistencyIssues = checkCandidateConsistency({
    candidate: detail,
    guarantor,
    rentIncludingCharges: detail.rent_including_charges,
    candidateDocumentCount: candidateDocs.length,
    guarantorDocumentCount: guarantorDocs.length,
  })

  const aptSelectOptions = apartmentOptions.map(a => ({
    value: a.id,
    label: `n°${a.number} · ${a.building_short_name}`,
  }))

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <a href="/admin/mise-en-location"
            className="text-sm text-teal hover:underline mb-2 inline-flex items-center min-h-11 md:min-h-0">
            ← Mise en location
          </a>
          <h1 className="text-2xl font-bold text-gray-900">
            {detail.first_name} {detail.last_name.toUpperCase()}
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Candidature · Appartement n°{detail.apartment_number}
            {detail.floor_label && ` · ${detail.floor_label}`}
          </p>
        </div>
        <p className={`self-start text-sm font-semibold px-3 py-1.5 rounded-xl border ${STATUS_COLORS[detail.status] ?? 'bg-gray-100 text-gray-600 border-gray-200'}`}>
          <span className="sr-only">Statut : </span>
          {CANDIDATE_STATUS_LABELS[detail.status] ?? detail.status}
        </p>
      </div>

      {/* Layout 2 colonnes */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">

        {/* ── Colonne gauche ─────────────────────────────────────────────────── */}
        <div className="flex-1 min-w-0 space-y-6">

          {/* Demande de bail — EN PREMIER */}
          <section aria-labelledby="section-bail" className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
            <h2 id="section-bail" className="text-base font-semibold text-gray-900 mb-4">Demande de bail</h2>
            {canEdit ? (
              <dl>
                <EditableRow
                  label="Appartement" entity="application" id={applicationId} applicationId={applicationId}
                  field="apartment_id" initialValue={detail.apartment_id} type="select" options={aptSelectOptions}
                />
                <EditableRow
                  label="Date de signature souhaitée" entity="application" id={applicationId} applicationId={applicationId}
                  field="desired_signing_date" initialValue={detail.desired_signing_date} type="date" format="date"
                />
                <EditableRow
                  label="Dossier reçu le" entity="application" id={applicationId} applicationId={applicationId}
                  field="created_at" initialValue={detail.created_at} type="date" format="date"
                />
                {detail.visitor_id && (
                  <>
                    <EditableRow
                      label="Date de visite" entity="visitor" id={detail.visitor_id} applicationId={applicationId}
                      field="visit_date" initialValue={detail.visitor_visit_date} type="date" format="date"
                    />
                    <EditableRow
                      label="Heure de visite" entity="visitor" id={detail.visitor_id} applicationId={applicationId}
                      field="visit_time" initialValue={detail.visitor_visit_time ? detail.visitor_visit_time.slice(0, 5) : null} type="time"
                    />
                    <EditableRow
                      label="J'étudie à" entity="visitor" id={detail.visitor_id} applicationId={applicationId}
                      field="studies_at" initialValue={detail.visitor_studies_at} type="text"
                    />
                    <EditableRow
                      label="Durée souhaitée" entity="visitor" id={detail.visitor_id} applicationId={applicationId}
                      field="desired_duration_months" initialValue={detail.visitor_desired_duration_months?.toString() ?? null}
                      type="number" format="duration"
                    />
                    <EditableRow
                      label="Revenus déclarés" entity="visitor" id={detail.visitor_id} applicationId={applicationId}
                      field="total_income" initialValue={detail.visitor_total_income?.toString() ?? null}
                      type="number" format="income"
                    />
                    <EditableRow
                      label="Commentaires" entity="visitor" id={detail.visitor_id} applicationId={applicationId}
                      field="comments" initialValue={detail.visitor_comments} type="textarea"
                    />
                  </>
                )}
              </dl>
            ) : (
              <ReadOnlyBailInfo detail={detail} />
            )}
          </section>

          {/* Candidat */}
          <section aria-labelledby="section-candidat" className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
            <h2 id="section-candidat" className="text-base font-semibold text-gray-900 mb-4">Candidat</h2>
            {canEdit ? (
              <dl>
                <EditableRow
                  label="Titre" entity="candidate" id={detail.candidate_id} applicationId={applicationId}
                  field="title" initialValue={detail.title} type="select" options={TITLE_OPTIONS}
                />
                <EditableRow
                  label="Prénom" entity="candidate" id={detail.candidate_id} applicationId={applicationId}
                  field="first_name" initialValue={detail.first_name} type="text"
                />
                <EditableRow
                  label="Nom" entity="candidate" id={detail.candidate_id} applicationId={applicationId}
                  field="last_name" initialValue={detail.last_name} type="text" format="uppercase"
                />
                <EditableRow
                  label="Email" entity="candidate" id={detail.candidate_id} applicationId={applicationId}
                  field="email" initialValue={detail.email} type="email"
                />
                <EditableRow
                  label="Téléphone" entity="candidate" id={detail.candidate_id} applicationId={applicationId}
                  field="phone" initialValue={detail.phone} type="tel"
                />
                <EditableRow
                  label="Date de naissance" entity="candidate" id={detail.candidate_id} applicationId={applicationId}
                  field="birth_date" initialValue={detail.birth_date} type="date" format="date"
                />
                <EditableRow
                  label="Lieu de naissance" entity="candidate" id={detail.candidate_id} applicationId={applicationId}
                  field="birth_place" initialValue={detail.birth_place} type="text"
                />
                <EditableRow
                  label="Adresse" entity="candidate" id={detail.candidate_id} applicationId={applicationId}
                  field="address" initialValue={detail.address} type="text"
                />
              </dl>
            ) : (
              <ReadOnlyCandidateInfo detail={detail} />
            )}
          </section>

          {/* Situation — attributs copiés vers tenants / lease_tenants à la signature */}
          <section aria-labelledby="section-situation" className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
            <h2 id="section-situation" className="text-base font-semibold text-gray-900 mb-4">Situation</h2>
            {canEdit ? (
              <dl>
                <EditableRow
                  label="Nationalité" entity="candidate" id={detail.candidate_id} applicationId={applicationId}
                  field="nationality" initialValue={detail.nationality} type="select"
                  options={listOptions(NATIONALITIES, detail.nationality)}
                />
                <EditableRow
                  label="Pays de naissance" entity="candidate" id={detail.candidate_id} applicationId={applicationId}
                  field="birth_country" initialValue={detail.birth_country} type="select"
                  options={listOptions(COUNTRIES, detail.birth_country)}
                />
                <EditableRow
                  label="Type d'études" entity="candidate" id={detail.candidate_id} applicationId={applicationId}
                  field="studies_type" initialValue={detail.studies_type} type="select"
                  options={listOptions(STUDIES_TYPES, detail.studies_type)}
                />
                <EditableRow
                  label="Établissement" entity="candidate" id={detail.candidate_id} applicationId={applicationId}
                  field="studies_institution" initialValue={detail.studies_institution} type="text"
                />
                <EditableRow
                  label="Programme / spécialité" entity="candidate" id={detail.candidate_id} applicationId={applicationId}
                  field="studies_program" initialValue={detail.studies_program} type="text"
                />
                <EditableRow
                  label="Activité rémunérée" entity="candidate" id={detail.candidate_id} applicationId={applicationId}
                  field="employment_type" initialValue={detail.employment_type} type="select" options={EMPLOYMENT_OPTIONS}
                />
                <EditableRow
                  label="Revenu mensuel net" entity="candidate" id={detail.candidate_id} applicationId={applicationId}
                  field="monthly_income_eur" initialValue={amountText(detail.monthly_income_eur)} type="text" format="income"
                />
                <EditableRow
                  label="Boursier(e)" entity="candidate" id={detail.candidate_id} applicationId={applicationId}
                  field="scholarship_status" initialValue={detail.scholarship_status} type="select" options={SCHOLARSHIP_OPTIONS}
                />
                <EditableRow
                  label="Montant annuel de bourse" entity="candidate" id={detail.candidate_id} applicationId={applicationId}
                  field="scholarship_amount_year_eur" initialValue={amountText(detail.scholarship_amount_year_eur)}
                  type="text" format="yearlyAmount"
                />
                <EditableRow
                  label="Échelon" entity="candidate" id={detail.candidate_id} applicationId={applicationId}
                  field="scholarship_level" initialValue={detail.scholarship_level} type="select"
                  options={listOptions(SCHOLARSHIP_LEVELS, detail.scholarship_level)}
                />
              </dl>
            ) : (
              <ReadOnlySituationInfo detail={detail} />
            )}
          </section>

          {/* Garant */}
          {guarantor ? (
            <section aria-labelledby="section-garant" className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
              <h2 id="section-garant" className="text-base font-semibold text-gray-900 mb-4">Garant</h2>
              {canEdit ? (
                <dl>
                  <EditableRow
                    label="Titre" entity="guarantor" id={guarantor.id} applicationId={applicationId}
                    field="title" initialValue={guarantor.title} type="select" options={TITLE_OPTIONS}
                  />
                  <EditableRow
                    label="Prénom" entity="guarantor" id={guarantor.id} applicationId={applicationId}
                    field="first_name" initialValue={guarantor.first_name} type="text"
                  />
                  <EditableRow
                    label="Nom" entity="guarantor" id={guarantor.id} applicationId={applicationId}
                    field="last_name" initialValue={guarantor.last_name} type="text" format="uppercase"
                  />
                  <EditableRow
                    label="Email" entity="guarantor" id={guarantor.id} applicationId={applicationId}
                    field="email" initialValue={guarantor.email} type="email"
                  />
                  <EditableRow
                    label="Téléphone" entity="guarantor" id={guarantor.id} applicationId={applicationId}
                    field="phone" initialValue={guarantor.phone} type="tel"
                  />
                  <EditableRow
                    label="Date de naissance" entity="guarantor" id={guarantor.id} applicationId={applicationId}
                    field="birth_date" initialValue={guarantor.birth_date} type="date" format="date"
                  />
                  <EditableRow
                    label="Lieu de naissance" entity="guarantor" id={guarantor.id} applicationId={applicationId}
                    field="birth_place" initialValue={guarantor.birth_place} type="text"
                  />
                  <EditableRow
                    label="Adresse" entity="guarantor" id={guarantor.id} applicationId={applicationId}
                    field="address" initialValue={guarantor.address} type="text"
                  />
                  <EditableRow
                    label="Lien" entity="guarantor" id={guarantor.id} applicationId={applicationId}
                    field="relationship" initialValue={guarantor.relationship} type="select"
                    options={listOptions(GUARANTOR_RELATIONSHIPS, guarantor.relationship)}
                  />
                  <EditableRow
                    label="Revenu mensuel (garant seul)" entity="guarantor" id={guarantor.id} applicationId={applicationId}
                    field="monthly_income_eur" initialValue={amountText(guarantor.monthly_income_eur)} type="text" format="income"
                  />
                </dl>
              ) : (
                <ReadOnlyGuarantorInfo guarantor={guarantor} />
              )}
            </section>
          ) : (
            <section aria-labelledby="section-garant" className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
              <h2 id="section-garant" className="text-base font-semibold text-gray-900 mb-2">Garant</h2>
              <p className="text-sm text-gray-400 italic">Pas de garant déclaré.</p>
            </section>
          )}

        </div>

        {/* ── Colonne droite ─────────────────────────────────────────────────── */}
        <div className="w-full lg:w-72 lg:shrink-0 space-y-4">

          {/* Contrôle de cohérence (§7.3) — signale à l'administratrice, ne bloque pas */}
          <section aria-labelledby="section-coherence" className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
            <h2 id="section-coherence" className="text-base font-semibold text-gray-900 mb-3">Contrôle de cohérence</h2>
            {consistencyIssues.length === 0 ? (
              <p className="text-sm text-green-700">Aucune incohérence détectée.</p>
            ) : (
              <ul className="space-y-1.5">
                {consistencyIssues.map(issue => (
                  <li key={issue} className="text-sm text-amber-800 bg-amber-50 rounded-lg px-3 py-1.5">
                    {issue}
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-gray-400 mt-3">
              Nationalité et pièce d{"'"}identité : concordance à vérifier à l{"'"}œil (pas de lecture automatique des pièces).
            </p>
          </section>

          {/* Actions */}
          <section aria-labelledby="section-actions" className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
            <h2 id="section-actions" className="text-base font-semibold text-gray-900 mb-4">Actions</h2>
            {isViewer ? (
              <p className="text-sm text-gray-400 italic">Accès lecture seule.</p>
            ) : <CandidateActions
              applicationId={detail.application_id}
              currentStatus={detail.status}
              visitorId={detail.visitor_id}
              aptNumber={detail.apartment_number}
              desiredSigningDate={detail.desired_signing_date}
              rentCC={detail.rent_including_charges}
              candidate={{
                title: detail.title,
                firstName: detail.first_name,
                lastName: detail.last_name,
                email: detail.email,
                phone: detail.phone,
                birthDate: detail.birth_date,
                birthPlace: detail.birth_place,
                address: detail.address,
                familyStatus: detail.family_status,
              }}
              guarantor={guarantor ? {
                title: guarantor.title,
                firstName: guarantor.first_name,
                lastName: guarantor.last_name,
                email: guarantor.email,
                phone: guarantor.phone,
                birthDate: guarantor.birth_date,
                birthPlace: guarantor.birth_place,
                address: guarantor.address,
              } : null}
            />}
          </section>

          {/* Documents */}
          <section aria-labelledby="section-documents" className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
            <h2 id="section-documents" className="text-base font-semibold text-gray-900 mb-3">
              Documents{' '}
              {docs.length > 0 && (
                <span className="ml-2 text-sm font-normal text-gray-400">
                  {docs.length} fichier{docs.length > 1 ? 's' : ''}
                </span>
              )}
            </h2>

            {docs.length === 0 ? (
              <p className="text-sm text-gray-400 italic mb-3">Aucun document transmis.</p>
            ) : (
              <div className="space-y-4 mb-3">
                {candidateDocs.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Candidat</h3>
                    <ul className="space-y-1.5">
                      {candidateDocs.map((doc, i) => (
                        <li key={i} className="text-sm">
                          {doc.drive_url ? (
                            <a href={doc.drive_url} target="_blank" rel="noopener noreferrer"
                              className="text-teal hover:underline flex items-center gap-1.5 min-h-11 md:min-h-0">
                              <span className="text-xs" aria-hidden="true">📄</span>
                              <span className="truncate">{doc.file_name || 'Document'}</span>
                              <span className="sr-only"> (s{"'"}ouvre dans un nouvel onglet)</span>
                            </a>
                          ) : (
                            <span className="text-gray-600 flex items-center gap-1.5">
                              <span className="text-xs" aria-hidden="true">📄</span>
                              <span className="truncate">{doc.file_name || 'Document'}</span>
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {guarantorDocs.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Garant</h3>
                    <ul className="space-y-1.5">
                      {guarantorDocs.map((doc, i) => (
                        <li key={i} className="text-sm">
                          {doc.drive_url ? (
                            <a href={doc.drive_url} target="_blank" rel="noopener noreferrer"
                              className="text-teal hover:underline flex items-center gap-1.5 min-h-11 md:min-h-0">
                              <span className="text-xs" aria-hidden="true">📄</span>
                              <span className="truncate">{doc.file_name || 'Document'}</span>
                              <span className="sr-only"> (s{"'"}ouvre dans un nouvel onglet)</span>
                            </a>
                          ) : (
                            <span className="text-gray-600 flex items-center gap-1.5">
                              <span className="text-xs" aria-hidden="true">📄</span>
                              <span className="truncate">{doc.file_name || 'Document'}</span>
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {canEdit && (
              <AddDocumentForm
                applicationId={applicationId}
                aptNumber={detail.apartment_number}
                candidateLastName={detail.last_name}
                hasGuarantor={!!guarantor}
              />
            )}
          </section>

        </div>
      </div>

    </div>
  )
}

// ─── Lecture seule (rôle viewer) — mêmes informations, sans édition ────────────

function ReadOnlyRow({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4 py-2 border-b border-gray-50 last:border-0">
      <dt className="text-sm text-gray-400 sm:w-44 sm:shrink-0">{label}</dt>
      <dd className="text-sm text-gray-900">{value || <><span aria-hidden="true">—</span><span className="sr-only">non renseigné</span></>}</dd>
    </div>
  )
}

function ReadOnlyBailInfo({ detail }: { detail: NonNullable<Awaited<ReturnType<typeof getCandidateDetail>>> }) {
  return (
    <dl>
      <ReadOnlyRow label="Appartement" value={`n°${detail.apartment_number}${detail.floor_label ? ` · ${detail.floor_label}` : ''}`} />
      <ReadOnlyRow label="Date de signature souhaitée" value={fmtDate(detail.desired_signing_date)} />
      <ReadOnlyRow label="Dossier reçu le" value={fmtDate(detail.created_at)} />
      {detail.visitor_visit_date && (
        <ReadOnlyRow
          label="Visite effectuée le"
          value={`${fmtDate(detail.visitor_visit_date)}${detail.visitor_visit_time ? ` à ${detail.visitor_visit_time.slice(0, 5)}` : ''}`}
        />
      )}
      {detail.visitor_studies_at && <ReadOnlyRow label="J'étudie à" value={detail.visitor_studies_at} />}
      {detail.visitor_desired_duration_months != null && (
        <ReadOnlyRow label="Durée souhaitée" value={fmtDuration(detail.visitor_desired_duration_months)} />
      )}
      {detail.visitor_total_income != null && (
        <ReadOnlyRow label="Revenus déclarés" value={fmtIncome(detail.visitor_total_income)} />
      )}
      {detail.visitor_comments && <ReadOnlyRow label="Commentaires" value={detail.visitor_comments} />}
    </dl>
  )
}

function ReadOnlyCandidateInfo({ detail }: { detail: NonNullable<Awaited<ReturnType<typeof getCandidateDetail>>> }) {
  return (
    <dl>
      {detail.title && <ReadOnlyRow label="Titre" value={detail.title} />}
      <ReadOnlyRow label="Prénom" value={detail.first_name} />
      <ReadOnlyRow label="Nom" value={detail.last_name.toUpperCase()} />
      <ReadOnlyRow label="Email" value={detail.email} />
      <ReadOnlyRow label="Téléphone" value={detail.phone} />
      <ReadOnlyRow label="Date de naissance" value={fmtDate(detail.birth_date)} />
      <ReadOnlyRow label="Lieu de naissance" value={detail.birth_place} />
      <ReadOnlyRow label="Adresse" value={detail.address} />
    </dl>
  )
}

function ReadOnlyGuarantorInfo({ guarantor }: { guarantor: NonNullable<Awaited<ReturnType<typeof getCandidateGuarantor>>> }) {
  return (
    <dl>
      {guarantor.title && <ReadOnlyRow label="Titre" value={guarantor.title} />}
      <ReadOnlyRow label="Prénom" value={guarantor.first_name} />
      <ReadOnlyRow label="Nom" value={guarantor.last_name ? guarantor.last_name.toUpperCase() : null} />
      <ReadOnlyRow label="Email" value={guarantor.email} />
      <ReadOnlyRow label="Téléphone" value={guarantor.phone} />
      <ReadOnlyRow label="Date de naissance" value={fmtDate(guarantor.birth_date)} />
      <ReadOnlyRow label="Lieu de naissance" value={guarantor.birth_place} />
      <ReadOnlyRow label="Adresse" value={guarantor.address} />
      <ReadOnlyRow label="Lien" value={guarantor.relationship} />
      <ReadOnlyRow
        label="Revenu mensuel (garant seul)"
        value={amountText(guarantor.monthly_income_eur) && fmtIncome(Number(guarantor.monthly_income_eur))}
      />
    </dl>
  )
}

function ReadOnlySituationInfo({ detail }: { detail: NonNullable<Awaited<ReturnType<typeof getCandidateDetail>>> }) {
  const employment = EMPLOYMENT_TYPES.find(e => e.value === detail.employment_type)?.label ?? detail.employment_type
  const scholarship = SCHOLARSHIP_OPTIONS.find(o => o.value === detail.scholarship_status && o.value)?.label ?? null
  return (
    <dl>
      <ReadOnlyRow label="Nationalité" value={detail.nationality} />
      <ReadOnlyRow label="Pays de naissance" value={detail.birth_country} />
      <ReadOnlyRow label="Type d'études" value={detail.studies_type} />
      <ReadOnlyRow label="Établissement" value={detail.studies_institution} />
      <ReadOnlyRow label="Programme / spécialité" value={detail.studies_program} />
      <ReadOnlyRow label="Activité rémunérée" value={employment} />
      <ReadOnlyRow
        label="Revenu mensuel net"
        value={amountText(detail.monthly_income_eur) && fmtIncome(Number(detail.monthly_income_eur))}
      />
      <ReadOnlyRow label="Boursier(e)" value={scholarship} />
      {detail.scholarship_status === 'oui' && (
        <>
          <ReadOnlyRow
            label="Montant annuel de bourse"
            value={amountText(detail.scholarship_amount_year_eur) && `${Number(detail.scholarship_amount_year_eur).toLocaleString('fr-FR')} €/an`}
          />
          <ReadOnlyRow label="Échelon" value={detail.scholarship_level} />
        </>
      )}
    </dl>
  )
}
