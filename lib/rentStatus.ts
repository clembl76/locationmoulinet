import { sql, type Sql } from './sqlSafe'

// État d'encaissement d'un loyer (public.rents), dérivé de amount_received / amount_expected.
// Il n'y a pas de colonne is_paid : l'état se calcule à la lecture.
//
//   payé    : amount_received >= amount_expected - 0,01
//   partiel : 0 < amount_received < amount_expected - 0,01 (loyer réglé en plusieurs fois, pas soldé)
//   impayé  : amount_received IS NULL (ou 0)
//
// Un loyer partiel compte comme « non encaissé » dans les filtres et le camembert du mois.

/** Tolérance d'arrondi (en euros) pour considérer un loyer soldé. */
export const RENT_PAID_TOLERANCE = 0.01

export type RentPaymentStatus = 'paid' | 'partial' | 'unpaid'

export function getRentPaymentStatus(
  amountExpected: number | string | null | undefined,
  amountReceived: number | string | null | undefined,
): RentPaymentStatus {
  if (amountReceived == null) return 'unpaid'
  // Les numeric PostgreSQL peuvent arriver sous forme de chaîne via run_sql.
  const received = Number(amountReceived)
  if (!Number.isFinite(received) || received <= 0) return 'unpaid'
  const expected = Number(amountExpected ?? 0)
  if (!Number.isFinite(expected)) return 'unpaid'
  return received >= expected - RENT_PAID_TOLERANCE ? 'paid' : 'partial'
}

export function isRentPaid(
  amountExpected: number | string | null | undefined,
  amountReceived: number | string | null | undefined,
): boolean {
  return getRentPaymentStatus(amountExpected, amountReceived) === 'paid'
}

/** Fragment SQL : TRUE si le loyer (alias `r` sur rents) est soldé. Même règle que getRentPaymentStatus. */
export const RENT_IS_PAID: Sql = sql`COALESCE(r.amount_received > 0 AND r.amount_received >= r.amount_expected - 0.01, FALSE)`

export function formatEuros(value: number | string | null | undefined): string {
  const n = Number(value ?? 0)
  return n.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' €'
}
