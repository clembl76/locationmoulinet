// Contrôle d'accès des proxys Drive publics (photos et vidéos du site vitrine).
//
// Ces proxys lisent Drive avec le compte OAuth du propriétaire, qui voit aussi les baux et les
// pièces des candidats : connaître l'identifiant d'un fichier ne doit pas suffire à l'obtenir.
// Seule l'arborescence parcourue par getPhotosForApartment / getVideosForApartment est servie :
// dossier racine / sous-dossier d'appartement / fichier.
import type { drive_v3 } from 'googleapis'

const FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder'

// Durée pendant laquelle un dossier déplacé (hors de la racine ou vers elle) garde son ancien verdict.
export const FOLDER_CACHE_TTL_MS = 10 * 60 * 1000

// Verdict « ce dossier est un sous-dossier direct de la racine », propre à chaque instance serveur.
// La promesse est mise en cache pour que les vignettes demandées en même temps partagent un appel.
const folderCache = new Map<string, { expiresAt: number; allowed: Promise<boolean> }>()

function isDirectSubfolder(drive: drive_v3.Drive, folderId: string, rootFolderId: string): Promise<boolean> {
  const key = `${rootFolderId}/${folderId}`
  const cached = folderCache.get(key)
  if (cached && cached.expiresAt > Date.now()) return cached.allowed

  const allowed = drive.files.get({ fileId: folderId, fields: 'mimeType, parents, trashed' }).then(
    ({ data }) =>
      data.mimeType === FOLDER_MIME_TYPE && !data.trashed && (data.parents ?? []).includes(rootFolderId),
    (error: unknown) => {
      // Une erreur n'est pas un verdict : elle remonte à l'appelant (qui la journalise).
      folderCache.delete(key)
      throw error
    },
  )
  folderCache.set(key, { expiresAt: Date.now() + FOLDER_CACHE_TTL_MS, allowed })
  return allowed
}

function errorStatus(error: unknown): number | undefined {
  const e = error as { status?: unknown; response?: { status?: unknown }; code?: unknown } | null
  const status = Number(e?.status ?? e?.response?.status ?? e?.code)
  return Number.isInteger(status) ? status : undefined
}

// Jamais l'objet erreur entier dans les journaux : il peut contenir la requête et ses jetons.
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export type DriveAccess =
  | { ok: true; file: drive_v3.Schema$File }
  | { ok: false; response: Response }

type DriveAccessRequest = {
  drive: drive_v3.Drive
  fileId: string
  rootEnvName: 'GDRIVE_PHOTOS_FOLDER_ID' | 'GDRIVE_VIDEOS_FOLDER_ID'
  // Métadonnées dont la route a besoin : lues par le même appel que le contrôle.
  fields: string
}

export async function authorizeDriveFile({ drive, fileId, rootEnvName, fields }: DriveAccessRequest): Promise<DriveAccess> {
  const context = `fichier ${JSON.stringify(fileId)} (${rootEnvName})`
  const notFound = (): DriveAccess => ({ ok: false, response: new Response('Not found', { status: 404 }) })

  const rootFolderId = process.env[rootEnvName]
  if (!rootFolderId) {
    console.error(`[drive] ${context} refusé : variable ${rootEnvName} non définie`)
    return notFound()
  }

  try {
    const { data } = await drive.files.get({ fileId, fields: `parents, trashed, ${fields}` })

    if (!data.trashed) {
      for (const parentId of data.parents ?? []) {
        if (await isDirectSubfolder(drive, parentId, rootFolderId)) return { ok: true, file: data }
      }
    }

    console.warn(`[drive] ${context} refusé : ${data.trashed ? 'dans la corbeille' : 'hors du dossier autorisé'}`)
    return notFound()
  } catch (error) {
    const status = errorStatus(error)
    console.error(`[drive] ${context} : erreur Drive pendant le contrôle (statut ${status ?? 'inconnu'}) : ${errorMessage(error)}`)
    if (status === 404) return notFound()
    // Panne, quota ou jeton expiré : rien n'est servi, mais ce n'est pas un fichier introuvable.
    return { ok: false, response: new Response('Drive unavailable', { status: 502 }) }
  }
}
