// @vitest-environment node
import { describe, it, expect } from 'vitest'
import {
  NATIONALITIES,
  COUNTRIES,
  STUDIES_TYPES,
  EMPLOYMENT_TYPES,
  GUARANTOR_RELATIONSHIPS,
  SCHOLARSHIP_LEVELS,
  parseAmountInput,
  AMOUNT_INPUT_RE,
  AMOUNT_FORMAT_MESSAGE,
  parseCandidateAttributes,
  checkCandidateConsistency,
  type ConsistencyInput,
} from '@/lib/tenantAttributes'

describe('référentiels', () => {
  it('Française et France en tête, sans doublon', () => {
    expect(NATIONALITIES[0]).toBe('Française')
    expect(COUNTRIES[0]).toBe('France')
    expect(new Set(NATIONALITIES).size).toBe(NATIONALITIES.length)
    expect(new Set(COUNTRIES).size).toBe(COUNTRIES.length)
  })

  it('reste trié après la tête de liste', () => {
    const rest = NATIONALITIES.slice(1)
    expect([...rest].sort((a, b) => a.localeCompare(b, 'fr'))).toEqual(rest)
  })

  it('couvre toutes les nationalités de l’historique importé', () => {
    for (const n of ['Marocaine', 'Togolaise', 'Algérienne', 'Guinéenne', 'Tunisienne', 'Dominicaine', 'Italienne',
      'Sénégalaise', 'Brésilienne', 'Mauritanienne', 'Roumaine', 'Indienne', 'Congolaise', 'Azerbaïdjanaise',
      'Ivoirienne', 'Camerounaise', 'Gabonaise', 'Libanaise', 'Nigériane', 'Burkinabè', 'Chinoise']) {
      expect(NATIONALITIES).toContain(n)
    }
  })

  it('types d’études alignés sur les libellés de l’historique', () => {
    for (const t of ['université', "école d'ingénieur", 'école de commerce', 'lycée-BTS', 'CFA', 'paramédical', 'autre']) {
      expect(STUDIES_TYPES).toContain(t)
    }
    expect(STUDIES_TYPES).not.toContain('non étudiant')
  })

  it('activités, liens de garant et échelons attendus', () => {
    expect(EMPLOYMENT_TYPES.map(e => e.value)).toEqual(['non', 'job étudiant', 'stage', 'apprenti', 'alternant', 'salarié', 'autre'])
    expect(GUARANTOR_RELATIONSHIPS).toEqual(['père', 'mère', 'parents', 'autre'])
    expect(SCHOLARSHIP_LEVELS[0]).toBe('0bis')
  })
})

describe('parseAmountInput', () => {
  it.each([
    ['1 200,50', 1200.5],
    ['1200.5', 1200.5],
    ['0', 0],
    ['1 000', 1000],
  ])('%s → %s', (raw, expected) => {
    expect(parseAmountInput(raw)).toBe(expected)
  })

  it('accepte les espaces insécables (séparateur de milliers copié-collé)', () => {
    expect(parseAmountInput('1\u00a0200,50')).toBe(1200.5)
    expect(parseAmountInput('1\u202f200')).toBe(1200)
  })

  it.each(['', '   ', null, undefined, 'abc', '-5', '1,2,3', '100000000', '10,005'])('rejette %s', raw => {
    expect(parseAmountInput(raw)).toBeNull()
  })

  it.each(['850 €', '1200€', '€ 1200', '1 200,50 €'])('rejette le symbole € (%s) — décision du 11/12/2026', raw => {
    expect(parseAmountInput(raw)).toBeNull()
  })

  it('le message de format mentionne le refus du symbole €', () => {
    expect(AMOUNT_FORMAT_MESSAGE).toBe('Saisissez le montant en chiffres uniquement, sans le symbole € (ex. 1 250,50).')
    expect(AMOUNT_INPUT_RE.test('1 250,50')).toBe(true)
    expect(AMOUNT_INPUT_RE.test('1 250,50 €')).toBe(false)
  })
})

const VALID: Record<string, string> = {
  nationality: 'Marocaine',
  birth_country: 'Maroc',
  studies_type: 'école de commerce',
  studies_institution: ' NEOMA ',
  studies_program: 'Master finance',
  employment_type: 'alternant',
  monthly_income_eur: '1 100',
  scholarship_status: 'non',
  g_relationship: 'parents',
  g_monthly_income_eur: '3209,33',
}

function getter(overrides: Record<string, string | undefined> = {}) {
  const values: Record<string, string | undefined> = { ...VALID, ...overrides }
  return (name: string) => values[name] ?? null
}

describe('parseCandidateAttributes', () => {
  it('renvoie les colonnes candidates / candidate_guarantors', () => {
    expect(parseCandidateAttributes(getter(), true)).toEqual({
      ok: true,
      candidate: {
        nationality: 'Marocaine',
        birth_country: 'Maroc',
        studies_type: 'école de commerce',
        studies_institution: 'NEOMA',
        studies_program: 'Master finance',
        employment_type: 'alternant',
        monthly_income_eur: 1100,
        scholarship_status: 'non',
        scholarship_amount_year_eur: null,
        scholarship_level: null,
      },
      guarantor: { relationship: 'parents', monthly_income_eur: 3209.33 },
    })
  })

  it('sans garant : ignore les champs garant', () => {
    const r = parseCandidateAttributes(getter({ g_relationship: undefined, g_monthly_income_eur: undefined }), false)
    expect(r.ok && r.guarantor).toBeNull()
  })

  it('bourse « oui » : montant et échelon obligatoires (tous les champs obligatoires, décision du 11/12/2026)', () => {
    expect(parseCandidateAttributes(getter({ scholarship_status: 'oui' }), false))
      .toEqual({ ok: false, error: 'Merci d’indiquer le montant annuel de votre bourse.' })
    expect(parseCandidateAttributes(getter({ scholarship_status: 'oui', scholarship_amount_year_eur: '0', scholarship_level: '3' }), false).ok).toBe(false)
    expect(parseCandidateAttributes(getter({ scholarship_status: 'oui', scholarship_amount_year_eur: '5506' }), false))
      .toEqual({ ok: false, error: "Merci d'indiquer l'échelon de votre bourse." })
    const withLevel = parseCandidateAttributes(getter({ scholarship_status: 'oui', scholarship_amount_year_eur: '5506', scholarship_level: '0bis' }), false)
    expect(withLevel.ok && withLevel.candidate).toMatchObject({ scholarship_status: 'oui', scholarship_amount_year_eur: 5506, scholarship_level: '0bis' })
  })

  it('bourse « non » : montant et échelon éventuellement envoyés sont ignorés', () => {
    const r = parseCandidateAttributes(getter({ scholarship_amount_year_eur: '999', scholarship_level: '3' }), false)
    expect(r.ok && r.candidate).toMatchObject({ scholarship_amount_year_eur: null, scholarship_level: null })
  })

  it('revenu à 0 accepté (aucun revenu)', () => {
    const r = parseCandidateAttributes(getter({ monthly_income_eur: '0' }), false)
    expect(r.ok && r.candidate.monthly_income_eur).toBe(0)
  })

  it.each<[Record<string, string>, boolean, string]>([
    [{ nationality: 'marocaine' }, false, 'Merci de choisir votre nationalité dans la liste.'],
    [{ birth_country: 'Atlantide' }, false, 'Merci de choisir votre pays de naissance dans la liste.'],
    [{ studies_type: 'non étudiant' }, false, "Merci de choisir votre type d'études dans la liste."],
    [{ studies_institution: '  ' }, false, 'Merci d’indiquer votre établissement (école ou université).'],
    [{ studies_program: '' }, false, 'Merci d’indiquer votre programme d’études ou spécialité.'],
    [{ employment_type: 'chômeur' }, false, 'Merci de préciser votre activité rémunérée.'],
    [{ monthly_income_eur: '' }, false, 'Merci d’indiquer votre revenu mensuel net (0 si aucun revenu).'],
    [{ monthly_income_eur: 'beaucoup' }, false, 'Revenu mensuel net : Saisissez le montant en chiffres uniquement, sans le symbole € (ex. 1 250,50).'],
    [{ monthly_income_eur: '1200 €' }, false, 'Revenu mensuel net : Saisissez le montant en chiffres uniquement, sans le symbole € (ex. 1 250,50).'],
    [{ scholarship_status: 'oui', scholarship_amount_year_eur: '5 506 €', scholarship_level: '5' }, false, 'Montant annuel de la bourse : Saisissez le montant en chiffres uniquement, sans le symbole € (ex. 1 250,50).'],
    [{ g_monthly_income_eur: '3000€' }, true, 'Revenu mensuel net du garant : Saisissez le montant en chiffres uniquement, sans le symbole € (ex. 1 250,50).'],
    [{ scholarship_status: 'non trouvee' }, false, 'Merci d’indiquer si vous êtes boursier(e).'],
    [{ scholarship_status: 'oui', scholarship_amount_year_eur: '100', scholarship_level: '9' }, false, "Merci d'indiquer l'échelon de votre bourse."],
    [{ g_relationship: 'oncle' }, true, 'Merci de préciser le lien avec votre garant.'],
    [{ g_monthly_income_eur: '' }, true, 'Merci d’indiquer le revenu mensuel net de votre garant.'],
  ])('refuse %o', (overrides, hasGuarantor, error) => {
    expect(parseCandidateAttributes(getter(overrides), hasGuarantor)).toEqual({ ok: false, error })
  })

  it('ignore une valeur non textuelle (fichier envoyé à la place d’un champ)', () => {
    const r = parseCandidateAttributes(name => (name === 'nationality' ? { size: 1 } : getter()(name)), false)
    expect(r).toEqual({ ok: false, error: 'Merci de choisir votre nationalité dans la liste.' })
  })
})

function input(overrides: Omit<Partial<ConsistencyInput>, 'candidate'> & { candidate?: Partial<ConsistencyInput['candidate']> } = {}): ConsistencyInput {
  return {
    rentIncludingCharges: 500,
    candidateDocumentCount: 2,
    guarantorDocumentCount: 1,
    guarantor: { monthly_income_eur: '1600' },
    ...overrides,
    candidate: {
      nationality: 'Française',
      studies_type: 'université',
      studies_institution: 'Université de Rouen',
      monthly_income_eur: 0,
      scholarship_status: 'non',
      scholarship_amount_year_eur: null,
      ...overrides.candidate,
    },
  }
}

// toLocaleString('fr-FR') sépare les milliers par une espace fine insécable : on la normalise pour comparer.
const check = (i: ConsistencyInput) => checkCandidateConsistency(i).map(s => s.replace(/[\u202f\u00a0]/g, ' '))

describe('checkCandidateConsistency', () => {
  it('dossier cohérent : aucune remarque', () => {
    expect(check(input())).toEqual([])
  })

  it('bourse « oui » sans montant', () => {
    expect(check(input({ candidate: { scholarship_status: 'oui' } })))
      .toContain('Bourse « oui » sans montant annuel.')
  })

  it('bourse « non » avec un montant', () => {
    expect(check(input({ candidate: { scholarship_amount_year_eur: '1200' } })))
      .toContain('Bourse « non » mais un montant annuel est renseigné (1 200 €).')
  })

  it('bourse non renseignée (dossier antérieur au formulaire)', () => {
    expect(check(input({ candidate: { scholarship_status: null } }))).toContain('Bourse non renseignée.')
  })

  it('« non trouvee » n’est pas une incohérence', () => {
    expect(check(input({ candidate: { scholarship_status: 'non trouvee' } }))).toEqual([])
  })

  it('garant sans revenu, ou à 0', () => {
    expect(check(input({ guarantor: { monthly_income_eur: null } })))
      .toContain('Garant déclaré sans revenu mensuel.')
    expect(check(input({ guarantor: { monthly_income_eur: '0' } })))
      .toContain('Garant déclaré sans revenu mensuel.')
  })

  it('garant sans aucune pièce au dossier', () => {
    expect(check(input({ guarantorDocumentCount: 0 })))
      .toContain('Garant déclaré sans aucune pièce au dossier.')
  })

  it('nationalité manquante, ou invérifiable faute de pièce', () => {
    expect(check(input({ candidate: { nationality: null } }))).toContain('Nationalité non renseignée.')
    expect(check(input({ candidateDocumentCount: 0 })))
      .toContain("Aucune pièce du candidat au dossier : la nationalité ne peut pas être vérifiée sur une pièce d'identité.")
  })

  it('études incomplètes', () => {
    expect(check(input({ candidate: { studies_institution: null } })))
      .toContain('Études non renseignées (type ou établissement manquant).')
  })

  it('revenus < 3× le loyer CC (candidat + garant)', () => {
    expect(check(input({ guarantor: { monthly_income_eur: 1000 }, candidate: { monthly_income_eur: 400 } })))
      .toContain('Revenus insuffisants au regard du loyer : 1 400 €/mois (candidat + garant) pour 1 500 € requis (3× 500 € CC).')
  })

  it('sans garant, seul le revenu du candidat compte', () => {
    expect(check(input({ guarantor: null, candidate: { monthly_income_eur: '1499.99' } })))
      .toContain('Revenus insuffisants au regard du loyer : 1 499,99 €/mois (candidat) pour 1 500 € requis (3× 500 € CC).')
    expect(check(input({ guarantor: null, candidate: { monthly_income_eur: 1500 } }))).toEqual([])
  })

  it('la bourse (montant annuel / 12) compte dans les revenus — décision du 11/12/2026', () => {
    // 5 506 €/an = 458,83 €/mois : 1 050 + 458,83 = 1 508,83 ≥ 1 500 → aucune remarque
    expect(check(input({ guarantor: null, candidate: { monthly_income_eur: 1050, scholarship_status: 'oui', scholarship_amount_year_eur: '5506' } })))
      .toEqual([])
    // Sans la bourse, le même revenu serait insuffisant
    expect(check(input({ guarantor: null, candidate: { monthly_income_eur: 1050 } })))
      .toContain('Revenus insuffisants au regard du loyer : 1 050 €/mois (candidat) pour 1 500 € requis (3× 500 € CC).')
  })

  it('bourse comptée mais insuffisante : le message détaille les sources', () => {
    expect(check(input({ guarantor: { monthly_income_eur: 500 }, candidate: { monthly_income_eur: 200, scholarship_status: 'oui', scholarship_amount_year_eur: 1200 } })))
      .toContain('Revenus insuffisants au regard du loyer : 800 €/mois (candidat + bourse + garant) pour 1 500 € requis (3× 500 € CC).')
  })

  it('bourse « non » ou « non trouvee » : aucun montant de bourse compté', () => {
    expect(check(input({ guarantor: null, candidate: { monthly_income_eur: 1050, scholarship_status: 'non trouvee', scholarship_amount_year_eur: 6000 } })))
      .toContain('Revenus insuffisants au regard du loyer : 1 050 €/mois (candidat) pour 1 500 € requis (3× 500 € CC).')
  })

  it('revenu du candidat absent', () => {
    expect(check(input({ candidate: { monthly_income_eur: null } })))
      .toContain('Revenu mensuel du candidat non renseigné.')
  })

  it('pas de comparaison au loyer si le loyer est inconnu ou nul', () => {
    expect(check(input({ rentIncludingCharges: null, guarantor: null }))).toEqual([])
    expect(check(input({ rentIncludingCharges: 0, guarantor: null }))).toEqual([])
    expect(check(input({ rentIncludingCharges: 'abc', guarantor: null }))).toEqual([])
  })
})
