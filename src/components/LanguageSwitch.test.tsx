import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const mockSetLang = vi.fn()

vi.mock('@/context/LanguageContext', () => ({
  useLang: vi.fn(() => ({ lang: 'fr', setLang: mockSetLang })),
}))

const { default: LanguageSwitch } = await import('@/components/LanguageSwitch')
const { useLang } = await import('@/context/LanguageContext')

describe('LanguageSwitch', () => {
  it('affiche les boutons FR et EN', () => {
    render(<LanguageSwitch />)
    expect(screen.getByText('FR')).toBeInTheDocument()
    expect(screen.getByText('EN')).toBeInTheDocument()
  })

  it('appelle setLang("en") au clic sur EN', async () => {
    const user = userEvent.setup()
    render(<LanguageSwitch />)
    await user.click(screen.getByText('EN'))
    expect(mockSetLang).toHaveBeenCalledWith('en')
  })

  it('met en avant la langue active (fr)', () => {
    render(<LanguageSwitch />)
    expect(screen.getByText('FR').className).toContain('text-gray-900')
    expect(screen.getByText('EN').className).toContain('text-gray-400')
  })

  it('met en avant la langue active (en)', () => {
    vi.mocked(useLang).mockReturnValue({ lang: 'en', setLang: mockSetLang })
    render(<LanguageSwitch />)
    expect(screen.getByText('EN').className).toContain('text-gray-900')
    expect(screen.getByText('FR').className).toContain('text-gray-400')
  })
})

describe('LanguageSwitch — accessibilité', () => {
  it('regroupe les boutons sous un nom et expose la langue active (aria-pressed)', () => {
    vi.mocked(useLang).mockReturnValue({ lang: 'fr', setLang: mockSetLang })
    render(<LanguageSwitch />)
    expect(screen.getByRole('group', { name: 'Langue / Language' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'FR' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'EN' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('déclare la langue de chaque libellé et un titre explicite', () => {
    render(<LanguageSwitch />)
    expect(screen.getByRole('button', { name: 'FR' })).toHaveAttribute('lang', 'fr')
    expect(screen.getByRole('button', { name: 'EN' })).toHaveAttribute('lang', 'en')
    expect(screen.getByRole('button', { name: 'EN' })).toHaveAttribute('title', 'English')
  })

  it('donne une zone tactile de 44px aux boutons', () => {
    render(<LanguageSwitch />)
    expect(screen.getByRole('button', { name: 'FR' }).className).toContain('min-h-11')
    expect(screen.getByRole('button', { name: 'FR' }).className).toContain('min-w-11')
  })
})
