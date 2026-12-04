// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { NextRequest } from 'next/server'
import { GET as photosRoute } from '@/app/api/photos/[number]/route'
import { GET as videosRoute } from '@/app/api/videos/[number]/route'

const { list, oauth, driveClient } = vi.hoisted(() => ({ list: vi.fn(), oauth: vi.fn(), driveClient: vi.fn() }))

vi.mock('googleapis', () => ({
  google: {
    auth: { OAuth2: class { constructor() { oauth() } setCredentials() {} } },
    drive: () => { driveClient(); return { files: { list } } },
  },
}))

const request = {} as NextRequest
const context = (number: string) => ({ params: Promise.resolve({ number }) })

const routes = [
  { kind: 'photos', GET: photosRoute, mimeType: 'image/jpeg', src: '/api/photos/img/fichier-du-site' },
  { kind: 'videos', GET: videosRoute, mimeType: 'video/mp4', src: '/api/videos/stream/fichier-du-site' },
]

beforeEach(() => {
  list.mockReset()
  oauth.mockClear()
  driveClient.mockClear()
  vi.stubEnv('GDRIVE_PHOTOS_FOLDER_ID', 'racine-photos')
  vi.stubEnv('GDRIVE_VIDEOS_FOLDER_ID', 'racine-videos')
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe.each(routes)('GET /api/$kind/[number]', ({ kind, GET, mimeType, src }) => {
  it.each(['.*', '(a+)+$', '1|2', '(', '[', '1.', '../1', '%2E', '1 ', '', 'x'.repeat(21)])(
    'répond 404 avec une liste vide, sans appeler Drive, pour %j', async number => {
      const res = await GET(request, context(number))

      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ [kind]: [] })
      expect(oauth).not.toHaveBeenCalled()
      expect(driveClient).not.toHaveBeenCalled()
      expect(list).not.toHaveBeenCalled()
      expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('numéro d\'appartement invalide'))
    })

  it('tronque dans le journal un numéro démesuré', async () => {
    await GET(request, context('a'.repeat(5000)))

    expect(vi.mocked(console.warn).mock.calls[0][0].length).toBeLessThan(200)
  })

  it.each([
    ['la liste des sous-dossiers', () => list.mockRejectedValue(new Error('Backend Error')), 'Backend Error'],
    ['la liste des fichiers', () => list.mockResolvedValueOnce({ data: { files: [{ id: 'sous-dossier-01', name: 'Lot-01' }] } })
      .mockRejectedValueOnce(new Error('Rate Limit Exceeded')), 'Rate Limit Exceeded'],
  ])('répond 502 avec une liste vide, sans mise en cache, quand Drive échoue sur %s', async (_label, arrange, logged) => {
    arrange()

    const res = await GET(request, context('1'))

    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ [kind]: [] })
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('[drive] liste des'))
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining(logged))
  })

  it.each([
    ['sans sous-dossier pour cet appartement', () => list.mockResolvedValueOnce({ data: { files: [{ id: 'autre', name: 'Lot-02' }] } })],
    ['sans dossier du tout', () => list.mockResolvedValueOnce({ data: {} })],
    ['avec un dossier sans média', () => list.mockResolvedValueOnce({ data: { files: [{ id: 'vide', name: 'Lot-01' }] } })
      .mockResolvedValueOnce({ data: { files: [] } })],
  ])('reste en 200 avec une liste vide pour un appartement %s', async (_label, arrange) => {
    arrange()

    const res = await GET(request, context('1'))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ [kind]: [] })
    expect(console.error).not.toHaveBeenCalled()
  })

  it('sert la liste d\'un numéro valide', async () => {
    list.mockResolvedValueOnce({ data: { files: [{ id: 'sous-dossier-01', name: 'Lot-01' }] } })
      .mockResolvedValueOnce({ data: { files: [{ id: 'fichier-du-site', name: 'a', mimeType }] } })

    const res = await GET(request, context('1'))

    expect(res.status).toBe(200)
    expect((await res.json())[kind]).toEqual([expect.objectContaining({ id: 'fichier-du-site', src })])
    expect(console.warn).not.toHaveBeenCalled()
  })
})
