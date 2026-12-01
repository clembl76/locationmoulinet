import { denyApiUnlessAdmin } from '@/lib/auth'
import { isUuid } from '@/lib/sqlSafe'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { learnMapping } from '@/lib/linxoCategorization'

// Seules colonnes modifiables, celles du tableau Linxo (components/admin/LinxoTable.tsx)
const EDITABLE_TEXT_FIELDS = ['supplier', 'type', 'description', 'apartment_num', 'tenant_name']

function isValidPatch(body: unknown): boolean {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return false
  const entries = Object.entries(body)
  return entries.length > 0 && entries.every(([key, value]) =>
    key === 'validated'
      ? typeof value === 'boolean'
      : EDITABLE_TEXT_FIELDS.includes(key) && (value === null || typeof value === 'string'))
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await denyApiUnlessAdmin('PATCH /api/admin/linxo-transactions/[id]')
  if (denied) return denied
  const { id } = await params
  if (!isUuid(id)) return Response.json({ error: 'Identifiant invalide' }, { status: 400 })
  try {
    const body = await request.json()
    if (!isValidPatch(body)) return Response.json({ error: 'Champs invalides' }, { status: 400 })
    const admin = createAdminClient()

    // If we're validating (validated = true), learn from this transaction
    if (body.validated === true) {
      // Fetch current state to get libelle + supplier + type
      const { data: current } = await admin
        .from('transactions_linxo')
        .select('libelle, supplier, type')
        .eq('id', id)
        .single()

      const supplier = body.supplier ?? current?.supplier
      const type = body.type ?? current?.type
      const libelle = current?.libelle

      if (libelle && supplier && type) {
        await learnMapping(libelle, supplier, type)
      }
    }

    const { error } = await admin
      .from('transactions_linxo')
      .update(body)
      .eq('id', id)

    if (error) return Response.json({ error: error.message }, { status: 500 })
    return Response.json({ ok: true })
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 500 })
  }
}
