'use server'

import { denyUnlessAdmin, requireAdmin } from '@/lib/auth'
import { runSqlAdmin } from '@/lib/adminData'
import { sql, sqlUuid } from '@/lib/sqlSafe'
import { createAdminClient } from '@/lib/supabaseAdmin'
import type { EdlKey } from '@/lib/adminData'

export async function getKeyTypesAction(): Promise<string[]> {
  await requireAdmin('getKeyTypesAction')
  const rows = await runSqlAdmin<{ label: string }>(
    sql`SELECT label FROM key_type ORDER BY id`,
  )
  return rows.map(r => r.label)
}

export async function getApartmentKeysAction(apartmentId: string): Promise<EdlKey[]> {
  await requireAdmin('getApartmentKeysAction')
  return runSqlAdmin<EdlKey>(sql`
    SELECT id, key_type, quantity, quantity_exit, order_index
    FROM apartment_keys
    WHERE apartment_id = ${sqlUuid(apartmentId)}
    ORDER BY order_index
  `)
}

export async function addApartmentKeyAction(
  apartmentId: string,
  keyType: string,
  quantity: number,
): Promise<{ ok: true; key: EdlKey } | { ok: false; error: string }> {
  const denied = await denyUnlessAdmin('addApartmentKeyAction')
  if (denied) return denied
  try {
    const admin = createAdminClient()
    const maxIdx = await runSqlAdmin<{ max: number | null }>(
      sql`SELECT MAX(order_index) AS max FROM apartment_keys WHERE apartment_id = ${sqlUuid(apartmentId)}`,
    )
    const nextIdx = (maxIdx[0]?.max ?? -1) + 1
    const { data, error } = await admin
      .from('apartment_keys')
      .insert({ apartment_id: apartmentId, key_type: keyType, quantity, order_index: nextIdx })
      .select('id, key_type, quantity, quantity_exit, order_index')
      .single()
    if (error) return { ok: false, error: error.message }
    return { ok: true, key: data as EdlKey }
  } catch (e) {
    return { ok: false, error: String(e) }
  }
}

export async function updateApartmentKeyQuantityAction(keyId: string, quantity: number): Promise<void> {
  await requireAdmin('updateApartmentKeyQuantityAction')
  const admin = createAdminClient()
  await admin.from('apartment_keys').update({ quantity }).eq('id', keyId)
}

export async function deleteApartmentKeyAction(keyId: string): Promise<void> {
  await requireAdmin('deleteApartmentKeyAction')
  const admin = createAdminClient()
  await admin.from('apartment_keys').delete().eq('id', keyId)
}
