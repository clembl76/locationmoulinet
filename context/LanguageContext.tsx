'use client'

import { createContext, useContext, useEffect, useState } from 'react'

export type Lang = 'fr' | 'en'

type LanguageContextType = {
  lang: Lang
  setLang: (l: Lang) => void
}

const LanguageContext = createContext<LanguageContextType>({
  lang: 'fr',
  setLang: () => {},
})

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLang] = useState<Lang>('fr')

  // Garde l'attribut lang de <html> aligné sur la langue affichée, pour que les
  // lecteurs d'écran prononcent le contenu anglais avec la bonne voix.
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  return (
    <LanguageContext.Provider value={{ lang, setLang }}>
      {children}
    </LanguageContext.Provider>
  )
}

export function useLang() {
  return useContext(LanguageContext)
}
