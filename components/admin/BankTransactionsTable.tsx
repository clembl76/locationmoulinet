import Link from 'next/link'
import {
  BANK_TRANSACTIONS_PAGE_SIZE,
  bankTransactionsHref,
  type BankTransaction,
  type BankTransactionFilterOptions,
  type BankTransactionFilters,
} from '@/lib/bankTransactions'

// Liste en lecture seule de banking.transactions (page Paiements).
// Aucun import, aucune catégorisation, aucune édition : tout se fait côté base.
// Filtres et pagination passent par l'URL (formulaire GET), sans JavaScript côté client.

function formatDate(iso: string): string {
  const d = new Date(iso + 'T12:00:00')
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
}

function formatAmount(amount: number | string, currency: string | null): string {
  const n = Number(amount)
  const formatted = n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `${formatted} ${currency && currency !== 'EUR' ? currency : '€'}`
}

/** Numéros de page affichés : première, dernière et ±2 autour de la page courante. */
export function visiblePages(current: number, totalPages: number): number[] {
  const pages: number[] = []
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - current) <= 2) pages.push(p)
  }
  return pages
}

const selectCls = 'min-h-[44px] text-sm border border-gray-200 rounded-lg px-3 bg-white'

export default function BankTransactionsTable({
  rows,
  total,
  filters,
  options,
  error,
}: {
  rows: BankTransaction[]
  total: number
  filters: BankTransactionFilters
  options: BankTransactionFilterOptions
  error?: string | null
}) {
  const totalPages = Math.max(1, Math.ceil(total / BANK_TRANSACTIONS_PAGE_SIZE))
  const page = Math.min(filters.page, totalPages)
  const hasFilter = !!(filters.account || filters.category || filters.q)

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">Transactions bancaires</h2>
        <p className="text-xs text-gray-400 mt-1">
          Comptes lbp-moulinet, lbp-bons-enfants et lbp-perso. Lecture seule : la catégorisation et le rapprochement avec les loyers se font côté base.
        </p>
      </div>

      <form method="get" action="/admin/payments" className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          name="q"
          defaultValue={filters.q}
          placeholder="Rechercher (libellé, notes)"
          aria-label="Rechercher dans le libellé ou les notes"
          className={`${selectCls} flex-1 min-w-[180px]`}
        />
        <select name="account" defaultValue={filters.account} aria-label="Compte" className={selectCls}>
          <option value="">Tous les comptes</option>
          {options.accounts.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
        <select name="category" defaultValue={filters.category} aria-label="Catégorie" className={selectCls}>
          <option value="">Toutes les catégories</option>
          {options.categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <button type="submit" className="min-h-[44px] text-sm font-semibold px-4 rounded-lg bg-gray-900 text-white">
          Filtrer
        </button>
        {hasFilter && (
          <Link href="/admin/payments" className="min-h-[44px] inline-flex items-center text-sm text-gray-500 hover:text-gray-700 px-2">
            Réinitialiser
          </Link>
        )}
      </form>

      {error ? (
        <div role="alert" className="text-sm px-4 py-3 rounded-lg border border-red-200 bg-red-50 text-red-700">
          {error}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-xs text-gray-400 uppercase tracking-wider">
                  <th className="text-left px-4 py-3 font-semibold whitespace-nowrap">Date</th>
                  <th className="text-left px-4 py-3 font-semibold">Libellé</th>
                  <th className="text-right px-4 py-3 font-semibold whitespace-nowrap">Montant</th>
                  <th className="text-left px-4 py-3 font-semibold whitespace-nowrap hidden md:table-cell">Catégorie</th>
                  <th className="text-left px-4 py-3 font-semibold whitespace-nowrap hidden sm:table-cell">Compte</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-sm text-gray-400">
                      Aucune transaction ne correspond aux filtres.
                    </td>
                  </tr>
                ) : rows.map(tx => {
                  const isCredit = Number(tx.amount) > 0
                  return (
                    <tr key={tx.id}>
                      <td className="px-4 py-3 text-gray-700 whitespace-nowrap align-top">{formatDate(tx.transaction_date)}</td>
                      <td className="px-4 py-3 text-gray-700 align-top">
                        <p>{tx.label ?? '—'}</p>
                        {tx.notes && <p className="text-xs text-gray-400 mt-0.5">{tx.notes}</p>}
                        {(tx.category_perso || tx.account_slug) && (
                          <p className="text-xs text-gray-400 mt-0.5 md:hidden">
                            {[tx.category_perso, tx.account_slug].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </td>
                      <td className={`px-4 py-3 text-right whitespace-nowrap font-medium align-top ${isCredit ? 'text-green-600' : 'text-gray-700'}`}>
                        {formatAmount(tx.amount, tx.currency)}
                      </td>
                      <td className="px-4 py-3 text-gray-600 text-xs hidden md:table-cell align-top">{tx.category_perso ?? '—'}</td>
                      <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap hidden sm:table-cell align-top">{tx.account_slug ?? '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-gray-100">
            <span className="text-xs text-gray-400">
              {total} transaction{total > 1 ? 's' : ''}
            </span>
            {totalPages > 1 && (
              <nav aria-label="Pagination" className="flex flex-wrap items-center gap-1">
                {visiblePages(page, totalPages).map((p, i, arr) => (
                  <span key={p} className="flex items-center gap-1">
                    {i > 0 && p - arr[i - 1] > 1 && <span className="text-gray-300 px-1">…</span>}
                    <Link
                      href={bankTransactionsHref({ ...filters, page: p })}
                      aria-current={p === page ? 'page' : undefined}
                      className={`min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-sm rounded-lg ${
                        p === page ? 'bg-gray-900 text-white font-semibold' : 'text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      {p}
                    </Link>
                  </span>
                ))}
              </nav>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
