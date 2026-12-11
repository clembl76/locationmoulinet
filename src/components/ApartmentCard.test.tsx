import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import type { Apartment } from '@/components/ApartmentCard'

vi.mock('@/context/LanguageContext', () => ({
  useLang: vi.fn(() => ({ lang: 'fr' })),
}))

const { default: ApartmentCard } = await import('@/components/ApartmentCard')
const { useLang } = await import('@/context/LanguageContext')

const baseApartment: Apartment = {
  id: 'apt-1',
  number: '30',
  type: 'STUDIO',
  surface_area: 22.7,
  floor: 3,
  floor_label: null,
  rent_including_charges: 550,
  buildings: { address: '9 rue du Moulinet, 76000 Rouen', short_name: 'Moulinet' },
  leases: [],
}

beforeEach(() => {
  vi.mocked(useLang).mockReturnValue({ lang: 'fr' })
  vi.stubGlobal('fetch', vi.fn(() =>
    Promise.resolve({ json: () => Promise.resolve({ photos: [] }) } as Response)
  ))
})

async function flush() {
  await waitFor(() => expect(fetch).toHaveBeenCalled())
}

describe('ApartmentCard — rendu', () => {
  it('affiche le numéro, le type, la surface, l\'étage et le loyer', async () => {
    render(<ApartmentCard apartment={baseApartment} />)
    expect(screen.getByText(/Appartement 30/i)).toBeInTheDocument()
    expect(screen.getByText(/Studio · 22\.7 m² · Étage 3/)).toBeInTheDocument()
    expect(screen.getByText('550 €')).toBeInTheDocument()
    await flush()
  })

  it('pointe vers la fiche appartement', async () => {
    render(<ApartmentCard apartment={baseApartment} />)
    expect(screen.getByRole('link')).toHaveAttribute('href', '/apartments/30')
    await flush()
  })

  it('affiche le badge "Disponible" quand il n\'y a aucun bail', async () => {
    render(<ApartmentCard apartment={baseApartment} />)
    expect(screen.getByText('Disponible')).toBeInTheDocument()
    await flush()
  })

  it('affiche le badge "Loué" quand un bail actif existe', async () => {
    render(<ApartmentCard apartment={{ ...baseApartment, leases: [{ move_out_inspection_date: null }] }} />)
    expect(screen.getByText('Loué')).toBeInTheDocument()
    await flush()
  })

  it('utilise le libellé "RDC" pour l\'étage 0 sans floor_label', async () => {
    render(<ApartmentCard apartment={{ ...baseApartment, floor: 0 }} />)
    expect(screen.getByText(/RDC/)).toBeInTheDocument()
    await flush()
  })

  it('affiche les textes en anglais quand lang="en"', async () => {
    vi.mocked(useLang).mockReturnValue({ lang: 'en' })
    render(<ApartmentCard apartment={baseApartment} />)
    expect(screen.getByText(/Apartment 30/i)).toBeInTheDocument()
    expect(screen.getByText('Available')).toBeInTheDocument()
    await flush()
  })
})

describe('ApartmentCard — indisponibilité temporaire', () => {
  it('affiche le badge "Indisponible" quand l\'appartement est désactivé temporairement', async () => {
    render(<ApartmentCard apartment={{ ...baseApartment, temporarily_unavailable: true }} />)
    expect(screen.getByText('Indisponible')).toBeInTheDocument()
    expect(screen.queryByText('Disponible')).not.toBeInTheDocument()
    await flush()
  })

  it('affiche "Unavailable" en anglais', async () => {
    vi.mocked(useLang).mockReturnValue({ lang: 'en' } as ReturnType<typeof useLang>)
    render(<ApartmentCard apartment={{ ...baseApartment, temporarily_unavailable: true }} />)
    expect(screen.getByText('Unavailable')).toBeInTheDocument()
    await flush()
  })

  it('reste "Loué" si un bail actif existe, même désactivé', async () => {
    render(<ApartmentCard apartment={{ ...baseApartment, temporarily_unavailable: true, leases: [{ move_out_inspection_date: null }] }} />)
    expect(screen.getByText('Loué')).toBeInTheDocument()
    expect(screen.queryByText('Indisponible')).not.toBeInTheDocument()
    await flush()
  })

  it('reste cliquable vers la fiche (toujours visible sur le site vitrine)', async () => {
    render(<ApartmentCard apartment={{ ...baseApartment, temporarily_unavailable: true }} />)
    expect(screen.getByRole('link')).toHaveAttribute('href', '/apartments/30')
    await flush()
  })
})

describe('ApartmentCard — panne de Drive (liste des photos en 502)', () => {
  const answer = (init: { json: () => Promise<unknown> }) =>
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: false, status: 502, ...init } as Response)))

  it('garde le visuel de repli quand la liste répond 502 avec { photos: [] }', async () => {
    answer({ json: () => Promise.resolve({ photos: [] }) })
    const { container } = render(<ApartmentCard apartment={baseApartment} />)

    await waitFor(() => expect(container.querySelector('.animate-pulse')).toBeNull())
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(container.querySelector('svg.text-teal')).toBeInTheDocument()
  })

  it('garde le visuel de repli quand la réponse 502 n\'est pas du JSON', async () => {
    answer({ json: () => Promise.reject(new SyntaxError('Unexpected token <')) })
    const { container } = render(<ApartmentCard apartment={baseApartment} />)

    await waitFor(() => expect(container.querySelector('.animate-pulse')).toBeNull())
    expect(container.querySelector('svg.text-teal')).toBeInTheDocument()
  })
})

describe('ApartmentCard — accessibilité', () => {
  it('rend la photo de couverture décorative (alt vide) : le lien porte déjà le nom', async () => {
    vi.stubGlobal('fetch', vi.fn(() =>
      Promise.resolve({ json: () => Promise.resolve({ photos: [{ id: 'p1', name: '30-1-salon.jpg', src: '/p1.jpg', thumb: '/t1.jpg' }] }) } as Response)
    ))
    const { container } = render(<ApartmentCard apartment={baseApartment} />)
    await waitFor(() => expect(container.querySelector('img')).not.toBeNull())
    expect(container.querySelector('img')).toHaveAttribute('alt', '')
    expect(screen.getByRole('link')).toHaveAccessibleName(/Appartement 30/)
  })
})
