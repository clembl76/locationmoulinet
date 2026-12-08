import { getApartmentsWithActiveLease } from '@/lib/adminData'
import {
  getBankTransactions,
  getBankTransactionFilterOptions,
  parseBankTransactionFilters,
  bankingErrorMessage,
  type BankTransaction,
  type BankTransactionFilterOptions,
} from '@/lib/bankTransactions'
import GenerateRentsButton from '@/components/admin/GenerateRentsButton'
import BankTransactionsTable from '@/components/admin/BankTransactionsTable'
import QuittancesGenerator from '@/components/admin/QuittancesGenerator'
import PendingQuittancesButton from '@/components/admin/PendingQuittancesButton'
import { getPendingQuittanceRents } from '@/lib/pendingQuittances'

export const dynamic = 'force-dynamic'

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth() + 1
  const mois = now.toLocaleString('fr-FR', { month: 'long', year: 'numeric' })

  const nextMonth = month === 12 ? 1 : month + 1
  const nextYear = month === 12 ? year + 1 : year
  const nextMois = new Date(nextYear, nextMonth - 1, 1).toLocaleString('fr-FR', { month: 'long', year: 'numeric' })

  const filters = parseBankTransactionFilters(await searchParams)

  let bankError: string | null = null
  let transactions: { rows: BankTransaction[]; total: number } = { rows: [], total: 0 }
  let options: BankTransactionFilterOptions = { accounts: [], categories: [] }

  const [apartments, pendingResult, txResult, optionsResult] = await Promise.all([
    getApartmentsWithActiveLease().catch(e => {
      console.error('[AdminPaymentsPage] lecture des appartements avec bail actif impossible', e)
      return []
    }),
    getPendingQuittanceRents().then(
      value => ({ ok: true as const, value }),
      error => ({ ok: false as const, error }),
    ),
    getBankTransactions(filters).then(
      value => ({ ok: true as const, value }),
      error => ({ ok: false as const, error }),
    ),
    getBankTransactionFilterOptions().then(
      value => ({ ok: true as const, value }),
      error => ({ ok: false as const, error }),
    ),
  ])

  if (!pendingResult.ok) {
    console.error('[AdminPaymentsPage] lecture des quittances en attente impossible', pendingResult.error)
  }

  if (txResult.ok) transactions = txResult.value
  else {
    console.error('[AdminPaymentsPage] lecture de banking.transactions impossible', filters, txResult.error)
    bankError = bankingErrorMessage(txResult.error)
  }
  if (optionsResult.ok) options = optionsResult.value
  else {
    console.error('[AdminPaymentsPage] lecture des comptes/catégories bancaires impossible', optionsResult.error)
    bankError ??= bankingErrorMessage(optionsResult.error)
  }

  return (
    <div className="space-y-10">
      <h1 className="text-2xl font-bold text-gray-900">Paiements</h1>
      {pendingResult.ok ? (
        <PendingQuittancesButton pending={pendingResult.value} />
      ) : (
        <p role="alert" className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2">
          Quittances en attente indisponibles : {pendingResult.error instanceof Error ? pendingResult.error.message : 'erreur inconnue'}
        </p>
      )}
      <QuittancesGenerator apartments={apartments} />
      <div className="flex flex-wrap gap-3">
        <GenerateRentsButton year={year} month={month} mois={mois} />
        <GenerateRentsButton year={nextYear} month={nextMonth} mois={nextMois} />
      </div>
      <BankTransactionsTable
        rows={transactions.rows}
        total={transactions.total}
        filters={filters}
        options={options}
        error={bankError}
      />
    </div>
  )
}
