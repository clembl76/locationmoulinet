import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import NouveauBailForm from '@/app/admin/apartments/[number]/nouveau-bail/NouveauBailForm'

describe('NouveauBailForm — situation familiale', () => {
  it('propose les 5 statuts familiaux de la liste partagée, dont "Veuf/Veuve"', () => {
    render(<NouveauBailForm aptNumber="7" />)
    const label = screen.getByText('Situation familiale')
    const select = label.closest('div')!.querySelector('select')!
    const options = within(select).getAllByRole('option').map(o => o.textContent)
    expect(options).toEqual(['— Choisir —', 'Célibataire', 'Marié(e)', 'Pacsé(e)', 'Divorcé(e)', 'Veuf/Veuve'])
  })
})

describe('NouveauBailForm — accessibilité', () => {
  it('relie chaque libellé à son champ', () => {
    render(<NouveauBailForm aptNumber="7" />)
    expect(screen.getByLabelText(/Date de signature/)).toHaveAttribute('type', 'date')
    expect(screen.getByLabelText(/Type de bail/).tagName).toBe('SELECT')
    expect(screen.getByLabelText(/Caution/)).toHaveAttribute('type', 'number')
    expect(screen.getByLabelText(/Situation familiale/).tagName).toBe('SELECT')
    // Tous les champs visibles ont un libellé associé.
    document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input:not([type="checkbox"]), select')
      .forEach(c => expect(c.labels?.length).toBe(1))
  })
})
