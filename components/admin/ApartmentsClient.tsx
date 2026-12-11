'use client'

import { useState, useMemo, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import type { AdminApartment } from '@/lib/adminData'
import { getRentPaymentStatus, formatEuros } from '@/lib/rentStatus'

// ─── Types ────────────────────────────────────────────────────────────────────

type OccupationFilter = 'loue' | 'depart' | 'disponible'
type PaymentFilter = 'encaisse' | 'non_encaisse'
type SortKey = 'number' | 'tenant' | 'status' | 'payment' | 'price'
type SortDir = 'asc' | 'desc'

function getOccupation(apt: AdminApartment): OccupationFilter {
  if (!apt.lease_id) return 'disponible'
  if (apt.move_out_date) return 'depart'
  return 'loue'
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function PaymentBadge({ apt }: { apt: AdminApartment }) {
  if (!apt.lease_id || !apt.has_rent_this_month) return <span className="text-xs text-gray-300">—</span>
  const status = apt.paid_this_month
    ? 'paid'
    : getRentPaymentStatus(apt.amount_expected_this_month, apt.amount_received_this_month)
  if (status === 'paid')
    return <span className="text-xs font-semibold text-green-700 bg-green-50 border border-green-200 px-2 py-0.5 rounded-full">Encaissé</span>
  if (status === 'partial')
    return (
      <span className="text-xs font-semibold text-orange-700 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-full whitespace-nowrap">
        Partiel — {formatEuros(apt.amount_received_this_month)} / {formatEuros(apt.amount_expected_this_month)}
      </span>
    )
  return <span className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">Non encaissé</span>
}

function StatusBadge({ apt }: { apt: AdminApartment }) {
  const occ = getOccupation(apt)
  if (occ === 'disponible')
    return <span className="text-xs font-semibold text-green-700 bg-green-50 border border-green-200 px-2 py-0.5 rounded-full">Disponible</span>
  if (occ === 'depart') {
    const d = new Date(apt.move_out_date! + 'T12:00:00').toLocaleDateString('fr-FR')
    return <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">Départ {d}</span>
  }
  return <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">Loué</span>
}

function Toggle({
  active, onClick, children, colorCls,
}: {
  active: boolean; onClick: () => void; children: React.ReactNode; colorCls: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-11 md:min-h-0 text-xs font-semibold px-3 py-1 rounded-full border transition-all ${
        active ? colorCls : 'bg-gray-50 text-gray-400 border-gray-200'
      }`}
    >
      {children}
    </button>
  )
}

function SortArrow({ col, sortKey, sortDir }: { col: SortKey; sortKey: SortKey; sortDir: SortDir }) {
  if (col !== sortKey) return <span aria-hidden="true" className="text-gray-200 ml-1">↕</span>
  return <span aria-hidden="true" className="text-teal ml-1">{sortDir === 'asc' ? '↑' : '↓'}</span>
}

// En-tête triable : le tri passe par un bouton (atteignable au clavier) et l'ordre
// courant est exposé par aria-sort sur la colonne active.
function SortHeader({
  col, sortKey, sortDir, onSort, className, children,
}: {
  col: SortKey; sortKey: SortKey; sortDir: SortDir; onSort: (col: SortKey) => void
  className: string; children: React.ReactNode
}) {
  const active = col === sortKey
  return (
    <th className={className} aria-sort={active ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}>
      <button
        type="button"
        onClick={() => onSort(col)}
        className="inline-flex items-center min-h-11 md:min-h-0 font-semibold uppercase tracking-wider hover:text-gray-700 transition-colors rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
      >
        {children}<SortArrow col={col} sortKey={sortKey} sortDir={sortDir} />
      </button>
    </th>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function ApartmentsClient({
  apartments,
  initialStatus,
  mois,
}: {
  apartments: AdminApartment[]
  initialStatus: string | null
  mois: string
}) {
  const initialOccupation: Set<OccupationFilter> =
    initialStatus === 'available' ? new Set<OccupationFilter>(['disponible'])
    : initialStatus === 'loue' ? new Set<OccupationFilter>(['loue'])
    : initialStatus === 'depart' ? new Set<OccupationFilter>(['depart'])
    : new Set<OccupationFilter>(['loue', 'depart', 'disponible'])

  const router = useRouter()

  const [occupation, setOccupation] = useState<Set<OccupationFilter>>(initialOccupation)
  const [payment, setPayment] = useState<Set<PaymentFilter>>(new Set(['encaisse', 'non_encaisse']))
  const [sortKey, setSortKey] = useState<SortKey>('number')
  const [sortDir, setSortDir] = useState<SortDir>('asc')

  // Quand le navigateur restaure la page depuis le bfcache (bouton retour),
  // forcer un rechargement serveur pour que les données soient à jour et
  // que les handlers React soient correctement rattachés.
  useEffect(() => {
    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) router.refresh()
    }
    window.addEventListener('pageshow', handlePageShow)
    return () => window.removeEventListener('pageshow', handlePageShow)
  }, [router])

  function toggleOcc(v: OccupationFilter) {
    setOccupation(prev => {
      const next = new Set(prev)
      next.has(v) ? next.delete(v) : next.add(v)
      return next
    })
  }

  function togglePay(v: PaymentFilter) {
    setPayment(prev => {
      const next = new Set(prev)
      next.has(v) ? next.delete(v) : next.add(v)
      return next
    })
  }

  function handleSort(key: SortKey) {
    if (key === sortKey) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDir('asc') }
  }

  const displayed = useMemo(() => {
    const filtered = apartments.filter(apt => {
      const occ = getOccupation(apt)
      if (!occupation.has(occ)) return false
      // Filtre paiement : seulement si un loyer a été généré pour ce mois
      if (apt.lease_id && apt.has_rent_this_month) {
        const paid: PaymentFilter = apt.paid_this_month ? 'encaisse' : 'non_encaisse'
        if (!payment.has(paid)) return false
      }
      return true
    })

    return [...filtered].sort((a, b) => {
      let cmp = 0
      if (sortKey === 'number') cmp = parseInt(a.number) - parseInt(b.number)
      else if (sortKey === 'tenant') {
        const na = a.tenant_last_name ?? ''
        const nb = b.tenant_last_name ?? ''
        cmp = na.localeCompare(nb, 'fr')
      } else if (sortKey === 'status') {
        const order: Record<OccupationFilter, number> = { loue: 0, depart: 1, disponible: 2 }
        cmp = order[getOccupation(a)] - order[getOccupation(b)]
      } else if (sortKey === 'payment') {
        cmp = (a.paid_this_month ? 0 : 1) - (b.paid_this_month ? 0 : 1)
      } else if (sortKey === 'price') {
        cmp = a.rent_including_charges - b.rent_including_charges
      }
      return sortDir === 'asc' ? cmp : -cmp
    })
  }, [apartments, occupation, payment, sortKey, sortDir])

  const thCls = 'text-left px-5 py-3 font-semibold select-none'

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-end">
        <span className="text-sm text-gray-400">{displayed.length} / {apartments.length}</span>
      </div>

      {/* Filtres */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm px-5 py-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider w-28 shrink-0">Occupation</span>
          <Toggle active={occupation.has('loue')} onClick={() => toggleOcc('loue')} colorCls="bg-blue-50 text-blue-700 border-blue-200">Loué</Toggle>
          <Toggle active={occupation.has('disponible')} onClick={() => toggleOcc('disponible')} colorCls="bg-green-50 text-green-700 border-green-200">Disponible</Toggle>
          <Toggle active={occupation.has('depart')} onClick={() => toggleOcc('depart')} colorCls="bg-amber-50 text-amber-700 border-amber-200">Départ prévu</Toggle>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider w-28 shrink-0">Loyer {mois}</span>
          <Toggle active={payment.has('encaisse')} onClick={() => togglePay('encaisse')} colorCls="bg-green-50 text-green-700 border-green-200">Encaissé</Toggle>
          <Toggle active={payment.has('non_encaisse')} onClick={() => togglePay('non_encaisse')} colorCls="bg-red-50 text-red-700 border-red-200">Non encaissé</Toggle>
        </div>
      </div>

      {/* Tableau */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 text-xs text-gray-400 uppercase tracking-wider">
              <SortHeader col="number" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} className={thCls}>
                Appt
              </SortHeader>
              <SortHeader col="tenant" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} className={thCls}>
                Locataire
              </SortHeader>
              <SortHeader col="status" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} className={`${thCls} hidden md:table-cell`}>
                Statut
              </SortHeader>
              <SortHeader col="payment" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} className={thCls}>
                Loyer {mois}
              </SortHeader>
              <SortHeader col="price" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} className={`${thCls} text-right hidden sm:table-cell`}>
                CC/mois
              </SortHeader>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {displayed.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-sm text-gray-400">
                  Aucun appartement ne correspond aux filtres.
                </td>
              </tr>
            ) : displayed.map(apt => (
              <tr
                key={apt.id}
                onClick={() => router.push(`/admin/apartments/${apt.number}`)}
                className="hover:bg-gray-50 transition-colors cursor-pointer"
              >
                <td className="px-5 py-3 font-bold text-gray-900">
                  {/* Lien explicite pour le clavier ; le clic sur la ligne reste disponible à la souris. */}
                  <Link
                    href={`/admin/apartments/${apt.number}`}
                    onClick={e => e.stopPropagation()}
                    aria-label={`Appartement ${apt.number}`}
                    className="inline-flex items-center min-h-11 md:min-h-0 rounded hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                  >
                    {apt.number}
                  </Link>
                </td>
                <td className="px-5 py-3 text-gray-700">
                  {apt.tenant_last_name
                    ? `${apt.tenant_first_name ?? ''} ${apt.tenant_last_name}`.trim()
                    : <span className="text-gray-400 italic">Vacant</span>
                  }
                </td>
                <td className="px-5 py-3 hidden md:table-cell"><StatusBadge apt={apt} /></td>
                <td className="px-5 py-3"><PaymentBadge apt={apt} /></td>
                <td className="px-5 py-3 text-right text-gray-500 hidden sm:table-cell">
                  {apt.rent_including_charges} €
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
