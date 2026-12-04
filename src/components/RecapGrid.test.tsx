import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import RecapGrid, { type RecapApartment } from '@/components/RecapGrid'

const apartment: RecapApartment = {
  id: 'apt-1',
  number: '30',
  type: 'STUDIO',
  surface_area: 22.7,
  mezzanine: false,
  rent_including_charges: 550,
  leases: [],
}

const answer = (response: Partial<Response>) =>
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(response as Response)))

afterEach(() => vi.unstubAllGlobals())

describe('RecapGrid — vignette', () => {
  it('affiche la première photo de l\'appartement', async () => {
    answer({ ok: true, status: 200, json: () => Promise.resolve({ photos: [{ src: '/api/photos/img/photo-du-site' }] }) })
    render(<RecapGrid apartments={[apartment]} />)

    expect(await screen.findByRole('img', { name: 'Apt 30' })).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('/api/photos/30')
  })

  it('garde le visuel de repli pour un appartement sans photo (200 avec liste vide)', async () => {
    answer({ ok: true, status: 200, json: () => Promise.resolve({ photos: [] }) })
    const { container } = render(<RecapGrid apartments={[apartment]} />)

    await waitFor(() => expect(container.querySelector('.animate-pulse')).toBeNull())
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('garde le visuel de repli quand la liste répond 502 avec { photos: [] }', async () => {
    answer({ ok: false, status: 502, json: () => Promise.resolve({ photos: [] }) })
    const { container } = render(<RecapGrid apartments={[apartment]} />)

    await waitFor(() => expect(container.querySelector('.animate-pulse')).toBeNull())
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByText('#30')).toBeInTheDocument()
  })

  it('garde le visuel de repli quand la réponse 502 n\'est pas du JSON', async () => {
    answer({ ok: false, status: 502, json: () => Promise.reject(new SyntaxError('Unexpected token <')) })
    const { container } = render(<RecapGrid apartments={[apartment]} />)

    await waitFor(() => expect(container.querySelector('.animate-pulse')).toBeNull())
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('affiche un message quand il n\'y a aucun appartement', () => {
    render(<RecapGrid apartments={[]} />)

    expect(screen.getByText('Aucun appartement disponible.')).toBeInTheDocument()
  })
})
