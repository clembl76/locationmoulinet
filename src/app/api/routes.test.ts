// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextRequest } from 'next/server'

vi.mock('@/lib/session', () => ({ getSession: vi.fn() }))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/adminData', () => ({ runSqlAdmin: vi.fn().mockResolvedValue([]) }))
vi.mock('@/lib/drivePhotos', () => ({
  streamFileWithAuth: vi.fn().mockResolvedValue(new Response('image')),
}))
const getAccessToken = vi.fn()
vi.mock('googleapis', () => ({
  google: { auth: { OAuth2: class { setCredentials() {} getAccessToken = getAccessToken } } },
}))

import { getSession } from '@/lib/session'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { runSqlAdmin } from '@/lib/adminData'
import { streamFileWithAuth } from '@/lib/drivePhotos'
import { GET as exportLeases } from '@/app/api/admin/export-leases/route'
import { GET as photo } from '@/app/api/photos/img/[fileId]/route'
import { GET as video } from '@/app/api/videos/stream/[fileId]/route'

const exportRequest = (year: string) =>
  ({ nextUrl: new URL(`http://localhost/api/admin/export-leases?year=${encodeURIComponent(year)}`) }) as NextRequest

const routes: [string, () => Promise<Response>][] = [
  ['GET export-leases', () => exportLeases(exportRequest('2026'))],
]

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.mocked(getSession).mockResolvedValue({ sub: 'admin', role: 'admin' })
})

describe.each<[string, Awaited<ReturnType<typeof getSession>>, number]>([
  ['sans session', null, 401],
  ['avec un compte viewer', { sub: 'v@test.fr', role: 'viewer' }, 403],
])('routes /api/admin appelées %s', (_label, session, status) => {
  it.each(routes)(`%s répond ${status} sans rien lire ni écrire`, async (_name, call) => {
    vi.mocked(getSession).mockResolvedValue(session)

    const res = await call()

    expect(res.status).toBe(status)
    for (const effect of [createAdminClient, runSqlAdmin]) {
      expect(effect).not.toHaveBeenCalled()
    }
  })
})

describe('routes /api/admin avec un compte admin', () => {
  it.each(routes)('%s répond 200', async (_name, call) => {
    expect((await call()).status).toBe(200)
  })

  it('export-leases refuse une année invalide sans requête', async () => {
    const res = await exportLeases(exportRequest('abc'))

    expect(res.status).toBe(400)
    expect(runSqlAdmin).not.toHaveBeenCalled()
  })
})

describe('proxys Drive publics — format de l\'identifiant', () => {
  const photoRequest = { nextUrl: new URL('http://localhost/') } as NextRequest
  const params = (fileId: string) => ({ params: Promise.resolve({ fileId }) })

  it.each(['../../../gmail/v1/users/me/messages', 'abcdefghijk?alt=json', 'abcdefghijk%2F..', 'x'])(
    'répond 404 sans utiliser le jeton Google pour %j', async fileId => {
      expect((await photo(photoRequest, params(fileId))).status).toBe(404)
      expect((await video(photoRequest, params(fileId))).status).toBe(404)
      expect(streamFileWithAuth).not.toHaveBeenCalled()
      expect(getAccessToken).not.toHaveBeenCalled()
    })

  it('sert une photo dont l\'identifiant est bien formé', async () => {
    const res = await photo(photoRequest, params('1PRij2TBgU1I8e7jI5ubnS5Cd-T5-cJmQ'))

    expect(res.status).toBe(200)
    expect(streamFileWithAuth).toHaveBeenCalledWith('1PRij2TBgU1I8e7jI5ubnS5Cd-T5-cJmQ', false)
  })
})
