// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: vi.fn(),
}))

vi.mock('@/lib/quittance', () => ({
  uploadCandidateDocuments: vi.fn().mockResolvedValue({ candidateUrls: [], guarantorUrls: [] }),
  sendCandidateNotificationEmail: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/lib/adminData', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/adminData')>()
  return {
    ...actual,
    getTemporarilyUnavailableApartmentNumbers: vi.fn().mockResolvedValue([]),
  }
})

import { getTemporarilyUnavailableApartmentNumbers } from '@/lib/adminData'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { createCandidateAction } from '@/app/candidater/actions'

function makeAdminMock() {
  const single = vi.fn().mockResolvedValue({ data: { id: 'row-1' }, error: null })
  const select = vi.fn().mockReturnValue({ single })
  const insert = vi.fn().mockReturnValue({ select })

  const maybeSingle = vi.fn().mockResolvedValue({ data: null })
  const limit = vi.fn().mockReturnValue({ maybeSingle })
  const order = vi.fn().mockReturnValue({ limit })
  const eq = vi.fn().mockReturnValue({ order })
  const ilike = vi.fn().mockReturnValue({ order })
  const visitorSelect = vi.fn().mockReturnValue({ eq, ilike })

  const from = vi.fn((table: string) => {
    if (table === 'visitors') return { select: visitorSelect }
    return { insert }
  })
  vi.mocked(createAdminClient).mockReturnValue({ from } as ReturnType<typeof createAdminClient>)
  return { from, insert, select, single }
}

function pdfFile(name: string) {
  return new File([new Uint8Array(10)], name, { type: 'application/pdf' })
}

function baseFormData(overrides: Record<string, string> = {}) {
  const fd = new FormData()
  fd.set('title', 'Mme')
  fd.set('first_name', 'Anaëlle')
  fd.set('last_name', 'DANGLOT-NAKACHE')
  fd.set('email', 'anaelle@example.com')
  fd.set('phone', '0612345678')
  fd.set('birth_date', '2005-01-01')
  fd.set('birth_place', 'Rouen')
  fd.set('address', '1 rue du Test')
  fd.set('family_status', 'Célibataire')
  fd.set('apartment_id', 'cccccccc-0000-4000-8000-000000000001')
  fd.set('apt_number', '7')
  fd.set('desired_signing_date', '2026-09-01')
  fd.set('has_guarantor', 'no')
  // Champs de situation obligatoires (spec 11/12/2026 §7.2)
  fd.set('nationality', 'Française')
  fd.set('birth_country', 'France')
  fd.set('studies_type', 'université')
  fd.set('studies_institution', 'Université de Rouen')
  fd.set('studies_program', 'Licence 2 de droit')
  fd.set('employment_type', 'job étudiant')
  fd.set('monthly_income_eur', '450')
  fd.set('scholarship_status', 'non')
  fd.set('g_relationship', 'mère')
  fd.set('g_monthly_income_eur', '2 800,50')
  for (const [k, v] of Object.entries(overrides)) fd.set(k, v)
  return fd
}

describe('createCandidateAction — pièces jointes obligatoires (bug réel : candidature acceptée sans aucune pièce)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('refuse la candidature sans garant si aucune pièce d\'identité candidat n\'est jointe', async () => {
    const { insert } = makeAdminMock()
    const fd = baseFormData()

    const result = await createCandidateAction(fd)

    expect(result).toEqual({ ok: false, error: 'Merci de joindre votre pièce d\'identité.' })
    expect(insert).not.toHaveBeenCalled()
  })

  it('refuse la candidature sans garant si aucun justificatif de revenus n\'est joint', async () => {
    makeAdminMock()
    const fd = baseFormData()
    fd.append('candidate_docs_identity', pdfFile('identite.pdf'))

    const result = await createCandidateAction(fd)

    expect(result).toEqual({ ok: false, error: 'Merci de joindre un justificatif de revenus.' })
  })

  it('refuse la candidature avec garant si la pièce d\'identité du garant manque', async () => {
    makeAdminMock()
    const fd = baseFormData({ has_guarantor: 'yes' })
    fd.append('candidate_docs_identity', pdfFile('identite.pdf'))
    fd.append('guarantor_docs_income', pdfFile('revenus-garant.pdf'))

    const result = await createCandidateAction(fd)

    expect(result).toEqual({ ok: false, error: 'Merci de joindre la pièce d\'identité du garant.' })
  })

  it('refuse la candidature avec garant si le justificatif de revenus du garant manque', async () => {
    makeAdminMock()
    const fd = baseFormData({ has_guarantor: 'yes' })
    fd.append('candidate_docs_identity', pdfFile('identite.pdf'))
    fd.append('guarantor_docs_identity', pdfFile('identite-garant.pdf'))

    const result = await createCandidateAction(fd)

    expect(result).toEqual({ ok: false, error: 'Merci de joindre un justificatif de revenus du garant.' })
  })

  it('avec garant, n\'exige pas de justificatif de revenus candidat (optionnel dans ce cas)', async () => {
    const { insert } = makeAdminMock()
    const fd = baseFormData({ has_guarantor: 'yes' })
    fd.append('candidate_docs_identity', pdfFile('identite.pdf'))
    fd.append('guarantor_docs_identity', pdfFile('identite-garant.pdf'))
    fd.append('guarantor_docs_income', pdfFile('revenus-garant.pdf'))

    const result = await createCandidateAction(fd)

    expect(result.ok).toBe(true)
    expect(insert).toHaveBeenCalled()
  })

  it('accepte la candidature sans garant quand identité et revenus candidat sont joints', async () => {
    const { insert } = makeAdminMock()
    const fd = baseFormData()
    fd.append('candidate_docs_identity', pdfFile('identite.pdf'))
    fd.append('candidate_docs_income', pdfFile('revenus.pdf'))

    const result = await createCandidateAction(fd)

    expect(result.ok).toBe(true)
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ first_name: 'Anaëlle', last_name: 'DANGLOT-NAKACHE' }))
  })

  it('un fichier vide (size=0) ne compte pas comme joint', async () => {
    makeAdminMock()
    const fd = baseFormData()
    fd.append('candidate_docs_identity', new File([], 'vide.pdf', { type: 'application/pdf' }))

    const result = await createCandidateAction(fd)

    expect(result).toEqual({ ok: false, error: 'Merci de joindre votre pièce d\'identité.' })
  })
})

describe('createCandidateAction — champs de situation obligatoires (spec 11/12/2026 §7.2)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getTemporarilyUnavailableApartmentNumbers).mockResolvedValue([])
  })

  function withGuarantorFiles(fd: FormData) {
    fd.append('candidate_docs_identity', pdfFile('identite.pdf'))
    fd.append('guarantor_docs_identity', pdfFile('identite-garant.pdf'))
    fd.append('guarantor_docs_income', pdfFile('revenus-garant.pdf'))
    return fd
  }

  it('enregistre la situation sur candidates et le lien + revenu individuel sur candidate_guarantors', async () => {
    const { insert } = makeAdminMock()
    const fd = withGuarantorFiles(baseFormData({
      has_guarantor: 'yes', g_last_name: 'DUPONT', scholarship_status: 'oui',
      scholarship_amount_year_eur: '5 506', scholarship_level: '5',
    }))

    const result = await createCandidateAction(fd)

    expect(result.ok).toBe(true)
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      nationality: 'Française',
      birth_country: 'France',
      studies_type: 'université',
      studies_institution: 'Université de Rouen',
      studies_program: 'Licence 2 de droit',
      employment_type: 'job étudiant',
      monthly_income_eur: 450,
      scholarship_status: 'oui',
      scholarship_amount_year_eur: 5506,
      scholarship_level: '5',
    }))
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      last_name: 'DUPONT', relationship: 'mère', monthly_income_eur: 2800.5,
    }))
  })

  it('sans garant, n’enregistre aucun attribut de garant', async () => {
    const { insert } = makeAdminMock()
    const fd = baseFormData()
    fd.append('candidate_docs_identity', pdfFile('identite.pdf'))
    fd.append('candidate_docs_income', pdfFile('revenus.pdf'))

    await createCandidateAction(fd)

    expect(insert).not.toHaveBeenCalledWith(expect.objectContaining({ relationship: expect.anything() }))
  })

  it.each([
    [{ nationality: 'Martienne' }, 'Merci de choisir votre nationalité dans la liste.'],
    [{ scholarship_status: 'oui' }, 'Merci d’indiquer le montant annuel de votre bourse.'],
    [{ monthly_income_eur: '' }, 'Merci d’indiquer votre revenu mensuel net (0 si aucun revenu).'],
  ])('refuse une saisie incomplète sans rien créer (%o)', async (override, error) => {
    const { insert } = makeAdminMock()
    const fd = baseFormData(override)
    fd.append('candidate_docs_identity', pdfFile('identite.pdf'))
    fd.append('candidate_docs_income', pdfFile('revenus.pdf'))

    expect(await createCandidateAction(fd)).toEqual({ ok: false, error })
    expect(insert).not.toHaveBeenCalled()
  })

  it('avec garant, exige le revenu mensuel du garant', async () => {
    const { insert } = makeAdminMock()
    const fd = withGuarantorFiles(baseFormData({ has_guarantor: 'yes', g_last_name: 'DUPONT', g_monthly_income_eur: '' }))

    expect(await createCandidateAction(fd)).toEqual({ ok: false, error: 'Merci d’indiquer le revenu mensuel net de votre garant.' })
    expect(insert).not.toHaveBeenCalled()
  })
})

describe('createCandidateAction — appartement temporairement indisponible', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getTemporarilyUnavailableApartmentNumbers).mockResolvedValue([])
  })

  it("refuse la candidature avec un message clair si l'appartement est désactivé", async () => {
    const { insert } = makeAdminMock()
    vi.mocked(getTemporarilyUnavailableApartmentNumbers).mockResolvedValue(['7'])
    const fd = baseFormData()
    fd.append('candidate_docs_identity', pdfFile('identite.pdf'))
    fd.append('candidate_docs_income', pdfFile('revenus.pdf'))

    const result = await createCandidateAction(fd)

    expect(getTemporarilyUnavailableApartmentNumbers).toHaveBeenCalledWith(['cccccccc-0000-4000-8000-000000000001'])
    expect(result).toEqual({
      ok: false,
      error: "L'appartement 7 est temporairement indisponible : il ne peut pas recevoir de visite ni de candidature pour le moment.",
    })
    expect(insert).not.toHaveBeenCalled()
  })

  it("accepte la candidature si l'appartement n'est pas désactivé", async () => {
    makeAdminMock()
    const fd = baseFormData()
    fd.append('candidate_docs_identity', pdfFile('identite.pdf'))
    fd.append('candidate_docs_income', pdfFile('revenus.pdf'))

    const result = await createCandidateAction(fd)

    expect(result.ok).toBe(true)
  })

  it('retourne une erreur (sans créer la candidature) si la vérification échoue', async () => {
    const { insert } = makeAdminMock()
    vi.mocked(getTemporarilyUnavailableApartmentNumbers).mockRejectedValue(new Error('DB indisponible'))
    const fd = baseFormData()
    fd.append('candidate_docs_identity', pdfFile('identite.pdf'))
    fd.append('candidate_docs_income', pdfFile('revenus.pdf'))

    const result = await createCandidateAction(fd)

    expect(result).toEqual({ ok: false, error: 'DB indisponible' })
    expect(insert).not.toHaveBeenCalled()
  })
})

describe('createCandidateAction — validation des entrées publiques', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getTemporarilyUnavailableApartmentNumbers).mockResolvedValue([])
  })

  it.each<[string, Record<string, string>, string]>([
    ['identifiant d\'appartement', { apartment_id: "x' OR '1'='1" }, "L'appartement sélectionné est invalide."],
    ['email', { email: 'a@b.fr\r\nBcc: x@y.fr' }, "L'adresse email est invalide."],
    ['email du garant', { has_guarantor: 'yes', g_email: 'a@b.fr, c@d.fr' }, "L'adresse email est invalide."],
    ['date de début de bail', { desired_signing_date: 'demain' }, 'La date de début de bail est invalide.'],
    ['numéro d\'appartement', { apt_number: '../7' }, "Le numéro d'appartement est invalide."],
  ])('refuse un champ invalide (%s) sans écriture', async (_label, overrides, error) => {
    const { insert } = makeAdminMock()

    const result = await createCandidateAction(baseFormData(overrides))

    expect(result).toEqual({ ok: false, error })
    expect(getTemporarilyUnavailableApartmentNumbers).not.toHaveBeenCalled()
    expect(insert).not.toHaveBeenCalled()
  })

  it('retire les jokers ILIKE du téléphone avant de chercher une visite liée', async () => {
    const { from } = makeAdminMock()
    const fd = baseFormData({ phone: '%_*\\ 06 12 34 56 78' })
    fd.append('candidate_docs_identity', pdfFile('id.pdf'))
    fd.append('candidate_docs_income', pdfFile('revenus.pdf'))

    await createCandidateAction(fd)

    const visitors = from.mock.results.filter((_r, i) => from.mock.calls[i][0] === 'visitors')
    const select = visitors[0].value.select
    const ilike = select.mock.results[0].value.ilike
    expect(ilike).toHaveBeenCalledWith('phone', '%612345678%')
  })
})
