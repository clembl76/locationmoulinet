import { authorizeDriveFile } from '@/lib/driveAccess'
import { downloadFromDrive } from '@/lib/driveDownload'
import { google } from 'googleapis'
import type { NextRequest } from 'next/server'
import { isDriveFileId } from '@/lib/inputValidation'

export async function GET(
  req: NextRequest,
  ctx: RouteContext<'/api/videos/stream/[fileId]'>
) {
  const { fileId } = await ctx.params
  if (!isDriveFileId(fileId)) return new Response('Not found', { status: 404 })

  const auth = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET
  )
  auth.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN })

  const drive = google.drive({ version: 'v3', auth })
  const access = await authorizeDriveFile({
    drive, fileId, rootEnvName: 'GDRIVE_VIDEOS_FOLDER_ID', fields: 'mimeType, size',
  })
  if (!access.ok) return access.response

  const mimeType = access.file.mimeType ?? 'video/mp4'
  const fileSize = access.file.size ? parseInt(access.file.size) : undefined

  const rangeHeader = req.headers.get('range')

  const download = await downloadFromDrive({
    url: `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    getToken: async () => (await auth.getAccessToken()).token,
    label: `vidéo ${JSON.stringify(fileId)}`,
    range: rangeHeader,
  })
  if (!download.ok) return download.response
  const upstream = download.upstream

  const responseHeaders: Record<string, string> = {
    'Content-Type': mimeType,
    'Accept-Ranges': 'bytes',
    // public : autorise le CDN Vercel à mettre en cache (vs private qui l'interdisait)
    // max-age=86400 : les vidéos ne changent quasiment jamais
    'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
  }

  const contentRange = upstream.headers.get('content-range')
  const contentLength = upstream.headers.get('content-length')
  if (contentRange) responseHeaders['Content-Range'] = contentRange
  if (contentLength) responseHeaders['Content-Length'] = contentLength
  else if (fileSize) responseHeaders['Content-Length'] = String(fileSize)

  return new Response(upstream.body, {
    status: rangeHeader ? 206 : 200,
    headers: responseHeaders,
  })
}
