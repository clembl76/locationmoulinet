// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { drive_v3 } from 'googleapis'
import { PHOTOS_ROOT, VIDEOS_ROOT, driveError, fakeFilesGet } from '../test/fakeDrive'

const get = vi.fn()
const drive = { files: { get } } as unknown as drive_v3.Drive

let driveAccess: typeof import('@/lib/driveAccess')

const authorize = (fileId: string, rootEnvName: 'GDRIVE_PHOTOS_FOLDER_ID' | 'GDRIVE_VIDEOS_FOLDER_ID' = 'GDRIVE_PHOTOS_FOLDER_ID') =>
  driveAccess.authorizeDriveFile({ drive, fileId, rootEnvName, fields: 'mimeType' })

const statusOf = async (access: ReturnType<typeof authorize>) => {
  const result = await access
  return result.ok ? 'ok' : result.response.status
}

const lookupsOf = (fileId: string) => get.mock.calls.filter(([params]) => params.fileId === fileId).length

beforeEach(async () => {
  // Le cache des dossiers vit dans le module : on le recharge pour isoler les tests.
  vi.resetModules()
  driveAccess = await import('@/lib/driveAccess')
  get.mockReset().mockImplementation(fakeFilesGet)
  vi.stubEnv('GDRIVE_PHOTOS_FOLDER_ID', PHOTOS_ROOT)
  vi.stubEnv('GDRIVE_VIDEOS_FOLDER_ID', VIDEOS_ROOT)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('authorizeDriveFile — arborescence autorisée', () => {
  it('autorise un fichier d\'un sous-dossier d\'appartement et renvoie ses métadonnées', async () => {
    const result = await authorize('photo-du-site')

    expect(result.ok && result.file.mimeType).toBe('image/jpeg')
    expect(get).toHaveBeenCalledWith({ fileId: 'photo-du-site', fields: 'parents, trashed, mimeType' })
    expect(console.warn).not.toHaveBeenCalled()
  })

  it.each([
    ['un bail', 'bail-signe'],
    ['une pièce de candidat', 'piece-identite'],
    ['un fichier posé directement à la racine', 'photo-a-la-racine'],
    ['un fichier plus profond que le sous-dossier d\'appartement', 'photo-trop-profonde'],
    ['un fichier à la corbeille', 'photo-corbeille'],
    ['un fichier d\'un sous-dossier à la corbeille', 'photo-dossier-jete'],
    ['un fichier partagé sans dossier parent', 'partage-sans-parent'],
    ['le dossier racine lui-même', PHOTOS_ROOT],
    ['un sous-dossier d\'appartement', 'photos-lot-01'],
    ['une vidéo demandée comme photo', 'video-du-site'],
  ])('refuse %s en 404 et le journalise', async (_label, fileId) => {
    expect(await statusOf(authorize(fileId))).toBe(404)
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining(`"${fileId}"`))
  })

  it('sépare les racines photos et vidéos', async () => {
    expect(await statusOf(authorize('video-du-site', 'GDRIVE_VIDEOS_FOLDER_ID'))).toBe('ok')
    expect(await statusOf(authorize('photo-du-site', 'GDRIVE_VIDEOS_FOLDER_ID'))).toBe(404)
  })

  it('refuse tout si la variable du dossier racine est absente, sans interroger Drive', async () => {
    vi.stubEnv('GDRIVE_PHOTOS_FOLDER_ID', '')

    expect(await statusOf(authorize('photo-du-site'))).toBe(404)
    expect(get).not.toHaveBeenCalled()
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('GDRIVE_PHOTOS_FOLDER_ID non définie'))
  })
})

describe('authorizeDriveFile — erreurs Drive', () => {
  it.each(['fichier-inconnu', 'parent-invisible'])('répond 404 quand Drive ne trouve pas (%s) et journalise', async fileId => {
    expect(await statusOf(authorize(fileId))).toBe(404)
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('statut 404'))
  })

  it.each([
    ['status', driveError(500, 'Backend Error'), 'statut 500'],
    ['response.status', Object.assign(new Error('Rate limit'), { response: { status: 403 } }), 'statut 403'],
    ['code', Object.assign(new Error('Unavailable'), { code: '503' }), 'statut 503'],
    ['sans statut', new Error('invalid_grant'), 'statut inconnu'],
    ['non-Error', 'coupure réseau', 'coupure réseau'],
  ])('répond 502 sans rien servir (%s)', async (_label, error, logged) => {
    get.mockRejectedValue(error)

    expect(await statusOf(authorize('photo-du-site'))).toBe(502)
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining(logged))
  })

  it('ne met pas en cache l\'échec de lecture d\'un dossier', async () => {
    get.mockImplementation(async (params: { fileId: string }) => {
      if (params.fileId === 'photos-lot-01' && lookupsOf('photos-lot-01') === 1) throw driveError(500, 'Backend Error')
      return fakeFilesGet(params)
    })

    expect(await statusOf(authorize('photo-du-site'))).toBe(502)
    expect(await statusOf(authorize('photo-du-site'))).toBe('ok')
    expect(lookupsOf('photos-lot-01')).toBe(2)
  })
})

describe('authorizeDriveFile — cache des dossiers', () => {
  it('ne lit le sous-dossier qu\'une fois pour plusieurs fichiers', async () => {
    await authorize('photo-du-site')
    await authorize('photo-du-site-2')
    await authorize('photo-du-site')

    expect(lookupsOf('photos-lot-01')).toBe(1)
    expect(get).toHaveBeenCalledTimes(4)
  })

  it('partage la lecture du dossier entre des demandes simultanées', async () => {
    const results = await Promise.all([statusOf(authorize('photo-du-site')), statusOf(authorize('photo-du-site-2'))])

    expect(results).toEqual(['ok', 'ok'])
    expect(lookupsOf('photos-lot-01')).toBe(1)
  })

  it('met aussi en cache les dossiers refusés', async () => {
    await authorize('piece-identite')
    await authorize('piece-identite')

    expect(lookupsOf('dossier-un-candidat')).toBe(1)
  })

  it('relit le dossier une fois la durée de cache écoulée', async () => {
    vi.useFakeTimers()
    await authorize('photo-du-site')

    vi.advanceTimersByTime(driveAccess.FOLDER_CACHE_TTL_MS - 1)
    await authorize('photo-du-site')
    expect(lookupsOf('photos-lot-01')).toBe(1)

    vi.advanceTimersByTime(1)
    await authorize('photo-du-site')
    expect(lookupsOf('photos-lot-01')).toBe(2)
  })
})
