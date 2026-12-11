import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ApartmentDetailData } from '@/components/ApartmentDetail'

vi.mock('@/context/LanguageContext', () => ({
  useLang: vi.fn(() => ({ lang: 'fr' })),
}))

const { default: ApartmentDetail } = await import('@/components/ApartmentDetail')

const apartment: ApartmentDetailData = {
  id: 'apt-30',
  number: '30',
  type: 'STUDIO',
  surface_area: 22.7,
  floor: 3,
  floor_label: null,
  orientation: 'Rue et Cour',
  description: 'Une pièce de vie principale avec coin repas/salon, coin nuit et coin cuisine équipée, une salle de bains avec wc.',
  rent_excluding_charges: 450,
  charges: 100,
  rent_including_charges: 550,
  buildings: { address: '9 rue du Moulinet, 76000 Rouen', short_name: 'Moulinet', charges_model: 'forfait_total' },
  leases: [],
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() =>
    Promise.resolve({ json: () => Promise.resolve({ photos: [], videos: [] }) } as Response)
  ))
})

describe('ApartmentDetail — rendu', () => {
  it('affiche le titre, le statut et les specs', async () => {
    render(<ApartmentDetail apartment={apartment} />)
    expect(screen.getByText('Studio')).toBeInTheDocument()
    expect(screen.getByText('Disponible')).toBeInTheDocument()
    expect(screen.getByText(/22\.7 m²/)).toBeInTheDocument()
    expect(screen.getByText(/9 rue du Moulinet/)).toBeInTheDocument()
    await waitFor(() => expect(fetch).toHaveBeenCalled())
  })

  it('affiche la description réelle de l\'appartement', async () => {
    render(<ApartmentDetail apartment={apartment} />)
    expect(screen.getByText(/coin repas\/salon/)).toBeInTheDocument()
    await waitFor(() => expect(fetch).toHaveBeenCalled())
  })

  it('affiche le loyer et le détail hors charges/charges', async () => {
    render(<ApartmentDetail apartment={apartment} />)
    expect(screen.getByText('550 €')).toBeInTheDocument()
    expect(screen.getByText(/450 €/)).toBeInTheDocument()
    expect(screen.getByText(/100 €/)).toBeInTheDocument()
    await waitFor(() => expect(fetch).toHaveBeenCalled())
  })

  it('révèle l\'email au clic sur "Nous contacter"', async () => {
    const user = userEvent.setup()
    render(<ApartmentDetail apartment={apartment} />)
    await user.click(screen.getByRole('button', { name: /nous contacter/i }))
    expect(screen.getByText('location.moulinet@gmail.com')).toBeInTheDocument()
  })

  it('affiche les conditions de location', async () => {
    render(<ApartmentDetail apartment={apartment} />)
    expect(screen.getByText(/Être étudiant/)).toBeInTheDocument()
    await waitFor(() => expect(fetch).toHaveBeenCalled())
  })
})

describe('ApartmentDetail — accordéon Quartier & commodités', () => {
  it('est ouvert par défaut et affiche le contenu du quartier', async () => {
    render(<ApartmentDetail apartment={apartment} />)
    expect(screen.getByText(/Quartier calme/)).toBeInTheDocument()
    await waitFor(() => expect(fetch).toHaveBeenCalled())
  })

  it('se referme au clic sur le titre', async () => {
    const user = userEvent.setup()
    render(<ApartmentDetail apartment={apartment} />)
    await user.click(screen.getByRole('button', { name: /quartier & commodités/i }))
    expect(screen.queryByText(/Quartier calme/)).not.toBeInTheDocument()
  })
})

describe('ApartmentDetail — statut loué', () => {
  it('affiche "Loué" quand un bail actif existe', async () => {
    render(<ApartmentDetail apartment={{ ...apartment, leases: [{ move_out_inspection_date: null }] }} />)
    expect(screen.getByText('Loué')).toBeInTheDocument()
    await waitFor(() => expect(fetch).toHaveBeenCalled())
  })
})

describe('ApartmentDetail — indisponibilité temporaire', () => {
  it('affiche le statut "Indisponible" et masque le bouton "Visiter"', async () => {
    render(<ApartmentDetail apartment={{ ...apartment, temporarily_unavailable: true }} />)
    expect(screen.getByText('Indisponible')).toBeInTheDocument()
    expect(screen.queryByText('Disponible')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Visiter' })).not.toBeInTheDocument()
    await waitFor(() => expect(fetch).toHaveBeenCalled())
  })

  it('affiche le bouton "Visiter" quand l\'appartement n\'est pas désactivé', async () => {
    render(<ApartmentDetail apartment={apartment} />)
    expect(screen.getByRole('link', { name: 'Visiter' })).toHaveAttribute('href', '/visiter')
    await waitFor(() => expect(fetch).toHaveBeenCalled())
  })

  it('reste "Loué" (et garde le bouton Visiter) si un bail actif existe, même désactivé', async () => {
    render(<ApartmentDetail apartment={{ ...apartment, temporarily_unavailable: true, leases: [{ move_out_inspection_date: null }] }} />)
    expect(screen.getByText('Loué')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Visiter' })).toBeInTheDocument()
    await waitFor(() => expect(fetch).toHaveBeenCalled())
  })
})

describe('ApartmentDetail — panne de Drive (listes en 502)', () => {
  const respond = (photos: Response | Promise<Response>, videos: Response | Promise<Response>) =>
    vi.stubGlobal('fetch', vi.fn((url: string) => Promise.resolve(url.startsWith('/api/photos/') ? photos : videos)))
  const failed = (body: unknown) => ({ ok: false, status: 502, json: () => Promise.resolve(body) }) as Response
  const galleryPlaceholder = (container: HTMLElement) => container.querySelector('[class*="h-[480px]"]')

  it('affiche le visuel de repli quand les deux listes répondent 502', async () => {
    respond(failed({ photos: [] }), failed({ videos: [] }))
    const { container } = render(<ApartmentDetail apartment={apartment} />)

    await waitFor(() => expect(galleryPlaceholder(container)).not.toHaveClass('animate-pulse'))
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(container.querySelector('video')).toBeNull()
  })

  it('affiche le visuel de repli quand les réponses 502 ne sont pas du JSON', async () => {
    const notJson = { ok: false, status: 502, json: () => Promise.reject(new SyntaxError('Unexpected token <')) } as Response
    respond(notJson, notJson)
    const { container } = render(<ApartmentDetail apartment={apartment} />)

    await waitFor(() => expect(galleryPlaceholder(container)).not.toHaveClass('animate-pulse'))
    expect(container.querySelector('video')).toBeNull()
  })

  it('garde les vidéos quand seule la liste des photos est en panne', async () => {
    const videos = { ok: true, status: 200, json: () => Promise.resolve({ videos: [{ id: 'video-du-site', name: 'a.mp4', src: '/api/videos/stream/video-du-site', mimeType: 'video/mp4' }] }) } as Response
    respond(failed({ photos: [] }), videos)
    const { container } = render(<ApartmentDetail apartment={apartment} />)

    await waitFor(() => expect(container.querySelector('video')).toHaveAttribute('src', '/api/videos/stream/video-du-site'))
  })
})

describe('ApartmentDetail — accessibilité', () => {
  const photos = [
    { id: 'p1', name: '30-1-salon.jpg', src: '/p1.jpg', thumb: '/t1.jpg' },
    { id: 'p2', name: '30-2-cuisine.jpg', src: '/p2.jpg', thumb: '/t2.jpg' },
  ]
  const videos = [{ id: 'v1', name: 'visite.mp4', src: '/v1.mp4', mimeType: 'video/mp4' }]

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn((url: string) => Promise.resolve({
      ok: true,
      json: () => Promise.resolve(url.startsWith('/api/photos/') ? { photos } : { videos }),
    } as Response)))
  })

  it("décrit la photo affichée par l'appartement et sa position, pas par le nom de fichier", async () => {
    render(<ApartmentDetail apartment={apartment} />)
    expect(await screen.findByAltText('Appartement 30 — photo 1/3')).toBeInTheDocument()
    expect(screen.queryByAltText('30-1-salon.jpg')).not.toBeInTheDocument()
  })

  it('nomme les miniatures, expose la sélection et nomme la vidéo', async () => {
    const user = userEvent.setup()
    const { container } = render(<ApartmentDetail apartment={apartment} />)
    const first = await screen.findByRole('button', { name: 'Afficher photo 1/3' })
    const video = screen.getByRole('button', { name: 'Afficher vidéo 3/3' })
    expect(first).toHaveAttribute('aria-pressed', 'true')
    expect(video).toHaveAttribute('aria-pressed', 'false')
    await user.click(video)
    expect(video).toHaveAttribute('aria-pressed', 'true')
    expect(container.querySelector('video')).toHaveAttribute('aria-label', 'Appartement 30 — vidéo 3/3')
  })

  it("place le bouton de l'accordéon dans le titre (et non l'inverse)", async () => {
    render(<ApartmentDetail apartment={apartment} />)
    const btn = screen.getByRole('button', { name: /quartier & commodités/i })
    expect(btn).toHaveAttribute('aria-expanded', 'true')
    expect(btn.closest('h2')).not.toBeNull()
    expect(btn.querySelector('h2')).toBeNull()
    await waitFor(() => expect(fetch).toHaveBeenCalled())
  })
})
