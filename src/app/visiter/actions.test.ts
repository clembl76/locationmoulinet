// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: vi.fn(),
}))

vi.mock('@/lib/quittance', () => ({
  createVisitCalendarEvent: vi.fn().mockResolvedValue(undefined),
  sendVisitNotificationEmail: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/lib/adminData', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/adminData')>()
  return {
    ...actual,
    runSqlAdmin: vi.fn(),
    getTemporarilyUnavailableApartmentNumbers: vi.fn(),
  }
})

import { createAdminClient } from '@/lib/supabaseAdmin'
import { runSqlAdmin, getTemporarilyUnavailableApartmentNumbers } from '@/lib/adminData'
import { createVisitorAction, getAvailableSlotsAction } from '@/app/visiter/actions'

function makeAdminMock() {
  const single = vi.fn().mockResolvedValue({ data: { id: 'visitor-1' }, error: null })
  const select = vi.fn().mockReturnValue({ single })
  const visitorsInsert = vi.fn().mockReturnValue({ select })
  const linksInsert = vi.fn().mockResolvedValue({ error: null })
  const from = vi.fn((table: string) => (table === 'visitors' ? { insert: visitorsInsert } : { insert: linksInsert }))
  vi.mocked(createAdminClient).mockReturnValue({ from } as unknown as ReturnType<typeof createAdminClient>)
  return { from, visitorsInsert, linksInsert }
}

function baseData(overrides: Partial<Parameters<typeof createVisitorAction>[0]> = {}) {
  return {
    last_name: 'Dupont',
    first_name: 'Léa',
    email: 'lea@example.com',
    phone: '0612345678',
    visit_date: '2026-11-20',
    visit_time: '10:00',
    desired_duration_months: 12,
    comments: '',
    apartment_ids: ['11111111-1111-1111-1111-111111111111'],
    guarantor_type: 'physical' as const,
    situation: 'student' as const,
    total_income: 2000,
    studies_at: 'Université de Rouen',
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getTemporarilyUnavailableApartmentNumbers).mockResolvedValue([])
  vi.mocked(runSqlAdmin).mockResolvedValue([])
})

describe('createVisitorAction — appartement temporairement indisponible', () => {
  it('refuse la visite avec un message clair si l\'appartement est désactivé', async () => {
    const { visitorsInsert } = makeAdminMock()
    vi.mocked(getTemporarilyUnavailableApartmentNumbers).mockResolvedValue(['7'])

    const result = await createVisitorAction(baseData())

    expect(getTemporarilyUnavailableApartmentNumbers).toHaveBeenCalledWith(['11111111-1111-1111-1111-111111111111'])
    expect(result).toEqual({
      ok: false,
      error: "L'appartement 7 est temporairement indisponible : il ne peut pas recevoir de visite ni de candidature pour le moment.",
    })
    expect(visitorsInsert).not.toHaveBeenCalled()
  })

  it('liste tous les appartements désactivés parmi la sélection', async () => {
    makeAdminMock()
    vi.mocked(getTemporarilyUnavailableApartmentNumbers).mockResolvedValue(['7', '12'])

    const result = await createVisitorAction(baseData({
      apartment_ids: ['11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222'],
    }))

    expect(result).toEqual({
      ok: false,
      error: 'Les appartements 7, 12 sont temporairement indisponibles : ils ne peuvent pas recevoir de visite ni de candidature pour le moment.',
    })
  })

  it('enregistre la visite si aucun appartement n\'est désactivé', async () => {
    const { visitorsInsert, linksInsert } = makeAdminMock()

    const result = await createVisitorAction(baseData())

    expect(result).toEqual({ ok: true, visitorId: 'visitor-1' })
    expect(visitorsInsert).toHaveBeenCalled()
    expect(linksInsert).toHaveBeenCalledWith([
      { visitor_id: 'visitor-1', apartment_id: '11111111-1111-1111-1111-111111111111' },
    ])
  })

  it('ne vérifie pas la disponibilité si aucun appartement n\'est sélectionné', async () => {
    makeAdminMock()

    const result = await createVisitorAction(baseData({ apartment_ids: [] }))

    expect(result).toEqual({ ok: false, error: 'Veuillez sélectionner au moins un appartement.' })
    expect(getTemporarilyUnavailableApartmentNumbers).not.toHaveBeenCalled()
  })

  it('retourne une erreur (sans créer la visite) si la vérification échoue', async () => {
    const { visitorsInsert } = makeAdminMock()
    vi.mocked(getTemporarilyUnavailableApartmentNumbers).mockRejectedValue(new Error('DB indisponible'))

    const result = await createVisitorAction(baseData())

    expect(result).toEqual({ ok: false, error: 'DB indisponible' })
    expect(visitorsInsert).not.toHaveBeenCalled()
  })
})

describe('createVisitorAction — validation des entrées publiques', () => {
  const HOSTILE = "x') OR TRUE --"

  it.each<[string, Parameters<typeof baseData>[0], string]>([
    ['identifiant d\'appartement', { apartment_ids: [HOSTILE] }, "La sélection d'appartements est invalide."],
    ['liste mêlant un identifiant valide et un invalide', { apartment_ids: ['11111111-1111-1111-1111-111111111111', HOSTILE] }, "La sélection d'appartements est invalide."],
    ['email avec saut de ligne', { email: 'a@b.fr\r\nBcc: x@y.fr' }, "L'adresse email est invalide."],
    ['date', { visit_date: HOSTILE }, "La date ou l'heure de visite est invalide."],
    ['heure', { visit_time: HOSTILE }, "La date ou l'heure de visite est invalide."],
  ])('refuse un champ invalide (%s) sans requête ni écriture', async (_label, overrides, error) => {
    const { visitorsInsert } = makeAdminMock()

    const result = await createVisitorAction(baseData(overrides))

    expect(result).toEqual({ ok: false, error })
    expect(runSqlAdmin).not.toHaveBeenCalled()
    expect(visitorsInsert).not.toHaveBeenCalled()
  })

  it('accepte un email entouré d\'espaces', async () => {
    makeAdminMock()

    expect((await createVisitorAction(baseData({ email: '  lea@example.com ' }))).ok).toBe(true)
  })

  it('enregistre la visite et journalise un échec de l\'agenda', async () => {
    makeAdminMock()
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(runSqlAdmin).mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('boom'))

    const result = await createVisitorAction(baseData())

    expect(result).toEqual({ ok: true, visitorId: 'visitor-1' })
    expect(log).toHaveBeenCalledWith('[createVisitorAction] agenda ou notification en échec (visiteur visitor-1)', expect.any(Error))
    log.mockRestore()
  })
})

describe('getAvailableSlotsAction — validation de la date', () => {
  it.each(["2026-12-01' OR '1'='1", '2026-02-30', ''])('ne lance aucune requête pour %j', async date => {
    expect(await getAvailableSlotsAction(date)).toEqual([])
    expect(runSqlAdmin).not.toHaveBeenCalled()
  })

  it('interroge la base pour une date valide', async () => {
    vi.mocked(runSqlAdmin).mockResolvedValueOnce([{ active: false, slot_duration_minutes: 30 }])

    expect(await getAvailableSlotsAction('2026-12-01')).toEqual([])
    expect(runSqlAdmin).toHaveBeenCalledTimes(1)
  })

  it('renvoie [] et journalise si la lecture échoue', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(runSqlAdmin).mockRejectedValueOnce(new Error('boom'))

    expect(await getAvailableSlotsAction('2026-12-01')).toEqual([])
    expect(log).toHaveBeenCalled()
    log.mockRestore()
  })
})
