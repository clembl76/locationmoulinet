import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import InventoryManager from '@/components/admin/InventoryManager'
import type { ApartmentForInventory } from '@/lib/adminData'

// Les panneaux des installations et des clés sont les vrais composants
const mockUpdateInstallation = vi.fn()
const mockAddKey = vi.fn()

vi.mock('@/app/admin/inventory/actions', () => ({
  getInventoryForApartmentAction: vi.fn().mockResolvedValue([]),
  getAllItemsAction: vi.fn().mockResolvedValue([]),
  addInventoryItemAction: vi.fn(),
  updateInventoryItemAction: vi.fn(),
  deleteInventoryItemAction: vi.fn(),
  createCatalogItemAction: vi.fn(),
}))
vi.mock('@/app/admin/inventory/defaultActions', () => ({ fillDefaultAction: vi.fn() }))
vi.mock('@/app/admin/inventory/summaryActions', () => ({
  getInstallationAction: (id: string) => Promise.resolve({
    hot_water: `Eau ${id}`, heating: `Chauffage ${id}`, charges_type: 'forfait', meter_readings: null,
  }),
  updateInstallationAction: (...args: unknown[]) => mockUpdateInstallation(...args),
  updateChargesTypeAction: vi.fn(),
}))
vi.mock('@/app/admin/inventory/keysActions', () => ({
  getApartmentKeysAction: vi.fn().mockResolvedValue([]),
  getKeyTypesAction: vi.fn().mockResolvedValue(['Cave', 'Boite aux lettres']),
  addApartmentKeyAction: (...args: unknown[]) => mockAddKey(...args),
  updateApartmentKeyQuantityAction: vi.fn(),
  deleteApartmentKeyAction: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/components/admin/SurfacesEdl', () => ({ default: () => null }))
vi.mock('@/components/admin/ApartmentSummaryPanel', () => ({ default: () => null }))

const apartments: ApartmentForInventory[] = [
  { apartment_id: 'apt-a', apartment_number: '10', tenant_name: null, lease_id: null },
  { apartment_id: 'apt-b', apartment_number: '12', tenant_name: null, lease_id: null },
]

// Délai allongé : avec les vrais panneaux, ces parcours dépassent parfois 5 s quand toute la suite tourne
describe('InventoryManager — changement d’appartement pendant une saisie', { timeout: 20_000 }, () => {
  beforeEach(() => {
    mockUpdateInstallation.mockReset()
    mockAddKey.mockReset()
  })

  it('abandonne la saisie des installations de l’appartement précédent', async () => {
    const user = userEvent.setup()
    render(<InventoryManager apartments={apartments} initialAptId="apt-a" />)
    await user.click(await screen.findByRole('button', { name: 'Modifier' }))
    await user.type(screen.getByDisplayValue('Eau apt-a'), ' saisie en cours')

    await user.selectOptions(screen.getAllByRole('combobox')[0], 'apt-b')

    expect(await screen.findByText('Eau apt-b')).toBeInTheDocument()
    expect(screen.queryByDisplayValue(/apt-a/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).not.toBeInTheDocument()
    expect(mockUpdateInstallation).not.toHaveBeenCalled()
  })

  it('ferme le formulaire d’ajout de clé', async () => {
    const user = userEvent.setup()
    render(<InventoryManager apartments={apartments} initialAptId="apt-a" />)
    await screen.findByText('Aucune clé')
    await user.click(screen.getByRole('button', { name: '+ Ajouter' }))
    expect(screen.getByText('Type de clé')).toBeInTheDocument()

    await user.selectOptions(screen.getAllByRole('combobox')[0], 'apt-b')

    expect(await screen.findByText('Aucune clé')).toBeInTheDocument()
    expect(screen.queryByText('Type de clé')).not.toBeInTheDocument()
  })
})
