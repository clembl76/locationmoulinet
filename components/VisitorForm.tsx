'use client'

import { useState, useTransition, useMemo, useId } from 'react'
import { createVisitorAction, getAvailableSlotsAction, type BookingResult } from '@/app/visiter/actions'
import type { AvailableApartment, VisitAvailabilityRule } from '@/lib/adminData'
import { MONTHS_FULL } from '@/lib/monthLabels'
import { buttonClass } from '@/lib/buttonStyles'

// ─── Types ────────────────────────────────────────────────────────────────────

type AvailabilityData = {
  active: boolean
  rules: VisitAvailabilityRule[]
  exceptions: string[]           // "YYYY-MM-DD"
  slotDurationMinutes: number
  contactName: string | null
  contactPhone: string | null
  contactEmail: string | null
  contactWebsite: string | null
}

const DURATION_OPTIONS = [
  { value: 3,  label: '3 mois' },
  { value: 6,  label: '6 mois' },
  { value: 9,  label: '9 mois' },
  { value: 12, label: '1 an' },
  { value: 18, label: '18 mois' },
  { value: 24, label: '2 ans' },
  { value: 36, label: '3 ans et plus' },
]

const INCOME_MAX = 10000
const INCOME_STEP = 50

const PHONE_RE = /^(\+33|0033|0)[1-9](\s?\d{2}){4}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const DAYS_FR = ['LUN.', 'MAR.', 'MER.', 'JEU.', 'VEN.', 'SAM.', 'DIM.']

// ─── Helper ───────────────────────────────────────────────────────────────────

function fmtDate(iso: string) {
  return new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long',
  })
}

function fmtShortDate(iso: string) {
  return new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', {
    day: 'numeric', month: 'long', year: 'numeric',
  })
}

// ─── Small UI components ──────────────────────────────────────────────────────

function RequiredMark() {
  return <span className="text-red-600 ml-0.5" aria-hidden="true">*</span>
}

function Label({ children, required, htmlFor }: { children: React.ReactNode; required?: boolean; htmlFor: string }) {
  return (
    <label htmlFor={htmlFor} className="block text-sm font-medium text-gray-700 mb-1">
      {children}{required && <RequiredMark />}
    </label>
  )
}

// min-h-11 : zone tactile ≥ 44px (standard mobile d'AGENTS.md).
function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`w-full min-h-11 border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal/30 focus:border-teal transition-colors ${props.className ?? ''}`}
    />
  )
}

function SelectEl(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`w-full min-h-11 border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal/30 focus:border-teal bg-white transition-colors ${props.className ?? ''}`}
    />
  )
}

function FieldError({ msg, id }: { msg: string; id: string }) {
  return <p id={id} role="alert" className="text-xs text-red-600 mt-1">{msg}</p>
}

function WarningBox({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" className="flex gap-2 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-sm text-amber-800 mt-3">
      <span className="shrink-0 mt-0.5" aria-hidden="true">⚠</span>
      <span>{children}</span>
    </div>
  )
}

// Groupe de choix exclusifs : <fieldset>/<legend> pour que la question soit annoncée
// avec chaque option ; les radios natifs sont masqués (sr-only), le focus clavier est
// donc reporté sur la pastille (has-[:focus-visible]).
function RadioGroup<T extends string>({
  legend, required, name, value, options, onChange,
}: {
  legend: string
  required?: boolean
  name: string
  value: T | ''
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <fieldset>
      <legend className="block text-sm font-medium text-gray-700 mb-1">
        {legend}{required && <RequiredMark />}
      </legend>
    <div className="flex flex-wrap gap-3 mt-1">
      {options.map(opt => (
        <label
          key={opt.value}
          className={`flex items-center gap-2 min-h-11 px-4 py-2.5 rounded-full border cursor-pointer transition-colors text-sm select-none has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-teal ${
            value === opt.value
              ? 'border-teal bg-teal/10 font-medium text-teal'
              : 'border-gray-200 hover:border-gray-300 text-gray-700'
          }`}
        >
          <input
            type="radio"
            name={name}
            value={opt.value}
            checked={value === opt.value}
            onChange={() => onChange(opt.value)}
            className="sr-only"
          />
          {opt.label}
        </label>
      ))}
    </div>
    </fieldset>
  )
}

// Convertit un getDay() JS (0=Dim) en convention rule 0=Lun
function jsDayToRule(jsDay: number) { return (jsDay + 6) % 7 }

// ─── Calendar picker ──────────────────────────────────────────────────────────

function CalendarPicker({
  selectedDate,
  selectedTime,
  slots,
  loadingSlots,
  availability,
  onDateChange,
  onTimeChange,
}: {
  selectedDate: string
  selectedTime: string
  slots: string[]
  loadingSlots: boolean
  availability: AvailabilityData | null
  onDateChange: (d: string) => void
  onTimeChange: (t: string) => void
}) {
  const now = new Date()
  const [viewYear, setViewYear]   = useState(now.getFullYear())
  const [viewMonth, setViewMonth] = useState(now.getMonth())

  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

  // Precompute availability lookup for quick calendar rendering
  const availableDayOfWeeks = useMemo(() => {
    if (!availability?.active) return new Set<number>()
    const s = new Set<number>()
    for (const r of availability.rules) s.add(r.day_of_week)
    return s
  }, [availability])

  const exceptionSet = useMemo(
    () => new Set(availability?.exceptions ?? []),
    [availability]
  )

  function isDateAvailable(dateStr: string): boolean {
    if (!availability?.active) return false
    if (exceptionSet.has(dateStr)) return false
    const d = new Date(dateStr + 'T12:00:00')
    return availableDayOfWeeks.has(jsDayToRule(d.getDay()))
  }

  // Build day cells
  const cells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay() // 0=Sun
    const offset = firstWeekday === 0 ? 6 : firstWeekday - 1       // Mon-first
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate()

    const result: { day: number; own: boolean; dateStr: string }[] = []
    for (let i = offset - 1; i >= 0; i--) {
      result.push({ day: prevMonthDays - i, own: false, dateStr: '' })
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      result.push({ day: d, own: true, dateStr })
    }
    let next = 1
    while (result.length % 7 !== 0) {
      result.push({ day: next++, own: false, dateStr: '' })
    }
    return result
  }, [viewYear, viewMonth])

  const canGoPrev = viewYear > now.getFullYear() || viewMonth > now.getMonth()

  function prevMonth() {
    if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y - 1) }
    else setViewMonth(m => m - 1)
  }
  function nextMonth() {
    if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y + 1) }
    else setViewMonth(m => m + 1)
  }

  return (
    <div className="flex flex-col sm:flex-row gap-4">

      {/* ── Month grid ── */}
      <div className="flex-1 bg-gray-50 border border-gray-100 rounded-xl p-4">
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <button
            type="button"
            onClick={prevMonth}
            disabled={!canGoPrev}
            aria-label="Mois précédent"
            className="w-11 h-11 -m-2 flex items-center justify-center rounded-full hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed text-gray-600 text-lg leading-none"
          >
            <span aria-hidden="true">‹</span>
          </button>
          <span className="text-sm font-semibold text-gray-800" aria-live="polite">
            {MONTHS_FULL[viewMonth]} {viewYear}
          </span>
          <button
            type="button"
            onClick={nextMonth}
            aria-label="Mois suivant"
            className="w-11 h-11 -m-2 flex items-center justify-center rounded-full hover:bg-gray-200 text-gray-600 text-lg leading-none"
          >
            <span aria-hidden="true">›</span>
          </button>
        </div>

        {/* Weekday labels — décoratifs : chaque jour porte sa date complète en aria-label */}
        <div className="grid grid-cols-7 mb-1" aria-hidden="true">
          {DAYS_FR.map(d => (
            <div key={d} className="text-center text-xs font-semibold text-gray-400 py-1">
              {d}
            </div>
          ))}
        </div>

        {/* Cells */}
        <div className="grid grid-cols-7 gap-y-0.5">
          {cells.map((cell, i) => {
            if (!cell.own) {
              return <div key={i} aria-hidden="true" className="h-11 flex items-center justify-center text-sm text-gray-300">{cell.day}</div>
            }
            const isPast        = cell.dateStr < todayStr
            const isUnavailable = !isPast && !isDateAvailable(cell.dateStr)
            const isDisabled    = isPast || isUnavailable
            const isSelected    = cell.dateStr === selectedDate
            const isToday       = cell.dateStr === todayStr

            return (
              <button
                key={i}
                type="button"
                disabled={isDisabled}
                aria-label={fmtDate(cell.dateStr)}
                aria-pressed={isSelected}
                aria-current={isToday ? 'date' : undefined}
                onClick={() => { onDateChange(cell.dateStr); onTimeChange('') }}
                className={`h-11 flex items-center justify-center text-sm rounded-lg transition-colors mx-0.5
                  ${isDisabled  ? 'text-gray-300 cursor-not-allowed' :
                    isSelected  ? 'bg-gray-900 text-white font-semibold' :
                    isToday     ? 'ring-1 ring-teal text-teal font-semibold hover:bg-teal/10' :
                                  'text-gray-700 hover:bg-white hover:shadow-sm cursor-pointer'
                  }`}
              >
                {cell.day}
              </button>
            )
          })}
        </div>
      </div>

      {/* ── Time slots ── */}
      <div className="w-full sm:w-44 flex flex-col">
        {selectedDate ? (
          <>
            <p className="text-xs font-semibold text-gray-500 mb-2 capitalize">{fmtDate(selectedDate)}</p>
            {loadingSlots ? (
              <p role="status" className="text-xs text-gray-400 mt-4 text-center">Chargement…</p>
            ) : slots.length === 0 ? (
              <p role="status" className="text-xs text-gray-400 mt-4 text-center leading-relaxed">
                Aucun créneau<br />disponible ce jour
              </p>
            ) : (
              <div role="group" aria-label={`Créneaux du ${fmtDate(selectedDate)}`} className="overflow-y-auto max-h-72 space-y-1 pr-1">
                {slots.map(t => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => onTimeChange(t)}
                    aria-pressed={selectedTime === t}
                    className={`w-full min-h-11 text-sm py-2 rounded-lg border transition-colors ${
                      selectedTime === t
                        ? 'bg-gray-900 text-white border-gray-900 font-medium'
                        : 'bg-white border-gray-200 text-gray-700 hover:border-gray-300 hover:bg-gray-50'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center">
            <p className="text-xs text-gray-400 text-center leading-relaxed">
              Sélectionnez<br />une date
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Apartment card ──────────────────────────────────────────────────────────

function AptCard({
  apt,
  isSelected,
  onToggle,
}: {
  apt: AvailableApartment
  isSelected: boolean
  onToggle: () => void
}) {
  return (
    <div className="flex flex-col">
      <label
        className={`flex items-start gap-3 p-3 rounded-t-xl border cursor-pointer transition-colors ${
          isSelected
            ? 'border-teal bg-teal/10'
            : 'border-gray-200 hover:border-gray-300'
        }`}
      >
        <input
          type="checkbox"
          checked={isSelected}
          onChange={onToggle}
          className="mt-0.5 accent-teal"
        />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-gray-900">
            Appartement n°{apt.number}
            {apt.floor_label && <span className="font-normal text-gray-500"> · {apt.floor_label}</span>}
          </p>
          <p className="text-xs text-gray-500">
            {apt.surface_area} m² · {apt.rent_including_charges} €/mois CC
          </p>
          {apt.status === 'coming_soon' && apt.available_from && (
            <p className="text-xs text-amber-600 font-medium mt-0.5">
              Disponible à partir du {fmtShortDate(apt.available_from)}
            </p>
          )}
        </div>
      </label>
      <a
        href={`/apartments/${apt.number}`}
        target="_blank"
        rel="noopener noreferrer"
        className={`flex items-center min-h-11 text-xs text-teal hover:underline px-3 py-1.5 rounded-b-xl border-x border-b transition-colors ${
          isSelected ? 'border-teal bg-teal/10' : 'border-gray-200 hover:border-gray-300 bg-gray-50'
        }`}
      >
        Voir la fiche<span className="sr-only"> du logement n°{apt.number} (nouvel onglet)</span>{' '}<span aria-hidden="true">→</span>
      </a>
    </div>
  )
}

// ─── Main component ────────────────────────────────────────────────────────────

export default function VisitorForm({
  apartments,
  availabilityData,
}: {
  apartments: AvailableApartment[]
  availabilityData: AvailabilityData | null
}) {
  const [pending, startTransition] = useTransition()
  const [result, setResult] = useState<BookingResult | null>(null)

  // Ids reliant chaque <label> à son champ et chaque message d'erreur à son champ.
  const uid = useId()
  const ids = {
    firstName: `${uid}-first-name`,
    lastName: `${uid}-last-name`,
    email: `${uid}-email`,
    emailError: `${uid}-email-error`,
    phone: `${uid}-phone`,
    phoneError: `${uid}-phone-error`,
    studiesAt: `${uid}-studies-at`,
    income: `${uid}-income`,
    duration: `${uid}-duration`,
    comments: `${uid}-comments`,
  }

  const [firstName, setFirstName]   = useState('')
  const [lastName, setLastName]     = useState('')
  const [email, setEmail]           = useState('')
  const [emailError, setEmailError] = useState('')
  const [phone, setPhone]           = useState('')
  const [phoneError, setPhoneError] = useState('')

  const [date, setDate]             = useState('')
  const [time, setTime]             = useState('')
  const [slots, setSlots]           = useState<string[]>([])
  const [loadingSlots, setLoadingSlots] = useState(false)
  const [selectedApts, setSelectedApts]     = useState<string[]>([])
  const [crossBuildingError, setCrossBuildingError] = useState('')

  const [duration, setDuration]     = useState<number | null>(null)
  const [comments, setComments]     = useState('')

  const [situation, setSituation]         = useState<'student' | 'other' | ''>('')
  const [studiesAt, setStudiesAt]         = useState('')
  const [guarantorType, setGuarantorType] = useState<'none' | 'physical' | 'visale' | ''>('')
  const [income, setIncome]               = useState(0)

  // ── Derived ───────────────────────────────────────────────────────────────

  const availableApts   = apartments.filter(a => a.status === 'available')
  const comingSoonApts  = apartments.filter(a => a.status === 'coming_soon')

  const maxRent = useMemo(() => {
    if (selectedApts.length === 0) return 0
    return Math.max(
      ...selectedApts.map(id => apartments.find(a => a.id === id)?.rent_including_charges ?? 0)
    )
  }, [selectedApts, apartments])

  const situationWarning = situation === 'other'
  const incomeWarning    = selectedApts.length > 0 && income < maxRent * 3
  const canSubmit        =
    !pending &&
    apartments.length > 0 &&
    selectedApts.length > 0 &&
    !crossBuildingError &&
    !!date && !!time &&
    situation !== '' &&
    guarantorType !== '' &&
    duration !== null &&
    income > 0 &&
    !situationWarning &&
    !incomeWarning

  // ── Validators ────────────────────────────────────────────────────────────

  function validateEmail(value: string) {
    if (!value.trim()) { setEmailError(''); return }
    setEmailError(EMAIL_RE.test(value.trim()) ? '' : 'Adresse email invalide')
  }

  function validatePhone(value: string) {
    if (!value.trim()) { setPhoneError(''); return }
    setPhoneError(
      PHONE_RE.test(value.trim())
        ? ''
        : 'Format invalide. Ex : 06 12 34 56 78 ou +33 6 12 34 56 78'
    )
  }

  async function handleDateChange(d: string) {
    setDate(d)
    setTime('')
    if (!d) { setSlots([]); return }
    setLoadingSlots(true)
    const result = await getAvailableSlotsAction(d)
    setSlots(result)
    setLoadingSlots(false)
  }

  function toggleApt(id: string) {
    const newSelected = selectedApts.includes(id)
      ? selectedApts.filter(x => x !== id)
      : [...selectedApts, id]

    if (newSelected.length > 1) {
      const buildings = new Set(newSelected.map(aId => apartments.find(a => a.id === aId)?.building_address))
      if (buildings.size > 1) {
        setCrossBuildingError('Vous ne pouvez sélectionner que des appartements du même immeuble.')
        return
      }
    }
    setCrossBuildingError('')
    setSelectedApts(newSelected)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (phoneError || emailError) return
    startTransition(async () => {
      const r = await createVisitorAction({
        last_name: lastName,
        first_name: firstName,
        email,
        phone,
        visit_date: date,
        visit_time: time,
        desired_duration_months: duration,
        comments,
        apartment_ids: selectedApts,
        guarantor_type: guarantorType || null,
        situation: situation || null,
        total_income: income > 0 ? income : null,
        studies_at: situation === 'student' && studiesAt.trim() ? studiesAt.trim() : null,
      })
      setResult(r)
      if (r.ok) window.scrollTo({ top: 0, behavior: 'smooth' })
    })
  }

  // ── Success ───────────────────────────────────────────────────────────────

  if (result?.ok) {
    const buildingAddress = (() => {
      if (selectedApts.length === 0) return ''
      const apt = apartments.find(a => a.id === selectedApts[0])
      return apt?.building_address ?? ''
    })()
    const contactLines = [
      availabilityData?.contactName,
      availabilityData?.contactPhone,
      availabilityData?.contactEmail,
      availabilityData?.contactWebsite,
    ].filter(Boolean)

    return (
      <div role="status" className="space-y-6">
        <div className="flex items-center gap-3">
          <span className="text-3xl text-green-600" aria-hidden="true">✓</span>
          <h2 className="text-xl font-bold text-gray-900">Rendez-vous confirmé !</h2>
        </div>

        <p className="text-sm text-gray-700">
          Merci {firstName}, vous avez rendez-vous pour une visite d&apos;appartement(s) le{' '}
          <span className="font-medium">{fmtShortDate(date)}</span> à{' '}
          <span className="font-medium">{time}</span>
          {buildingAddress && <> au <span className="font-medium">{buildingAddress}</span></>}.
        </p>

        {contactLines.length > 0 && (
          <div className="space-y-1">
            <p className="text-sm font-semibold text-gray-900">Votre contact :</p>
            {contactLines.map((line, i) => (
              <p key={i} className="text-sm text-gray-700">{line}</p>
            ))}
          </div>
        )}

        <div className="space-y-1">
          <p className="text-sm text-gray-700">Appelez lorsque vous êtes arrivé(e) devant l&apos;immeuble.</p>
          <p className="text-sm text-gray-700">Par respect pour la personne qui vous accueillera, merci de prévenir de toute modification.</p>
        </div>

        <div className="space-y-1">
          <p className="text-sm font-semibold text-gray-900">Informations utiles :</p>
          <p className="text-sm text-gray-700">
            Il n&apos;est pas nécessaire d&apos;apporter votre dossier locatif le jour de la visite. Vous pourrez ultérieurement déposer toutes vos pièces justificatives en ligne.
          </p>
          <p className="text-sm text-gray-700">
            Conditions indispensables : être étudiant, gagner 3 fois le loyer ou avoir un garant qui gagne 3 fois le loyer.
          </p>
        </div>

        <button
          onClick={() => {
            setResult(null); setSelectedApts([]); setDate(''); setTime('')
            setSlots([]); setIncome(0); setSituation(''); setGuarantorType('')
          }}
          className={buttonClass({ variant: 'link' })}
        >
          Faire une nouvelle demande
        </button>
      </div>
    )
  }

  const buildings = Array.from(new Set(availableApts.map(a => a.building_address)))
  const csBuildingsSet = Array.from(new Set(comingSoonApts.map(a => a.building_address)))

  // ── Form ──────────────────────────────────────────────────────────────────

  return (
    <form onSubmit={handleSubmit} className="space-y-8">

      {/* Informations personnelles */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-gray-900 pb-2 border-b border-gray-100">
          Vos informations
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label required htmlFor={ids.firstName}>Prénom</Label>
            <Input id={ids.firstName} value={firstName} onChange={e => setFirstName(e.target.value)} required placeholder="Paul" />
          </div>
          <div>
            <Label required htmlFor={ids.lastName}>Nom</Label>
            <Input id={ids.lastName} value={lastName} onChange={e => setLastName(e.target.value)} required placeholder="MARTIN" />
          </div>
          <div>
            <Label required htmlFor={ids.email}>Email</Label>
            <Input
              id={ids.email}
              type="email"
              value={email}
              onChange={e => { setEmail(e.target.value); if (emailError) validateEmail(e.target.value) }}
              onBlur={e => validateEmail(e.target.value)}
              required
              placeholder="paul@exemple.fr"
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? ids.emailError : undefined}
            />
            {emailError && <FieldError id={ids.emailError} msg={emailError} />}
          </div>
          <div>
            <Label required htmlFor={ids.phone}>Téléphone</Label>
            <Input
              id={ids.phone}
              type="tel"
              value={phone}
              onChange={e => { setPhone(e.target.value); if (phoneError) validatePhone(e.target.value) }}
              onBlur={e => validatePhone(e.target.value)}
              required
              placeholder="06 12 34 56 78"
              aria-invalid={phoneError ? true : undefined}
              aria-describedby={phoneError ? ids.phoneError : undefined}
            />
            {phoneError && <FieldError id={ids.phoneError} msg={phoneError} />}
          </div>
        </div>
      </section>

      {/* Appartements */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between pb-2 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-900">
            Appartements à visiter <span className="text-red-400">*</span>
          </h2>
          <a href="/" target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: 'link', size: 'sm' })}>
            Voir tous les appartements<span className="sr-only"> (nouvel onglet)</span> <span aria-hidden="true">→</span>
          </a>
        </div>

        {apartments.length === 0 ? (
          <p className="text-sm text-gray-400 italic">Aucun appartement disponible pour le moment.</p>
        ) : (
          <div className="space-y-5">
            {/* Disponibles maintenant */}
            {availableApts.length > 0 && (
              <div className="space-y-3">
                {buildings.map(building => (
                  <div key={building}>
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">{building}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {availableApts.filter(a => a.building_address === building).map(apt => (
                        <AptCard key={apt.id} apt={apt} isSelected={selectedApts.includes(apt.id)} onToggle={() => toggleApt(apt.id)} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Prochainement disponibles */}
            {comingSoonApts.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <p className="text-xs font-semibold text-amber-600 uppercase tracking-wider">
                    Prochainement disponibles
                  </p>
                  <span className="text-xs text-amber-500 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">
                    Visite possible en anticipation
                  </span>
                </div>
                {csBuildingsSet.map(building => (
                  <div key={building}>
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">{building}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {comingSoonApts.filter(a => a.building_address === building).map(apt => (
                        <AptCard key={apt.id} apt={apt} isSelected={selectedApts.includes(apt.id)} onToggle={() => toggleApt(apt.id)} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {crossBuildingError && (
          <div role="alert" className="flex gap-2 bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700 mt-3">
            <span className="shrink-0" aria-hidden="true">⚠</span>
            <span>{crossBuildingError}</span>
          </div>
        )}
      </section>

      {/* Date et heure — vue calendrier */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-gray-900 pb-2 border-b border-gray-100">
          Date et heure souhaitées <span className="text-red-400">*</span>
        </h2>
        {availabilityData && !availabilityData.active ? (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm text-amber-800">
            Les visites ne sont pas disponibles pour le moment. Revenez plus tard.
          </div>
        ) : (
          <CalendarPicker
            selectedDate={date}
            selectedTime={time}
            slots={slots}
            loadingSlots={loadingSlots}
            availability={availabilityData}
            onDateChange={handleDateChange}
            onTimeChange={setTime}
          />
        )}
        {date && !loadingSlots && !time && slots.length > 0 && (
          <p className="text-xs text-amber-600">Veuillez sélectionner un créneau horaire.</p>
        )}
        {date && time && (
          <p role="status" className="text-xs text-teal font-medium">
            Créneau sélectionné : {fmtDate(date)} à {time}
          </p>
        )}
      </section>

      {/* Votre profil */}
      <section className="space-y-5">
        <h2 className="text-base font-semibold text-gray-900 pb-2 border-b border-gray-100">
          Votre profil
        </h2>

        <div>
          <RadioGroup
            legend="Situation"
            required
            name="situation"
            value={situation}
            options={[
              { value: 'student', label: 'Étudiant(e)' },
              { value: 'other',   label: 'Autre' },
            ]}
            onChange={setSituation}
          />
          {situationWarning && (
            <WarningBox>
              Nos logements sont réservés aux étudiants. Nous ne sommes malheureusement
              pas en mesure d&apos;étudier votre dossier, mais nous vous remercions de
              l&apos;intérêt que vous portez à nos appartements.
            </WarningBox>
          )}
          {situation === 'student' && (
            <div className="mt-3">
              <Label htmlFor={ids.studiesAt}>J&apos;étudie à</Label>
              <Input
                id={ids.studiesAt}
                value={studiesAt}
                onChange={e => setStudiesAt(e.target.value)}
                placeholder="Ex : Université de Rouen, INSA…"
              />
            </div>
          )}
        </div>

        <div>
          <RadioGroup
            legend="Garant"
            required
            name="guarantor_type"
            value={guarantorType}
            options={[
              { value: 'none',     label: 'Pas de garant' },
              { value: 'physical', label: 'Garant physique' },
              { value: 'visale',   label: 'Garantie Visale' },
            ]}
            onChange={setGuarantorType}
          />
        </div>

        <div>
          <Label required htmlFor={ids.income}>
            Revenus mensuels nets cumulés
            {guarantorType && guarantorType !== 'none' ? ' (vous + garant)' : ''}
          </Label>
          <div className="mt-2 space-y-1">
            <div className="flex items-center gap-4">
              <input
                id={ids.income}
                aria-valuetext={income === 0 ? 'Non renseigné' : `${income.toLocaleString('fr-FR')} € par mois`}
                type="range"
                min={0}
                max={INCOME_MAX}
                step={INCOME_STEP}
                value={income}
                onChange={e => setIncome(Number(e.target.value))}
                className="flex-1 accent-teal"
              />
              <span className="text-sm font-semibold text-gray-800 w-28 text-right shrink-0">
                {income === 0 ? 'Non renseigné' : `${income.toLocaleString('fr-FR')} €/mois`}
              </span>
            </div>
            {selectedApts.length > 0 && maxRent > 0 && (
              <p className="text-xs text-gray-400">
                Requis : gagner au moins 3 fois le loyer CC
              </p>
            )}
          </div>
          {incomeWarning && (
            <WarningBox>
              Nous exigeons des revenus mensuels nets d&apos;au moins 3 fois le loyer charges
              comprises ({(maxRent * 3).toLocaleString('fr-FR')} €/mois).
              Nous ne pouvons malheureusement pas étudier les dossiers ne remplissant pas
              cette condition.
            </WarningBox>
          )}
        </div>
      </section>

      {/* Votre projet */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-gray-900 pb-2 border-b border-gray-100">
          Votre projet
        </h2>
        <div>
          <Label required htmlFor={ids.duration}>Durée de location souhaitée</Label>
          <SelectEl
            id={ids.duration}
            value={duration ?? ''}
            onChange={e => setDuration(e.target.value ? Number(e.target.value) : null)}
            required
          >
            <option value="">Choisir une durée</option>
            {DURATION_OPTIONS.map(d => (
              <option key={d.value} value={d.value}>{d.label}</option>
            ))}
          </SelectEl>
        </div>
        <div>
          <Label htmlFor={ids.comments}>Commentaires</Label>
          <textarea
            id={ids.comments}
            value={comments}
            onChange={e => setComments(e.target.value)}
            rows={3}
            placeholder="Questions, situation actuelle, date d'emménagement souhaitée…"
            className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal/30 focus:border-teal resize-none"
          />
        </div>
      </section>

      {result && !result.ok && (
        <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {result.error}
        </p>
      )}

      <button
        type="submit"
        disabled={!canSubmit || !!phoneError || !!emailError || apartments.length === 0}
        className={buttonClass({ size: 'lg', fullWidth: true })}
      >
        {pending ? 'Envoi en cours…' : 'Envoyer ma demande de visite'}
      </button>
    </form>
  )
}
