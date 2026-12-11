'use client'

import { useEffect, useState } from 'react'
import LanguageSwitch from './LanguageSwitch'
import { useLang } from '@/context/LanguageContext'
import { buttonClass } from '@/lib/buttonStyles'

const MOBILE_MENU_ID = 'public-mobile-menu'

export default function Navbar() {
  const { lang } = useLang()
  const [open, setOpen] = useState(false)

  // Échap referme le menu mobile (navigation au clavier).
  useEffect(() => {
    if (!open) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  return (
    <nav aria-label={lang === 'fr' ? 'Navigation principale' : 'Main navigation'} className="bg-white border-b border-gray-100 sticky top-0 z-50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <span className="text-gray-900 font-bold text-lg sm:text-xl tracking-tight whitespace-nowrap">
          Location Moulinet
        </span>

        {/* Desktop nav */}
        <div className="hidden md:flex items-center gap-2 sm:gap-4">
          <a
            href="/visiter"
            className={buttonClass({ className: 'whitespace-nowrap' })}
          >
            {lang === 'fr' ? 'Visiter' : 'Book a visit'}
          </a>
          <a
            href="/candidater"
            className="inline-flex items-center min-h-11 bg-white text-gray-900 text-sm font-semibold px-4 sm:px-5 py-2.5 rounded-full border border-gray-200 hover:border-gray-300 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            {lang === 'fr' ? 'Déposer mon dossier' : 'Apply'}
          </a>
          <LanguageSwitch />
        </div>

        {/* Hamburger button */}
        <button
          type="button"
          className="md:hidden flex flex-col justify-center items-center w-11 h-11 gap-1.5 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          onClick={() => setOpen(!open)}
          aria-label="Menu"
          aria-expanded={open}
          aria-controls={MOBILE_MENU_ID}
        >
          <span aria-hidden="true" className={`block w-6 h-0.5 bg-gray-700 transition-all duration-200 ${open ? 'rotate-45 translate-y-2' : ''}`} />
          <span aria-hidden="true" className={`block w-6 h-0.5 bg-gray-700 transition-all duration-200 ${open ? 'opacity-0' : ''}`} />
          <span aria-hidden="true" className={`block w-6 h-0.5 bg-gray-700 transition-all duration-200 ${open ? '-rotate-45 -translate-y-2' : ''}`} />
        </button>
      </div>

      {/* Mobile dropdown */}
      {open && (
        <div id={MOBILE_MENU_ID} className="md:hidden border-t border-gray-100 bg-white px-4 py-4 flex flex-col gap-3">
          <a
            href="/visiter"
            onClick={() => setOpen(false)}
            className={buttonClass({ fullWidth: true })}
          >
            {lang === 'fr' ? 'Visiter' : 'Book a visit'}
          </a>
          <a
            href="/candidater"
            onClick={() => setOpen(false)}
            className="block w-full text-center bg-white text-gray-900 text-sm font-semibold px-4 py-3 rounded-full border border-gray-200 hover:border-gray-300 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            {lang === 'fr' ? 'Déposer mon dossier' : 'Apply'}
          </a>
          <div className="flex justify-center">
            <LanguageSwitch />
          </div>
        </div>
      )}
    </nav>
  )
}
