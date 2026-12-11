import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ApartmentsClient from '@/components/admin/ApartmentsClient'
import type { AdminApartment } from '@/lib/adminData'

const mockRouterPush = vi.fn()
const mockRouterRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockRouterPush, refresh: mockRouterRefresh }),
}))

function makeApt(overrides: Partial<AdminApartment>): AdminApartment {
  return {
    id: overrides.number ?? '1',
    number: '1',
    type: 'Studio',
    surface_area: 20,
    floor_label: 'Étage 1',
    rent_including_charges: 500,
    building_address: '1 rue du Moulin',
    building_short_name: 'Moulin',
    tenant_last_name: null,
    tenant_first_name: null,
    tenant_phone: null,
    tenant_email: null,
    lease_id: null,
    move_in_date: null,
    move_out_date: null,
    has_rent_this_month: false,
    paid_this_month: false,
    amount_expected_this_month: null,
    amount_received_this_month: null,
    ...overrides,
  }
}

const apartments: AdminApartment[] = [
  makeApt({ id: 'a3', number: '3', rent_including_charges: 550, tenant_last_name: 'Nguyen', tenant_first_name: 'Sarah', lease_id: 'lease-3', has_rent_this_month: true, paid_this_month: true }),
  makeApt({ id: 'a1', number: '1', rent_including_charges: 480, tenant_last_name: 'Dupont', tenant_first_name: 'Alice', lease_id: 'lease-1', has_rent_this_month: true, paid_this_month: false }),
  makeApt({ id: 'a2', number: '2' }),
  makeApt({ id: 'a4', number: '4', rent_including_charges: 600, tenant_last_name: 'Martin', tenant_first_name: 'Bob', lease_id: 'lease-4', move_out_date: '2026-10-31' }),
]

beforeEach(() => {
  mockRouterPush.mockReset()
  mockRouterRefresh.mockReset()
})

describe('ApartmentsClient — affichage', () => {
  it('affiche tous les appartements par défaut', () => {
    render(<ApartmentsClient apartments={apartments} initialStatus={null} mois="septembre" />)
    expect(screen.getByText('4 / 4')).toBeInTheDocument()
  })

  it('affiche "Vacant" pour un appartement sans locataire', () => {
    render(<ApartmentsClient apartments={apartments} initialStatus={null} mois="septembre" />)
    expect(screen.getByText('Vacant')).toBeInTheDocument()
  })

  it('affiche un message quand aucun appartement ne correspond aux filtres', () => {
    render(<ApartmentsClient apartments={[]} initialStatus={null} mois="septembre" />)
    expect(screen.getByText('Aucun appartement ne correspond aux filtres.')).toBeInTheDocument()
  })
})

describe('ApartmentsClient — filtre initial via initialStatus', () => {
  it('ne filtre que les disponibles quand initialStatus="available"', () => {
    render(<ApartmentsClient apartments={apartments} initialStatus="available" mois="septembre" />)
    expect(screen.getByText('1 / 4')).toBeInTheDocument()
    expect(screen.getByText('Vacant')).toBeInTheDocument()
  })

  it('ne filtre que les loués quand initialStatus="loue"', () => {
    render(<ApartmentsClient apartments={apartments} initialStatus="loue" mois="septembre" />)
    expect(screen.getByText('2 / 4')).toBeInTheDocument()
  })
})

describe('ApartmentsClient — filtres interactifs', () => {
  it('retire les appartements loués quand on désactive le filtre "Loué"', async () => {
    const user = userEvent.setup()
    render(<ApartmentsClient apartments={apartments} initialStatus={null} mois="septembre" />)

    await user.click(screen.getByRole('button', { name: 'Loué' }))

    expect(screen.getByText('2 / 4')).toBeInTheDocument()
  })

  it('retire les loyers non encaissés quand on désactive "Non encaissé"', async () => {
    const user = userEvent.setup()
    render(<ApartmentsClient apartments={apartments} initialStatus={null} mois="septembre" />)

    await user.click(screen.getByRole('button', { name: 'Non encaissé' }))

    expect(screen.getByText('3 / 4')).toBeInTheDocument()
    expect(screen.queryByText('Dupont')).not.toBeInTheDocument()
  })
})

describe('ApartmentsClient — tri', () => {
  it('trie par numéro croissant par défaut', () => {
    render(<ApartmentsClient apartments={apartments} initialStatus={null} mois="septembre" />)
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('1')
    expect(rows[3]).toHaveTextContent('4')
  })

  it('inverse l\'ordre au second clic sur la même colonne', async () => {
    const user = userEvent.setup()
    render(<ApartmentsClient apartments={apartments} initialStatus={null} mois="septembre" />)

    await user.click(screen.getByText('Appt'))
    await user.click(screen.getByText('Appt'))

    const rows = screen.getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('4')
  })

  it('trie par loyer CC/mois', async () => {
    const user = userEvent.setup()
    render(<ApartmentsClient apartments={apartments} initialStatus={null} mois="septembre" />)

    await user.click(screen.getByText('CC/mois'))

    const rows = screen.getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('1')
  })
})

describe('ApartmentsClient — navigation', () => {
  it('navigue vers la fiche appartement au clic sur une ligne', async () => {
    const user = userEvent.setup()
    render(<ApartmentsClient apartments={apartments} initialStatus={null} mois="septembre" />)

    await user.click(screen.getByText('Sarah Nguyen'))

    expect(mockRouterPush).toHaveBeenCalledWith('/admin/apartments/3')
  })
})

describe('ApartmentsClient — état du loyer du mois (payé / partiel / impayé)', () => {
  const partial = makeApt({
    id: 'a8', number: '8', tenant_last_name: 'Aidaoui', lease_id: 'lease-8',
    has_rent_this_month: true, paid_this_month: false,
    amount_expected_this_month: 440, amount_received_this_month: 188,
  })
  const paid = makeApt({
    id: 'a9', number: '9', tenant_last_name: 'Leroy', lease_id: 'lease-9',
    has_rent_this_month: true, paid_this_month: true,
    amount_expected_this_month: 1100, amount_received_this_month: 1100,
  })
  const unpaid = makeApt({
    id: 'a10', number: '10', tenant_last_name: 'Ben Salah', lease_id: 'lease-10',
    has_rent_this_month: true, paid_this_month: false,
    amount_expected_this_month: 550, amount_received_this_month: null,
  })

  it('affiche « Partiel » avec le montant reçu / attendu pour un loyer payé en partie (pas « Encaissé »)', () => {
    render(<ApartmentsClient apartments={[partial]} initialStatus={null} mois="octobre" />)
    expect(screen.getByText('Partiel — 188 € / 440 €')).toBeInTheDocument()
    expect(screen.queryByText('Encaissé', { selector: 'span' })).not.toBeInTheDocument()
  })

  it('affiche « Encaissé » pour un loyer soldé et « Non encaissé » pour un loyer sans versement', () => {
    render(<ApartmentsClient apartments={[paid, unpaid]} initialStatus={null} mois="octobre" />)
    expect(screen.getByText('Encaissé', { selector: 'span' })).toBeInTheDocument()
    expect(screen.getByText('Non encaissé', { selector: 'span' })).toBeInTheDocument()
  })

  it('un loyer partiel est rangé dans « Non encaissé » par le filtre', async () => {
    const user = userEvent.setup()
    render(<ApartmentsClient apartments={[partial, paid]} initialStatus={null} mois="octobre" />)
    await user.click(screen.getByRole('button', { name: 'Non encaissé' }))
    expect(screen.getByText('1 / 2')).toBeInTheDocument()
    expect(screen.queryByText('Partiel — 188 € / 440 €')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Non encaissé' }))
    await user.click(screen.getByRole('button', { name: 'Encaissé' }))
    expect(screen.getByText('Partiel — 188 € / 440 €')).toBeInTheDocument()
    expect(screen.queryByText('Leroy')).not.toBeInTheDocument()
  })
})

describe('ApartmentsClient — accessibilité', () => {
  it('donne un lien clavier vers chaque fiche appartement', () => {
    render(<ApartmentsClient apartments={apartments} initialStatus={null} mois="septembre" />)
    expect(screen.getByRole('link', { name: 'Appartement 3' })).toHaveAttribute('href', '/admin/apartments/3')
  })

  it('trie via des boutons et expose le tri courant (aria-sort)', async () => {
    const user = userEvent.setup()
    render(<ApartmentsClient apartments={apartments} initialStatus={null} mois="septembre" />)
    const apptBtn = screen.getByRole('button', { name: 'Appt' })
    expect(apptBtn.closest('th')).toHaveAttribute('aria-sort', 'ascending')
    await user.click(apptBtn)
    expect(apptBtn.closest('th')).toHaveAttribute('aria-sort', 'descending')
    const priceBtn = screen.getByRole('button', { name: 'CC/mois' })
    expect(priceBtn.closest('th')).not.toHaveAttribute('aria-sort')
    priceBtn.focus()
    await user.keyboard('{Enter}')
    expect(priceBtn.closest('th')).toHaveAttribute('aria-sort', 'ascending')
    expect(apptBtn.closest('th')).not.toHaveAttribute('aria-sort')
  })

  it("expose l'état des filtres (aria-pressed)", async () => {
    const user = userEvent.setup()
    render(<ApartmentsClient apartments={apartments} initialStatus={null} mois="septembre" />)
    const loue = screen.getByRole('button', { name: 'Loué' })
    expect(loue).toHaveAttribute('aria-pressed', 'true')
    await user.click(loue)
    expect(loue).toHaveAttribute('aria-pressed', 'false')
  })
})
