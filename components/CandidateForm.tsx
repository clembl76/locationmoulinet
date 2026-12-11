'use client'

import { useState, useTransition, useRef, useEffect, useCallback, useId, cloneElement, isValidElement } from 'react'
import { createCandidateAction, type CandidateResult } from '@/app/candidater/actions'
import type { CandidateApartment } from '@/lib/adminData'
import { FAMILY_STATUSES } from '@/lib/familyStatus'
import { buttonClass } from '@/lib/buttonStyles'
import {
  NATIONALITIES,
  COUNTRIES,
  STUDIES_TYPES,
  EMPLOYMENT_TYPES,
  GUARANTOR_RELATIONSHIPS,
  SCHOLARSHIP_LEVELS,
  AMOUNT_INPUT_RE,
  AMOUNT_FORMAT_MESSAGE,
} from '@/lib/tenantAttributes'

// ─── Constants ────────────────────────────────────────────────────────────────

const PHONE_RE = /^(\+33|0033|0)[\s.-]?[1-9]([\s.-]?\d{2}){4}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DEFAULT_BIRTH_DATE = '2000-01-01'
const MAX_FILES = 5
// Vercel impose une limite stricte et non configurable de 4,5 Mo sur le corps d'une requête
// vers une Server Action (indépendante de next.config.ts) — au-delà, la requête est rejetée
// par la plateforme avant même d'atteindre le code de l'action (page blanche côté navigateur,
// sans message d'erreur exploitable). On reste à 4 Mo pour garder une marge de sécurité.
const MAX_FILE_BYTES = 4 * 1024 * 1024   // 4 Mo par fichier
const MAX_TOTAL_BYTES = 4 * 1024 * 1024  // 4 Mo total (vraie limite plateforme ≈ 4,5 Mo)

// ─── Helpers ──────────────────────────────────────────────────────────────────

function todayStr() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function maxBirthDate() {
  const d = new Date()
  d.setFullYear(d.getFullYear() - 16)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function fmtAvailable(apt: CandidateApartment) {
  if (apt.status === 'available') return 'Disponible maintenant'
  if (!apt.available_from) return 'Bientôt disponible'
  return `Disponible à partir du ${new Date(apt.available_from + 'T12:00:00').toLocaleDateString('fr-FR')}`
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`
}

async function compressIfImage(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) return file
  return new Promise((resolve) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(url)
      const MAX = 1400
      let { width, height } = img
      if (width > MAX || height > MAX) {
        if (width > height) { height = Math.round(height * MAX / width); width = MAX }
        else { width = Math.round(width * MAX / height); height = MAX }
      }
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d')!.drawImage(img, 0, 0, width, height)
      canvas.toBlob(
        blob => {
          if (!blob) { resolve(file); return }
          const name = file.name.replace(/\.[^.]+$/, '.jpg')
          resolve(new File([blob], name, { type: 'image/jpeg' }))
        },
        'image/jpeg',
        0.75,
      )
    }
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file) }
    img.src = url
  })
}

// ─── Small UI components ──────────────────────────────────────────────────────

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">
      {children}
    </h2>
  )
}

type FieldControlProps = {
  id?: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}

// Champ libellé : le <label> est relié à son contrôle unique (input, select, textarea ou
// SelectInput) via un id généré par useId ; l'erreur éventuelle est annoncée
// (role="alert") et rattachée au contrôle (aria-describedby + aria-invalid).
// Pour un groupe de boutons radio, utiliser ChoiceGroup.
function Field({
  label,
  required,
  error,
  children,
}: {
  label: string
  required?: boolean
  error?: string
  children: React.ReactElement<FieldControlProps>
}) {
  const id = useId()
  const errorId = `${id}-error`
  const control = isValidElement(children)
    ? cloneElement(children, {
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': error ? errorId : undefined,
      })
    : children
  return (
    <div data-field-label={label}>
      <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-1">
        {label}{required && <RequiredMark />}
      </label>
      {control}
      {error && <p id={errorId} role="alert" className="text-xs text-red-600 mt-1">{error}</p>}
    </div>
  )
}

function RequiredMark() {
  return <span className="text-red-600 ml-0.5" aria-hidden="true">*</span>
}

// Groupe de choix (radios) : <fieldset> + <legend> pour que la question soit annoncée
// avec chaque option.
function ChoiceGroup({
  legend,
  required,
  children,
}: {
  legend: string
  required?: boolean
  children: React.ReactNode
}) {
  return (
    <fieldset>
      <legend className="block text-sm font-medium text-gray-700 mb-1">
        {legend}{required && <RequiredMark />}
      </legend>
      {children}
    </fieldset>
  )
}

// min-h-11 : zone tactile ≥ 44px (standard mobile d'AGENTS.md).
const inputCls = 'w-full min-h-11 border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal/30 focus:border-teal'
const inputErrCls = 'w-full min-h-11 border border-red-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-red-300/30 focus:border-red-400'

function SelectInput(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={inputCls}>{props.children}</select>
}

// ─── FileSection ──────────────────────────────────────────────────────────────
// Permet d'accumuler jusqu'à MAX_FILES fichiers en les ajoutant un par un.
// Expose les fichiers via un hidden <input> synthétique (DataTransfer).

function FileSection({
  name,
  title,
  info,
  required,
  files,
  onFilesChange,
}: {
  name: string
  title: string
  info?: string
  required?: boolean
  files: File[]
  onFilesChange: (files: File[]) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [addError, setAddError] = useState('')
  const canAdd = files.length < MAX_FILES

  async function handleAdd(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? [])
    if (!picked.length) return
    e.target.value = ''
    setAddError('')

    const compressed = await Promise.all(picked.map(compressIfImage))

    const oversized = compressed.filter(f => f.size > MAX_FILE_BYTES)
    if (oversized.length > 0) {
      setAddError(
        `Fichier trop volumineux : ${oversized.map(f => `${f.name} (${formatBytes(f.size)})`).join(', ')}. Maximum ${formatBytes(MAX_FILE_BYTES)} par fichier. Compressez votre PDF ou réduisez sa qualité d'impression.`
      )
      return
    }

    const merged = [...files, ...compressed].slice(0, MAX_FILES)
    onFilesChange(merged)
  }

  function removeFile(index: number) {
    setAddError('')
    onFilesChange(files.filter((_, i) => i !== index))
  }

  return (
    <div className="space-y-2">
      <div>
        <p className="text-sm font-semibold text-gray-700">
          {title}{required && <RequiredMark />}
        </p>
        {info && <p className="text-xs text-gray-400 mt-0.5">{info}</p>}
      </div>

      {/* Liste des fichiers accumulés */}
      {files.length > 0 && (
        <ul className="space-y-1">
          {files.map((f, i) => (
            <li key={i} className={`flex items-center justify-between rounded-lg px-3 py-1.5 text-xs ${f.size > MAX_FILE_BYTES ? 'bg-red-50 border border-red-200' : 'bg-teal/10'}`}>
              <span className="text-gray-700 truncate max-w-[70%]">{f.name}</span>
              <span className={`ml-2 flex-shrink-0 ${f.size > MAX_FILE_BYTES ? 'text-red-500 font-semibold' : 'text-gray-400'}`}>{formatBytes(f.size)}</span>
              <button
                type="button"
                onClick={() => removeFile(i)}
                className="ml-1 -my-1.5 -mr-2 w-11 h-11 flex items-center justify-center rounded-lg text-gray-400 hover:text-red-500 flex-shrink-0 font-bold"
                aria-label={`Supprimer ${f.name}`}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      {addError && (
        <p role="alert" className="text-xs text-red-700 bg-red-50 rounded-lg px-3 py-2">{addError}</p>
      )}

      {/* Bouton ajouter */}
      {canAdd && (
        <div>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png"
            className="hidden"
            onChange={handleAdd}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className={buttonClass({ variant: 'link' })}
            aria-label={`Ajouter un fichier — ${title}${files.length > 0 ? ` (${files.length}/${MAX_FILES})` : ''}`}
          >
            + Ajouter un fichier {files.length > 0 ? `(${files.length}/${MAX_FILES})` : ''}
          </button>
        </div>
      )}
      {!canAdd && (
        <p className="text-xs text-gray-400">Maximum {MAX_FILES} fichiers atteint.</p>
      )}
    </div>
  )
}

// ─── AptCard ──────────────────────────────────────────────────────────────────

function AptCard({
  apt,
  isSelected,
  desiredDate,
  onSelect,
}: {
  apt: CandidateApartment
  isSelected: boolean
  desiredDate: string
  onSelect: () => void
}) {
  const blocked = apt.status === 'coming_soon' && apt.available_from && desiredDate
    ? desiredDate < apt.available_from
    : false

  return (
    <button
      type="button"
      onClick={blocked ? undefined : onSelect}
      disabled={blocked}
      aria-pressed={isSelected}
      className={[
        'w-full text-left p-4 rounded-xl border transition-all',
        isSelected
          ? 'border-teal bg-teal/10'
          : blocked
            ? 'border-gray-100 bg-gray-50 opacity-60 cursor-not-allowed'
            : 'border-gray-200 bg-white hover:border-teal/40',
      ].join(' ')}
    >
      <div className="flex justify-between items-start">
        <div>
          <p className="font-semibold text-gray-900 text-sm">Appartement {apt.number}</p>
          <p className="text-xs text-gray-500 mt-0.5">{apt.building_address} · {apt.surface_area} m²</p>
        </div>
        <p className="text-sm font-semibold text-gray-900">{apt.rent_including_charges} €/mois CC</p>
      </div>
      <p className={`text-xs mt-2 ${apt.status === 'coming_soon' ? 'text-amber-600' : 'text-green-600'}`}>
        {blocked
          ? `Disponible à partir du ${new Date(apt.available_from! + 'T12:00:00').toLocaleDateString('fr-FR')} — date souhaitée trop tôt`
          : fmtAvailable(apt)}
      </p>
    </button>
  )
}

// ─── PersonBlock ──────────────────────────────────────────────────────────────

function PersonBlock({
  prefix,
  emailError,
  phoneError,
  onEmailBlur,
  onEmailChange,
  onPhoneBlur,
  onPhoneChange,
}: {
  prefix: string
  emailError: string
  phoneError: string
  onEmailBlur: (v: string) => void
  onEmailChange: (v: string) => void
  onPhoneBlur: (v: string) => void
  onPhoneChange: (v: string) => void
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <Field label="Civilité" required>
          <SelectInput name={`${prefix}title`} required>
            <option value="">—</option>
            <option value="M.">M.</option>
            <option value="Mme">Mme</option>
          </SelectInput>
        </Field>
        <div />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Prénom" required>
          <input name={`${prefix}first_name`} required className={inputCls} />
        </Field>
        <Field label="Nom" required>
          <input name={`${prefix}last_name`} required className={inputCls} />
        </Field>
      </div>
      <Field label="Email" required error={emailError}>
        <input
          name={`${prefix}email`}
          type="email"
          required
          className={emailError ? inputErrCls : inputCls}
          onChange={e => onEmailChange(e.target.value)}
          onBlur={e => onEmailBlur(e.target.value)}
        />
      </Field>
      <Field label="Téléphone" required error={phoneError}>
        <input
          name={`${prefix}phone`}
          type="tel"
          required
          placeholder="06 12 34 56 78"
          className={phoneError ? inputErrCls : inputCls}
          onChange={e => onPhoneChange(e.target.value)}
          onBlur={e => onPhoneBlur(e.target.value)}
        />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Date de naissance" required>
          <input
            name={`${prefix}birth_date`}
            type="date"
            required
            defaultValue={DEFAULT_BIRTH_DATE}
            max={maxBirthDate()}
            className={inputCls}
          />
        </Field>
        <Field label="Lieu de naissance" required>
          <input name={`${prefix}birth_place`} required placeholder="Ville, Pays" className={inputCls} />
        </Field>
      </div>
      <Field label="Adresse actuelle" required>
        <input name={`${prefix}address`} required placeholder="N° rue, code postal, ville, pays" className={inputCls} />
      </Field>
    </div>
  )
}

// ─── Situation (nationalité, études, activité, revenus, bourse) ──────────────
// Champs obligatoires de la spec du 11/12/2026 §7.2 — mêmes colonnes que lease_tenants / tenants.

// Montant en euros : chiffres et espaces, décimales avec virgule ou point. Le symbole € est refusé
// avec un message explicite (même règle côté serveur : parseAmountInput).
// `id` est fourni par Field (lien avec le <label>) ; l'aide ou l'erreur est rattachée au champ.
function AmountInput({ id, name, placeholder }: { id?: string; name: string; placeholder: string }) {
  const [invalid, setInvalid] = useState(false)
  const helpId = `${id ?? name}-help`
  return (
    <>
      <input
        id={id}
        name={name}
        required
        inputMode="decimal"
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        aria-describedby={helpId}
        className={invalid ? inputErrCls : inputCls}
        onChange={e => {
          const value = e.target.value.trim()
          const bad = value !== '' && !AMOUNT_INPUT_RE.test(value)
          e.target.setCustomValidity(bad ? AMOUNT_FORMAT_MESSAGE : '')
          setInvalid(bad)
        }}
      />
      {invalid
        ? <p id={helpId} role="alert" className="text-xs text-red-600 mt-1">{AMOUNT_FORMAT_MESSAGE}</p>
        : <p id={helpId} className="text-xs text-gray-500 mt-1">En chiffres, sans le symbole € (ex. 1 250,50).</p>}
    </>
  )
}

// Champs suivis à part dans le résumé « Pour activer le bouton d'envoi ».
const FIELDS_TRACKED_ELSEWHERE = new Set(['desired_signing_date', 'has_guarantor'])

/** Libellés des champs obligatoires vides ou mal remplis (les pièces justificatives sont suivies à part). */
function listMissingFields(form: HTMLFormElement): string[] {
  const labels: string[] = []
  for (const el of Array.from(form.elements)) {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) continue
    if (!el.willValidate || el.validity.valid || el.type === 'file' || FIELDS_TRACKED_ELSEWHERE.has(el.name)) continue
    const label = el.closest('[data-field-label]')?.getAttribute('data-field-label') ?? el.name
    const full = el.name.startsWith('g_') && !/garant/i.test(label) ? `${label} (garant)` : label
    if (!labels.includes(full)) labels.push(full)
  }
  return labels
}

function SituationBlock({
  scholarship,
  onScholarshipChange,
}: {
  scholarship: string
  onScholarshipChange: (value: string) => void
}) {
  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500 bg-gray-50 rounded-lg px-3 py-2">
        Ces informations et vos pièces servent uniquement à l{"'"}étude de votre candidature locative :
        seul ce qui est nécessaire à l{"'"}instruction du dossier vous est demandé.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Nationalité" required>
          <SelectInput name="nationality" required defaultValue="">
            <option value="">—</option>
            {NATIONALITIES.map(n => <option key={n} value={n}>{n}</option>)}
          </SelectInput>
        </Field>
        <Field label="Pays de naissance" required>
          <SelectInput name="birth_country" required defaultValue="">
            <option value="">—</option>
            {COUNTRIES.map(c => <option key={c} value={c}>{c}</option>)}
          </SelectInput>
        </Field>
      </div>
      <Field label="Type d'études" required>
        <SelectInput name="studies_type" required defaultValue="">
          <option value="">—</option>
          {STUDIES_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
        </SelectInput>
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Établissement (école ou université)" required>
          <input name="studies_institution" required placeholder="Ex. Université de Rouen" className={inputCls} />
        </Field>
        <Field label="Programme d'études / spécialité" required>
          <input name="studies_program" required placeholder="Ex. Licence 2 de droit" className={inputCls} />
        </Field>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Activité rémunérée" required>
          <SelectInput name="employment_type" required defaultValue="">
            <option value="">—</option>
            {EMPLOYMENT_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
          </SelectInput>
        </Field>
        <Field label="Votre revenu mensuel net (€)" required>
          <AmountInput name="monthly_income_eur" placeholder="0 si aucun revenu" />
        </Field>
      </div>
      <Field label="Êtes-vous boursier(e) ?" required>
        <SelectInput name="scholarship_status" required value={scholarship} onChange={e => onScholarshipChange(e.target.value)}>
          <option value="">—</option>
          <option value="oui">Oui</option>
          <option value="non">Non</option>
        </SelectInput>
      </Field>
      {scholarship === 'oui' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Montant annuel de la bourse (€)" required>
            <AmountInput name="scholarship_amount_year_eur" placeholder="Ex. 5 500" />
          </Field>
          <Field label="Échelon" required>
            <SelectInput name="scholarship_level" required defaultValue="">
              <option value="">—</option>
              {SCHOLARSHIP_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
            </SelectInput>
          </Field>
        </div>
      )}
    </div>
  )
}

function GuarantorSituationFields() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <Field label="Lien avec le garant" required>
        <SelectInput name="g_relationship" required defaultValue="">
          <option value="">—</option>
          {GUARANTOR_RELATIONSHIPS.map(r => <option key={r} value={r}>{r}</option>)}
        </SelectInput>
      </Field>
      <Field label="Revenu mensuel net du garant seul (€)" required>
        <AmountInput name="g_monthly_income_eur" placeholder="Revenu individuel, pas celui du foyer" />
      </Field>
    </div>
  )
}

// ─── State type for all file sections ────────────────────────────────────────

type FileSections = {
  candidate_identity: File[]
  candidate_income: File[]
  candidate_status: File[]
  guarantor_identity: File[]
  guarantor_income: File[]
}

// ─── Main Form ────────────────────────────────────────────────────────────────

export default function CandidateForm({ apartments }: { apartments: CandidateApartment[] }) {
  const formRef = useRef<HTMLFormElement>(null)
  const [pending, startTransition] = useTransition()

  const [hasGuarantor, setHasGuarantor] = useState<boolean | null>(null)
  const [scholarship, setScholarship] = useState('')
  // Clé texte (libellés séparés par \n) : un setState à valeur identique ne relance pas de rendu.
  const [missingFieldsKey, setMissingFieldsKey] = useState('')
  const missingFields = missingFieldsKey ? missingFieldsKey.split('\n') : []
  const updateMissingFields = useCallback(() => {
    if (formRef.current) setMissingFieldsKey(listMissingFields(formRef.current).join('\n'))
  }, [])
  // Après chaque rendu : des champs apparaissent ou disparaissent (garant, bourse).
  useEffect(() => { updateMissingFields() })
  const [selectedAptId, setSelectedAptId] = useState<string>('')
  const [desiredDate, setDesiredDate] = useState('')
  const [result, setResult] = useState<CandidateResult | null>(null)

  const [emailError, setEmailError] = useState('')
  const [phoneError, setPhoneError] = useState('')
  const [gEmailError, setGEmailError] = useState('')
  const [gPhoneError, setGPhoneError] = useState('')

  const [fileSections, setFileSections] = useState<FileSections>({
    candidate_identity: [],
    candidate_income: [],
    candidate_status: [],
    guarantor_identity: [],
    guarantor_income: [],
  })

  function setSection(key: keyof FileSections) {
    return (files: File[]) => setFileSections(prev => ({ ...prev, [key]: files }))
  }

  const selectedApt = apartments.find(a => a.id === selectedAptId) ?? null

  function validateEmail(value: string, setErr: (s: string) => void) {
    if (!value.trim()) { setErr(''); return }
    setErr(EMAIL_RE.test(value.trim()) ? '' : 'Adresse email invalide')
  }

  function validatePhone(value: string, setErr: (s: string) => void) {
    if (!value.trim()) { setErr(''); return }
    setErr(PHONE_RE.test(value.trim()) ? '' : 'Format invalide. Ex : 06 12 34 56 78 ou +33 6 12 34 56 78')
  }

  const hasErrors = !!(emailError || phoneError || (hasGuarantor && (gEmailError || gPhoneError)))

  // Pièces obligatoires (cf. astérisques rouges sur les FileSection ci-dessous) : identité
  // candidat toujours, revenus candidat si pas de garant, identité + revenus garant si garant.
  const missingCandidateIdentity = fileSections.candidate_identity.length === 0
  const missingCandidateIncome = hasGuarantor === false && fileSections.candidate_income.length === 0
  const missingGuarantorIdentity = hasGuarantor === true && fileSections.guarantor_identity.length === 0
  const missingGuarantorIncome = hasGuarantor === true && fileSections.guarantor_income.length === 0
  const missingRequiredFiles = missingCandidateIdentity || missingCandidateIncome || missingGuarantorIdentity || missingGuarantorIncome

  const canSubmit = !pending && !!selectedAptId && hasGuarantor !== null && !!desiredDate && !hasErrors && !missingRequiredFiles
    && missingFields.length === 0

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (hasErrors) return
    const form = e.currentTarget

    const allFiles = Object.values(fileSections).flat()
    const totalBytes = allFiles.reduce((sum, f) => sum + f.size, 0)
    if (totalBytes > MAX_TOTAL_BYTES) {
      setResult({
        ok: false,
        error: `Poids total des fichiers trop élevé : ${formatBytes(totalBytes)} (maximum ${formatBytes(MAX_TOTAL_BYTES)}). Supprimez ou compressez certains documents.`,
      })
      return
    }
    const oversized = allFiles.filter(f => f.size > MAX_FILE_BYTES)
    if (oversized.length > 0) {
      setResult({
        ok: false,
        error: `Certains fichiers dépassent ${formatBytes(MAX_FILE_BYTES)} : ${oversized.map(f => f.name).join(', ')}. Veuillez les supprimer et les remplacer par des versions allégées.`,
      })
      return
    }
    if (missingRequiredFiles) {
      setResult({ ok: false, error: 'Merci de joindre toutes les pièces justificatives obligatoires (marquées d\'un *).' })
      return
    }

    const formData = new FormData(form)
    if (selectedApt) formData.set('apt_number', selectedApt.number)

    for (const key of ['candidate_docs_identity','candidate_docs_income','candidate_docs_status','guarantor_docs_identity','guarantor_docs_income']) {
      formData.delete(key)
    }
    fileSections.candidate_identity.forEach(f => formData.append('candidate_docs_identity', f))
    fileSections.candidate_income.forEach(f => formData.append('candidate_docs_income', f))
    fileSections.candidate_status.forEach(f => formData.append('candidate_docs_status', f))
    fileSections.guarantor_identity.forEach(f => formData.append('guarantor_docs_identity', f))
    fileSections.guarantor_income.forEach(f => formData.append('guarantor_docs_income', f))

    startTransition(async () => {
      const r = await createCandidateAction(formData)
      setResult(r)
      if (r.ok) {
        form.reset()
        setFileSections({
          candidate_identity: [],
          candidate_income: [],
          candidate_status: [],
          guarantor_identity: [],
          guarantor_income: [],
        })
      }
    })
  }

  if (result?.ok) {
    return (
      <div role="status" className="bg-white rounded-2xl border border-gray-100 shadow-sm p-8 text-center space-y-3">
        <div className="text-4xl" aria-hidden="true">✓</div>
        <h2 className="text-xl font-bold text-gray-900">Candidature envoyée !</h2>
        <p className="text-sm text-gray-500">
          Votre dossier a bien été reçu. Nous vous contacterons prochainement.
        </p>
        {result.driveWarning && (
          <p className="text-xs text-amber-600 bg-amber-50 rounded-lg px-3 py-2 text-left">
            ⚠ {result.driveWarning}
          </p>
        )}
      </div>
    )
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} onChange={updateMissingFields} className="space-y-6">

      {/* ── Vos informations ───────────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
        <SectionTitle>Vos informations</SectionTitle>
        <PersonBlock
          prefix=""
          emailError={emailError}
          phoneError={phoneError}
          onEmailBlur={v => validateEmail(v, setEmailError)}
          onEmailChange={v => { if (emailError) validateEmail(v, setEmailError) }}
          onPhoneBlur={v => validatePhone(v, setPhoneError)}
          onPhoneChange={v => { if (phoneError) validatePhone(v, setPhoneError) }}
        />
        <Field label="Situation familiale" required>
          <SelectInput name="family_status" required>
            <option value="">—</option>
            {FAMILY_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </SelectInput>
        </Field>
      </div>

      {/* ── Votre situation ────────────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
        <SectionTitle>Votre situation</SectionTitle>
        <SituationBlock scholarship={scholarship} onScholarshipChange={setScholarship} />
      </div>

      {/* ── Date souhaitée ─────────────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <SectionTitle>Date de début de bail souhaitée</SectionTitle>
        <Field label="Date souhaitée" required>
          <input
            name="desired_signing_date"
            type="date"
            required
            min={todayStr()}
            value={desiredDate}
            onChange={e => setDesiredDate(e.target.value)}
            className={inputCls}
          />
        </Field>
      </div>

      {/* ── Appartement souhaité ───────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <SectionTitle>Appartement souhaité</SectionTitle>
        <div className="space-y-3">
          {apartments.length === 0 && (
            <p className="text-sm text-gray-400">Aucun appartement disponible pour le moment.</p>
          )}
          {apartments.map(apt => (
            <AptCard
              key={apt.id}
              apt={apt}
              isSelected={selectedAptId === apt.id}
              desiredDate={desiredDate}
              onSelect={() => setSelectedAptId(apt.id)}
            />
          ))}
        </div>
        <input type="hidden" name="apartment_id" value={selectedAptId} />
      </div>

      {/* ── Garant ────────────────────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-6">
        <div>
          <SectionTitle>Garant</SectionTitle>
          <ChoiceGroup legend="Avez-vous un garant ?" required>
            <div className="flex gap-4 mt-1">
              <label className="flex items-center gap-2 min-h-11 pr-2 text-sm cursor-pointer">
                <input type="radio" name="has_guarantor" value="yes" required
                  checked={hasGuarantor === true} onChange={() => setHasGuarantor(true)} />
                Oui
              </label>
              <label className="flex items-center gap-2 min-h-11 pr-2 text-sm cursor-pointer">
                <input type="radio" name="has_guarantor" value="no"
                  checked={hasGuarantor === false} onChange={() => setHasGuarantor(false)} />
                Non
              </label>
            </div>
          </ChoiceGroup>
        </div>

        {hasGuarantor && (
          <div>
            <SectionTitle>Informations du garant</SectionTitle>
            <PersonBlock
              prefix="g_"
              emailError={gEmailError}
              phoneError={gPhoneError}
              onEmailBlur={v => validateEmail(v, setGEmailError)}
              onEmailChange={v => { if (gEmailError) validateEmail(v, setGEmailError) }}
              onPhoneBlur={v => validatePhone(v, setGPhoneError)}
              onPhoneChange={v => { if (gPhoneError) validatePhone(v, setGPhoneError) }}
            />
            <div className="mt-4">
              <GuarantorSituationFields />
            </div>
          </div>
        )}
      </div>

      {/* ── Justificatifs garant (avant ceux du locataire) ─────────────────── */}
      {hasGuarantor && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-6">
          <SectionTitle>Justificatifs garant(e)</SectionTitle>

          <FileSection
            name="guarantor_docs_identity"
            title="Identité"
            required
            info="Pièce d'identité : Passeport ou Carte d'identité, Titre de séjour si vous en avez un."
            files={fileSections.guarantor_identity}
            onFilesChange={setSection('guarantor_identity')}
          />

          <FileSection
            name="guarantor_docs_income"
            title="Revenus"
            required
            info="Justificatifs de revenus du seul garant (pas du foyer) : 3 dernières fiches de paie ou dernier avis d'imposition ou attestation de retraite."
            files={fileSections.guarantor_income}
            onFilesChange={setSection('guarantor_income')}
          />
        </div>
      )}

      {/* ── Vos justificatifs ──────────────────────────────────────────────── */}
      {hasGuarantor !== null && (
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-6">
        <SectionTitle>Vos justificatifs</SectionTitle>

        <FileSection
          name="candidate_docs_identity"
          title="Identité"
          required
          info="Pièce d'identité : Passeport ou Carte d'identité, Titre de séjour si vous en avez un."
          files={fileSections.candidate_identity}
          onFilesChange={setSection('candidate_identity')}
        />

        <FileSection
          name="candidate_docs_income"
          title="Revenus"
          required={hasGuarantor === false}
          info={
            hasGuarantor === false
              ? "Justificatifs de revenus : 3 dernières fiches de paie ou dernier avis d'imposition ou attestation de retraite."
              : hasGuarantor === true
                ? "Compléments de revenus : tout document justifiant de revenus complémentaires tels que Justificatif de bourse, Justificatif de versement sur un compte bancaire par les parents…"
                : "Indiquez d'abord si vous avez un garant."
          }
          files={fileSections.candidate_income}
          onFilesChange={setSection('candidate_income')}
        />

        <FileSection
          name="candidate_docs_status"
          title="Statut"
          info="Justificatif de votre statut : Carte d'étudiant ou Justificatif de scolarité ou Convention de Stage/Apprentissage."
          files={fileSections.candidate_status}
          onFilesChange={setSection('candidate_status')}
        />
      </div>
      )}

      {/* ── Indicateur poids total ───────────────────────────────────────── */}
      {(() => {
        const allFiles = Object.values(fileSections).flat()
        if (allFiles.length === 0) return null
        const total = allFiles.reduce((s, f) => s + f.size, 0)
        const pct = Math.min(100, Math.round(total / MAX_TOTAL_BYTES * 100))
        const overLimit = total > MAX_TOTAL_BYTES
        return (
          <div className={`rounded-xl border px-4 py-3 text-sm ${overLimit ? 'bg-red-50 border-red-200 text-red-700' : 'bg-gray-50 border-gray-100 text-gray-500'}`}>
            <div className="flex justify-between mb-1.5">
              <span>Poids total des pièces jointes</span>
              <span className="font-semibold">{formatBytes(total)} / {formatBytes(MAX_TOTAL_BYTES)}</span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-1.5">
              <div
                className={`h-1.5 rounded-full transition-all ${overLimit ? 'bg-red-500' : pct > 80 ? 'bg-amber-400' : 'bg-teal'}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            {overLimit && (
              <p className="mt-1.5 text-xs">Supprimez ou allégez des fichiers pour pouvoir envoyer votre dossier.</p>
            )}
          </div>
        )
      })()}

      {/* ── Erreur serveur ────────────────────────────────────────────────── */}
      {result && !result.ok && (
        <div role="alert" className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
          {result.error}
        </div>
      )}

      {/* ── Résumé des conditions manquantes ─────────────────────────────── */}
      {!canSubmit && !pending && (
        <div aria-live="polite" className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 space-y-0.5">
          <p className="font-semibold mb-1">Pour activer le bouton d{"'"}envoi :</p>
          {missingFields.length > 0 && <p>• Complétez ou corrigez : {missingFields.join(', ')}</p>}
          {!desiredDate && <p>• Renseignez la date de début souhaitée</p>}
          {!selectedAptId && <p>• Sélectionnez un appartement</p>}
          {hasGuarantor === null && <p>• Précisez si vous avez un garant (Oui / Non)</p>}
          {hasErrors && <p>• Corrigez les erreurs dans les champs email ou téléphone</p>}
          {hasGuarantor !== null && missingCandidateIdentity && <p>• Joignez votre pièce d{"'"}identité</p>}
          {missingCandidateIncome && <p>• Joignez un justificatif de revenus</p>}
          {missingGuarantorIdentity && <p>• Joignez la pièce d{"'"}identité du garant</p>}
          {missingGuarantorIncome && <p>• Joignez un justificatif de revenus du garant</p>}
        </div>
      )}

      {/* ── Submit ────────────────────────────────────────────────────────── */}
      <button
        type="submit"
        disabled={!canSubmit}
        className={buttonClass({ size: 'lg', fullWidth: true })}
      >
        {pending ? 'Envoi en cours…' : 'Envoyer ma candidature'}
      </button>
    </form>
  )
}
