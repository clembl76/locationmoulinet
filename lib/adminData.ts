import { createAdminClient } from './supabaseAdmin'
import { sql, sqlDate, sqlInt, sqlText, sqlUuid, sqlUuidList, isUuid, type Sql } from './sqlSafe'

// run_sql exécute le texte reçu : seule la clé service role doit pouvoir l'appeler (cf. migration
// 20261130_secure_run_sql.sql). Les requêtes se construisent avec le gabarit `sql` (lib/sqlSafe.ts).
async function runSql<T = Record<string, unknown>>(query: Sql): Promise<T[]> {
  const { data, error } = await createAdminClient().rpc('run_sql', { query })
  if (error) throw new Error(error.message)
  return (data as T[]) ?? []
}

// Exported for use in other server-only modules (e.g. quittance.ts)
export async function runSqlAdmin<T = Record<string, unknown>>(query: Sql): Promise<T[]> {
  return runSql<T>(query)
}

// Type d'appartement à exclure des listings (locaux professionnels, pas des logements).
export const APARTMENT_TYPE_BUREAU = 'BUREAU'

// Fragment SQL réutilisé partout où les locaux de type BUREAU doivent être
// exclus des listings d'appartements. Suppose un alias `a` sur `apartments`.
export const EXCLUDE_BUREAU = sql`a.type::text != ${sqlText(APARTMENT_TYPE_BUREAU)}`

// Fragment SQL : TRUE si l'appartement (alias `a`) est désactivé temporairement depuis la
// fiche admin. Lu via to_jsonb pour rester valide avant l'exécution de la migration
// 20261110 (colonne absente → FALSE), comme RENT_NOT_WRITTEN_OFF.
export const APT_TEMPORARILY_UNAVAILABLE = sql`COALESCE((to_jsonb(a)->>'temporarily_unavailable')::boolean, FALSE)`

// ─── Types ────────────────────────────────────────────────────────────────────

export type AdminApartment = {
  id: string
  number: string
  type: string
  surface_area: number
  floor_label: string | null
  rent_including_charges: number
  building_address: string
  building_short_name: string
  tenant_last_name: string | null
  tenant_first_name: string | null
  tenant_phone: string | null
  tenant_email: string | null
  lease_id: string | null
  move_in_date: string | null
  move_out_date: string | null
  has_rent_this_month: boolean
  paid_this_month: boolean
}

export type AdminTransaction = {
  id: string
  date: string
  amount: number
  direction: 'CREDIT' | 'DEBIT'
  type: string | null
  payment_method: string | null
  description: string | null
  reference: string | null
}

// ─── Dashboard stats ──────────────────────────────────────────────────────────

export type DashboardStats = {
  total: number
  occupied: number
  available: number
  soon: number
  departures: Array<{
    number: string
    tenant_name: string
    move_out_date: string
    days_until: number
  }>
  paymentPie: {
    countPaid: number
    countUnpaid: number
    amountPaid: number
    amountUnpaid: number
  }
  caCurrentMonth: number
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth() + 1
  const in30days = new Date(now.getTime() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10)
  const today = now.toISOString().slice(0, 10)

  // Main apartment rows — paid_this_month basé uniquement sur rents.amount_received
  const rows = await runSql<{
    number: string
    has_active_lease: boolean
    move_out_date: string | null
    tenant_last_name: string | null
    tenant_first_name: string | null
    paid_this_month: boolean
    amount_expected: number | null
    amount_received: number | null
  }>(sql`
    SELECT * FROM (
      SELECT DISTINCT ON (a.id)
        a.number,
        (l.id IS NOT NULL) AS has_active_lease,
        l.move_out_inspection_date AS move_out_date,
        t.last_name AS tenant_last_name,
        t.first_name AS tenant_first_name,
        r.amount_expected,
        r.amount_received,
        (r.amount_received IS NOT NULL) AS paid_this_month
      FROM apartments a
      LEFT JOIN leases l ON l.apartment_id = a.id
        AND (l.move_out_inspection_date IS NULL OR l.move_out_inspection_date >= CURRENT_DATE)
      LEFT JOIN lease_tenants lt ON lt.lease_id = l.id
      LEFT JOIN tenants t ON t.id = lt.tenant_id
      LEFT JOIN rents r ON r.lease_id = l.id AND r.year = ${sqlInt(year)} AND r.month = ${sqlInt(month)}
      WHERE (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
        AND ${EXCLUDE_BUREAU}
      ORDER BY a.id
    ) sub
    ORDER BY number::integer
  `)

  const total = rows.length
  const occupied = rows.filter(r => r.has_active_lease && !r.move_out_date).length
  const soon = rows.filter(r => r.has_active_lease && r.move_out_date).length
  const available = rows.filter(r => !r.has_active_lease).length

  const departures = rows
    .filter(r => r.move_out_date && r.move_out_date >= today && r.move_out_date <= in30days)
    .map(r => ({
      number: r.number,
      tenant_name: [r.tenant_first_name, r.tenant_last_name].filter(Boolean).join(' '),
      move_out_date: r.move_out_date!,
      days_until: Math.ceil((new Date(r.move_out_date! + 'T12:00:00').getTime() - now.getTime()) / (24 * 3600 * 1000)),
    }))

  // Pie chart: locataires actifs sans départ prévu ayant un loyer généré ce mois
  const withRent = rows.filter(r => r.has_active_lease && !r.move_out_date && r.amount_expected != null)
  const paymentPie = {
    countPaid: withRent.filter(r => r.paid_this_month).length,
    countUnpaid: withRent.filter(r => !r.paid_this_month).length,
    amountPaid: withRent.filter(r => r.paid_this_month).reduce((s, r) => s + (r.amount_received ?? 0), 0),
    amountUnpaid: withRent.filter(r => !r.paid_this_month).reduce((s, r) => s + (r.amount_expected ?? 0), 0),
  }

  const caCurrentMonth = rows
    .filter(r => r.amount_received != null)
    .reduce((s, r) => s + Number(r.amount_received ?? 0), 0)

  return {
    total,
    occupied,
    available,
    soon,
    departures,
    paymentPie,
    caCurrentMonth,
  }
}

// ─── Apartment list ───────────────────────────────────────────────────────────

export async function getAdminApartments(): Promise<AdminApartment[]> {
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth() + 1

  return runSql<AdminApartment>(sql`
    SELECT * FROM (
      SELECT DISTINCT ON (a.id)
        a.id,
        a.number,
        a.type,
        a.surface_area,
        a.floor_label,
        a.rent_including_charges,
        b.address AS building_address,
        b.short_name AS building_short_name,
        t.last_name AS tenant_last_name,
        t.first_name AS tenant_first_name,
        t.phone AS tenant_phone,
        t.email AS tenant_email,
        l.id AS lease_id,
        l.move_in_inspection_date AS move_in_date,
        l.move_out_inspection_date AS move_out_date,
        EXISTS (
          SELECT 1 FROM rents r
          WHERE r.lease_id = l.id AND r.year = ${sqlInt(year)} AND r.month = ${sqlInt(month)}
        ) AS has_rent_this_month,
        EXISTS (
          SELECT 1 FROM rents r
          WHERE r.lease_id = l.id AND r.year = ${sqlInt(year)} AND r.month = ${sqlInt(month)}
            AND r.amount_received IS NOT NULL
        ) AS paid_this_month
      FROM apartments a
      JOIN buildings b ON b.id = a.building_id
      LEFT JOIN leases l ON l.apartment_id = a.id
        AND l.signing_date <= CURRENT_DATE
        AND (l.move_out_inspection_date IS NULL OR l.move_out_inspection_date >= CURRENT_DATE)
      LEFT JOIN lease_tenants lt ON lt.lease_id = l.id
      LEFT JOIN tenants t ON t.id = lt.tenant_id
      WHERE (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
        AND ${EXCLUDE_BUREAU}
      ORDER BY a.id, l.signing_date DESC
    ) sub
    ORDER BY number::integer
  `)
}

// ─── Apartment detail ─────────────────────────────────────────────────────────

export type AdminApartmentDetail = AdminApartment & {
  mezzanine: boolean | null
  orientation: string | null
  description: string | null
  rent_excluding_charges: number | null
  charges: number | null
  signing_date: string | null
  end_date: string | null
  tenant_id: string | null
  tenant_title: string | null
  lease_insurance_attestation: boolean
  lease_id_for_deposit: string | null
  lease_deposit: number | null
  lease_deposit_paid: boolean
  lease_docusign_lease_url: string | null
  lease_docusign_edl_url: string | null
  lease_status: string | null
  lease_edl_signed: boolean
  lease_deposit_returned: boolean
  lease_edl_sent: boolean
  lease_listing_published: boolean
  lease_move_in_date_confirmed: boolean
  temporarily_unavailable: boolean
}

export async function getAdminApartmentDetail(number: string, leaseId?: string): Promise<AdminApartmentDetail | null> {
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth() + 1

  // Bail spécifique demandé (ex. fiche d'un bail futur) sinon bail réellement en cours aujourd'hui
  const leaseFilter = isUuid(leaseId)
    ? sql`l.id = ${sqlUuid(leaseId)}`
    : sql`l.signing_date <= CURRENT_DATE
       AND (l.move_out_inspection_date IS NULL OR l.move_out_inspection_date >= CURRENT_DATE)`

  const rows = await runSql<AdminApartmentDetail>(sql`
    SELECT DISTINCT ON (a.id)
      a.id,
      a.number,
      a.type,
      a.surface_area,
      a.floor_label,
      a.mezzanine,
      a.orientation,
      a.description,
      a.rent_including_charges,
      a.rent_excluding_charges,
      a.charges,
      b.address AS building_address,
      b.short_name AS building_short_name,
      t.id AS tenant_id,
      t.title AS tenant_title,
      t.last_name AS tenant_last_name,
      t.first_name AS tenant_first_name,
      t.phone AS tenant_phone,
      t.email AS tenant_email,
      COALESCE(l.insurance_attestation, FALSE) AS lease_insurance_attestation,
      l.id AS lease_id,
      l.id AS lease_id_for_deposit,
      l.deposit AS lease_deposit,
      COALESCE(l.deposit_paid, FALSE) AS lease_deposit_paid,
      l.docusign_lease_url AS lease_docusign_lease_url,
      l.docusign_edl_url AS lease_docusign_edl_url,
      l.signing_date,
      l.end_date,
      l.move_in_inspection_date AS move_in_date,
      l.move_out_inspection_date AS move_out_date,
      EXISTS (
        SELECT 1 FROM rents r
        WHERE r.lease_id = l.id AND r.year = ${sqlInt(year)} AND r.month = ${sqlInt(month)}
          AND r.amount_received IS NOT NULL
      ) AS paid_this_month
    FROM apartments a
    JOIN buildings b ON b.id = a.building_id
    LEFT JOIN leases l ON l.apartment_id = a.id
      AND ${leaseFilter}
    LEFT JOIN lease_tenants lt ON lt.lease_id = l.id
    LEFT JOIN tenants t ON t.id = lt.tenant_id
    WHERE a.number = ${sqlText(number)}
    ORDER BY a.id, l.signing_date DESC
    LIMIT 1
  `)

  const base = rows[0] ?? null
  if (!base) return null

  // Champs de clôture — colonnes ajoutées par migration 20260619 ; fallback si absent
  // Champs edl_sent_at/listing_published_at — ajoutés par migration 20260724 ; même fallback
  type ClosingFields = {
    lease_status: string
    lease_edl_signed: boolean
    lease_deposit_returned: boolean
    lease_edl_sent: boolean
    lease_listing_published: boolean
    lease_move_in_date_confirmed: boolean
  }
  const closingFields = base.lease_id
    ? await runSql<ClosingFields>(sql`
        SELECT
          COALESCE(status, 'active') AS lease_status,
          COALESCE(edl_signed, FALSE) AS lease_edl_signed,
          COALESCE(deposit_returned, FALSE) AS lease_deposit_returned,
          (edl_sent_at IS NOT NULL) AS lease_edl_sent,
          (listing_published_at IS NOT NULL) AS lease_listing_published,
          (move_in_date_confirmed_at IS NOT NULL) AS lease_move_in_date_confirmed
        FROM leases WHERE id = ${sqlUuid(base.lease_id)} LIMIT 1
      `).catch(() => [] as ClosingFields[])
    : []

  // apartments.temporarily_unavailable — ajoutée par migration 20261110 (lue via to_jsonb : FALSE si absente)
  const unavailableRows = await runSql<{ temporarily_unavailable: boolean }>(sql`
    SELECT ${APT_TEMPORARILY_UNAVAILABLE} AS temporarily_unavailable
    FROM apartments a WHERE a.id = ${sqlUuid(base.id)} LIMIT 1
  `).catch(e => {
    console.warn(`[getAdminApartmentDetail] lecture temporarily_unavailable impossible (apt ${base.number})`, e)
    return [] as { temporarily_unavailable: boolean }[]
  })

  return {
    ...base,
    lease_status: closingFields[0]?.lease_status ?? 'active',
    lease_edl_signed: closingFields[0]?.lease_edl_signed ?? false,
    lease_deposit_returned: closingFields[0]?.lease_deposit_returned ?? false,
    lease_edl_sent: closingFields[0]?.lease_edl_sent ?? false,
    lease_listing_published: closingFields[0]?.lease_listing_published ?? false,
    lease_move_in_date_confirmed: closingFields[0]?.lease_move_in_date_confirmed ?? false,
    temporarily_unavailable: unavailableRows[0]?.temporarily_unavailable === true,
  }
}

// ─── Baux en cours de clôture ─────────────────────────────────────────────────

export type ClosingLease = {
  lease_id: string
  apartment_number: string
  building_short_name: string
  move_out_date: string
  tenant_first_name: string | null
  tenant_last_name: string | null
  rent_including_charges: number | null
  edl_signed: boolean
  deposit_returned: boolean
}

export async function getClosingLeases(): Promise<ClosingLease[]> {
  return runSql<ClosingLease>(sql`
    SELECT
      l.id AS lease_id,
      a.number AS apartment_number,
      b.short_name AS building_short_name,
      l.move_out_inspection_date::text AS move_out_date,
      t.first_name AS tenant_first_name,
      t.last_name AS tenant_last_name,
      l.rent_including_charges,
      COALESCE(l.edl_signed, FALSE) AS edl_signed,
      COALESCE(l.deposit_returned, FALSE) AS deposit_returned
    FROM leases l
    JOIN apartments a ON a.id = l.apartment_id
    JOIN buildings b ON b.id = a.building_id
    LEFT JOIN lease_tenants lt ON lt.lease_id = l.id
    LEFT JOIN tenants t ON t.id = lt.tenant_id
    WHERE l.move_out_inspection_date < CURRENT_DATE
      AND (l.status IS NULL OR l.status != 'archived')
    ORDER BY l.move_out_inspection_date DESC
  `).catch(() => [])
}

// ─── Baux archivés ────────────────────────────────────────────────────────────

export type ArchivedLease = {
  lease_id: string
  apartment_number: string
  tenant_first_name: string | null
  tenant_last_name: string | null
  move_out_date: string | null
}

export async function getArchivedLeases(): Promise<ArchivedLease[]> {
  return runSql<ArchivedLease>(sql`
    SELECT
      l.id AS lease_id,
      a.number AS apartment_number,
      t.first_name AS tenant_first_name,
      t.last_name AS tenant_last_name,
      l.move_out_inspection_date::text AS move_out_date
    FROM leases l
    JOIN apartments a ON a.id = l.apartment_id
    LEFT JOIN lease_tenants lt ON lt.lease_id = l.id
    LEFT JOIN tenants t ON t.id = lt.tenant_id
    WHERE l.status = 'archived'
    ORDER BY l.move_out_inspection_date DESC
  `).catch(() => [])
}

// ─── Baux futurs (déjà signés, pas encore commencés) ──────────────────────────

export type FutureLease = {
  lease_id: string
  apartment_number: string
  building_short_name: string
  signing_date: string
  tenant_first_name: string | null
  tenant_last_name: string | null
  rent_including_charges: number | null
}

export async function getFutureLeases(): Promise<FutureLease[]> {
  return runSql<FutureLease>(sql`
    SELECT
      l.id AS lease_id,
      a.number AS apartment_number,
      b.short_name AS building_short_name,
      l.signing_date,
      t.first_name AS tenant_first_name,
      t.last_name AS tenant_last_name,
      l.rent_including_charges
    FROM leases l
    JOIN apartments a ON a.id = l.apartment_id
    JOIN buildings b ON b.id = a.building_id
    LEFT JOIN lease_tenants lt ON lt.lease_id = l.id
    LEFT JOIN tenants t ON t.id = lt.tenant_id
    WHERE l.signing_date > CURRENT_DATE
    ORDER BY l.signing_date ASC
  `)
}

export async function getApartmentTransactions(
  number: string,
  tenantLastName: string | null,
  limitCount = 24
): Promise<AdminTransaction[]> {
  // Si pas de locataire courant, aucune transaction à afficher
  if (!tenantLastName) return []

  return runSql<AdminTransaction>(sql`
    SELECT tx.id, tx.date, tx.amount, tx.direction, tx.type, tx.payment_method, tx.description, tx.reference
    FROM transactions tx
    WHERE tx.apartment_num = ${sqlText(number)}
      AND tx.supplier ILIKE ${sqlText(`%${tenantLastName}%`)}
      AND tx.type::text ILIKE ANY(ARRAY['%loyer%', '%caution%'])
    ORDER BY tx.date DESC
    LIMIT ${sqlInt(limitCount)}
  `)
}

// ─── Transactions Linxo pour un appartement ───────────────────────────────────

export type ApartmentLinxoTransaction = {
  id: string
  date: string
  montant: number | null
  description: string | null
}

export async function getLinxoTransactionsForApartment(
  aptNumber: string,
  leaseId?: string | null,
  fromDate?: string | null,
  toDate?: string | null
): Promise<ApartmentLinxoTransaction[]> {
  if (leaseId) {
    return runSql<ApartmentLinxoTransaction>(sql`
      SELECT id, date, montant, description
      FROM transactions_linxo
      WHERE lease_id = ${sqlUuid(leaseId)}
      ORDER BY date DESC
      LIMIT 50
    `)
  }
  return runSql<ApartmentLinxoTransaction>(sql`
    SELECT id, date, montant, description
    FROM transactions_linxo
    WHERE apartment_num = ${sqlText(aptNumber)}
      ${fromDate ? sql`AND date >= ${sqlText(fromDate)}` : sql``}
      ${toDate ? sql`AND date <= ${sqlText(toDate)}` : sql``}
    ORDER BY date DESC
    LIMIT 50
  `)
}

// ─── Rents (loyers attendus) ──────────────────────────────────────────────────

export type RentRecord = {
  id: string
  lease_id: string
  year: number
  month: number
  amount_expected: number
  is_prorata: boolean
  prorata_days: number | null
  days_in_month: number
  amount_received: number | null
  received_at: string | null
  notes: string | null
  /** Date à laquelle le loyer impayé a été déclaré irrécouvrable (null = non). */
  written_off_at: string | null
}

// Loyers jamais encaissés d'un bail, antérieurs au mois donné (irrécouvrables inclus),
// du plus récent au plus ancien — pour les suivre depuis la fiche appartement.
export async function getUnpaidRentsForLease(
  leaseId: string,
  beforeYear: number,
  beforeMonth: number
): Promise<RentRecord[]> {
  return runSql<RentRecord>(sql`
    SELECT id, lease_id, year, month, amount_expected, is_prorata, prorata_days, days_in_month,
           amount_received, received_at::text AS received_at, notes, written_off_at::text AS written_off_at
    FROM rents
    WHERE lease_id = ${sqlUuid(leaseId)}
      AND amount_received IS NULL
      AND (year * 12 + month) < (${sqlInt(beforeYear)} * 12 + ${sqlInt(beforeMonth)})
    ORDER BY year DESC, month DESC
  `)
}

export async function getRentForMonth(
  leaseId: string,
  year: number,
  month: number
): Promise<RentRecord | null> {
  const rows = await runSql<RentRecord>(sql`
    SELECT id, lease_id, year, month, amount_expected, is_prorata, prorata_days, days_in_month,
           amount_received, received_at, notes, written_off_at::text AS written_off_at
    FROM rents
    WHERE lease_id = ${sqlUuid(leaseId)} AND year = ${sqlInt(year)} AND month = ${sqlInt(month)}
    LIMIT 1
  `)
  return rows[0] ?? null
}

export type ApartmentWithLease = {
  lease_id: string
  apartment_id: string
  apartment_number: string
  tenant_name: string
  tenant_last_name: string
}

export async function getApartmentsWithActiveLease(): Promise<ApartmentWithLease[]> {
  return runSql<ApartmentWithLease>(sql`
    SELECT lease_id, apartment_id, apartment_number, tenant_name, tenant_last_name
    FROM (
      SELECT DISTINCT ON (a.id)
        l.id   AS lease_id,
        a.id   AS apartment_id,
        a.number AS apartment_number,
        a.number::integer AS sort_num,
        (t.first_name || ' ' || UPPER(t.last_name)) AS tenant_name,
        UPPER(t.last_name) AS tenant_last_name
      FROM leases l
      JOIN apartments a ON a.id = l.apartment_id
      JOIN lease_tenants lt ON lt.lease_id = l.id
      JOIN tenants t ON t.id = lt.tenant_id
      WHERE (l.move_out_inspection_date IS NULL OR l.move_out_inspection_date >= CURRENT_DATE)
        AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
        AND ${EXCLUDE_BUREAU}
      ORDER BY a.id, t.last_name
    ) sub
    ORDER BY sort_num
  `)
}

export type ApartmentForInventory = {
  lease_id: string | null
  apartment_id: string
  apartment_number: string
  tenant_name: string | null
}

export async function getAllApartmentsForInventory(): Promise<ApartmentForInventory[]> {
  return runSql<ApartmentForInventory>(sql`
    SELECT lease_id, apartment_id, apartment_number, tenant_name
    FROM (
      SELECT DISTINCT ON (a.id)
        l.id   AS lease_id,
        a.id   AS apartment_id,
        a.number AS apartment_number,
        a.number::integer AS sort_num,
        CASE
          WHEN l.id IS NOT NULL THEN (t.first_name || ' ' || UPPER(t.last_name))
          ELSE NULL
        END AS tenant_name
      FROM apartments a
      LEFT JOIN leases l ON l.apartment_id = a.id
        AND (l.move_out_inspection_date IS NULL OR l.move_out_inspection_date >= CURRENT_DATE)
      LEFT JOIN lease_tenants lt ON lt.lease_id = l.id
      LEFT JOIN tenants t ON t.id = lt.tenant_id
      WHERE (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
        AND ${EXCLUDE_BUREAU}
      ORDER BY a.id, COALESCE(t.last_name, '')
    ) sub
    ORDER BY sort_num
  `)
}

export async function getRentsForLeaseYear(
  leaseId: string,
  year: number
): Promise<RentRecord[]> {
  return runSql<RentRecord>(sql`
    SELECT id, lease_id, year, month, amount_expected, is_prorata, prorata_days,
           days_in_month, amount_received, received_at, notes, written_off_at::text AS written_off_at
    FROM rents
    WHERE lease_id = ${sqlUuid(leaseId)} AND year = ${sqlInt(year)}
    ORDER BY month
  `)
}

export async function generateMonthlyRents(
  year: number,
  month: number
): Promise<{ inserted: number; skipped: number; total: number }> {
  // Bornes du mois
  const firstDay = new Date(Date.UTC(year, month - 1, 1))
  const lastDay = new Date(Date.UTC(year, month, 0))
  const daysInMonth = lastDay.getUTCDate()
  const firstDayStr = firstDay.toISOString().slice(0, 10)
  const lastDayStr = lastDay.toISOString().slice(0, 10)

  // Tous les baux actifs ce mois (signing_date pour l'arrivée, move_out pour le départ)
  const leases = await runSql<{
    lease_id: string
    rent_including_charges: number
    signing_date: string | null
    move_out_date: string | null
  }>(sql`
    SELECT
      l.id AS lease_id,
      l.rent_including_charges,
      l.signing_date::text AS signing_date,
      l.move_out_inspection_date::text AS move_out_date
    FROM leases l
    JOIN apartments a ON a.id = l.apartment_id
    WHERE ${EXCLUDE_BUREAU}
      AND l.signing_date <= ${sqlDate(lastDayStr)}::date
      AND (l.move_out_inspection_date IS NULL OR l.move_out_inspection_date >= ${sqlDate(firstDayStr)}::date)
  `)

  const records = leases.map(l => {
    // Utiliser UTC pour éviter les décalages de fuseau
    const signing = l.signing_date ? new Date(l.signing_date + 'T00:00:00Z') : null
    const moveOut = l.move_out_date ? new Date(l.move_out_date + 'T00:00:00Z') : null

    const signingThisMonth = signing
      && signing.getUTCFullYear() === year
      && signing.getUTCMonth() + 1 === month

    const moveOutThisMonth = moveOut
      && moveOut.getUTCFullYear() === year
      && moveOut.getUTCMonth() + 1 === month

    let prorataFrom = 1         // jour de début (inclusif)
    let prorataTo = daysInMonth // jour de fin (inclusif)
    let isProrata = false

    if (signingThisMonth && signing) { prorataFrom = signing.getUTCDate(); isProrata = true }
    if (moveOutThisMonth && moveOut) { prorataTo = moveOut.getUTCDate(); isProrata = true }

    const prorataDays = prorataTo - prorataFrom + 1
    const amount = isProrata
      ? Math.round((prorataDays / daysInMonth) * l.rent_including_charges * 100) / 100
      : l.rent_including_charges

    return {
      lease_id: l.lease_id,
      year,
      month,
      amount_expected: amount,
      is_prorata: isProrata,
      prorata_days: isProrata ? prorataDays : null,
      days_in_month: daysInMonth,
    }
  })

  if (records.length === 0) return { inserted: 0, skipped: 0, total: 0 }

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('rents')
    .upsert(records, { onConflict: 'lease_id,year,month', ignoreDuplicates: true })
    .select('id')

  if (error) throw new Error(error.message)

  const inserted = (data ?? []).length
  return { inserted, skipped: records.length - inserted, total: records.length }
}

// ─── Garant ───────────────────────────────────────────────────────────────────

export type AdminGuarantor = {
  id: string
  title: string | null
  first_name: string | null
  last_name: string | null
  email: string | null
  phone: string | null
}

export async function getGuarantorForLease(leaseId: string): Promise<AdminGuarantor | null> {
  // guarantors.tenant_id → tenants, pas de lease_id direct → passer par lease_tenants
  const rows = await runSql<AdminGuarantor>(sql`
    SELECT g.id, g.title, g.first_name, g.last_name, g.email, g.phone
    FROM guarantors g
    JOIN lease_tenants lt ON lt.tenant_id = g.tenant_id
    WHERE lt.lease_id = ${sqlUuid(leaseId)}
    LIMIT 1
  `)
  return rows[0] ?? null
}

// ─── EDL (État des lieux) ─────────────────────────────────────────────────────
// Types partagés avec le système actif "EDL figé" (ApartmentInstallationPanel,
// ApartmentKeysPanel, EdlFigeView, lib/edlFigePdf.ts).

export type EdlInstallation = {
  hot_water: string | null
  heating: string | null
  charges_type: string | null
  meter_readings: string | null
  deposit_notes: string | null
  tenant_notes_exit: string | null
}

export type EdlKey = {
  id: string
  key_type: string
  quantity: number
  quantity_exit: number | null
  order_index: number
}

// ─── Visitors ─────────────────────────────────────────────────────────────────

export type AvailableApartment = {
  id: string
  number: string
  type: string
  surface_area: number
  floor_label: string | null
  rent_including_charges: number
  building_address: string
  building_short_name: string
  status: 'available' | 'coming_soon'
  available_from: string | null
}

export async function getAvailableApartments(): Promise<AvailableApartment[]> {
  return runSql<AvailableApartment>(sql`
    SELECT * FROM (
      SELECT
        a.id, a.number, a.type, a.surface_area, a.floor_label,
        a.rent_including_charges,
        b.address AS building_address,
        b.short_name AS building_short_name,
        'available' AS status,
        NULL::text AS available_from
      FROM apartments a
      JOIN buildings b ON b.id = a.building_id
      WHERE (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
        AND ${EXCLUDE_BUREAU}
        AND NOT ${APT_TEMPORARILY_UNAVAILABLE}
        AND NOT EXISTS (
          SELECT 1 FROM leases l
          WHERE l.apartment_id = a.id
            AND (l.move_out_inspection_date IS NULL OR l.move_out_inspection_date >= CURRENT_DATE)
        )

      UNION ALL

      SELECT
        a.id, a.number, a.type, a.surface_area, a.floor_label,
        a.rent_including_charges,
        b.address AS building_address,
        b.short_name AS building_short_name,
        'coming_soon' AS status,
        l.move_out_inspection_date::text AS available_from
      FROM apartments a
      JOIN buildings b ON b.id = a.building_id
      JOIN leases l ON l.apartment_id = a.id
        AND l.move_out_inspection_date >= CURRENT_DATE
        AND l.move_out_inspection_date <= CURRENT_DATE + INTERVAL '3 months'
      WHERE (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
        AND ${EXCLUDE_BUREAU}
        AND NOT ${APT_TEMPORARILY_UNAVAILABLE}
    ) sub
    ORDER BY sub.status ASC, sub.number::integer
  `)
}

// Numéros des appartements, parmi `apartmentIds`, désactivés temporairement depuis la
// fiche admin (apartments.temporarily_unavailable). Utilisé par les server actions de
// visite et de candidature pour refuser côté serveur, pas seulement dans l'UI.
export async function getTemporarilyUnavailableApartmentNumbers(apartmentIds: string[]): Promise<string[]> {
  const ids = apartmentIds.filter(isUuid)
  if (ids.length === 0) return []
  const rows = await runSql<{ number: string }>(sql`
    SELECT a.number
    FROM apartments a
    WHERE a.id IN (${sqlUuidList(ids)})
      AND ${APT_TEMPORARILY_UNAVAILABLE}
    ORDER BY a.number::integer
  `)
  return rows.map(r => r.number)
}

export function temporarilyUnavailableMessage(numbers: string[]): string {
  return numbers.length > 1
    ? `Les appartements ${numbers.join(', ')} sont temporairement indisponibles : ils ne peuvent pas recevoir de visite ni de candidature pour le moment.`
    : `L'appartement ${numbers[0]} est temporairement indisponible : il ne peut pas recevoir de visite ni de candidature pour le moment.`
}

// ─── Candidats ────────────────────────────────────────────────────────────────

export type CandidateApartment = AvailableApartment & {
  move_out_date: string | null  // alias pour filtrage côté client
}

// Retourne les appartements disponibles pour une candidature (vacant ou bientôt libre)
export async function getApartmentsForCandidature(): Promise<CandidateApartment[]> {
  const apts = await getAvailableApartments()
  return apts.map(a => ({ ...a, move_out_date: a.available_from }))
}

export type AdminVisitor = {
  id: string
  last_name: string
  first_name: string
  email: string
  phone: string | null
  visit_date: string
  visit_time: string
  desired_duration_months: number | null
  comments: string | null
  status: string
  created_at: string
  apartment_numbers: string
}

export async function getAdminVisitors(): Promise<AdminVisitor[]> {
  return runSql<AdminVisitor>(sql`
    SELECT
      v.id, v.last_name, v.first_name, v.email, v.phone,
      v.visit_date::text, v.visit_time::text,
      v.desired_duration_months, v.comments,
      v.status::text AS status, v.created_at::text,
      COALESCE(
        STRING_AGG(a.number, ', ' ORDER BY a.number::integer),
        '—'
      ) AS apartment_numbers
    FROM visitors v
    LEFT JOIN visitor_apartments va ON va.visitor_id = v.id
    LEFT JOIN apartments a ON a.id = va.apartment_id
    GROUP BY v.id
    ORDER BY v.visit_date DESC, v.visit_time DESC
  `)
}

// ─── Mise en location dashboard ───────────────────────────────────────────────

export type LettingKpis = {
  pending_visits: string
  total_visits: string
  pending_applications: string
  total_applications: string
}

export type LettingApartment = {
  id: string
  number: string
  floor_label: string | null
  rent_including_charges: number
  building_short_name: string
  status: 'available' | 'coming_soon'
  available_from: string | null
  visit_count: string
  candidate_count: string
}

export type LettingCandidate = {
  id: string
  first_name: string
  last_name: string
  email: string | null
  phone: string | null
  application_id: string
  status: string
  desired_signing_date: string | null
  created_at: string
  apartment_number: string
  floor_label: string | null
  has_guarantor: boolean
}

export type LettingVisit = {
  id: string
  last_name: string
  first_name: string
  email: string
  phone: string | null
  visit_date: string
  visit_time: string
  status: string
  created_at: string
  apartment_numbers: string
}

export type CandidateDetail = {
  candidate_id: string
  title: string | null
  first_name: string
  last_name: string
  email: string | null
  phone: string | null
  birth_date: string | null
  birth_place: string | null
  address: string | null
  family_status: string | null
  created_at: string
  application_id: string
  status: string
  desired_signing_date: string | null
  apartment_id: string
  apartment_number: string
  floor_label: string | null
  rent_including_charges: number
  // Visiteur lié (peut être null si pas de lien)
  visitor_id: string | null
  visitor_visit_date: string | null
  visitor_visit_time: string | null
  visitor_total_income: number | null
  visitor_comments: string | null
  visitor_desired_duration_months: number | null
  visitor_studies_at: string | null
}

export type CandidateGuarantor = {
  id: string
  title: string | null
  first_name: string | null
  last_name: string | null
  email: string | null
  phone: string | null
  birth_date: string | null
  birth_place: string | null
  address: string | null
}

export type CandidateDocument = {
  owner: string
  file_name: string | null
  drive_url: string | null
}

export async function getLettingKpis(): Promise<LettingKpis> {
  const rows = await runSql<LettingKpis>(sql`
    SELECT
      (SELECT COUNT(*) FROM visitors WHERE status::text = 'pending')::text AS pending_visits,
      (SELECT COUNT(*) FROM visitors)::text AS total_visits,
      (SELECT COUNT(*) FROM candidate_applications WHERE status::text = 'pending')::text AS pending_applications,
      (SELECT COUNT(*) FROM candidate_applications)::text AS total_applications
  `)
  return rows[0] ?? { pending_visits: '0', total_visits: '0', pending_applications: '0', total_applications: '0' }
}

export async function getLettingApartments(): Promise<LettingApartment[]> {
  return runSql<LettingApartment>(sql`
    SELECT
      sub.id, sub.number, sub.floor_label,
      sub.rent_including_charges,
      sub.building_short_name, sub.status, sub.available_from,
      COUNT(DISTINCT va.visitor_id)::text AS visit_count,
      COUNT(DISTINCT ca.id)::text AS candidate_count
    FROM (
      SELECT
        a.id, a.number, a.floor_label, a.rent_including_charges,
        b.short_name AS building_short_name,
        'available' AS status, NULL::text AS available_from
      FROM apartments a
      JOIN buildings b ON b.id = a.building_id
      WHERE (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
        AND ${EXCLUDE_BUREAU}
        AND NOT EXISTS (
          SELECT 1 FROM leases l
          WHERE l.apartment_id = a.id
            AND (l.move_out_inspection_date IS NULL OR l.move_out_inspection_date >= CURRENT_DATE)
        )
      UNION ALL
      SELECT
        a.id, a.number, a.floor_label, a.rent_including_charges,
        b.short_name AS building_short_name,
        'coming_soon' AS status,
        l.move_out_inspection_date::text AS available_from
      FROM apartments a
      JOIN buildings b ON b.id = a.building_id
      JOIN leases l ON l.apartment_id = a.id
        AND l.move_out_inspection_date >= CURRENT_DATE
        AND l.move_out_inspection_date <= CURRENT_DATE + INTERVAL '3 months'
      WHERE (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
        AND ${EXCLUDE_BUREAU}
    ) sub
    LEFT JOIN visitor_apartments va ON va.apartment_id = sub.id
    LEFT JOIN candidate_applications ca ON ca.apartment_id = sub.id
    GROUP BY sub.id, sub.number, sub.floor_label, sub.rent_including_charges,
             sub.building_short_name, sub.status, sub.available_from
    ORDER BY sub.status ASC, sub.number::integer
  `)
}

export async function getRecentCandidates(): Promise<LettingCandidate[]> {
  return runSql<LettingCandidate>(sql`
    SELECT
      c.id, c.first_name, c.last_name, c.email, c.phone,
      ca.id AS application_id, ca.status::text AS status,
      ca.desired_signing_date::date::text,
      ca.created_at::date::text AS created_at,
      a.number AS apartment_number, a.floor_label,
      EXISTS (SELECT 1 FROM candidate_guarantors cg WHERE cg.candidate_id = c.id) AS has_guarantor
    FROM candidates c
    JOIN candidate_applications ca ON ca.candidate_id = c.id
    JOIN apartments a ON a.id = ca.apartment_id
    ORDER BY ca.created_at DESC
    LIMIT 30
  `)
}

export async function getRecentVisits(): Promise<LettingVisit[]> {
  return runSql<LettingVisit>(sql`
    SELECT
      v.id, v.last_name, v.first_name, v.email, v.phone,
      v.visit_date::text, v.visit_time::text,
      v.status::text AS status, v.created_at::text,
      COALESCE(
        STRING_AGG(a.number, ', ' ORDER BY a.number::integer),
        '—'
      ) AS apartment_numbers
    FROM visitors v
    LEFT JOIN visitor_apartments va ON va.visitor_id = v.id
    LEFT JOIN apartments a ON a.id = va.apartment_id
    GROUP BY v.id
    ORDER BY v.visit_date DESC, v.visit_time DESC
  `)
}

export async function getCandidateDetail(applicationId: string): Promise<CandidateDetail | null> {
  if (!isUuid(applicationId)) return null
  const rows = await runSql<CandidateDetail>(sql`
    SELECT
      c.id AS candidate_id,
      c.title, c.first_name, c.last_name, c.email, c.phone,
      c.birth_date::date::text, c.birth_place, c.address, c.family_status,
      ca.created_at::date::text AS created_at,
      ca.id AS application_id, ca.status::text AS status,
      ca.desired_signing_date::date::text,
      ca.apartment_id,
      a.number AS apartment_number, a.floor_label, a.rent_including_charges,
      ca.visitor_id,
      v.visit_date::date::text AS visitor_visit_date,
      v.visit_time::text AS visitor_visit_time,
      v.total_income AS visitor_total_income,
      v.comments AS visitor_comments,
      v.desired_duration_months AS visitor_desired_duration_months,
      v.studies_at AS visitor_studies_at
    FROM candidates c
    JOIN candidate_applications ca ON ca.candidate_id = c.id
    JOIN apartments a ON a.id = ca.apartment_id
    LEFT JOIN visitors v ON v.id = ca.visitor_id
    WHERE ca.id = ${sqlUuid(applicationId)}
    LIMIT 1
  `)
  return rows[0] ?? null
}

export async function getCandidateGuarantor(candidateId: string): Promise<CandidateGuarantor | null> {
  const rows = await runSql<CandidateGuarantor>(sql`
    SELECT id, title, first_name, last_name, email, phone,
           birth_date::text, birth_place, address
    FROM candidate_guarantors
    WHERE candidate_id = ${sqlUuid(candidateId)}
    LIMIT 1
  `)
  return rows[0] ?? null
}

export type CandidateApartmentOption = {
  id: string
  number: string
  building_short_name: string
}

// Liste légère pour un sélecteur d'appartement (ex. réaffecter une candidature) — tous les
// appartements valides, occupés ou non (contrairement à getLettingApartments, réservé aux
// disponibles pour le site vitrine). Nommée distinctement de ApartmentOption/getApartmentOptions
// (existants plus bas, utilisés par /visiter avec un shape différent : { number } seul).
export async function getCandidateApartmentOptions(): Promise<CandidateApartmentOption[]> {
  return runSql<CandidateApartmentOption>(sql`
    SELECT a.id, a.number, b.short_name AS building_short_name
    FROM apartments a
    JOIN buildings b ON b.id = a.building_id
    WHERE (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
      AND ${EXCLUDE_BUREAU}
    ORDER BY a.number::integer
  `)
}

export async function getCandidateDocuments(applicationId: string): Promise<CandidateDocument[]> {
  if (!isUuid(applicationId)) return []
  return runSql<CandidateDocument>(sql`
    SELECT owner, file_name, drive_url
    FROM candidate_documents
    WHERE application_id = ${sqlUuid(applicationId)}
    ORDER BY owner, file_name
  `)
}

// ─── Disponibilités visites ───────────────────────────────────────────────────

export type VisitSettings = {
  id: string
  active: boolean
  applications_active: boolean
  slot_duration_minutes: number
  contact_name: string | null
  contact_phone: string | null
  contact_email: string | null
  contact_website: string | null
}

export type VisitAvailabilityRule = {
  id: string
  day_of_week: number  // 0=Lundi … 6=Dimanche
  start_time: string   // "HH:MM"
  end_time: string     // "HH:MM"
}

export type VisitAvailabilityException = {
  id: string
  date: string          // "YYYY-MM-DD"
  label: string | null
  start_time: string | null  // "HH:MM" — null = journée entière
  end_time: string | null    // "HH:MM" — null = journée entière
}

export async function getVisitSettings(): Promise<VisitSettings> {
  try {
    const rows = await runSql<VisitSettings>(sql`
      SELECT id, active, applications_active, slot_duration_minutes,
             contact_name, contact_phone, contact_email, contact_website
      FROM visit_settings LIMIT 1
    `)
    return rows[0] ?? { id: '', active: false, applications_active: true, slot_duration_minutes: 30, contact_name: null, contact_phone: null, contact_email: null, contact_website: null }
  } catch {
    return { id: '', active: false, applications_active: true, slot_duration_minutes: 30, contact_name: null, contact_phone: null, contact_email: null, contact_website: null }
  }
}

export async function getVisitAvailabilityRules(): Promise<VisitAvailabilityRule[]> {
  try {
    return await runSql<VisitAvailabilityRule>(sql`
      SELECT id, day_of_week, start_time::text AS start_time, end_time::text AS end_time
      FROM visit_availability_rules
      ORDER BY day_of_week, start_time
    `)
  } catch {
    return []
  }
}

export async function getVisitAvailabilityExceptions(): Promise<VisitAvailabilityException[]> {
  try {
    return await runSql<VisitAvailabilityException>(sql`
      SELECT id, date::date::text AS date, label,
             start_time::text AS start_time, end_time::text AS end_time
      FROM visit_availability_exceptions
      ORDER BY date
    `)
  } catch {
    return []
  }
}

// ─── Calendrier occupation appartements ──────────────────────────────────────

export type CalendarLease = {
  apartment_number: string
  tenant_last_name: string | null
  lease_start: string | null  // null = appartement vacant
  end_date: string | null     // fin contractuelle
  move_out_date: string | null // départ effectif/programmé (move_out_inspection_date)
}

export async function getCalendarLeases(year: number): Promise<CalendarLease[]> {
  return runSql<CalendarLease>(sql`
    SELECT
      a.number AS apartment_number,
      t.last_name AS tenant_last_name,
      l.signing_date::date::text AS lease_start,
      l.end_date::date::text AS end_date,
      l.move_out_inspection_date::date::text AS move_out_date
    FROM apartments a
    LEFT JOIN leases l ON l.apartment_id = a.id
      AND (l.signing_date IS NULL OR l.signing_date::date <= ${sqlDate(`${year}-12-31`)})
      AND (
        l.move_out_inspection_date IS NULL
        OR l.move_out_inspection_date::date >= ${sqlDate(`${year}-01-01`)}
      )
    LEFT JOIN lease_tenants lt ON lt.lease_id = l.id
    LEFT JOIN tenants t ON t.id = lt.tenant_id
    WHERE (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
      AND (a.type IS NULL OR ${EXCLUDE_BUREAU})
    ORDER BY a.number::integer, l.signing_date NULLS FIRST
  `)
}

// ─── Options pour dropdowns Linxo ────────────────────────────────────────────

export type TenantOption = { id: string; name: string; apartment_num: string; is_current: boolean }
export type ApartmentOption = { number: string }

export async function getTenantOptions(): Promise<TenantOption[]> {
  return runSql<TenantOption>(sql`
    SELECT id, name, apartment_num, is_current
    FROM (
      SELECT
        t.id,
        TRIM(COALESCE(t.first_name || ' ', '') || t.last_name) AS name,
        COALESCE(
          MAX(CASE WHEN l.move_out_inspection_date IS NULL THEN a.number END),
          MAX(a.number)
        ) AS apartment_num,
        bool_or(l.move_out_inspection_date IS NULL) AS is_current
      FROM tenants t
      JOIN lease_tenants lt ON lt.tenant_id = t.id
      JOIN leases l ON l.id = lt.lease_id
      JOIN apartments a ON a.id = l.apartment_id
      GROUP BY t.id, t.first_name, t.last_name
    ) sub
    ORDER BY
      is_current DESC,
      (CASE WHEN apartment_num ~ '^[0-9]+$' THEN apartment_num::integer ELSE 9999 END) ASC,
      name ASC
  `)
}

export async function getApartmentOptions(): Promise<ApartmentOption[]> {
  return runSql<ApartmentOption>(sql`
    SELECT number FROM apartments a
    WHERE (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
      AND (a.type IS NULL OR ${EXCLUDE_BUREAU})
    ORDER BY number::integer
  `)
}

// ─── CA mensuel par bâtiment ──────────────────────────────────────────────────

export type CaMonthRow = {
  month: number
  building: string
  ca_cc: number
  ca_hc: number
}

// Revenus de location courte durée (Airbnb, Le Bon Coin — table short_term_revenues, migration
// 20261009) : pas de bail ni de charges, le montant compte tel quel en CC comme en HC.
export const SHORT_TERM_CA_SELECT = (year: number) => sql`
      SELECT
        s.month,
        b.short_name AS building,
        s.amount AS ca_cc,
        s.amount AS ca_hc
      FROM short_term_revenues s
      JOIN apartments a ON a.id = s.apartment_id
      JOIN buildings b ON b.id = a.building_id
      WHERE s.year = ${sqlInt(year)}`

// Un appartement qui a un revenu de courte durée sur le mois est occupé ce mois-là, même sans bail.
// `apt` et `month` sont des expressions SQL (id de l'appartement, numéro du mois).
export const SHORT_TERM_OCCUPIED = (apt: Sql, year: number, month: Sql) => sql`EXISTS (
          SELECT 1 FROM short_term_revenues s
          WHERE s.apartment_id = ${apt} AND s.year = ${sqlInt(year)} AND s.month = ${month}
        )`

export async function getCaByMonth(year: number): Promise<CaMonthRow[]> {
  return runSql<CaMonthRow>(sql`
    SELECT
      x.month,
      x.building,
      COALESCE(SUM(x.ca_cc), 0)::float AS ca_cc,
      COALESCE(SUM(x.ca_hc), 0)::float AS ca_hc
    FROM (
      SELECT
        r.month,
        b.short_name AS building,
        r.amount_received AS ca_cc,
        r.amount_received - COALESCE(l.charges, 0) AS ca_hc
      FROM rents r
      JOIN leases l ON l.id = r.lease_id
      JOIN apartments a ON a.id = l.apartment_id
      JOIN buildings b ON b.id = a.building_id
      WHERE r.year = ${sqlInt(year)}
        AND r.amount_received IS NOT NULL
      UNION ALL
      ${SHORT_TERM_CA_SELECT(year)}
    ) x
    GROUP BY x.month, x.building
    ORDER BY x.month, x.building
  `)
}

// Occupation mensuelle par bâtiment (pour filtrer "Taux d'occupation moyen" par bâtiment
// sur le tableau de bord, comme le CA mensuel).
export type OccupationMonthRow = {
  month: number
  building: string
  occupied: number
  total: number
}

export async function getOccupationRateByBuildingMonth(year: number, month: number): Promise<OccupationMonthRow[]> {
  return runSql<OccupationMonthRow>(sql`
    WITH months AS (
      SELECT generate_series(1, ${sqlInt(month)}) AS m
    ),
    apt_buildings AS (
      SELECT a.id, b.short_name AS building
      FROM apartments a
      JOIN buildings b ON b.id = a.building_id
      WHERE (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
        AND ${EXCLUDE_BUREAU}
    )
    SELECT
      m.m AS month,
      ab.building,
      COUNT(*) FILTER (
        WHERE EXISTS (
          SELECT 1 FROM leases l
          WHERE l.apartment_id = ab.id
            AND l.move_in_inspection_date <= make_date(${sqlInt(year)}::int, m.m::int, 28)
            AND (l.move_out_inspection_date IS NULL
                 OR l.move_out_inspection_date >= make_date(${sqlInt(year)}::int, m.m::int, 1))
        )
        OR ${SHORT_TERM_OCCUPIED(sql`ab.id`, year, sql`m.m`)}
      )::float AS occupied,
      COUNT(*)::float AS total
    FROM months m
    CROSS JOIN apt_buildings ab
    GROUP BY m.m, ab.building
    ORDER BY m.m, ab.building
  `)
}

// Durée d'occupation par bail, avec bâtiment (pour filtrer "Durée moy. d'occupation" par
// bâtiment sur le tableau de bord).
export type LeaseDurationRow = {
  building: string
  move_in_date: string
  move_out_date: string | null
}

export async function getLeaseDurationsByBuilding(): Promise<LeaseDurationRow[]> {
  return runSql<LeaseDurationRow>(sql`
    SELECT
      b.short_name AS building,
      l.move_in_inspection_date::date::text AS move_in_date,
      l.move_out_inspection_date::date::text AS move_out_date
    FROM leases l
    JOIN apartments a ON a.id = l.apartment_id
    JOIN buildings b ON b.id = a.building_id
    WHERE l.move_in_inspection_date IS NOT NULL
  `)
}

export async function checkCautionTransaction(aptNumber: string): Promise<boolean> {
  const rows = await runSql<{ count: string }>(sql`
    SELECT COUNT(*) AS count
    FROM transactions
    WHERE apartment_num = ${sqlText(aptNumber)}
      AND type::text ILIKE '%caution%'
      AND direction::text = 'CREDIT'
  `)
  return Number(rows[0]?.count ?? 0) > 0
}

// ─── Tableau de bord des actions (/admin/actions) ─────────────────────────────

export type AdminActionOwner = 'proprietaire' | 'locataire' | 'candidat'

export type AdminAction = {
  title: string
  apartmentNumber: string
  tenantName: string | null
  owner: AdminActionOwner
  createdAt: string
  dueDate: string
  linkUrl: string
}

const ACTIVE_LEASE = sql`(l.move_out_inspection_date IS NULL OR l.move_out_inspection_date >= CURRENT_DATE)`

// Date de création pour attestation/caution/EDL : date de passage de la candidature
// au statut 'signed'. Fallback sur signing_date pour les baux créés avant l'ajout
// de candidate_application_id (pas de lien vers une candidature).
const SIGNED_AT_JOIN = sql`LEFT JOIN candidate_applications ca ON ca.id = l.candidate_application_id`
const SIGNED_AT_CREATED = sql`COALESCE(ca.signed_at::text, l.signing_date::text)`

async function getInsuranceMissingActions(): Promise<AdminAction[]> {
  return runSql<AdminAction>(sql`
    SELECT
      a.number AS "apartmentNumber",
      (t.first_name || ' ' || t.last_name) AS "tenantName",
      'attestation d''assurance non reçue' AS title,
      'locataire' AS owner,
      ${SIGNED_AT_CREATED} AS "createdAt",
      l.move_in_inspection_date::text AS "dueDate",
      ('/admin/apartments/' || a.number) AS "linkUrl"
    FROM leases l
    JOIN apartments a ON a.id = l.apartment_id
    JOIN lease_tenants lt ON lt.lease_id = l.id
    JOIN tenants t ON t.id = lt.tenant_id
    ${SIGNED_AT_JOIN}
    WHERE COALESCE(l.insurance_attestation, FALSE) = FALSE
      AND ${ACTIVE_LEASE}
  `).catch(() => [] as AdminAction[]) // colonnes candidate_application_id/signed_at — migration 20260725
}

async function getDepositMissingActions(): Promise<AdminAction[]> {
  return runSql<AdminAction>(sql`
    SELECT
      a.number AS "apartmentNumber",
      (t.first_name || ' ' || t.last_name) AS "tenantName",
      'caution non reçue' AS title,
      'locataire' AS owner,
      ${SIGNED_AT_CREATED} AS "createdAt",
      l.move_in_inspection_date::text AS "dueDate",
      ('/admin/apartments/' || a.number) AS "linkUrl"
    FROM leases l
    JOIN apartments a ON a.id = l.apartment_id
    JOIN lease_tenants lt ON lt.lease_id = l.id
    JOIN tenants t ON t.id = lt.tenant_id
    ${SIGNED_AT_JOIN}
    WHERE COALESCE(l.deposit_paid, FALSE) = FALSE
      AND ${ACTIVE_LEASE}
  `).catch(() => [] as AdminAction[]) // colonnes candidate_application_id/signed_at — migration 20260725
}

// Loyer non déclaré irrécouvrable (rents.written_off_at — migration 20261008). Passe par to_jsonb
// pour rester valide tant que la colonne n'existe pas : la clé est alors absente → NULL.
export const RENT_NOT_WRITTEN_OFF = sql`(to_jsonb(r)->>'written_off_at') IS NULL`

async function getRentDueActions(): Promise<AdminAction[]> {
  return runSql<AdminAction>(sql`
    SELECT
      a.number AS "apartmentNumber",
      (t.first_name || ' ' || t.last_name) AS "tenantName",
      'loyer à payer' AS title,
      'locataire' AS owner,
      r.created_at::text AS "createdAt",
      make_date(r.year::int, r.month::int, 12)::text AS "dueDate",
      ('/admin/apartments/' || a.number) AS "linkUrl"
    FROM rents r
    JOIN leases l ON l.id = r.lease_id
    JOIN apartments a ON a.id = l.apartment_id
    LEFT JOIN lease_tenants lt ON lt.lease_id = l.id
    LEFT JOIN tenants t ON t.id = lt.tenant_id
    WHERE r.amount_received IS NULL
      AND ${RENT_NOT_WRITTEN_OFF}
      AND make_date(r.year::int, r.month::int, 1) <= CURRENT_DATE
  `)
}

async function getEdlToSendActions(): Promise<AdminAction[]> {
  return runSql<AdminAction>(sql`
    SELECT
      a.number AS "apartmentNumber",
      (t.first_name || ' ' || t.last_name) AS "tenantName",
      'edl à envoyer' AS title,
      'proprietaire' AS owner,
      ${SIGNED_AT_CREATED} AS "createdAt",
      (l.move_in_inspection_date - INTERVAL '7 days')::date::text AS "dueDate",
      ('/admin/apartments/' || a.number || '?lease=' || l.id) AS "linkUrl"
    FROM leases l
    JOIN apartments a ON a.id = l.apartment_id
    JOIN lease_tenants lt ON lt.lease_id = l.id
    JOIN tenants t ON t.id = lt.tenant_id
    ${SIGNED_AT_JOIN}
    WHERE l.edl_sent_at IS NULL
      AND ${ACTIVE_LEASE}
  `).catch(() => [] as AdminAction[]) // colonnes edl_sent_at (20260724) + candidate_application_id/signed_at (20260725)
}

async function getEntryEdlDateToConfirmActions(): Promise<AdminAction[]> {
  return runSql<AdminAction>(sql`
    SELECT
      a.number AS "apartmentNumber",
      (t.first_name || ' ' || t.last_name) AS "tenantName",
      'date d''edl d''entrée à déterminer' AS title,
      'proprietaire' AS owner,
      ${SIGNED_AT_CREATED} AS "createdAt",
      (${SIGNED_AT_CREATED}::date + INTERVAL '3 days')::date::text AS "dueDate",
      ('/admin/apartments/' || a.number) AS "linkUrl"
    FROM leases l
    JOIN apartments a ON a.id = l.apartment_id
    JOIN lease_tenants lt ON lt.lease_id = l.id
    JOIN tenants t ON t.id = lt.tenant_id
    ${SIGNED_AT_JOIN}
    WHERE l.signing_date = l.move_in_inspection_date
      AND l.move_in_date_confirmed_at IS NULL
      AND ${ACTIVE_LEASE}
  `).catch(() => [] as AdminAction[]) // colonnes candidate_application_id/signed_at (20260725) + move_in_date_confirmed_at (20260725)
}

async function getApplicationsPendingActions(): Promise<AdminAction[]> {
  return runSql<AdminAction>(sql`
    SELECT
      a.number AS "apartmentNumber",
      (c.first_name || ' ' || c.last_name) AS "tenantName",
      'candidatures à approuver ou refuser' AS title,
      'proprietaire' AS owner,
      ca.created_at::text AS "createdAt",
      (ca.created_at::date + INTERVAL '1 day')::date::text AS "dueDate",
      ('/admin/mise-en-location/candidats/' || ca.id) AS "linkUrl"
    FROM candidate_applications ca
    JOIN candidates c ON c.id = ca.candidate_id
    JOIN apartments a ON a.id = ca.apartment_id
    WHERE ca.status::text = 'pending'
  `)
}

async function getLeaseAwaitingSignatureActions(): Promise<AdminAction[]> {
  return runSql<AdminAction>(sql`
    SELECT
      a.number AS "apartmentNumber",
      (c.first_name || ' ' || c.last_name) AS "tenantName",
      'bail en attente de signature' AS title,
      'candidat' AS owner,
      ca.accepted_at::text AS "createdAt",
      (ca.accepted_at::date + INTERVAL '1 day')::date::text AS "dueDate",
      ('/admin/mise-en-location/candidats/' || ca.id) AS "linkUrl"
    FROM candidate_applications ca
    JOIN candidates c ON c.id = ca.candidate_id
    JOIN apartments a ON a.id = ca.apartment_id
    WHERE ca.status::text = 'accepted'
      AND ca.accepted_at IS NOT NULL
  `).catch(() => [] as AdminAction[]) // colonne accepted_at — migration 20260724
}

async function getDepositToReturnActions(): Promise<AdminAction[]> {
  return runSql<AdminAction>(sql`
    SELECT
      a.number AS "apartmentNumber",
      (t.first_name || ' ' || t.last_name) AS "tenantName",
      'caution à restituer' AS title,
      'proprietaire' AS owner,
      l.move_out_inspection_date::text AS "createdAt",
      (l.move_out_inspection_date + INTERVAL '1 month')::date::text AS "dueDate",
      ('/admin/apartments/' || a.number) AS "linkUrl"
    FROM leases l
    JOIN apartments a ON a.id = l.apartment_id
    LEFT JOIN lease_tenants lt ON lt.lease_id = l.id
    LEFT JOIN tenants t ON t.id = lt.tenant_id
    WHERE l.move_out_inspection_date IS NOT NULL
      AND l.move_out_inspection_date <= CURRENT_DATE
      AND COALESCE(l.deposit_returned, FALSE) = FALSE
  `)
}

async function getListingToPublishActions(): Promise<AdminAction[]> {
  return runSql<AdminAction>(sql`
    SELECT
      a.number AS "apartmentNumber",
      (t.first_name || ' ' || t.last_name) AS "tenantName",
      'annonce à publier' AS title,
      'proprietaire' AS owner,
      l.notice_given_at::text AS "createdAt",
      (l.move_out_inspection_date - INTERVAL '7 days')::date::text AS "dueDate",
      ('/admin/apartments/' || a.number) AS "linkUrl"
    FROM leases l
    JOIN apartments a ON a.id = l.apartment_id
    LEFT JOIN lease_tenants lt ON lt.lease_id = l.id
    LEFT JOIN tenants t ON t.id = lt.tenant_id
    WHERE l.move_out_inspection_date IS NOT NULL
      AND l.move_out_inspection_date >= CURRENT_DATE
      AND l.listing_published_at IS NULL
  `).catch(() => [] as AdminAction[]) // colonnes notice_given_at/listing_published_at — migration 20260724
}

export async function getAdminActions(): Promise<AdminAction[]> {
  const lists = await Promise.all([
    getInsuranceMissingActions(),
    getDepositMissingActions(),
    getRentDueActions(),
    getEdlToSendActions(),
    getApplicationsPendingActions(),
    getLeaseAwaitingSignatureActions(),
    getDepositToReturnActions(),
    getListingToPublishActions(),
    getEntryEdlDateToConfirmActions(),
  ])
  return lists.flat().sort((a, b) => a.dueDate.localeCompare(b.dueDate))
}

// ─── Seed test rents (données de test — à supprimer ensuite) ──────────────────

