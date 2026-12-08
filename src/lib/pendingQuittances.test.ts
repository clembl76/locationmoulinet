// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/adminData', () => ({ runSqlAdmin: vi.fn() }))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: vi.fn() }))

import { runSqlAdmin } from '@/lib/adminData'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { getPendingQuittanceRents, markQuittanceIssued } from '@/lib/pendingQuittances'

const RENT_A = '11111111-1111-4111-8111-111111111111'
const RENT_B = '22222222-2222-4222-8222-222222222222'

beforeEach(() => {
  vi.clearAllMocks()
})

function lastQuery(): string {
  return vi.mocked(runSqlAdmin).mock.calls.at(-1)![0] as string
}

describe('getPendingQuittanceRents', () => {
  it('ne retient que les loyers reçus sans quittance, triés par mois puis appartement', async () => {
    vi.mocked(runSqlAdmin).mockResolvedValue([])
    await getPendingQuittanceRents()
    const query = lastQuery()
    expect(query).toContain('r.amount_received > 0')
    expect(query).toContain('r.quittance_issued_at IS NULL')
    expect(query).toContain('DISTINCT ON (r.id)')
    // Tri numérique des appartements (2 avant 10), pas alphabétique
    expect(query).toContain("ORDER BY year, month,\n      NULLIF(regexp_replace(apartment_number, '\\D', '', 'g'), '')::integer NULLS LAST,")
    expect(query).not.toContain('r.id IN')
  })

  it('convertit le montant reçu en nombre (cas numeric renvoyé en texte)', async () => {
    vi.mocked(runSqlAdmin).mockResolvedValue([
      { rent_id: RENT_A, lease_id: 'l', year: 2026, month: 12, amount_received: '650.50', apartment_number: '7', tenant_name: 'Sarah NGUYEN' },
    ])
    const rows = await getPendingQuittanceRents()
    expect(rows[0].amount_received).toBe(650.5)
  })

  it('restreint aux identifiants fournis', async () => {
    vi.mocked(runSqlAdmin).mockResolvedValue([])
    await getPendingQuittanceRents([RENT_A, RENT_B])
    expect(lastQuery()).toContain(`AND r.id IN ('${RENT_A}','${RENT_B}')`)
  })

  it('renvoie une liste vide sans requête pour une liste d\'identifiants vide', async () => {
    expect(await getPendingQuittanceRents([])).toEqual([])
    expect(runSqlAdmin).not.toHaveBeenCalled()
  })

  it('refuse un identifiant qui n\'est pas un UUID (injection SQL)', async () => {
    await expect(getPendingQuittanceRents(["x') OR 1=1 --"])).rejects.toThrow('Valeur invalide')
    expect(runSqlAdmin).not.toHaveBeenCalled()
  })
})

describe('markQuittanceIssued', () => {
  function mockUpdate(error: { message: string } | null) {
    const eq = vi.fn().mockResolvedValue({ error })
    const update = vi.fn().mockReturnValue({ eq })
    const from = vi.fn().mockReturnValue({ update })
    vi.mocked(createAdminClient).mockReturnValue({ from } as unknown as ReturnType<typeof createAdminClient>)
    return { from, update, eq }
  }

  it('renseigne quittance_issued_at à maintenant sur le loyer', async () => {
    const { from, update, eq } = mockUpdate(null)
    const before = Date.now()
    await markQuittanceIssued(RENT_A)
    expect(from).toHaveBeenCalledWith('rents')
    const payload = update.mock.calls[0][0] as { quittance_issued_at: string }
    expect(new Date(payload.quittance_issued_at).getTime()).toBeGreaterThanOrEqual(before - 1000)
    expect(eq).toHaveBeenCalledWith('id', RENT_A)
  })

  it('lève l\'erreur Supabase', async () => {
    mockUpdate({ message: 'column "quittance_issued_at" does not exist' })
    await expect(markQuittanceIssued(RENT_A)).rejects.toThrow('quittance_issued_at')
  })
})
