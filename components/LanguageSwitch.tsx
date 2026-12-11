'use client'

import { useLang, type Lang } from '@/context/LanguageContext'

const OPTIONS: { value: Lang; short: string; title: string }[] = [
  { value: 'fr', short: 'FR', title: 'Français' },
  { value: 'en', short: 'EN', title: 'English' },
]

export default function LanguageSwitch() {
  const { lang, setLang } = useLang()

  return (
    <div role="group" aria-label="Langue / Language" className="flex items-center text-sm font-semibold">
      {OPTIONS.map((opt, i) => (
        <span key={opt.value} className="flex items-center">
          {i > 0 && <span className="text-gray-200 select-none" aria-hidden="true">|</span>}
          <button
            type="button"
            onClick={() => setLang(opt.value)}
            aria-pressed={lang === opt.value}
            lang={opt.value}
            title={opt.title}
            className={`min-w-11 min-h-11 px-2 rounded transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${
              lang === opt.value
                ? 'text-gray-900'
                : 'text-gray-400 hover:text-gray-900'
            }`}
          >
            {opt.short}
          </button>
        </span>
      ))}
    </div>
  )
}
