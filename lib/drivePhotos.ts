import { google } from 'googleapis'
import { authorizeDriveFile, errorMessage } from './driveAccess'

export type DrivePhoto = {
  id: string
  name: string
  src: string
  thumb: string
}

function matchesApartment(folderName: string, number: string): boolean {
  if (folderName === number) return true
  const padded = number.padStart(2, '0')
  if (folderName === `Lot-${padded}`) return true
  if (new RegExp(`Lot-${padded}(/|$)`, 'i').test(folderName)) return true
  if (new RegExp(`Lot-${padded}(?!\\d)`, 'i').test(folderName)) return true
  return false
}

function makeAuth() {
  const auth = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET
  )
  auth.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN })
  return auth
}

export type DriveVideo = {
  id: string
  name: string
  src: string      // /api/videos/stream/{id}
  mimeType: string
}

async function getFolderForApartment(
  folderId: string,
  number: string,
  drive: ReturnType<typeof google.drive>
): Promise<string | null> {
  const res = await drive.files.list({
    q: `'${folderId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    fields: 'files(id, name)',
    pageSize: 100,
  }).catch((error: unknown) => {
    console.error(`[drive] liste des sous-dossiers impossible (dossier ${folderId}, appartement ${number}) : ${errorMessage(error)}`)
    return null
  })
  return res?.data.files?.find(f => matchesApartment(f.name ?? '', number))?.id ?? null
}

export async function getPhotosForApartment(number: string): Promise<DrivePhoto[]> {
  const folderId = process.env.GDRIVE_PHOTOS_FOLDER_ID
  const auth = makeAuth()
  const drive = google.drive({ version: 'v3', auth })

  const subfolderId = await getFolderForApartment(folderId!, number, drive)
  if (!subfolderId) return []

  const filesRes = await drive.files.list({
    q: `'${subfolderId}' in parents and mimeType contains 'image/' and trashed = false`,
    fields: 'files(id, name)',
    orderBy: 'name',
  })

  return (filesRes.data.files ?? []).map(f => ({
    id: f.id!,
    name: f.name!,
    src: `/api/photos/img/${f.id}`,
    thumb: `/api/photos/img/${f.id}?size=thumb`,
  }))
}

export async function getVideosForApartment(number: string): Promise<DriveVideo[]> {
  const folderId = process.env.GDRIVE_VIDEOS_FOLDER_ID
  if (!folderId) return []

  const auth = makeAuth()
  const drive = google.drive({ version: 'v3', auth })

  const subfolderId = await getFolderForApartment(folderId, number, drive)
  if (!subfolderId) return []

  const filesRes = await drive.files.list({
    q: `'${subfolderId}' in parents and mimeType contains 'video/' and trashed = false`,
    fields: 'files(id, name, mimeType)',
    orderBy: 'name',
  })

  return (filesRes.data.files ?? []).map(f => ({
    id: f.id!,
    name: f.name!,
    src: `/api/videos/stream/${f.id}`,
    mimeType: f.mimeType ?? 'video/mp4',
  }))
}

export async function streamFileWithAuth(fileId: string, isThumb: boolean): Promise<Response> {
  const auth = makeAuth()
  const drive = google.drive({ version: 'v3', auth })

  const access = await authorizeDriveFile({
    drive, fileId, rootEnvName: 'GDRIVE_PHOTOS_FOLDER_ID', fields: 'thumbnailLink',
  })
  if (!access.ok) return access.response

  const token = await auth.getAccessToken()

  if (isThumb) {
    const { thumbnailLink } = access.file

    // thumbnailLink can be null for some files — fall back to full image
    if (thumbnailLink) {
      try {
        const res = await fetch(thumbnailLink, {
          headers: { Authorization: `Bearer ${token.token}` },
        })
        if (res.ok) {
          const contentType = res.headers.get('content-type') ?? 'image/jpeg'
          return new Response(res.body, {
            headers: { 'Content-Type': contentType, 'Cache-Control': 'public, max-age=86400, stale-while-revalidate=2592000' },
          })
        }
        console.warn(`[drive] vignette ${JSON.stringify(fileId)} refusée par Drive (statut ${res.status}), image complète servie`)
      } catch (error) {
        console.warn(`[drive] vignette ${JSON.stringify(fileId)} inaccessible, image complète servie : ${errorMessage(error)}`)
      }
    }
    // Fall through to full image
  }

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    { headers: { Authorization: `Bearer ${token.token}` } }
  )
  if (!res.ok) {
    console.error(`[drive] téléchargement de la photo ${JSON.stringify(fileId)} impossible (statut ${res.status})`)
    return new Response('Not found', { status: 404 })
  }
  const contentType = res.headers.get('content-type') ?? 'image/jpeg'
  return new Response(res.body, {
    headers: { 'Content-Type': contentType, 'Cache-Control': 'public, max-age=31536000, immutable' },
  })
}
