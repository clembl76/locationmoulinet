import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import InventoryManager from '@/components/admin/InventoryManager'
import type { ApartmentForInventory } from '@/lib/adminData'

// ─── Mocks modules ────────────────────────────────────────────────────────────

const mockGetInventory = vi.fn()
const mockGetAllItems = vi.fn()
const mockFillDefault = vi.fn()
const mockAddItem = vi.fn()

vi.mock('@/app/admin/inventory/actions', () => ({
  getInventoryForApartmentAction: (...args: unknown[]) => mockGetInventory(...args),
  getAllItemsAction: (...args: unknown[]) => mockGetAllItems(...args),
  addInventoryItemAction: (...args: unknown[]) => mockAddItem(...args),
  updateInventoryItemAction: vi.fn(),
  deleteInventoryItemAction: vi.fn(),
  createCatalogItemAction: vi.fn(),
}))

vi.mock('@/app/admin/inventory/defaultActions', () => ({
  fillDefaultAction: (...args: unknown[]) => mockFillDefault(...args),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

vi.mock('@/components/admin/SurfacesEdl', () => ({
  default: () => <div data-testid="surfaces-edl" />,
}))

vi.mock('@/components/admin/ApartmentSummaryPanel', () => ({
  default: () => <div data-testid="summary-panel" />,
}))

vi.mock('@/components/admin/ApartmentKeysPanel', () => ({
  default: () => <div data-testid="keys-panel" />,
}))

vi.mock('@/components/admin/ApartmentInstallationPanel', () => ({
  default: () => <div data-testid="installation-panel" />,
}))

// ─── Données de test ───────────────────────────────────────────────────────────

const apartments: ApartmentForInventory[] = [
  {
    apartment_id: 'apt-1',
    apartment_number: '7',
    tenant_name: 'Dupont Marie',
    lease_id: 'lease-1',
  },
]

const vacantApartments: ApartmentForInventory[] = [
  {
    apartment_id: 'apt-2',
    apartment_number: '1',
    tenant_name: null,
    lease_id: null,
  },
]

// ─── Tests ─────────────────────────────────────────────────────────────────────

describe('InventoryManager — sélecteur appartement', () => {
  beforeEach(() => {
    mockGetAllItems.mockResolvedValue([])
    mockGetInventory.mockResolvedValue([])
  })

  it('affiche le sélecteur d\'appartement', () => {
    render(<InventoryManager apartments={apartments} />)
    expect(screen.getByRole('combobox')).toBeInTheDocument()
    expect(screen.getByText(/Sélectionner un appartement/)).toBeInTheDocument()
  })

  it('n\'affiche pas le bouton "Remplir par défaut" sans sélection', () => {
    render(<InventoryManager apartments={apartments} />)
    expect(screen.queryByRole('button', { name: /Remplir par défaut/ })).not.toBeInTheDocument()
  })

  it('affiche le bouton "Remplir par défaut" après sélection d\'un appartement', async () => {
    const user = userEvent.setup()
    render(<InventoryManager apartments={apartments} />)
    await user.selectOptions(screen.getByRole('combobox'), 'apt-1')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Remplir par défaut/ })).toBeInTheDocument()
    )
  })

  it('affiche aussi le bouton "Figer l\'EDL" après sélection', async () => {
    const user = userEvent.setup()
    render(<InventoryManager apartments={apartments} />)
    await user.selectOptions(screen.getByRole('combobox'), 'apt-1')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Figer l'EDL/ })).toBeInTheDocument()
    )
  })
})

describe('InventoryManager — bouton Remplir par défaut', () => {
  beforeEach(() => {
    mockGetAllItems.mockResolvedValue([])
    mockGetInventory.mockResolvedValue([])
    mockFillDefault.mockResolvedValue({ ok: true })
  })

  async function selectApartment() {
    const user = userEvent.setup()
    render(<InventoryManager apartments={apartments} />)
    await user.selectOptions(screen.getByRole('combobox'), 'apt-1')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Remplir par défaut/ })).toBeInTheDocument()
    )
    return user
  }

  it('appelle fillDefaultAction avec l\'id de l\'appartement', async () => {
    const user = await selectApartment()
    await user.click(screen.getByRole('button', { name: /Remplir par défaut/ }))
    await waitFor(() => expect(mockFillDefault).toHaveBeenCalledWith('apt-1'))
  })

  it('recharge l\'inventaire après succès', async () => {
    mockGetInventory.mockResolvedValue([])
    const user = await selectApartment()
    const initialCallCount = mockGetInventory.mock.calls.length
    await user.click(screen.getByRole('button', { name: /Remplir par défaut/ }))
    await waitFor(() =>
      expect(mockGetInventory.mock.calls.length).toBeGreaterThan(initialCallCount)
    )
  })

  it('affiche une erreur si fillDefaultAction échoue', async () => {
    mockFillDefault.mockResolvedValue({ ok: false, error: 'FK violation' })
    const user = await selectApartment()
    await user.click(screen.getByRole('button', { name: /Remplir par défaut/ }))
    await waitFor(() => expect(screen.getByText('FK violation')).toBeInTheDocument())
  })

  it('désactive le bouton pendant le remplissage', async () => {
    let resolve: (v: { ok: boolean }) => void
    mockFillDefault.mockReturnValue(new Promise(r => { resolve = r }))
    const user = await selectApartment()
    await user.click(screen.getByRole('button', { name: /Remplir par défaut/ }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Remplissage/ })).toBeDisabled()
    )
    resolve!({ ok: true })
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Remplissage/ })).not.toBeInTheDocument()
    )
  })

  it('efface l\'erreur précédente quand un nouvel appartement est sélectionné', async () => {
    mockFillDefault.mockResolvedValue({ ok: false, error: 'Erreur' })
    const user = await selectApartment()
    await user.click(screen.getByRole('button', { name: /Remplir par défaut/ }))
    await waitFor(() => expect(screen.getByText('Erreur')).toBeInTheDocument())
    // Resélectionner le même appartement remet fillError à vide
    await user.selectOptions(screen.getByRole('combobox'), '')
    await waitFor(() => expect(screen.queryByText('Erreur')).not.toBeInTheDocument())
  })
})

describe('InventoryManager — appartement vacant (sans bail actif)', () => {
  beforeEach(() => {
    mockGetAllItems.mockResolvedValue([])
    mockGetInventory.mockResolvedValue([])
  })

  it('affiche "Vacant" dans le label d\'un appartement sans locataire', () => {
    render(<InventoryManager apartments={vacantApartments} />)
    expect(screen.getByText(/Apt 1 — Vacant/)).toBeInTheDocument()
  })

  it('n\'affiche pas ApartmentSummaryPanel pour un appartement vacant', async () => {
    const user = userEvent.setup()
    render(<InventoryManager apartments={vacantApartments} />)
    await user.selectOptions(screen.getByRole('combobox'), 'apt-2')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Figer l'EDL/ })).toBeInTheDocument()
    )
    expect(screen.queryByTestId('summary-panel')).not.toBeInTheDocument()
  })

  it('affiche les boutons d\'action pour un appartement vacant', async () => {
    const user = userEvent.setup()
    render(<InventoryManager apartments={vacantApartments} />)
    await user.selectOptions(screen.getByRole('combobox'), 'apt-2')
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Figer l'EDL/ })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Remplir par défaut/ })).toBeInTheDocument()
    })
  })
})

describe('InventoryManager — chargement de l’inventaire', () => {
  const two = [...apartments, ...vacantApartments]
  const row = (id: string, name: string) => ({
    id, item_id: id, item_name: name, item_category: 'Meuble ou objet', room: 'Chambre',
    quantity: 1, condition: null, notes: null, item_unit_price: null, item_reference_url: null,
  })

  beforeEach(() => {
    mockGetAllItems.mockResolvedValue([])
    mockGetInventory.mockReset()
  })

  it('charge l’inventaire de l’appartement pré-sélectionné par l’URL', async () => {
    mockGetInventory.mockResolvedValue([row('r1', 'Lit')])
    render(<InventoryManager apartments={two} initialAptId="apt-1" />)
    expect(await screen.findByText('Lit')).toBeInTheDocument()
    expect(mockGetInventory).toHaveBeenCalledWith('apt-1')
  })

  it('ignore la réponse en retard de l’appartement précédent', async () => {
    const user = userEvent.setup()
    let resolveFirst!: (rows: unknown[]) => void
    mockGetInventory.mockImplementation((id: string) => id === 'apt-1'
      ? new Promise(resolve => { resolveFirst = resolve })
      : Promise.resolve([row('r2', 'Chaise')]))
    render(<InventoryManager apartments={two} />)
    await user.selectOptions(screen.getByRole('combobox'), 'apt-1')
    await user.selectOptions(screen.getAllByRole('combobox')[0], 'apt-2')
    expect(await screen.findByText('Chaise')).toBeInTheDocument()
    await act(async () => resolveFirst([row('r1', 'Lit')]))
    expect(screen.getByText('Chaise')).toBeInTheDocument()
    expect(screen.queryByText('Lit')).not.toBeInTheDocument()
  })

  it('affiche et journalise l’erreur de chargement', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockGetInventory.mockRejectedValue(new Error('réseau coupé'))
    render(<InventoryManager apartments={two} initialAptId="apt-1" />)
    expect(await screen.findByText(/Impossible de charger.*réseau coupé/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ Ajouter un item' })).not.toBeInTheDocument()
    expect(log).toHaveBeenCalled()
    log.mockRestore()
  })

  it('reprend la pièce par défaut quand l’item choisi change', async () => {
    const user = userEvent.setup()
    mockGetInventory.mockResolvedValue([])
    mockGetAllItems.mockResolvedValue([
      { id: 'i1', name: 'Lit', category: 'Meuble ou objet', default_room: 'Chambre', reference_url: null, unit_price: null, labor_cost: null },
      { id: 'i2', name: 'Four', category: 'Appareil électrique', default_room: 'Cuisine', reference_url: null, unit_price: null, labor_cost: null },
    ])
    render(<InventoryManager apartments={two} initialAptId="apt-1" />)
    await user.click(await screen.findByRole('button', { name: '+ Ajouter un item' }))
    await user.selectOptions(screen.getByRole('listbox'), 'i2')
    expect(screen.getByDisplayValue('Cuisine')).toBeInTheDocument()
  })

  it('préremplit la pièce par défaut du premier item à l’ouverture', async () => {
    const user = userEvent.setup()
    mockGetInventory.mockResolvedValue([])
    mockGetAllItems.mockResolvedValue([
      { id: 'i2', name: 'Four', category: 'Appareil électrique', default_room: 'Cuisine', reference_url: null, unit_price: null, labor_cost: null },
    ])
    render(<InventoryManager apartments={apartments} initialAptId="apt-1" />)
    await user.click(await screen.findByRole('button', { name: '+ Ajouter un item' }))
    expect(screen.getByDisplayValue('Cuisine')).toBeInTheDocument()
  })
})

describe('InventoryManager — liste unique des pièces', () => {
  const variant = { id: 'i9', name: 'Accroche', category: 'Meuble ou objet', default_room: 'Indifférent', reference_url: null, unit_price: null, labor_cost: null }

  async function openForm() {
    const user = userEvent.setup()
    mockGetInventory.mockResolvedValue([])
    mockGetAllItems.mockResolvedValue([variant])
    mockAddItem.mockReset()
    render(<InventoryManager apartments={apartments} initialAptId="apt-1" />)
    await user.click(await screen.findByRole('button', { name: '+ Ajouter un item' }))
    return user
  }

  it('affiche et enregistre « Partout » pour une ancienne variante', async () => {
    const user = await openForm()
    mockAddItem.mockResolvedValue({ ok: true })
    expect(screen.queryByText('Indifférent')).not.toBeInTheDocument()
    expect(screen.getByDisplayValue('Partout')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '+ Ajouter' }))
    expect(mockAddItem).toHaveBeenCalledWith('apt-1', 'i9', 'Partout', 1, 'Bon état', null)
  })

  it('affiche et journalise un ajout refusé, formulaire conservé', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = await openForm()
    mockAddItem.mockResolvedValue({ ok: false, error: 'valeur refusée' })
    await user.click(screen.getByRole('button', { name: '+ Ajouter' }))
    expect(await screen.findByText('Ajout impossible : valeur refusée')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '+ Ajouter' })).toBeEnabled()
    expect(log).toHaveBeenCalled()
    log.mockRestore()
  })
})

describe('InventoryManager — accessibilité', () => {
  const two = [...apartments, ...vacantApartments]
  const row = {
    id: 'r1', item_id: 'r1', item_name: 'Lit', item_category: 'Meuble ou objet', room: 'Chambre',
    quantity: 1, condition: null, notes: null, item_unit_price: null, item_reference_url: 'https://exemple.fr/lit',
  }

  beforeEach(() => {
    mockGetAllItems.mockResolvedValue([
      { id: 'i1', name: 'Lit', category: 'Meuble ou objet', default_room: 'Chambre', reference_url: null, unit_price: null, labor_cost: null },
    ])
    mockGetInventory.mockReset()
    mockGetInventory.mockResolvedValue([row])
  })

  it("relie le libellé du sélecteur d'appartement", () => {
    render(<InventoryManager apartments={two} />)
    expect(screen.getByLabelText('Appartement').tagName).toBe('SELECT')
  })

  it("nomme les champs d'une ligne d'inventaire et sa suppression", async () => {
    render(<InventoryManager apartments={two} initialAptId="apt-1" />)
    expect(await screen.findByRole('combobox', { name: 'Pièce — Lit' })).toHaveValue('Chambre')
    expect(screen.getByRole('spinbutton', { name: 'Quantité — Lit' })).toHaveValue(1)
    expect(screen.getByRole('combobox', { name: 'État — Lit' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Commentaire — Lit' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Supprimer Lit' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /réf de Lit \(nouvel onglet\)/ })).toHaveAttribute('target', '_blank')
  })

  it('nomme les filtres et relie les libellés du formulaire d\'ajout', async () => {
    const user = userEvent.setup()
    render(<InventoryManager apartments={two} initialAptId="apt-1" />)
    await screen.findByText('Lit', { selector: 'p' })
    expect(screen.getByRole('textbox', { name: "Filtrer par nom d'item" })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Filtrer par pièce' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Filtrer par catégorie' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '+ Ajouter un item' }))
    expect(screen.getByLabelText('Item')).toHaveAttribute('type', 'text')
    expect(screen.getByRole('listbox', { name: 'Item à ajouter' })).toBeInTheDocument()
    expect(screen.getAllByLabelText('Pièce').some(el => el.tagName === 'SELECT')).toBe(true)
  })
})
