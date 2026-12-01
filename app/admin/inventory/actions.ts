'use server'

import { denyUnlessAdmin, requireAdmin } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { runSqlAdmin } from '@/lib/adminData'
import { sql, sqlUuid } from '@/lib/sqlSafe'
import { revalidatePath } from 'next/cache'

export type ItemRow = {
  id: string
  category: string
  default_room: string
  name: string
  reference_url: string | null
  unit_price: number | null
  labor_cost: number | null
}

export type InventoryRow = {
  id: string
  item_id: string
  room: string
  quantity: number
  condition: string | null
  notes: string | null
  notes_exit: string | null
  item_name: string
  item_category: string
  item_reference_url: string | null
  item_unit_price: number | null
  item_labor_cost: number | null
}

export async function getAllItemsAction(): Promise<ItemRow[]> {
  await requireAdmin('getAllItemsAction')
  return runSqlAdmin<ItemRow>(sql`
    SELECT id, category, default_room::text, name, reference_url, unit_price, labor_cost
    FROM items
    ORDER BY name
  `)
}

export async function getInventoryForApartmentAction(apartmentId: string): Promise<InventoryRow[]> {
  await requireAdmin('getInventoryForApartmentAction')
  return runSqlAdmin<InventoryRow>(sql`
    SELECT
      inv.id,
      inv.item_id,
      inv.room::text,
      inv.quantity,
      inv.condition::text,
      inv.notes,
      inv.notes_exit,
      i.name   AS item_name,
      i.category AS item_category,
      i.reference_url AS item_reference_url,
      i.unit_price AS item_unit_price,
      i.labor_cost AS item_labor_cost
    FROM inventory inv
    JOIN items i ON i.id = inv.item_id
    WHERE inv.apartment_id = ${sqlUuid(apartmentId)}
    ORDER BY inv.room::text, i.name
  `)
}

export async function addInventoryItemAction(
  apartmentId: string,
  itemId: string,
  room: string,
  quantity: number,
  condition: string | null,
  notes: string | null,
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('addInventoryItemAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { error } = await admin.from('inventory').insert({
      apartment_id: apartmentId,
      item_id: itemId,
      room,
      quantity,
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

export async function updateInventoryItemAction(
  inventoryId: string,
  quantity: number,
  room: string,
  condition: string | null,
  notes: string | null,
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('updateInventoryItemAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { error } = await admin.from('inventory').update({
      quantity,
      room,
      condition: condition || null,
      notes: notes || null,
    }).eq('id', inventoryId)
    if (error) throw new Error(error.message)
    revalidatePath('/admin/inventory')
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export async function createCatalogItemAction(item: {
  name: string
  category: string
  default_room: string
  reference_url?: string
  unit_price?: number | null
  labor_cost?: number | null
}): Promise<{ ok: true; item: ItemRow } | { ok: false; error: string }> {
  const denied = await denyUnlessAdmin('createCatalogItemAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { data, error } = await admin
      .from('items')
      .insert({
        name: item.name.trim(),
        category: item.category,
        default_room: item.default_room,
        reference_url: item.reference_url?.trim() || null,
        unit_price: item.unit_price ?? null,
        labor_cost: item.labor_cost ?? null,
      })
      .select('id, category, default_room, name, reference_url, unit_price, labor_cost')
      .single()
    if (error) throw new Error(error.message)
    return { ok: true, item: data as ItemRow }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export async function updateInventoryNotesExitAction(
  inventoryId: string,
  notes_exit: string | null,
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('updateInventoryNotesExitAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { error } = await admin.from('inventory').update({ notes_exit: notes_exit || null }).eq('id', inventoryId)
    if (error) throw new Error(error.message)
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}

export async function deleteInventoryItemAction(
  inventoryId: string,
): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('deleteInventoryItemAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const { error } = await admin.from('inventory').delete().eq('id', inventoryId)
    if (error) throw new Error(error.message)
    revalidatePath('/admin/inventory')
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}
