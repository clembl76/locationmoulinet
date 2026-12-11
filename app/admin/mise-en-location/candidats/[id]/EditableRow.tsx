'use client'

import { useState, useTransition, useRef, useEffect, useId } from 'react'
import {
  updateCandidateFieldAction,
  updateGuarantorFieldAction,
  updateApplicationFieldAction,
  updateVisitorFieldAction,
} from './actions'

export type EditableEntity = 'candidate' | 'guarantor' | 'application' | 'visitor'
export type EditableInputType = 'text' | 'email' | 'tel' | 'date' | 'time' | 'number' | 'textarea' | 'select'
// Une fonction (ex. formatDisplay={fmtDate}) ne peut pas traverser la frontière Server → Client
// Component ("Functions cannot be passed directly to Client Components") — seule une Server
// Action ('use server') peut. Le formatage d'affichage passe donc par une clé identifiant une
// fonction pure définie ici, côté client, plutôt que par la fonction elle-même en prop.
export type EditableFormat = 'date' | 'uppercase' | 'duration' | 'income' | 'yearlyAmount'

const ACTIONS: Record<EditableEntity, (id: string, field: string, value: string, applicationId: string) => Promise<{ ok: boolean; error?: string }>> = {
  candidate: (id, field, value, applicationId) => updateCandidateFieldAction(id, field as never, value, applicationId),
  guarantor: (id, field, value, applicationId) => updateGuarantorFieldAction(id, field as never, value, applicationId),
  application: (id, field, value) => updateApplicationFieldAction(id, field as never, value),
  visitor: (id, field, value, applicationId) => updateVisitorFieldAction(id, field as never, value, applicationId),
}

function fmtDateDisplay(iso: string): string {
  return new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', {
    day: 'numeric', month: 'long', year: 'numeric',
  })
}

function fmtDurationDisplay(raw: string): string {
  const months = Number(raw)
  if (!months) return '—'
  if (months < 12) return `${months} mois`
  const years = Math.floor(months / 12)
  const rem = months % 12
  if (rem === 0) return years === 1 ? '1 an' : `${years} ans`
  return `${years} an${years > 1 ? 's' : ''} et ${rem} mois`
}

// Après une saisie, la valeur affichée est le texte tapé tel quel ("1 300,75", "1200 €") et non la
// valeur relue en base : Number() direct donnerait NaN. Espaces, symbole € et virgule décimale sont
// donc normalisés ; un texte illisible s'affiche tel quel plutôt que « NaN ».
function fmtAmount(raw: string, unit: string): string {
  const n = Number(raw.replace(/[\s  €]/g, '').replace(',', '.'))
  return Number.isFinite(n) ? `${n.toLocaleString('fr-FR')} ${unit}` : raw
}

function fmtIncomeDisplay(raw: string): string {
  return fmtAmount(raw, '€/mois')
}

const FORMATTERS: Record<EditableFormat, (value: string) => string> = {
  date: fmtDateDisplay,
  uppercase: v => v.toUpperCase(),
  duration: fmtDurationDisplay,
  income: fmtIncomeDisplay,
  yearlyAmount: v => fmtAmount(v, '€/an'),
}

// Hauteur tactile ≥ 44px sous 768px : règle de base dans app/globals.css (champs de saisie).
const inputCls = 'border border-gray-200 rounded px-1.5 py-1 text-sm w-full max-w-xs bg-white focus:outline-none focus:ring-2 focus:ring-teal/40'

export default function EditableRow({
  label,
  entity,
  id,
  applicationId,
  field,
  initialValue,
  type = 'text',
  options,
  format,
}: {
  label: string
  entity: EditableEntity
  id: string
  applicationId: string
  field: string
  initialValue: string | null
  type?: EditableInputType
  options?: { value: string; label: string }[]
  format?: EditableFormat
}) {
  const [value, setValue] = useState(initialValue)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(initialValue ?? '')
  const [error, setError] = useState<string | null>(null)
  const [, startTransition] = useTransition()
  const inputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const selectRef = useRef<HTMLSelectElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  // Après Entrée, Échap ou un choix dans la liste, le focus revient sur le bouton de la ligne
  // (sinon il retombe en haut de page pour un utilisateur clavier). Pas après un clic ailleurs.
  const refocusRef = useRef(false)
  const errorId = useId()

  useEffect(() => {
    if (!editing && refocusRef.current) {
      refocusRef.current = false
      buttonRef.current?.focus()
    }
  }, [editing])

  function stopEditing(refocus: boolean) {
    refocusRef.current = refocus
    setEditing(false)
  }

  function startEdit() {
    setError(null)
    setDraft(value ?? '')
    setEditing(true)
    setTimeout(() => (inputRef.current ?? textareaRef.current ?? selectRef.current)?.focus(), 0)
  }

  function commit(newValue: string, refocus = false) {
    const normalized = newValue.trim()
    if (normalized === (value ?? '')) {
      stopEditing(refocus)
      return
    }
    const prev = value
    setValue(normalized || null)
    stopEditing(refocus)
    startTransition(async () => {
      const r = await ACTIONS[entity](id, field, normalized, applicationId)
      if (!r.ok) {
        setValue(prev)
        setError(r.error ?? 'Erreur')
      }
    })
  }

  const display = type === 'select'
    ? options?.find(o => o.value === (value ?? ''))?.label
    : value
      ? (format ? FORMATTERS[format](value) : value)
      : null

  let editor: React.ReactNode
  if (type === 'select') {
    editor = (
      <select
        ref={selectRef}
        value={draft}
        onChange={e => { setDraft(e.target.value); commit(e.target.value, true) }}
        onBlur={() => setEditing(false)}
        onKeyDown={e => { if (e.key === 'Escape') stopEditing(true) }}
        aria-label={label}
        className={inputCls}
      >
        {options!.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    )
  } else if (type === 'textarea') {
    editor = (
      <textarea
        ref={textareaRef}
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onBlur={e => commit(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape') stopEditing(true) }}
        aria-label={label}
        rows={3}
        className={inputCls + ' max-w-none'}
      />
    )
  } else {
    editor = (
      <input
        ref={inputRef}
        type={type}
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onBlur={e => commit(e.target.value)}
        onKeyDown={e => {
          // preventDefault : sinon l'appui sur Entrée « clique » le bouton qui reprend le focus et rouvre l'édition
          if (e.key === 'Enter') { e.preventDefault(); commit(draft, true) }
          if (e.key === 'Escape') stopEditing(true)
        }}
        aria-label={label}
        className={inputCls}
      />
    )
  }

  // Mobile : libellé au-dessus de la valeur (la colonne de 176px écraserait la valeur à 375px).
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4 py-2 border-b border-gray-50 last:border-0">
      <dt className="text-sm text-gray-400 sm:w-44 sm:shrink-0 sm:pt-0.5">{label}</dt>
      <dd className="text-sm flex-1 min-w-0">
        {editing ? editor : (
          <button
            ref={buttonRef}
            type="button"
            onClick={startEdit}
            // Nom annoncé : « Modifier Prénom : Jean » (la valeur seule ne dit pas quel champ on modifie)
            aria-label={`Modifier ${label} : ${display ?? 'non renseigné'}`}
            aria-describedby={error ? errorId : undefined}
            className="text-left w-full min-h-11 md:min-h-0 rounded px-1 -mx-1 hover:bg-gray-50 transition-colors text-gray-900"
          >
            {display ?? <span className="text-gray-400">—</span>}
          </button>
        )}
        {error && <p id={errorId} role="alert" className="text-xs text-red-600 mt-1">{error}</p>}
      </dd>
    </div>
  )
}
