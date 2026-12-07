import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import EdlFigeView from '@/components/admin/EdlFigeView'
import { updateDepositNotesAction } from '@/app/admin/inventory/summaryActions'
import { updateInventoryNotesExitAction } from '@/app/admin/inventory/actions'

vi.mock('@/app/admin/inventory/summaryActions', () => ({
  updateChargesTypeAction: vi.fn(),
  updateDepositNotesAction: vi.fn(),
  updateTenantNotesExitAction: vi.fn(),
}))
vi.mock('@/app/admin/inventory/actions', () => ({ updateInventoryNotesExitAction: vi.fn() }))
vi.mock('@/app/admin/inventory/surfacesActions', () => ({ updateSurfaceNotesExitAction: vi.fn() }))
vi.mock('@/app/admin/inventory/edlFigePdfActions', () => ({ generateEdlFigePdfAction: vi.fn() }))

import * as summary from '@/app/admin/inventory/summaryActions'
import * as surfaces from '@/app/admin/inventory/surfacesActions'

function renderView() {
  return render(
    <EdlFigeView
      apt={{ apartment_id: 'apt-1', apartment_number: '7', tenant_name: 'Alice', tenant_last_name: 'Dupont', lease_id: 'lease-1' }}
      leaseDates={{ move_in_date: '2024-09-01', move_out_date: '2025-06-30', deposit: 750 }}
      installation={{ hot_water: null, heating: null, charges_type: 'compteurs', meter_readings: 'Ancien relevé', deposit_notes: 'Ancienne caution', tenant_notes_exit: 'Ancienne réserve' }}
      keys={[]}
      inventory={[{ id: 'i1', item_id: 'item-1', room: 'Salon', quantity: 1, condition: null, notes: null, notes_exit: 'Ancien inventaire', item_name: 'Canapé', item_category: 'Meuble ou objet', item_reference_url: null, item_unit_price: null, item_labor_cost: null }]}
      surfaces={[{ id: 's1', surface: 'Sol', room: 'Salon', material: null, condition: null, notes: null, notes_exit: 'Ancienne surface' }]}
      header={null}
    />,
  )
}

async function toggleSection(user: UserEvent, title: RegExp) {
  await user.click(screen.getByRole('button', { name: title }))
}

const FIELDS = [
  ['commentaire d’inventaire', 'Ancien inventaire', /Inventaire/],
  ['commentaire de surface', 'Ancienne surface', /Surfaces & équipements/],
  ['relevé des consommations', 'Ancien relevé', /Installations/],
  ['notes de caution', 'Ancienne caution', /Signatures/],
  ['réserves du locataire', 'Ancienne réserve', /Signatures/],
] as const

beforeEach(() => {
  for (const action of [
    summary.updateChargesTypeAction, summary.updateDepositNotesAction, summary.updateTenantNotesExitAction,
    updateInventoryNotesExitAction, surfaces.updateSurfaceNotesExitAction,
  ]) {
    vi.mocked(action).mockReset().mockResolvedValue({ ok: true })
  }
})

describe.each(FIELDS)('EdlFigeView — %s conservé à l’écran', (_label, initial, section) => {
  async function edit() {
    const user = userEvent.setup()
    renderView()
    await user.click(screen.getByRole('button', { name: 'Sortie' }))
    const area = screen.getByDisplayValue(initial)
    await user.clear(area)
    await user.type(area, 'Nouveau texte')
    await user.tab()
    return user
  }

  it('après avoir replié puis rouvert la section', async () => {
    const user = await edit()
    await toggleSection(user, section)
    expect(screen.queryByDisplayValue('Nouveau texte')).not.toBeInTheDocument()
    await toggleSection(user, section)
    expect(screen.getByDisplayValue('Nouveau texte')).toBeInTheDocument()
  })

  it('après un passage en « Entrée » puis retour en « Sortie »', async () => {
    const user = await edit()
    await user.click(screen.getByRole('button', { name: 'Entrée' }))
    await user.click(screen.getByRole('button', { name: 'Sortie' }))
    expect(screen.getByDisplayValue('Nouveau texte')).toBeInTheDocument()
  })
})

describe('EdlFigeView — enregistrement en échec ou en cours', () => {
  it('conserve la saisie et le message après repli, et permet de réessayer', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(updateInventoryNotesExitAction).mockResolvedValueOnce({ ok: false, error: 'refus de la base' })
    const user = userEvent.setup()
    renderView()
    await user.click(screen.getByRole('button', { name: 'Sortie' }))
    await user.type(screen.getByDisplayValue('Ancien inventaire'), ' modifié')
    await user.tab()
    await toggleSection(user, /Inventaire/)
    await toggleSection(user, /Inventaire/)
    const area = screen.getByDisplayValue('Ancien inventaire modifié')
    expect(within(area.closest('td')!).getByText('Enregistrement impossible : refus de la base')).toBeInTheDocument()

    await user.click(area)
    await user.tab()
    expect(updateInventoryNotesExitAction).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(/Enregistrement impossible/)).not.toBeInTheDocument()
    log.mockRestore()
  })

  it('affiche le résultat d’un enregistrement terminé pendant le repli', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    let finish!: (result: { ok: false; error: string }) => void
    vi.mocked(updateDepositNotesAction).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const user = userEvent.setup()
    renderView()
    await user.click(screen.getByRole('button', { name: 'Sortie' }))
    await user.type(screen.getByDisplayValue('Ancienne caution'), ' modifiée')
    await toggleSection(user, /Signatures/)
    await act(async () => finish({ ok: false, error: 'refus de la base' }))
    await toggleSection(user, /Signatures/)
    expect(screen.getByText('Enregistrement impossible : refus de la base')).toBeInTheDocument()
    expect(screen.queryByText('Enregistrement…')).not.toBeInTheDocument()
    log.mockRestore()
  })
})
