// Attributs locataires collectés à la source (formulaire /candidater) — spec du 11/12/2026, §7.
// Mêmes colonnes que tenants / guarantors / lease_tenants (migration 20261211_tenant_attributes.sql),
// pour que la conversion candidat → locataire soit une copie champ à champ.
// Aucune lecture automatique des pièces (§7.4) : le contrôle de cohérence ne porte que sur la saisie,
// le loyer et la présence de pièces au dossier.

import { NATIONALITIES, COUNTRIES } from './nationalities'

export { NATIONALITIES, COUNTRIES }

/** Types d'études (liste validée le 11/12/2026, libellés alignés sur l'historique importé). */
export const STUDIES_TYPES: readonly string[] = [
  'université',
  'IUT/BUT',
  'classe préparatoire',
  "école d'ingénieur",
  'école de commerce',
  'lycée-BTS',
  'CFA',
  'paramédical',
  'doctorat',
  'autre',
]

/** Activité rémunérée à la signature — valeurs de lease_tenants.employment_type. */
export const EMPLOYMENT_TYPES: readonly { value: string; label: string }[] = [
  { value: 'non', label: 'Aucune activité rémunérée' },
  { value: 'job étudiant', label: 'Job étudiant' },
  { value: 'stage', label: 'Stage' },
  { value: 'apprenti', label: 'Apprentissage' },
  { value: 'alternant', label: 'Alternance' },
  { value: 'salarié', label: 'Salarié(e)' },
  { value: 'autre', label: 'Autre' },
]

/** Lien du garant avec le candidat — texte contraint par l'application (pas d'ENUM en base). */
export const GUARANTOR_RELATIONSHIPS: readonly string[] = ['père', 'mère', 'parents', 'autre']

/** Échelons CROUS. */
export const SCHOLARSHIP_LEVELS: readonly string[] = ['0bis', '1', '2', '3', '4', '5', '6', '7']

/**
 * Réponses du candidat sur la bourse. 'non' est une réponse déclarée, distincte de 'non trouvee'
 * (historique : pas de justificatif) — les deux valeurs ne sont jamais converties l'une en l'autre.
 */
export const SCHOLARSHIP_ANSWERS: readonly string[] = ['oui', 'non']

/** Plafond de numeric(10,2). */
const MAX_AMOUNT = 99_999_999.99

/** Format attendu d'un montant saisi : chiffres et espaces, décimales avec virgule ou point, sans symbole €. */
export const AMOUNT_INPUT_RE = /^[0-9\s\u00a0\u202f]+([,.][0-9]{1,2})?$/

/** Message affiché quand un montant ne respecte pas AMOUNT_INPUT_RE (formulaire et serveur). */
export const AMOUNT_FORMAT_MESSAGE = 'Saisissez le montant en chiffres uniquement, sans le symbole € (ex. 1 250,50).'

/**
 * Montant saisi : "1 200,50", "1200.5" → nombre ≥ 0 arrondi au centime ; sinon null.
 * Le symbole € et tout autre caractère sont refusés (décision du 11/12/2026).
 */
export function parseAmountInput(raw: string | null | undefined): number | null {
  const trimmed = String(raw ?? '').trim()
  if (!AMOUNT_INPUT_RE.test(trimmed)) return null
  const cleaned = trimmed.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')
  const n = Math.round(Number(cleaned) * 100) / 100
  return n <= MAX_AMOUNT ? n : null
}

export type CandidateAttributes = {
  nationality: string
  birth_country: string
  studies_type: string
  studies_institution: string
  studies_program: string
  employment_type: string
  monthly_income_eur: number
  scholarship_status: 'oui' | 'non'
  scholarship_amount_year_eur: number | null
  scholarship_level: string | null
}

export type CandidateGuarantorAttributes = {
  relationship: string
  monthly_income_eur: number
}

export type ParsedAttributes =
  | { ok: true; candidate: CandidateAttributes; guarantor: CandidateGuarantorAttributes | null }
  | { ok: false; error: string }

/**
 * Valide les champs obligatoires du formulaire (§7.2). `get` lit un champ (ex. formData.get).
 * Les pièces justificatives ne sont pas concernées : leur dépôt reste libre.
 */
export function parseCandidateAttributes(
  get: (name: string) => unknown,
  hasGuarantor: boolean,
): ParsedAttributes {
  const text = (name: string) => (typeof get(name) === 'string' ? (get(name) as string).trim() : '')
  // Champ rempli mais mal formaté (ex. « 1200 € ») : on explique le format plutôt que « merci d'indiquer ».
  const amountError = (name: string, label: string, missing: string) =>
    text(name) ? `${label} : ${AMOUNT_FORMAT_MESSAGE}` : missing

  const nationality = text('nationality')
  if (!NATIONALITIES.includes(nationality)) {
    return { ok: false, error: 'Merci de choisir votre nationalité dans la liste.' }
  }
  const birthCountry = text('birth_country')
  if (!COUNTRIES.includes(birthCountry)) {
    return { ok: false, error: 'Merci de choisir votre pays de naissance dans la liste.' }
  }
  const studiesType = text('studies_type')
  if (!STUDIES_TYPES.includes(studiesType)) {
    return { ok: false, error: "Merci de choisir votre type d'études dans la liste." }
  }
  const studiesInstitution = text('studies_institution')
  if (!studiesInstitution) {
    return { ok: false, error: 'Merci d’indiquer votre établissement (école ou université).' }
  }
  const studiesProgram = text('studies_program')
  if (!studiesProgram) {
    return { ok: false, error: 'Merci d’indiquer votre programme d’études ou spécialité.' }
  }
  const employmentType = text('employment_type')
  if (!EMPLOYMENT_TYPES.some(e => e.value === employmentType)) {
    return { ok: false, error: 'Merci de préciser votre activité rémunérée.' }
  }
  const monthlyIncome = parseAmountInput(text('monthly_income_eur'))
  if (monthlyIncome === null) {
    return { ok: false, error: amountError('monthly_income_eur', 'Revenu mensuel net', 'Merci d’indiquer votre revenu mensuel net (0 si aucun revenu).') }
  }
  const scholarship = text('scholarship_status')
  if (scholarship !== 'oui' && scholarship !== 'non') {
    return { ok: false, error: 'Merci d’indiquer si vous êtes boursier(e).' }
  }
  let scholarshipAmount: number | null = null
  let scholarshipLevel: string | null = null
  if (scholarship === 'oui') {
    scholarshipAmount = parseAmountInput(text('scholarship_amount_year_eur'))
    if (scholarshipAmount === null || scholarshipAmount <= 0) {
      return { ok: false, error: amountError('scholarship_amount_year_eur', 'Montant annuel de la bourse', 'Merci d’indiquer le montant annuel de votre bourse.') }
    }
    const level = text('scholarship_level')
    if (!SCHOLARSHIP_LEVELS.includes(level)) {
      return { ok: false, error: "Merci d'indiquer l'échelon de votre bourse." }
    }
    scholarshipLevel = level
  }

  let guarantor: CandidateGuarantorAttributes | null = null
  if (hasGuarantor) {
    const relationship = text('g_relationship')
    if (!GUARANTOR_RELATIONSHIPS.includes(relationship)) {
      return { ok: false, error: 'Merci de préciser le lien avec votre garant.' }
    }
    const guarantorIncome = parseAmountInput(text('g_monthly_income_eur'))
    if (guarantorIncome === null) {
      return { ok: false, error: amountError('g_monthly_income_eur', 'Revenu mensuel net du garant', 'Merci d’indiquer le revenu mensuel net de votre garant.') }
    }
    guarantor = { relationship, monthly_income_eur: guarantorIncome }
  }

  return {
    ok: true,
    candidate: {
      nationality,
      birth_country: birthCountry,
      studies_type: studiesType,
      studies_institution: studiesInstitution,
      studies_program: studiesProgram,
      employment_type: employmentType,
      monthly_income_eur: monthlyIncome,
      scholarship_status: scholarship,
      scholarship_amount_year_eur: scholarshipAmount,
      scholarship_level: scholarshipLevel,
    },
    guarantor,
  }
}

// ─── Contrôle de cohérence (§7.3) ────────────────────────────────────────────
// Signale à l'administratrice, ne bloque jamais le candidat.

/** Montant lu en base (numeric peut revenir en chaîne via run_sql). */
function amount(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/**
 * Revenus requis : locataire + bourse (montant annuel / 12) + garant ≥ 3× le loyer CC
 * (BUSINESS_RULES.md §Éligibilité locataire ; bourse incluse sur décision du 11/12/2026).
 */
export const INCOME_RENT_RATIO = 3

export type ConsistencyInput = {
  candidate: {
    nationality: string | null
    studies_type: string | null
    studies_institution: string | null
    monthly_income_eur: number | string | null
    scholarship_status: string | null
    scholarship_amount_year_eur: number | string | null
  }
  guarantor: { monthly_income_eur: number | string | null } | null
  rentIncludingCharges: number | string | null
  candidateDocumentCount: number
  guarantorDocumentCount: number
}

function fmtEuros(n: number): string {
  return `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €`
}

export function checkCandidateConsistency(input: ConsistencyInput): string[] {
  const issues: string[] = []
  const { candidate, guarantor } = input

  if (!candidate.nationality) {
    issues.push('Nationalité non renseignée.')
  } else if (input.candidateDocumentCount === 0) {
    issues.push("Aucune pièce du candidat au dossier : la nationalité ne peut pas être vérifiée sur une pièce d'identité.")
  }

  if (!candidate.studies_type || !candidate.studies_institution) {
    issues.push('Études non renseignées (type ou établissement manquant).')
  }

  const scholarshipAmount = amount(candidate.scholarship_amount_year_eur)
  if (candidate.scholarship_status === 'oui' && (scholarshipAmount === null || scholarshipAmount <= 0)) {
    issues.push('Bourse « oui » sans montant annuel.')
  }
  if (candidate.scholarship_status === 'non' && scholarshipAmount !== null && scholarshipAmount > 0) {
    issues.push(`Bourse « non » mais un montant annuel est renseigné (${fmtEuros(scholarshipAmount)}).`)
  }
  if (!candidate.scholarship_status) {
    issues.push('Bourse non renseignée.')
  }

  const guarantorIncome = guarantor ? amount(guarantor.monthly_income_eur) : null
  if (guarantor && (guarantorIncome === null || guarantorIncome <= 0)) {
    issues.push('Garant déclaré sans revenu mensuel.')
  }
  if (guarantor && input.guarantorDocumentCount === 0) {
    issues.push('Garant déclaré sans aucune pièce au dossier.')
  }

  const rent = amount(input.rentIncludingCharges)
  const candidateIncome = amount(candidate.monthly_income_eur)
  if (candidateIncome === null) {
    issues.push('Revenu mensuel du candidat non renseigné.')
  }
  if (rent !== null && rent > 0) {
    const monthlyScholarship = candidate.scholarship_status === 'oui' && scholarshipAmount !== null && scholarshipAmount > 0
      ? Math.round((scholarshipAmount / 12) * 100) / 100
      : 0
    const total = (candidateIncome ?? 0) + monthlyScholarship + (guarantorIncome ?? 0)
    const required = rent * INCOME_RENT_RATIO
    if (total < required) {
      const sources = ['candidat', monthlyScholarship > 0 ? 'bourse' : '', guarantor ? 'garant' : ''].filter(Boolean).join(' + ')
      issues.push(
        `Revenus insuffisants au regard du loyer : ${fmtEuros(total)}/mois (${sources}) pour ${fmtEuros(required)} requis (${INCOME_RENT_RATIO}× ${fmtEuros(rent)} CC).`,
      )
    }
  }

  return issues
}
