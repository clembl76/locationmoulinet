import { getPhotosForApartment } from '@/lib/drivePhotos'
import type { NextRequest } from 'next/server'
import { isApartmentNumber } from '@/lib/inputValidation'
import { errorMessage } from '@/lib/driveAccess'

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
  try {
    return Response.json({ photos: await getPhotosForApartment(number) })
  } catch (error) {
    // Une panne de Drive n'est pas un appartement sans média : 502, jamais mis en cache.
    console.error(`[drive] liste des photos de l'appartement ${number} impossible : ${errorMessage(error)}`)
    return Response.json({ photos: [] }, { status: 502, headers: { 'Cache-Control': 'no-store' } })
  }
}
