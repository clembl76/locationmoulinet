import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LanguageProvider, useLang } from '@/context/LanguageContext'

function Probe() {
  const { lang, setLang } = useLang()
  return (
    <>
      <p>langue : {lang}</p>
      <button type="button" onClick={() => setLang('en')}>EN</button>
      <button type="button" onClick={() => setLang('fr')}>FR</button>
    </>
  )
}

beforeEach(() => {
  document.documentElement.lang = 'fr'
})

describe('LanguageProvider', () => {
  it('démarre en français', () => {
    render(<LanguageProvider><Probe /></LanguageProvider>)
    expect(screen.getByText('langue : fr')).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('fr')
  })

  it("met à jour l'attribut lang de <html> quand on passe en anglais puis en français", async () => {
    const user = userEvent.setup()
    render(<LanguageProvider><Probe /></LanguageProvider>)
    await user.click(screen.getByRole('button', { name: 'EN' }))
    expect(screen.getByText('langue : en')).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('en')
    await user.click(screen.getByRole('button', { name: 'FR' }))
    expect(document.documentElement.lang).toBe('fr')
  })

  it('fournit fr par défaut hors provider (setLang sans effet)', async () => {
    const user = userEvent.setup()
    render(<Probe />)
    await user.click(screen.getByRole('button', { name: 'EN' }))
    expect(screen.getByText('langue : fr')).toBeInTheDocument()
  })
})
