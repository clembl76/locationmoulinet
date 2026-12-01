import { streamFileWithAuth } from '@/lib/drivePhotos'
import type { NextRequest } from 'next/server'
import { isDriveFileId } from '@/lib/inputValidation'

export async function GET(
  req: NextRequest,
  ctx: RouteContext<'/api/photos/img/[fileId]'>
) {
  const { fileId } = await ctx.params
  if (!isDriveFileId(fileId)) return new Response('Not found', { status: 404 })
  const isThumb = req.nextUrl.searchParams.get('size') === 'thumb'
  return streamFileWithAuth(fileId, isThumb)
}
