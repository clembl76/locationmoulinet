import { getVideosForApartment } from '@/lib/drivePhotos'
import type { NextRequest } from 'next/server'
import { isApartmentNumber } from '@/lib/inputValidation'

export async function GET(
  _req: NextRequest,
  ctx: RouteContext<'/api/videos/[number]'>
) {
  const { number } = await ctx.params
  // Le numéro sert à construire une expression régulière (matchesApartment) : validé avant tout appel à Drive.
  if (!isApartmentNumber(number)) {
    console.warn(`[drive] liste des vidéos refusée : numéro d'appartement invalide ${JSON.stringify(String(number).slice(0, 80))}`)
    return Response.json({ videos: [] }, { status: 404 })
  }
  const videos = await getVideosForApartment(number)
  return Response.json({ videos })
}
