import { getPhotosForApartment } from '@/lib/drivePhotos'
import type { NextRequest } from 'next/server'
import { isApartmentNumber } from '@/lib/inputValidation'

export async function GET(
  _req: NextRequest,
  ctx: RouteContext<'/api/photos/[number]'>
) {
  const { number } = await ctx.params
  // Le numéro sert à construire une expression régulière (matchesApartment) : validé avant tout appel à Drive.
  if (!isApartmentNumber(number)) {
    console.warn(`[drive] liste des photos refusée : numéro d'appartement invalide ${JSON.stringify(String(number).slice(0, 80))}`)
    return Response.json({ photos: [] }, { status: 404 })
  }
  const photos = await getPhotosForApartment(number)
  return Response.json({ photos })
}
