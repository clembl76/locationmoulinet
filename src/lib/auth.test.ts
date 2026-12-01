// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/session', () => ({ getSession: vi.fn() }))

import { getSession } from '@/lib/session'
import { ACCESS_DENIED_MESSAGE, denyApiUnlessAdmin, denyUnlessAdmin, requireAdmin } from '@/lib/auth'

const admin = { sub: 'admin', role: 'admin' as const }
const viewer = { sub: 'viewer@test.fr', role: 'viewer' as const }
const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

beforeEach(() => {
  vi.mocked(getSession).mockReset()
  warn.mockClear()
})

describe('compte admin', () => {
  beforeEach(() => { vi.mocked(getSession).mockResolvedValue(admin) })

  it('est autorisé par les trois gardes, sans journaliser', async () => {
    expect(await denyUnlessAdmin('x')).toBeNull()
    expect(await denyApiUnlessAdmin('x')).toBeNull()
    await expect(requireAdmin('x')).resolves.toBeUndefined()
    expect(warn).not.toHaveBeenCalled()
  })
})

describe.each([
  ['sans session', null, 401, 'non connecté'],
  ['compte viewer (lecture seule)', viewer, 403, 'viewer'],
])('%s', (_label, session, status, loggedRole) => {
  beforeEach(() => { vi.mocked(getSession).mockResolvedValue(session) })

  it('denyUnlessAdmin renvoie un message exploitable et journalise l\'action', async () => {
    expect(await denyUnlessAdmin('monAction')).toEqual({ ok: false, error: ACCESS_DENIED_MESSAGE })
    expect(warn).toHaveBeenCalledWith(`[auth] accès refusé à monAction (rôle : ${loggedRole})`)
  })

  it('requireAdmin lève une erreur', async () => {
    await expect(requireAdmin('x')).rejects.toThrow(ACCESS_DENIED_MESSAGE)
  })

  it(`denyApiUnlessAdmin répond ${status}`, async () => {
    const res = await denyApiUnlessAdmin('x')
    expect(res?.status).toBe(status)
    expect(await res?.json()).toEqual({ error: ACCESS_DENIED_MESSAGE })
  })
})
