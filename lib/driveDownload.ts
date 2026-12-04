// Téléchargement d'un fichier Drive pour les proxys photos et vidéos, une fois l'accès contrôlé
// (voir lib/driveAccess.ts). Distingue un fichier introuvable (404), une plage hors limites (416)
// et une panne de Drive ou du réseau (502) : seule la panne ne doit pas passer pour un fichier absent.
import { errorMessage } from './driveAccess'

export type DriveDownload =
  | { ok: true; upstream: Response }
  | { ok: false; response: Response }

type DriveDownloadRequest = {
  url: string
  getToken: () => Promise<string | null | undefined>
  // Désigne le fichier dans les journaux, ex. `photo "abc"`.
  label: string
  range?: string | null
}

// Jamais l'objet erreur entier ni le jeton dans les journaux : seulement un message et un statut.
export async function downloadFromDrive({ url, getToken, label, range }: DriveDownloadRequest): Promise<DriveDownload> {
  const unavailable = (): DriveDownload => ({
    ok: false,
    response: new Response('Drive unavailable', { status: 502, headers: { 'Cache-Control': 'no-store' } }),
  })

  let upstream: Response
  try {
    const token = await getToken()
    upstream = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, ...(range ? { Range: range } : {}) },
    })
  } catch (error) {
    console.error(`[drive] téléchargement de ${label} impossible : ${errorMessage(error)}`)
    return unavailable()
  }

  if (upstream.ok) return { ok: true, upstream }

  if (upstream.status === 404) {
    console.error(`[drive] téléchargement de ${label} impossible : fichier introuvable (statut 404)`)
    return { ok: false, response: new Response('Not found', { status: 404 }) }
  }

  if (upstream.status === 416) {
    console.warn(`[drive] téléchargement de ${label} : plage ${JSON.stringify(range)} hors limites (statut 416)`)
    const contentRange = upstream.headers.get('content-range')
    return {
      ok: false,
      response: new Response('Range not satisfiable', {
        status: 416,
        headers: contentRange ? { 'Content-Range': contentRange } : {},
      }),
    }
  }

  // 429, 5xx, ou tout autre refus de Drive après un contrôle d'accès réussi.
  console.error(`[drive] téléchargement de ${label} impossible : Drive a répondu ${upstream.status}`)
  return unavailable()
}
