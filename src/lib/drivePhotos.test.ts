// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { PHOTOS_ROOT, VIDEOS_ROOT, fakeFilesGet } from '../test/fakeDrive'

const { get, list, getAccessToken } = vi.hoisted(() => ({ get: vi.fn(), list: vi.fn(), getAccessToken: vi.fn() }))

vi.mock('googleapis', () => ({
  google: {
    auth: { OAuth2: class { setCredentials() {} getAccessToken = getAccessToken } },
    drive: () => ({ files: { get, list } }),
  },
}))

let drivePhotos: typeof import('@/lib/drivePhotos')
const fetchMock = vi.fn()

beforeEach(async () => {
  vi.resetModules()
  drivePhotos = await import('@/lib/drivePhotos')
  get.mockReset().mockImplementation(fakeFilesGet)
  list.mockReset()
  getAccessToken.mockReset().mockResolvedValue({ token: 'jeton' })
  fetchMock.mockReset().mockImplementation(async () => new Response('octets', { headers: { 'content-type': 'image/webp' } }))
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

const mediaUrl = (id: string) => `https://www.googleapis.com/drive/v3/files/${id}?alt=media`
const withJeton = { headers: { Authorization: 'Bearer jeton' } }

describe('streamFileWithAuth', () => {
  it('sert l\'image complète avec un cache long', async () => {
    const res = await drivePhotos.streamFileWithAuth('photo-du-site', false)

    expect(res.status).toBe(200)
    expect(await res.text()).toBe('octets')
    expect(res.headers.get('content-type')).toBe('image/webp')
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(fetchMock).toHaveBeenCalledWith(mediaUrl('photo-du-site'), withJeton)
  })

  it('sert la vignette sans lire deux fois les métadonnées du fichier', async () => {
    const res = await drivePhotos.streamFileWithAuth('photo-du-site', true)

    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('public, max-age=86400, stale-while-revalidate=2592000')
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('https://thumb.example/photo-du-site', withJeton)
    expect(get).toHaveBeenCalledTimes(2) // le fichier (avec thumbnailLink) + son dossier
  })

  it.each([false, true])('répond 404 sans rien télécharger hors du dossier photos (vignette : %s)', async isThumb => {
    const res = await drivePhotos.streamFileWithAuth('piece-identite', isThumb)

    expect(res.status).toBe(404)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(getAccessToken).not.toHaveBeenCalled()
  })

  it('sert l\'image complète quand il n\'y a pas de vignette', async () => {
    const res = await drivePhotos.streamFileWithAuth('photo-du-site-2', true)

    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(mediaUrl('photo-du-site-2'), withJeton)
  })

  it('se rabat sur l\'image complète si Drive refuse la vignette, et le journalise', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 403 }))

    const res = await drivePhotos.streamFileWithAuth('photo-du-site', true)

    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenLastCalledWith(mediaUrl('photo-du-site'), withJeton)
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('statut 403'))
  })

  it('se rabat sur l\'image complète si la vignette est injoignable, et le journalise', async () => {
    fetchMock.mockRejectedValueOnce(new Error('ECONNRESET'))

    const res = await drivePhotos.streamFileWithAuth('photo-du-site', true)

    expect(res.status).toBe(200)
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('ECONNRESET'))
  })

  it('utilise des en-têtes par défaut quand Drive ne donne pas de type', async () => {
    const sansType = () => {
      const res = new Response('octets')
      res.headers.delete('content-type')
      return res
    }
    fetchMock.mockImplementation(async () => sansType())

    for (const isThumb of [true, false]) {
      const res = await drivePhotos.streamFileWithAuth('photo-du-site', isThumb)
      expect(res.headers.get('content-type')).toBe('image/jpeg')
    }
  })

  it('répond 404 et journalise quand le téléchargement échoue', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 500 }))

    const res = await drivePhotos.streamFileWithAuth('photo-du-site', false)

    expect(res.status).toBe(404)
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('"photo-du-site"'))
  })
})

describe('listes de médias du site vitrine', () => {
  const subfolders = { data: { files: [{ id: 'photos-lot-01', name: 'Lot-01' }] } }

  it('liste les photos du sous-dossier de l\'appartement', async () => {
    list.mockResolvedValueOnce(subfolders).mockResolvedValueOnce({ data: { files: [{ id: 'photo-du-site', name: 'a.jpg' }] } })

    expect(await drivePhotos.getPhotosForApartment('1')).toEqual([
      { id: 'photo-du-site', name: 'a.jpg', src: '/api/photos/img/photo-du-site', thumb: '/api/photos/img/photo-du-site?size=thumb' },
    ])
  })

  it('liste les vidéos, avec video/mp4 par défaut', async () => {
    list.mockResolvedValueOnce({ data: { files: [{ id: 'videos-lot-01', name: '1' }] } })
      .mockResolvedValueOnce({ data: { files: [{ id: 'video-du-site', name: 'a.mov' }] } })

    expect(await drivePhotos.getVideosForApartment('1')).toEqual([
      { id: 'video-du-site', name: 'a.mov', src: '/api/videos/stream/video-du-site', mimeType: 'video/mp4' },
    ])
  })

  it('renvoie une liste vide sans sous-dossier correspondant', async () => {
    list.mockResolvedValue(subfolders)

    expect(await drivePhotos.getPhotosForApartment('2')).toEqual([])
    expect(await drivePhotos.getVideosForApartment('2')).toEqual([])
  })

  it('renvoie une liste vide de vidéos sans dossier vidéos configuré', async () => {
    vi.stubEnv('GDRIVE_VIDEOS_FOLDER_ID', '')

    expect(await drivePhotos.getVideosForApartment('1')).toEqual([])
    expect(list).not.toHaveBeenCalled()
  })

  it('journalise l\'échec de la liste des sous-dossiers', async () => {
    list.mockRejectedValue(new Error('Backend Error'))

    expect(await drivePhotos.getPhotosForApartment('1')).toEqual([])
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('Backend Error'))
  })
})
