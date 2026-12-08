import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PendingQuittancesButton from '@/components/admin/PendingQuittancesButton'
import type { PendingQuittanceRent } from '@/lib/pendingQuittances'

const mockGeneratePending = vi.fn()

vi.mock('@/app/admin/payments/quittancesActions', () => ({
  generatePendingQuittancesAction: (...args: unknown[]) => mockGeneratePending(...args),
}))

const rents: PendingQuittanceRent[] = [
  { rent_id: 'r1', lease_id: 'l1', year: 2026, month: 12, amount_received: 820.5, apartment_number: '7', tenant_name: 'Sarah NGUYEN' },
  { rent_id: 'r2', lease_id: 'l2', year: 2026, month: 12, amount_received: 400, apartment_number: '3', tenant_name: 'Bob MARTIN' },
]

beforeEach(() => {
  mockGeneratePending.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('PendingQuittancesButton — affichage', () => {
  it('affiche le compteur des loyers en attente', () => {
    render(<PendingQuittancesButton pending={rents} />)
    expect(screen.getByRole('button', { name: 'Générer les quittances en attente (2)' })).toBeEnabled()
    expect(screen.getByText('2 loyers reçus sans quittance.')).toBeInTheDocument()
  })

  it('accorde le singulier', () => {
    render(<PendingQuittancesButton pending={[rents[0]]} />)
    expect(screen.getByText('1 loyer reçu sans quittance.')).toBeInTheDocument()
  })

  it('désactive le bouton quand rien n\'est en attente', () => {
    render(<PendingQuittancesButton pending={[]} />)
    expect(screen.getByRole('button', { name: 'Générer les quittances en attente (0)' })).toBeDisabled()
    expect(screen.getByText('Aucun loyer reçu en attente de quittance.')).toBeInTheDocument()
  })
})

describe('PendingQuittancesButton — confirmation', () => {
  it('liste les loyers concernés avec le montant reçu avant de lancer', async () => {
    const user = userEvent.setup()
    render(<PendingQuittancesButton pending={rents} />)
    await user.click(screen.getByRole('button', { name: /Générer les quittances en attente/ }))

    expect(screen.getByText('Apt 7 — Sarah NGUYEN · Décembre 2026')).toBeInTheDocument()
    expect(screen.getByText('820.50 €')).toBeInTheDocument()
    expect(screen.getByText('Apt 3 — Bob MARTIN · Décembre 2026')).toBeInTheDocument()
    expect(mockGeneratePending).not.toHaveBeenCalled()
  })

  it('Annuler referme la liste sans rien générer', async () => {
    const user = userEvent.setup()
    render(<PendingQuittancesButton pending={rents} />)
    await user.click(screen.getByRole('button', { name: /Générer les quittances en attente/ }))
    await user.click(screen.getByRole('button', { name: 'Annuler' }))

    expect(screen.queryByText('Apt 7 — Sarah NGUYEN · Décembre 2026')).not.toBeInTheDocument()
    expect(mockGeneratePending).not.toHaveBeenCalled()
  })
})

describe('PendingQuittancesButton — génération', () => {
  it('envoie les loyers confirmés et affiche le récapitulatif', async () => {
    const user = userEvent.setup()
    mockGeneratePending.mockResolvedValue({ generated: [{ ...rents[0], filename: 'f.pdf' }, { ...rents[1], filename: 'g.pdf' }], failures: [] })
    render(<PendingQuittancesButton pending={rents} />)
    await user.click(screen.getByRole('button', { name: /Générer les quittances en attente/ }))
    await user.click(screen.getByRole('button', { name: 'Confirmer la génération (2)' }))

    await waitFor(() => expect(screen.getByText('Générées : 2')).toBeInTheDocument())
    expect(mockGeneratePending).toHaveBeenCalledWith(['r1', 'r2'])
    expect(screen.queryByText(/Échecs/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Confirmer/ })).not.toBeInTheDocument()
  })

  it('affiche la liste des échecs avec leur motif', async () => {
    const user = userEvent.setup()
    mockGeneratePending.mockResolvedValue({
      generated: [{ ...rents[1], filename: 'g.pdf' }],
      failures: [{ ...rents[0], error: 'invalid_grant' }],
    })
    render(<PendingQuittancesButton pending={rents} />)
    await user.click(screen.getByRole('button', { name: /Générer les quittances en attente/ }))
    await user.click(screen.getByRole('button', { name: 'Confirmer la génération (2)' }))

    await waitFor(() => expect(screen.getByText('Échecs : 1')).toBeInTheDocument())
    expect(screen.getByText('Générées : 1')).toBeInTheDocument()
    expect(screen.getByText('Apt 7 — Sarah NGUYEN · Décembre 2026 : invalid_grant')).toBeInTheDocument()
  })

  it('affiche l\'erreur si l\'action échoue entièrement', async () => {
    const user = userEvent.setup()
    mockGeneratePending.mockRejectedValue(new Error('Accès refusé'))
    render(<PendingQuittancesButton pending={rents} />)
    await user.click(screen.getByRole('button', { name: /Générer les quittances en attente/ }))
    await user.click(screen.getByRole('button', { name: 'Confirmer la génération (2)' }))

    expect(await screen.findByText('Génération impossible : Accès refusé')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirmer la génération (2)' })).toBeEnabled()
    expect(console.error).toHaveBeenCalled()
  })

  it('erreur non-Error : message générique', async () => {
    const user = userEvent.setup()
    mockGeneratePending.mockRejectedValue('boom')
    render(<PendingQuittancesButton pending={rents} />)
    await user.click(screen.getByRole('button', { name: /Générer les quittances en attente/ }))
    await user.click(screen.getByRole('button', { name: 'Confirmer la génération (2)' }))

    expect(await screen.findByText('Génération impossible : Erreur inconnue')).toBeInTheDocument()
  })

  it('affiche « Génération en cours… » pendant le traitement', async () => {
    const user = userEvent.setup()
    let resolve!: (v: unknown) => void
    mockGeneratePending.mockReturnValue(new Promise(r => { resolve = r }))
    render(<PendingQuittancesButton pending={rents} />)
    await user.click(screen.getByRole('button', { name: /Générer les quittances en attente/ }))
    await user.click(screen.getByRole('button', { name: 'Confirmer la génération (2)' }))

    expect(await screen.findByRole('button', { name: 'Génération en cours…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled()
    resolve({ generated: [], failures: [] })
    await waitFor(() => expect(screen.getByText('Générées : 0')).toBeInTheDocument())
  })
})
