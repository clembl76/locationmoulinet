import { runSqlAdmin } from './adminData'
import { createAdminClient } from './supabaseAdmin'
import { sql, sqlUuidList } from './sqlSafe'

// Un loyer est « quittance à générer » ssi amount_received > 0 AND quittance_issued_at IS NULL.
// Le montant de la quittance est toujours le montant reçu (total des rent_payments rattachés).

export type PendingQuittanceRent = {
  rent_id: string
  lease_id: string
  year: number
  month: number
  amount_received: number
  apartment_number: string
  tenant_name: string
}

/**
 * Loyers dont la quittance reste à générer, tous mois confondus.
 * `rentIds` restreint la liste (ex. aux loyers confirmés par l'utilisateur) ;
 * un loyer déjà quittancé n'est jamais renvoyé (idempotence).
 */
export async function getPendingQuittanceRents(rentIds?: string[]): Promise<PendingQuittanceRent[]> {
  if (rentIds && rentIds.length === 0) return []
  const idFilter = rentIds ? sql`AND r.id IN (${sqlUuidList(rentIds)})` : sql``
  const rows = await runSqlAdmin<PendingQuittanceRent>(sql`
    SELECT rent_id, lease_id, year, month, amount_received, apartment_number, tenant_name
    FROM (
      SELECT DISTINCT ON (r.id)
        r.id              AS rent_id,
        r.lease_id,
        r.year,
        r.month,
        r.amount_received,
        a.number          AS apartment_number,
        (t.first_name || ' ' || UPPER(t.last_name)) AS tenant_name
      FROM rents r
      JOIN leases l          ON l.id = r.lease_id
      JOIN apartments a      ON a.id = l.apartment_id
      JOIN lease_tenants lt  ON lt.lease_id = l.id
      JOIN tenants t         ON t.id = lt.tenant_id
      WHERE r.amount_received > 0
        AND r.quittance_issued_at IS NULL
        ${idFilter}
      ORDER BY r.id, t.last_name
    ) sub
    ORDER BY year, month,
      NULLIF(regexp_replace(apartment_number, '\\D', '', 'g'), '')::integer NULLS LAST,
      apartment_number
  `)
  return rows.map(r => ({ ...r, amount_received: Number(r.amount_received) }))
}

/**
 * Marque la quittance d'un loyer comme générée (quittance_issued_at = maintenant,
 * y compris en cas de régénération). Lève une erreur en cas d'échec.
 */
export async function markQuittanceIssued(rentId: string): Promise<void> {
  const { error } = await createAdminClient()
    .from('rents')
    .update({ quittance_issued_at: new Date().toISOString() })
    .eq('id', rentId)
  if (error) throw new Error(error.message)
}
