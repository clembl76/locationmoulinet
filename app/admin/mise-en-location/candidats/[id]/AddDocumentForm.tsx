'use client'

import { useState, useTransition, useRef, useEffect, useId } from 'react'
import { addCandidateDocumentAction, type DocumentOwner } from './actions'
import { buttonClass } from '@/lib/buttonStyles'

export default function AddDocumentForm({
  applicationId,
  aptNumber,
  candidateLastName,
  hasGuarantor,
}: {
  applicationId: string
  aptNumber: string
  candidateLastName: string
  hasGuarantor: boolean
}) {
  const [open, setOpen] = useState(false)
  const [owner, setOwner] = useState<DocumentOwner>('candidate')
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const formRef = useRef<HTMLFormElement>(null)
  const firstChoiceRef = useRef<HTMLInputElement>(null)
  const openButtonRef = useRef<HTMLButtonElement>(null)
  // Focus clavier : sur le premier choix à l'ouverture, de retour sur « + Ajouter un document » à la fermeture.
  const focusAfterToggle = useRef(false)
  const fileId = useId()
  const errorId = useId()

  useEffect(() => {
    if (!focusAfterToggle.current) return
    focusAfterToggle.current = false
    ;(open ? firstChoiceRef.current : openButtonRef.current)?.focus()
  }, [open])

  function toggle(next: boolean) {
    focusAfterToggle.current = true
    setOpen(next)
  }

  function reset() {
    setOwner('candidate')
    setFileName('')
    setError(null)
    formRef.current?.reset()
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    const formData = new FormData(e.currentTarget)
    if (!(formData.get('file') as File)?.size) {
      setError('Merci de sélectionner un fichier.')
      return
    }
    formData.set('applicationId', applicationId)
    formData.set('aptNumber', aptNumber)
    formData.set('candidateLastName', candidateLastName)

    startTransition(async () => {
      const r = await addCandidateDocumentAction(formData)
      if (r.ok) {
        reset()
        toggle(false)
      } else {
        setError(r.error ?? 'Erreur')
      }
    })
  }

  if (!open) {
    return (
      <button
        ref={openButtonRef}
        type="button"
        onClick={() => toggle(true)}
        className={buttonClass({ variant: 'link' })}
      >
        + Ajouter un document
      </button>
    )
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-2 bg-gray-50 border border-gray-100 rounded-xl p-3">
      <fieldset className="text-sm">
        <legend className="text-xs font-medium text-gray-600 mb-1">Document du</legend>
        <div className="flex gap-3">
        <label className="flex items-center gap-1.5 min-h-11 md:min-h-0 pr-2 cursor-pointer">
          <input
            ref={firstChoiceRef}
            type="radio"
            name="owner"
            value="candidate"
            checked={owner === 'candidate'}
            onChange={() => setOwner('candidate')}
          />
          Candidat
        </label>
        {hasGuarantor && (
          <label className="flex items-center gap-1.5 min-h-11 md:min-h-0 pr-2 cursor-pointer">
            <input
              type="radio"
              name="owner"
              value="guarantor"
              checked={owner === 'guarantor'}
              onChange={() => setOwner('guarantor')}
            />
            Garant
          </label>
        )}
        </div>
      </fieldset>

      <label htmlFor={fileId} className="block text-xs font-medium text-gray-600">Fichier</label>
      <input
        id={fileId}
        type="file"
        name="file"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={e => setFileName(e.target.files?.[0]?.name ?? '')}
        className="text-sm w-full file:mr-2 file:py-1 file:px-2 file:rounded-lg file:border-0 file:bg-white file:text-xs file:font-medium file:text-gray-700 file:cursor-pointer"
      />

      {error && <p id={errorId} role="alert" className="text-xs text-red-600">{error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending || !fileName}
          className={buttonClass()}
        >
          {pending ? 'Envoi en cours…' : 'Ajouter'}
        </button>
        <button
          type="button"
          onClick={() => { reset(); toggle(false) }}
          disabled={pending}
          className={buttonClass({ variant: 'ghost' })}
        >
          Annuler
        </button>
      </div>
    </form>
  )
}
