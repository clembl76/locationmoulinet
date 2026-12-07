// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockUpsert = vi.fn()
const mockSession = vi.fn()

vi.mock('@/lib/session', () => ({ getSession: () => mockSession() }))
vi.mock('@/lib/adminData', () => ({ runSqlAdmin: vi.fn() }))
vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => ({ from: () => ({ upsert: (...args: unknown[]) => mockUpsert(...args) }) }),
}))

import {
  updateInstallationAction, updateChargesTypeAction, updateDepositNotesAction, updateTenantNotesExitAction,
} from '@/app/admin/inventory/summaryActions'

describe.each([
  ['updateInstallationAction', () => updateInstallationAction('apt-1', 'Solaire', 'Gaz')],
  ['updateChargesTypeAction', () => updateChargesTypeAction('apt-1', 'forfait', null)],
  ['updateDepositNotesAction', () => updateDepositNotesAction('apt-1', 'Retenue')],
  ['updateTenantNotesExitAction', () => updateTenantNotesExitAction('apt-1', 'Réserve')],
])('%s', (name, run) => {
  beforeEach(() => {
    mockUpsert.mockReset()
    mockSession.mockResolvedValue({ sub: 'admin@test.fr', role: 'admin' })
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('confirme un enregistrement réussi', async () => {
    mockUpsert.mockResolvedValue({ error: null })
    await expect(run()).resolves.toEqual({ ok: true })
  })

  it('renvoie et journalise le refus de la base', async () => {
    mockUpsert.mockResolvedValue({ error: { message: 'refus de la base' } })
    await expect(run()).resolves.toEqual({ ok: false, error: 'refus de la base' })
    expect(console.error).toHaveBeenCalledWith(`${name} : échec`, 'apt-1', 'refus de la base')
  })
})
