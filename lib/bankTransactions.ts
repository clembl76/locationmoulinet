// Lecture seule du magasin comptable banking.transactions (page Paiements, fiche appartement).
//
// L'admin n'écrit JAMAIS dans le schéma banking : l'import, la catégorisation
// (apply_category_rules.py) et le rapprochement loyers ↔ transactions (match_rents.py)
// se font côté base. Accès via run_sql (clé service role) — nécessite la migration
// 20261204_banking_read_access.sql (GRANT USAGE/SELECT sur banking à service_role).

import { runSqlAdmin } from './adminData'
import { sql, sqlInt, sqlText, sqlUuid, type Sql } from './sqlSafe'

export const BANK_TRANSACTIONS_PAGE_SIZE = 10

/** Comptes de la gestion locative affichés sur la page Paiements (les autres comptes du magasin comptable sont exclus). */
export const RENTAL_ACCOUNT_SLUGS = ['lbp-moulinet', 'lbp-bons-enfants', 'lbp-perso'] as const

const RENTAL_ACCOUNTS_ONLY = sql`ba.slug IN (${RENTAL_ACCOUNT_SLUGS.map(sqlText).join(', ') as Sql})`

export type BankTransaction = {
  id: string
  transaction_date: string
  label: string | null
  notes: string | null
  amount: number
  currency: string | null
  category_perso: string | null
  account_slug: string | null
}

export type BankTransactionFilters = {
  account: string
  category: string
  q: string
  page: number
}

export type BankTransactionFilterOptions = {
  accounts: string[]
  categories: string[]
}

type SearchParamValue = string | string[] | undefined

function firstValue(v: SearchParamValue): string {
  const s = Array.isArray(v) ? v[0] : v
  return typeof s === 'string' ? s.trim() : ''
}

/** Filtres de la page Paiements lus depuis l'URL (?account=&category=&q=&page=). */
export function parseBankTransactionFilters(params: Record<string, SearchParamValue>): BankTransactionFilters {
  const page = Number.parseInt(firstValue(params.page), 10)
  return {
    account: firstValue(params.account),
    category: firstValue(params.category),
    q: firstValue(params.q).slice(0, 200),
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  }
}

/** Échappe les jokers ILIKE (% et _) pour une recherche littérale. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, c => `\\${c}`)
}

/** Clause WHERE (alias bt = banking.transactions, ba = banking.accounts). */
export function bankTransactionsWhere(filters: Pick<BankTransactionFilters, 'account' | 'category' | 'q'>): Sql {
  // Toujours limité aux comptes de location, même si ?account= désigne un autre compte.
  const conditions: Sql[] = [RENTAL_ACCOUNTS_ONLY]
  if (filters.account) conditions.push(sql`ba.slug = ${sqlText(filters.account)}`)
  if (filters.category) conditions.push(sql`bt.category_perso = ${sqlText(filters.category)}`)
  if (filters.q) {
    const pattern = sqlText(`%${escapeLike(filters.q)}%`)
    conditions.push(sql`(bt.label ILIKE ${pattern} OR bt.notes ILIKE ${pattern})`)
  }
  return conditions.join(' AND ') as Sql
}

/** URL de la page Paiements pour des filtres donnés (paramètres vides omis). */
export function bankTransactionsHref(filters: BankTransactionFilters): string {
  const params = new URLSearchParams()
  if (filters.account) params.set('account', filters.account)
  if (filters.category) params.set('category', filters.category)
  if (filters.q) params.set('q', filters.q)
  if (filters.page > 1) params.set('page', String(filters.page))
  const qs = params.toString()
  return qs ? `/admin/payments?${qs}` : '/admin/payments'
}

export async function getBankTransactions(
  filters: BankTransactionFilters,
): Promise<{ rows: BankTransaction[]; total: number }> {
  const where = bankTransactionsWhere(filters)
  const from = sql`
    FROM banking.transactions bt
    LEFT JOIN banking.accounts ba ON ba.id = bt.account_id
    WHERE ${where}`
  // Requêtes construites (et validées) avant tout envoi : une page invalide n'envoie rien.
  const countQuery = sql`SELECT COUNT(*) AS count ${from}`
  const rowsQuery = sql`
      SELECT bt.id, bt.transaction_date::text AS transaction_date, bt.label, bt.notes,
             bt.amount, bt.currency, bt.category_perso, ba.slug AS account_slug
      ${from}
      ORDER BY bt.transaction_date DESC, bt.id
      LIMIT ${sqlInt(BANK_TRANSACTIONS_PAGE_SIZE)}
      OFFSET ${sqlInt((filters.page - 1) * BANK_TRANSACTIONS_PAGE_SIZE)}
    `
  const [countRows, rows] = await Promise.all([
    runSqlAdmin<{ count: string | number }>(countQuery),
    runSqlAdmin<BankTransaction>(rowsQuery),
  ])
  return { rows, total: Number(countRows[0]?.count ?? 0) }
}

export async function getBankTransactionFilterOptions(): Promise<BankTransactionFilterOptions> {
  const [accounts, categories] = await Promise.all([
    runSqlAdmin<{ slug: string }>(sql`
      SELECT DISTINCT ba.slug
      FROM banking.accounts ba
      JOIN banking.transactions bt ON bt.account_id = ba.id
      WHERE ${RENTAL_ACCOUNTS_ONLY}
      ORDER BY ba.slug
    `),
    runSqlAdmin<{ category_perso: string }>(sql`
      SELECT DISTINCT bt.category_perso
      FROM banking.transactions bt
      JOIN banking.accounts ba ON ba.id = bt.account_id
      WHERE bt.category_perso IS NOT NULL
        AND ${RENTAL_ACCOUNTS_ONLY}
      ORDER BY bt.category_perso
    `),
  ])
  return {
    accounts: accounts.map(a => a.slug),
    categories: categories.map(c => c.category_perso),
  }
}

// ─── Fiche appartement : paiements bancaires liés au bail ─────────────────────

export type LeaseBankPayment = {
  id: string
  transaction_date: string
  label: string | null
  amount: number
  currency: string | null
  account_slug: string | null
  /** Part du virement affectée au loyer (rent_payments.amount). */
  allocated_amount: number | null
  rent_year: number
  rent_month: number
}

/**
 * Transactions bancaires rattachées aux loyers d'un bail par le rapprochement côté base
 * (public.rent_payments → public.rents). Aucun rattachement n'est déduit dans l'app.
 */
export async function getBankPaymentsForLease(leaseId: string, limitCount = 50): Promise<LeaseBankPayment[]> {
  return runSqlAdmin<LeaseBankPayment>(sql`
    SELECT bt.id, bt.transaction_date::text AS transaction_date, bt.label, bt.amount, bt.currency,
           ba.slug AS account_slug, rp.amount AS allocated_amount,
           r.year AS rent_year, r.month AS rent_month
    FROM rent_payments rp
    JOIN rents r ON r.id = rp.rent_id
    JOIN banking.transactions bt ON bt.id = rp.banking_transaction_id
    LEFT JOIN banking.accounts ba ON ba.id = bt.account_id
    WHERE r.lease_id = ${sqlUuid(leaseId)}
    ORDER BY bt.transaction_date DESC, r.year DESC, r.month DESC
    LIMIT ${sqlInt(limitCount)}
  `)
}

/** Message affiché quand la lecture du schéma banking échoue (droits non accordés, etc.). */
export function bankingErrorMessage(error: unknown): string {
  const detail = error instanceof Error ? error.message : String(error)
  if (/permission denied/i.test(detail)) {
    return "Lecture des transactions bancaires impossible : la base refuse l'accès au schéma banking. Appliquer la migration supabase/migrations/20261204_banking_read_access.sql dans l'éditeur SQL Supabase."
  }
  return `Lecture des transactions bancaires impossible : ${detail}`
}
