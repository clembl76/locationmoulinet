'use server'

import { denyUnlessAdmin, requireAdmin } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { runSqlAdmin } from '@/lib/adminData'
import { sql, sqlUuid } from '@/lib/sqlSafe'
import { revalidatePath } from 'next/cache'

export type SurfaceRow = {
  id: string
  surface: string
  room: string | null
  material: string | null
  condition: string | null
  notes: string | null
  notes_exit: string | null
}

export async function getAllDistinctSurfaceNamesAction(): Promise<string[]> {
  await requireAdmin('getAllDistinctSurfaceNamesAction')
  const rows = await runSqlAdmin<{ name: string }>(sql`
    SELECT DISTINCT surface::text AS name FROM surfaces ORDER BY 1
  `)
  return rows.map(r => r.name)
}

export async function getSurfacesForApartmentAction(apartmentId: string): Promise<SurfaceRow[]> {
  await requireAdmin('getSurfacesForApartmentAction')
  return runSqlAdmin<SurfaceRow>(sql`
    SELECT id, surface::text, room::text, material::text, condition::text, notes, notes_exit
    FROM surfaces
    WHERE apartment_id = ${sqlUuid(apartmentId)}
    ORDER BY COALESCE(room::text, ''), surface::text
  `)
}

export async function updateSurfaceNotesExitAction(
  surfaceId: string,
  notes_exit: string | null,
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('updateSurfaceNotesExitAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { error } = await admin.from('surfaces').update({ notes_exit: notes_exit || null }).eq('id', surfaceId)
    if (error) throw new Error(error.message)
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export async function addSurfaceAction(
  apartmentId: string,
  surface: string,
  room: string | null,
  material: string | null,
  condition: string | null,
  notes: string | null,
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('addSurfaceAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { error } = await admin.from('surfaces').insert({
      apartment_id: apartmentId,
      surface,
      room: room || null,
      material: material || null,
      condition: condition || null,
      notes: notes || null,
    })
    if (error) throw new Error(error.message)
    revalidatePath('/admin/inventory')
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export async function updateSurfaceAction(
  surfaceId: string,
  room: string | null,
  material: string | null,
  condition: string | null,
  notes: string | null,
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('updateSurfaceAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { error } = await admin.from('surfaces').update({
      room: room || null,
      material: material || null,
      condition: condition || null,
      notes: notes || null,
    }).eq('id', surfaceId)
    if (error) throw new Error(error.message)
    revalidatePath('/admin/inventory')
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export async function deleteSurfaceAction(surfaceId: string): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('deleteSurfaceAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { error } = await admin.from('surfaces').delete().eq('id', surfaceId)
    if (error) throw new Error(error.message)
    revalidatePath('/admin/inventory')
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}
