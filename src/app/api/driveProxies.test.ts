// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { NextRequest } from 'next/server'
import { PHOTOS_ROOT, VIDEOS_ROOT, driveError, fakeFilesGet } from '../../test/fakeDrive'

const { get, getAccessToken } = vi.hoisted(() => ({ get: vi.fn(), getAccessToken: vi.fn() }))

vi.mock('googleapis', () => ({
  google: {
    auth: { OAuth2: class { setCredentials() {} getAccessToken = getAccessToken } },
    drive: () => ({ files: { get } }),
  },
}))

let photoRoute: typeof import('@/app/api/photos/img/[fileId]/route')
let videoRoute: typeof import('@/app/api/videos/stream/[fileId]/route')
const fetchMock = vi.fn()

const request = (range?: string) => ({
  nextUrl: new URL('http://localhost/'),
  headers: new Headers(range ? { range } : {}),
}) as unknown as NextRequest

const context = (fileId: string) => ({ params: Promise.resolve({ fileId }) })
// Les refus journalisés pour ce fichier, dans l'ordre : preuve que le contrôle Drive l'a examiné.
const lookedUpByRoute = (fileId: string) =>
  [...vi.mocked(console.warn).mock.calls, ...vi.mocked(console.error).mock.calls]
    .map(([message]) => String(message))
    .filter(message => message.includes(`"${fileId}"`))
    .map(message => message.match(/GDRIVE_[A-Z_]+/)?.[0])
const photo = (fileId: string) => photoRoute.GET(request(), context(fileId))
const video = (fileId: string, range?: string) => videoRoute.GET(request(range), context(fileId))

beforeEach(async () => {
  vi.resetModules()
  photoRoute = await import('@/app/api/photos/img/[fileId]/route')
  videoRoute = await import('@/app/api/videos/stream/[fileId]/route')
  get.mockReset().mockImplementation(fakeFilesGet)
  getAccessToken.mockReset().mockResolvedValue({ token: 'jeton' })
  fetchMock.mockReset().mockImplementation(async () => new Response('octets', { headers: { 'content-length': '6' } }))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('GDRIVE_PHOTOS_FOLDER_ID', PHOTOS_ROOT)
  vi.stubEnv('GDRIVE_VIDEOS_FOLDER_ID', VIDEOS_ROOT)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('proxys Drive publics — dossiers autorisés', () => {
  it.each(['bail-signe', 'piece-identite', 'partage-sans-parent', 'fichier-inconnu'])(
    '%s : 404 sur les deux routes, sans téléchargement', async fileId => {
      expect((await photo(fileId)).status).toBe(404)
      expect((await video(fileId)).status).toBe(404)
      expect((await video(fileId, 'bytes=0-1')).status).toBe(404)
      expect(fetchMock).not.toHaveBeenCalled()
      expect(getAccessToken).not.toHaveBeenCalled()
      // Le refus vient bien du contrôle du dossier, pas de la validation du format en tête de route.
      expect(lookedUpByRoute(fileId)).toEqual(['GDRIVE_PHOTOS_FOLDER_ID', 'GDRIVE_VIDEOS_FOLDER_ID', 'GDRIVE_VIDEOS_FOLDER_ID'])
    })

  it('un identifiant mal formé est refusé avant tout appel à Drive', async () => {
    expect((await photo('court')).status).toBe(404)
    expect((await video('court')).status).toBe(404)
    expect(get).not.toHaveBeenCalled()
  })

  it('la route photo sert une photo du site et refuse une vidéo', async () => {
    expect((await photo('photo-du-site')).status).toBe(200)
    expect((await photo('video-du-site')).status).toBe(404)
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('"video-du-site" (GDRIVE_PHOTOS_FOLDER_ID) refusé'))
  })

  it('la route vidéo sert une vidéo du site et refuse une photo', async () => {
    expect((await video('video-du-site')).status).toBe(200)
    expect((await video('photo-du-site')).status).toBe(404)
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('"photo-du-site" (GDRIVE_VIDEOS_FOLDER_ID) refusé'))
  })

  it('répond 502 sur les deux routes quand Drive est en panne', async () => {
    get.mockRejectedValue(driveError(500, 'Backend Error'))

    expect((await photo('photo-du-site')).status).toBe(502)
    expect((await video('video-du-site')).status).toBe(502)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('route vidéo — diffusion', () => {
  it('reprend le type et la taille lus pendant le contrôle', async () => {
    fetchMock.mockImplementation(async () => new Response(null))

    const res = await video('video-du-site')

    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('video/quicktime')
    expect(res.headers.get('content-length')).toBe('2048')
    expect(res.headers.get('cache-control')).toBe('public, max-age=86400, stale-while-revalidate=604800')
    expect(get).toHaveBeenCalledWith({ fileId: 'video-du-site', fields: 'parents, trashed, mimeType, size' })
  })

  it('transmet les requêtes partielles et ne relit pas le dossier', async () => {
    fetchMock.mockImplementation(async () =>
      new Response('oc', { status: 206, headers: { 'content-range': 'bytes 0-1/2048', 'content-length': '2' } }))

    await video('video-du-site', 'bytes=0-1')
    const res = await video('video-du-site', 'bytes=0-1')

    expect(res.status).toBe(206)
    expect(res.headers.get('content-range')).toBe('bytes 0-1/2048')
    expect(res.headers.get('content-length')).toBe('2')
    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://www.googleapis.com/drive/v3/files/video-du-site?alt=media',
      { headers: { Authorization: 'Bearer jeton', Range: 'bytes=0-1' } },
    )
    expect(get).toHaveBeenCalledTimes(3) // 2 × le fichier + 1 × son dossier
  })

  it('utilise les valeurs par défaut quand Drive ne donne ni type ni taille', async () => {
    fetchMock.mockImplementation(async () => new Response(null))

    const res = await video('video-sans-type')

    expect(res.headers.get('content-type')).toBe('video/mp4')
    expect(res.headers.has('content-length')).toBe(false)
  })

  it('répond 404 quand Drive ne trouve plus la vidéo, et le journalise', async () => {
    fetchMock.mockImplementation(async () => new Response('', { status: 404 }))

    const res = await video('video-du-site')

    expect(res.status).toBe(404)
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('vidéo "video-du-site"'))
  })

  it.each([429, 500, 503])('répond 502 sans mise en cache quand Drive répond %i', async status => {
    fetchMock.mockImplementation(async () => new Response('', { status }))

    const res = await video('video-du-site', 'bytes=0-1')

    expect(res.status).toBe(502)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining(`Drive a répondu ${status}`))
  })

  it('répond 502 et journalise une coupure réseau, sans lever d\'exception', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))

    const res = await video('video-du-site')

    expect(res.status).toBe(502)
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('fetch failed'))
  })

  it('répond 416 avec le Content-Range de Drive pour une plage hors limites', async () => {
    fetchMock.mockImplementation(async () => new Response('', { status: 416, headers: { 'content-range': 'bytes */2048' } }))

    const res = await video('video-du-site', 'bytes=9999-')

    expect(res.status).toBe(416)
    expect(res.headers.get('content-range')).toBe('bytes */2048')
    expect(res.headers.has('cache-control')).toBe(false)
  })
})
