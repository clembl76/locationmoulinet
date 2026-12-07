import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import BankTransactionsTable, { visiblePages } from '@/components/admin/BankTransactionsTable'
import type { BankTransaction, BankTransactionFilters } from '@/lib/bankTransactions'

const NO_FILTER: BankTransactionFilters = { account: '', category: '', q: '', page: 1 }
const OPTIONS = { accounts: ['lbp-moulinet', 'lbp-perso'], categories: ['Cautions reçues', 'Loyers perçus'] }

function tx(overrides: Partial<BankTransaction>): BankTransaction {
  return {
    id: 't1',
    transaction_date: '2026-10-05',
    label: 'VIR CAF',
    notes: null,
    amount: 256,
    currency: 'EUR',
    category_perso: 'Loyers perçus',
    account_slug: 'lbp-moulinet',
    ...overrides,
  }
}

describe('BankTransactionsTable — affichage', () => {
  it('liste les transactions avec date, libellé, montant, catégorie et compte', () => {
    render(
      <BankTransactionsTable
        rows={[tx({}), tx({ id: 't2', transaction_date: '2026-09-30', amount: -42.5, label: 'EDF', notes: 'facture', category_perso: null, account_slug: null })]}
        total={2}
        filters={NO_FILTER}
        options={OPTIONS}
      />
    )
    expect(screen.getByText('05/10/2026')).toBeInTheDocument()
    expect(screen.getByText('VIR CAF')).toBeInTheDocument()
    expect(screen.getByText(/256,00\s€/)).toBeInTheDocument()
    expect(screen.getByText(/-42,50\s€/)).toBeInTheDocument()
    expect(screen.getByText('30/09/2026')).toBeInTheDocument()
    expect(screen.getByText('facture')).toBeInTheDocument()
    expect(screen.getByText('Loyers perçus · lbp-moulinet')).toBeInTheDocument()
    expect(screen.getByText('2 transactions')).toBeInTheDocument()
  })

  it('affiche la devise quand elle n\'est pas l\'euro', () => {
    render(<BankTransactionsTable rows={[tx({ amount: 100, currency: 'GBP' })]} total={1} filters={NO_FILTER} options={OPTIONS} />)
    expect(screen.getByText(/100,00 GBP/)).toBeInTheDocument()
    expect(screen.getByText('1 transaction')).toBeInTheDocument()
  })

  it('message quand aucune transaction ne correspond', () => {
    render(<BankTransactionsTable rows={[]} total={0} filters={NO_FILTER} options={OPTIONS} />)
    expect(screen.getByText('Aucune transaction ne correspond aux filtres.')).toBeInTheDocument()
  })

  it('affiche l\'erreur de lecture à la place du tableau', () => {
    render(<BankTransactionsTable rows={[]} total={0} filters={NO_FILTER} options={OPTIONS} error="Lecture impossible" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Lecture impossible')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
})

describe('BankTransactionsTable — lecture seule', () => {
  it('aucun bouton d\'import, de catégorisation, aucune case « validé », aucun champ éditable dans le tableau', () => {
    render(<BankTransactionsTable rows={[tx({})]} total={1} filters={NO_FILTER} options={OPTIONS} />)
    expect(screen.queryByText(/importer/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/catégoriser/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    const table = screen.getByRole('table')
    expect(within(table).queryByRole('textbox')).not.toBeInTheDocument()
    expect(within(table).queryByRole('combobox')).not.toBeInTheDocument()
  })
})

describe('BankTransactionsTable — filtres', () => {
  it('propose les comptes et catégories, pré-remplis depuis l\'URL', () => {
    render(
      <BankTransactionsTable
        rows={[]}
        total={0}
        filters={{ account: 'lbp-perso', category: 'Loyers perçus', q: 'caf', page: 1 }}
        options={OPTIONS}
      />
    )
    expect(screen.getByRole('combobox', { name: 'Compte' })).toHaveValue('lbp-perso')
    expect(screen.getByRole('combobox', { name: 'Catégorie' })).toHaveValue('Loyers perçus')
    expect(screen.getByRole('searchbox')).toHaveValue('caf')
    expect(screen.getByRole('link', { name: 'Réinitialiser' })).toHaveAttribute('href', '/admin/payments')
  })

  it('pas de lien « Réinitialiser » sans filtre', () => {
    render(<BankTransactionsTable rows={[]} total={0} filters={NO_FILTER} options={OPTIONS} />)
    expect(screen.queryByRole('link', { name: 'Réinitialiser' })).not.toBeInTheDocument()
  })
})

describe('BankTransactionsTable — pagination', () => {
  it('liens de page conservant les filtres, page courante marquée', () => {
    render(
      <BankTransactionsTable
        rows={[tx({})]}
        total={95}
        filters={{ account: 'lbp-moulinet', category: '', q: '', page: 5 }}
        options={OPTIONS}
      />
    )
    const nav = screen.getByRole('navigation', { name: 'Pagination' })
    expect(within(nav).getByRole('link', { name: '5' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: '10' })).toHaveAttribute('href', '/admin/payments?account=lbp-moulinet&page=10')
    expect(within(nav).getByRole('link', { name: '1' })).toHaveAttribute('href', '/admin/payments?account=lbp-moulinet')
    expect(within(nav).getAllByText('…')).toHaveLength(2)
  })

  it('pas de pagination sur une seule page ; page hors bornes ramenée à la dernière', () => {
    const { unmount } = render(<BankTransactionsTable rows={[tx({})]} total={3} filters={NO_FILTER} options={OPTIONS} />)
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    unmount()
    render(<BankTransactionsTable rows={[]} total={25} filters={{ ...NO_FILTER, page: 99 }} options={OPTIONS} />)
    expect(screen.getByRole('link', { name: '3' })).toHaveAttribute('aria-current', 'page')
  })

  it('visiblePages : première, dernière et ±2 autour de la page courante', () => {
    expect(visiblePages(1, 1)).toEqual([1])
    expect(visiblePages(5, 10)).toEqual([1, 3, 4, 5, 6, 7, 10])
    expect(visiblePages(1, 4)).toEqual([1, 2, 3, 4])
  })
})
