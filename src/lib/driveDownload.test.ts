// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { downloadFromDrive } from '@/lib/driveDownload'

const URL_MEDIA = 'https://www.googleapis.com/drive/v3/files/fichier-du-site?alt=media'
const getToken = vi.fn()
const fetchMock = vi.fn()

const download = (range?: string | null) =>
  downloadFromDrive({ url: URL_MEDIA, getToken, label: 'photo "fichier-du-site"', range })

const loggedText = () =>
  [...vi.mocked(console.warn).mock.calls, ...vi.mocked(console.error).mock.calls].map(c => c.join(' ')).join('\n')

beforeEach(() => {
  getToken.mockReset().mockResolvedValue('jeton-secret')
  fetchMock.mockReset().mockImplementation(async () => new Response('octets'))
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('downloadFromDrive — succès', () => {
  it('renvoie la réponse de Drive, avec le jeton et sans Range par défaut', async () => {
    const result = await download()

    expect(result.ok && await result.upstream.text()).toBe('octets')
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(URL_MEDIA, { headers: { Authorization: 'Bearer jeton-secret' } })
    expect(console.error).not.toHaveBeenCalled()
  })

  it('transmet la plage demandée et accepte un 206', async () => {
    fetchMock.mockImplementation(async () => new Response('oc', { status: 206 }))

    const result = await download('bytes=0-1')

    expect(result.ok && result.upstream.status).toBe(206)
    expect(fetchMock).toHaveBeenCalledWith(URL_MEDIA, { headers: { Authorization: 'Bearer jeton-secret', Range: 'bytes=0-1' } })
  })
})

describe('downloadFromDrive — introuvable et plage hors limites', () => {
  it('répond 404 pour un 404 de Drive, et le journalise', async () => {
    fetchMock.mockImplementation(async () => new Response('', { status: 404 }))

    const result = await download()

    expect(!result.ok && result.response.status).toBe(404)
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('photo "fichier-du-site" impossible : fichier introuvable'))
  })

  it('répond 416 avec le Content-Range de Drive', async () => {
    fetchMock.mockImplementation(async () => new Response('', { status: 416, headers: { 'content-range': 'bytes */2048' } }))

    const result = await download('bytes=9999-')

    expect(!result.ok && result.response.status).toBe(416)
    expect(!result.ok && result.response.headers.get('content-range')).toBe('bytes */2048')
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('statut 416'))
    expect(console.error).not.toHaveBeenCalled()
  })

  it('répond 416 sans Content-Range quand Drive n\'en donne pas', async () => {
    fetchMock.mockImplementation(async () => new Response('', { status: 416 }))

    const result = await download('bytes=9999-')

    expect(!result.ok && result.response.status).toBe(416)
    expect(!result.ok && result.response.headers.has('content-range')).toBe(false)
  })
})

describe('downloadFromDrive — pannes', () => {
  it.each([400, 401, 403, 429, 500, 503])('répond 502 sans mise en cache pour un statut Drive %i', async status => {
    fetchMock.mockImplementation(async () => new Response('', { status }))

    const result = await download()

    expect(!result.ok && result.response.status).toBe(502)
    expect(!result.ok && result.response.headers.get('cache-control')).toBe('no-store')
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining(`Drive a répondu ${status}`))
  })

  it.each([
    ['une coupure réseau', () => fetchMock.mockRejectedValue(new TypeError('fetch failed')), 'fetch failed'],
    ['un jeton impossible à obtenir', () => getToken.mockRejectedValue(new Error('invalid_grant')), 'invalid_grant'],
    ['une exception qui n\'est pas une Error', () => fetchMock.mockRejectedValue('coupure'), 'coupure'],
  ])('répond 502 pour %s, et le journalise', async (_label, arrange, logged) => {
    arrange()

    const result = await download()

    expect(!result.ok && result.response.status).toBe(502)
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining(logged))
  })

  it('n\'écrit jamais le jeton ni l\'objet erreur dans les journaux', async () => {
    fetchMock.mockRejectedValueOnce(Object.assign(new Error('fetch failed'), { config: { headers: { Authorization: 'Bearer jeton-secret' } } }))
    await download()
    fetchMock.mockImplementationOnce(async () => new Response('', { status: 500 }))
    await download()

    expect(loggedText()).not.toContain('jeton-secret')
    expect(vi.mocked(console.error).mock.calls.every(call => call.length === 1 && typeof call[0] === 'string')).toBe(true)
  })
})
