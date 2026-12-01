// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextRequest } from 'next/server'

vi.mock('@/lib/session', () => ({ getSession: vi.fn() }))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/adminData', () => ({ runSqlAdmin: vi.fn().mockResolvedValue([]) }))
vi.mock('@/lib/linxoCategorization', () => ({
  runCategorization: vi.fn().mockResolvedValue({ updated: 0, errors: [] }),
  learnMapping: vi.fn(),
}))
vi.mock('@/lib/linxoImport', () => ({
  importLinxoCsvs: vi.fn().mockResolvedValue({ inserted: 0, skipped: 0, errors: [] }),
  getLinxoTransactions: vi.fn().mockResolvedValue([]),
}))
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
import { runCategorization, learnMapping } from '@/lib/linxoCategorization'
import { importLinxoCsvs, getLinxoTransactions } from '@/lib/linxoImport'
import { streamFileWithAuth } from '@/lib/drivePhotos'
import { POST as categorize } from '@/app/api/admin/categorize-linxo/route'
import { POST as importCsv } from '@/app/api/admin/import-linxo/route'
import { GET as listLinxo } from '@/app/api/admin/linxo-transactions/route'
import { PATCH as patchLinxo } from '@/app/api/admin/linxo-transactions/[id]/route'
import { GET as exportLeases } from '@/app/api/admin/export-leases/route'
import { GET as photo } from '@/app/api/photos/img/[fileId]/route'
import { GET as video } from '@/app/api/videos/stream/[fileId]/route'

const ID = '11111111-1111-4111-8111-111111111111'
const exportRequest = (year: string) =>
  ({ nextUrl: new URL(`http://localhost/api/admin/export-leases?year=${encodeURIComponent(year)}`) }) as NextRequest

function patch(body: unknown, id = ID) {
  const request = new Request('http://localhost', { method: 'PATCH', body: JSON.stringify(body) })
  return patchLinxo(request, { params: Promise.resolve({ id }) })
}

function makeAdminMock() {
  const eq = vi.fn().mockResolvedValue({ error: null })
  const update = vi.fn().mockReturnValue({ eq })
  vi.mocked(createAdminClient).mockReturnValue({ from: () => ({ update }) } as unknown as ReturnType<typeof createAdminClient>)
  return { update, eq }
}

const routes: [string, () => Promise<Response>][] = [
  ['POST categorize-linxo', () => categorize()],
  ['POST import-linxo', () => importCsv()],
  ['GET linxo-transactions', () => listLinxo()],
  ['PATCH linxo-transactions/[id]', () => patch({ validated: false })],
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
    for (const effect of [createAdminClient, runSqlAdmin, runCategorization, importLinxoCsvs, getLinxoTransactions, learnMapping]) {
      expect(effect).not.toHaveBeenCalled()
    }
  })
})

describe('routes /api/admin avec un compte admin', () => {
  it.each(routes)('%s répond 200', async (_name, call) => {
    makeAdminMock()

    expect((await call()).status).toBe(200)
  })

  it('export-leases refuse une année invalide sans requête', async () => {
    const res = await exportLeases(exportRequest('abc'))

    expect(res.status).toBe(400)
    expect(runSqlAdmin).not.toHaveBeenCalled()
  })
})

describe('PATCH linxo-transactions/[id] — validation', () => {
  it('transmet les colonnes éditables du tableau', async () => {
    const { update, eq } = makeAdminMock()

    await patch({ tenant_name: 'Léa Dupont', apartment_num: null })

    expect(update).toHaveBeenCalledWith({ tenant_name: 'Léa Dupont', apartment_num: null })
    expect(eq).toHaveBeenCalledWith('id', ID)
  })

  it.each<[string, unknown]>([
    ['colonne non éditable', { montant: 1000000 }],
    ['colonne non éditable mêlée à une autorisée', { type: 'LOYER', fingerprint: 'x' }],
    ['validated non booléen', { validated: 'true' }],
    ['texte non textuel', { supplier: { a: 1 } }],
    ['corps vide', {}],
    ['tableau', [{ type: 'LOYER' }]],
    ['null', null],
  ])('refuse : %s', async (_label, body) => {
    const { update } = makeAdminMock()

    const res = await patch(body)

    expect(res.status).toBe(400)
    expect(update).not.toHaveBeenCalled()
  })

  it('refuse un identifiant invalide', async () => {
    const res = await patch({ validated: false }, 'inconnu')

    expect(res.status).toBe(400)
    expect(createAdminClient).not.toHaveBeenCalled()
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
