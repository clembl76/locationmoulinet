// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

const rpc = vi.fn()
vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({ rpc })),
}))

import {
  BANK_TRANSACTIONS_PAGE_SIZE,
  RENTAL_ACCOUNT_SLUGS,
  parseBankTransactionFilters,
  escapeLike,
  bankTransactionsWhere,
  bankTransactionsHref,
  getBankTransactions,
  getBankTransactionFilterOptions,
  getBankPaymentsForLease,
  bankingErrorMessage,
} from '@/lib/bankTransactions'

const LEASE = '11111111-1111-4111-8111-111111111111'
const query = (call = 0): string => rpc.mock.calls[call][1].query

beforeEach(() => {
  rpc.mockReset()
})

describe('parseBankTransactionFilters', () => {
  it('lit les paramètres de l\'URL', () => {
    expect(parseBankTransactionFilters({ account: 'lbp-moulinet', category: 'Loyers perçus', q: ' caf ', page: '3' }))
      .toEqual({ account: 'lbp-moulinet', category: 'Loyers perçus', q: 'caf', page: 3 })
  })

  it('valeurs par défaut quand rien n\'est fourni', () => {
    expect(parseBankTransactionFilters({})).toEqual({ account: '', category: '', q: '', page: 1 })
  })

  it.each(['0', '-2', 'abc', '1.5e9999', ''])('page invalide %j → 1', page => {
    expect(parseBankTransactionFilters({ page }).page).toBe(1)
  })

  it('prend la première valeur d\'un paramètre répété et tronque la recherche', () => {
    const f = parseBankTransactionFilters({ account: ['a', 'b'], q: 'x'.repeat(500) })
    expect(f.account).toBe('a')
    expect(f.q).toHaveLength(200)
  })
})

describe('escapeLike', () => {
  it('échappe %, _ et \\', () => {
    expect(escapeLike('100%_a\\b')).toBe('100\\%\\_a\\\\b')
  })
})

describe('bankTransactionsWhere', () => {
  const RENTAL = `ba.slug IN ('lbp-moulinet', 'lbp-bons-enfants', 'lbp-perso')`

  it('sans filtre : uniquement les comptes de location', () => {
    expect(RENTAL_ACCOUNT_SLUGS).toEqual(['lbp-moulinet', 'lbp-bons-enfants', 'lbp-perso'])
    expect(bankTransactionsWhere({ account: '', category: '', q: '' })).toBe(RENTAL)
  })

  it("un compte hors liste demandé dans l'URL reste exclu (les deux conditions s'appliquent)", () => {
    const where = bankTransactionsWhere({ account: 'lbp-clem', category: '', q: '' })
    expect(where).toBe(`${RENTAL} AND ba.slug = 'lbp-clem'`)
  })

  it('combine compte, catégorie et recherche sur libellé et notes', () => {
    const where = bankTransactionsWhere({ account: 'lbp-perso', category: 'Loyers perçus', q: 'caf' })
    expect(where).toContain(`ba.slug = 'lbp-perso'`)
    expect(where).toContain(`bt.category_perso = 'Loyers perçus'`)
    expect(where).toContain(`(bt.label ILIKE '%caf%' OR bt.notes ILIKE '%caf%')`)
  })

  it('une apostrophe reste dans son littéral', () => {
    expect(bankTransactionsWhere({ account: '', category: '', q: "d'Arc" })).toContain(`'%d''Arc%'`)
  })
})

describe('bankTransactionsHref', () => {
  it('omet les paramètres vides et la page 1', () => {
    expect(bankTransactionsHref({ account: '', category: '', q: '', page: 1 })).toBe('/admin/payments')
  })

  it('conserve les filtres et la page', () => {
    expect(bankTransactionsHref({ account: 'lbp-moulinet', category: 'Loyers perçus', q: 'caf', page: 4 }))
      .toBe('/admin/payments?account=lbp-moulinet&category=Loyers+per%C3%A7us&q=caf&page=4')
  })
})

describe('getBankTransactions', () => {
  it('lit banking.transactions en lecture seule, triées par date décroissante, paginées', async () => {
    rpc
      .mockResolvedValueOnce({ data: [{ count: '7437' }], error: null })
      .mockResolvedValueOnce({ data: [{ id: 't1' }], error: null })

    const result = await getBankTransactions({ account: '', category: '', q: '', page: 3 })

    expect(result).toEqual({ rows: [{ id: 't1' }], total: 7437 })
    expect(query(0)).toContain('SELECT COUNT(*) AS count')
    expect(query(1)).toContain('FROM banking.transactions bt')
    expect(query(0)).toContain(`ba.slug IN ('lbp-moulinet', 'lbp-bons-enfants', 'lbp-perso')`)
    expect(query(1)).toContain(`ba.slug IN ('lbp-moulinet', 'lbp-bons-enfants', 'lbp-perso')`)
    expect(query(1)).toContain('LEFT JOIN banking.accounts ba ON ba.id = bt.account_id')
    expect(query(1)).toContain('ORDER BY bt.transaction_date DESC')
    expect(query(1)).toContain(`LIMIT ${BANK_TRANSACTIONS_PAGE_SIZE}`)
    expect(query(1)).toContain(`OFFSET ${2 * BANK_TRANSACTIONS_PAGE_SIZE}`)
    for (const call of rpc.mock.calls) {
      expect(call[1].query).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/i)
    }
  })

  it('total à 0 si le comptage ne renvoie rien', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    expect(await getBankTransactions({ account: '', category: '', q: '', page: 1 })).toEqual({ rows: [], total: 0 })
  })

  it('remonte l\'erreur de droits', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'permission denied for schema banking' } })
    await expect(getBankTransactions({ account: '', category: '', q: '', page: 1 })).rejects.toThrow('permission denied')
  })
})

describe('getBankTransactionFilterOptions', () => {
  it('renvoie les comptes et catégories distincts', async () => {
    rpc
      .mockResolvedValueOnce({ data: [{ slug: 'lbp-moulinet' }, { slug: 'lbp-perso' }], error: null })
      .mockResolvedValueOnce({ data: [{ category_perso: 'Loyers perçus' }], error: null })

    expect(await getBankTransactionFilterOptions()).toEqual({
      accounts: ['lbp-moulinet', 'lbp-perso'],
      categories: ['Loyers perçus'],
    })
    expect(query(0)).toContain('FROM banking.accounts ba')
    expect(query(1)).toContain('bt.category_perso IS NOT NULL')
    for (const call of rpc.mock.calls) {
      expect(call[1].query).toContain(`ba.slug IN ('lbp-moulinet', 'lbp-bons-enfants', 'lbp-perso')`)
    }
  })
})

describe('getBankPaymentsForLease', () => {
  it('suit le rapprochement fait côté base : rent_payments → rents → bail', async () => {
    rpc.mockResolvedValue({ data: [{ id: 't1' }], error: null })

    expect(await getBankPaymentsForLease(LEASE)).toEqual([{ id: 't1' }])
    expect(query()).toContain('FROM rent_payments rp')
    expect(query()).toContain('JOIN rents r ON r.id = rp.rent_id')
    expect(query()).toContain('JOIN banking.transactions bt ON bt.id = rp.banking_transaction_id')
    expect(query()).toContain(`WHERE r.lease_id = '${LEASE}'`)
    expect(query()).toContain('LIMIT 50')
  })

  it('refuse un identifiant de bail invalide sans requête', async () => {
    await expect(getBankPaymentsForLease('inconnu')).rejects.toThrow(/^Valeur invalide/)
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('bankingErrorMessage', () => {
  it('indique la migration à appliquer quand le schéma est refusé', () => {
    expect(bankingErrorMessage(new Error('permission denied for schema banking')))
      .toContain('20261204_banking_read_access.sql')
  })

  it('reprend le message d\'une autre erreur', () => {
    expect(bankingErrorMessage(new Error('timeout'))).toBe('Lecture des transactions bancaires impossible : timeout')
    expect(bankingErrorMessage('boom')).toBe('Lecture des transactions bancaires impossible : boom')
  })
})
