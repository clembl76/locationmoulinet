'use client'

import { useState, useTransition } from 'react'
import type { PendingQuittanceRent } from '@/lib/pendingQuittances'
import { generatePendingQuittancesAction, type PendingQuittancesResult } from '@/app/admin/payments/quittancesActions'
import { MONTHS_FULL } from '@/lib/monthLabels'
import { buttonClass } from '@/lib/buttonStyles'

function rentLabel(r: PendingQuittanceRent) {
  return `Apt ${r.apartment_number} — ${r.tenant_name} · ${MONTHS_FULL[r.month - 1]} ${r.year}`
}

function pendingSummary(n: number) {
  if (n === 0) return 'Aucun loyer reçu en attente de quittance.'
  return n > 1 ? `${n} loyers reçus sans quittance.` : '1 loyer reçu sans quittance.'
}

export default function PendingQuittancesButton({ pending }: { pending: PendingQuittanceRent[] }) {
  const [confirming, setConfirming] = useState(false)
  const [result, setResult] = useState<PendingQuittancesResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [running, startTransition] = useTransition()

  const count = pending.length

  function handleConfirm() {
    const rentIds = pending.map(r => r.rent_id)
    setError(null)
    setResult(null)
    startTransition(async () => {
      try {
        setResult(await generatePendingQuittancesAction(rentIds))
        setConfirming(false)
      } catch (e) {
        console.error('[PendingQuittancesButton] génération groupée des quittances impossible', e)
        setError(e instanceof Error ? e.message : 'Erreur inconnue')
      }
    })
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Quittances en attente</h2>
          <p className="text-sm text-gray-500">
            {pendingSummary(count)}
          </p>
        </div>
        {!confirming && (
          <button
            type="button"
            onClick={() => { setConfirming(true); setResult(null); setError(null) }}
            disabled={count === 0 || running}
            className={buttonClass()}
          >
            Générer les quittances en attente ({count})
          </button>
        )}
      </div>

      {confirming && (
        <div className="space-y-3">
          <p className="text-sm text-gray-700">
            Un brouillon Gmail sera créé pour chacun de ces loyers, avec le montant reçu :
          </p>
          <ul className="divide-y divide-gray-100 border border-gray-100 rounded-xl text-sm">
            {pending.map(r => (
              <li key={r.rent_id} className="flex flex-wrap justify-between gap-x-3 px-3 py-2">
                <span className="text-gray-700">{rentLabel(r)}</span>
                <span className="font-medium text-gray-900">{r.amount_received.toFixed(2)} €</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={handleConfirm}
              disabled={running || count === 0}
              className={buttonClass()}
            >
              {running ? 'Génération en cours…' : `Confirmer la génération (${count})`}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={running}
              className={buttonClass({ variant: 'secondary' })}
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2">
          Génération impossible : {error}
        </p>
      )}

      {result && (
        <div className="space-y-2 text-sm">
          <p className="text-green-700 bg-green-50 rounded-lg px-4 py-2">
            Générées : {result.generated.length}
          </p>
          {result.failures.length > 0 && (
            <div role="alert" className="text-red-700 bg-red-50 rounded-lg px-4 py-2 space-y-1">
              <p className="font-medium">Échecs : {result.failures.length}</p>
              <ul className="list-disc pl-5 space-y-1">
                {result.failures.map(f => (
                  <li key={f.rent_id}>{rentLabel(f)} : {f.error}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
