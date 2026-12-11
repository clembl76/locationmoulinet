/**
 * Logique pure de l'import des attributs locataires extraits en décembre 2026
 * (nationalité, études, travail, bourse, garant) — portage du script Python fourni avec la spec.
 * Aucune I/O ici — voir scripts/import_attributs_locataires.mjs pour la lecture du CSV et l'écriture en base.
 *
 * Source : extraction_complete_baux.csv, 1 ligne par bail. Colonnes utilisées :
 *   locataire, apt, entree (AAAA-MM-JJ), nationalite, nationalite_commentaire, naissance_pays,
 *   garant, garant_type, garant_revenu_mensuel_eur, garant_revenu_commentaire,
 *   etudes_lieu, etudes_type, etudes_commentaire, travaille_type, travaille_revenu_mensuel_eur,
 *   travaille_commentaire, bourse, bourse_montant_annuel_eur, bourse_commentaire, remarques
 *
 * Règles (validées par Clémentine le 11/12/2026) :
 * - « non trouvée » devient NULL partout, sauf scholarship_status où 'non trouvee' est une valeur métier
 *   (pas de justificatif) conservée telle quelle — jamais convertie en 'non'.
 * - nationality_source : 'deduite' / 'memoire' d'après le commentaire, 'piece' sinon.
 * - Appariement d'un bail : nom normalisé + appartement + date d'entrée la plus proche de signing_date ou
 *   move_in_inspection_date (tolérance 400 jours). Les doublons de tenants sans bail ne sont jamais ciblés.
 * - Les garants ne sont JAMAIS créés : seules les lignes guarantors existantes sont enrichies.
 */

/** Écart maximal (jours) entre la date d'entrée du CSV et les dates du bail. */
export const MATCH_TOLERANCE_DAYS = 400

/** Valeur métier conservée pour une bourse sans justificatif. */
export const SCHOLARSHIP_NOT_FOUND = 'non trouvee'

/** Majuscules, sans accents, tirets et apostrophes remplacés par des espaces, espaces compactés. */
export function normalizeName(raw) {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[-'’]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ')
}

/** Vrai pour « non trouvée » / « non trouvé » (le CSV emploie les deux), quelle que soit la casse ou l'accent. */
export function isNotFound(raw) {
  return /^NON TROUVEE?S?$/.test(normalizeName(raw))
}

/** Texte nettoyé : vide ou « non trouvée » → null. */
export function cleanText(raw) {
  const s = String(raw ?? '').trim()
  if (s === '' || isNotFound(s)) return null
  return s
}

/**
 * Montant : "7 560,33", "7560.33", "1 200 €" → nombre ; vide ou « non trouvée » → null.
 * Valeur illisible → { error } pour que l'appelant la signale (jamais d'écriture silencieuse d'un null).
 */
export function parseAmount(raw) {
  const s = String(raw ?? '').trim()
  if (s === '' || isNotFound(s)) return { value: null }
  const cleaned = s.replace(/[€\s  ]/g, '').replace(',', '.')
  const n = Number(cleaned)
  if (cleaned === '' || !Number.isFinite(n)) return { value: null, error: `montant illisible « ${s} »` }
  return { value: Math.round(n * 100) / 100 }
}

/** "2024-09-01" → Date UTC ; vide ou invalide → null. */
export function parseIsoDate(raw) {
  const m = String(raw ?? '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return null
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return d.getUTCMonth() === Number(m[2]) - 1 ? d : null
}

function daysBetween(a, b) {
  return Math.round(Math.abs(a.getTime() - b.getTime()) / 86_400_000)
}

/** Provenance de la nationalité d'après le commentaire d'extraction. */
export function nationalitySource(comment, nationality) {
  if (cleanText(nationality) === null) return null
  const c = normalizeName(comment)
  if (c.includes('DEDUITE DU LIEU DE NAISSANCE')) return 'deduite'
  if (c.includes('MEMOIRE')) return 'memoire'
  return 'piece'
}

/** Échelon CROUS lu dans le commentaire de bourse : "échelon 5", "échelon 0bis". */
export function scholarshipLevel(comment) {
  const m = String(comment ?? '').match(/[ée]chelon\s*([0-9]+(?:\s?bis)?)/i)
  return m ? m[1].replace(/\s/g, '') : null
}

/**
 * Statut de bourse : 'oui' → 'oui', « non trouvée » → 'non trouvee' (valeur métier), vide → null.
 * Toute autre valeur (ex. « non ») n'a pas de traduction autorisée → null + avertissement.
 */
export function scholarshipStatus(raw) {
  const s = String(raw ?? '').trim()
  if (s === '') return { value: null }
  if (normalizeName(s) === 'OUI') return { value: 'oui' }
  if (isNotFound(s)) return { value: SCHOLARSHIP_NOT_FOUND }
  return { value: null, error: `valeur de bourse inattendue « ${s} » (ni « oui » ni « non trouvée »)` }
}

/** Analyse CSV (RFC 4180 : guillemets, virgules et retours à la ligne dans les champs). */
export function parseCsv(content) {
  const text = String(content ?? '').replace(/^﻿/, '')
  const records = []
  let field = ''
  let record = []
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++ } else inQuotes = false
      } else field += ch
    } else if (ch === '"') inQuotes = true
    else if (ch === ',') { record.push(field); field = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      record.push(field); field = ''
      if (record.some(f => f !== '')) records.push(record)
      record = []
    } else field += ch
  }
  record.push(field)
  if (record.some(f => f !== '')) records.push(record)
  if (records.length === 0) return []
  const header = records[0].map(h => h.trim())
  return records.slice(1).map(cells => Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ''])))
}

/** Colonnes indispensables du CSV : leur absence arrête l'import. */
export const REQUIRED_COLUMNS = [
  'locataire', 'apt', 'entree', 'nationalite', 'nationalite_commentaire', 'naissance_pays',
  'garant', 'garant_type', 'garant_revenu_mensuel_eur', 'garant_revenu_commentaire',
  'etudes_lieu', 'etudes_type', 'etudes_commentaire', 'travaille_type', 'travaille_revenu_mensuel_eur',
  'travaille_commentaire', 'bourse', 'bourse_montant_annuel_eur', 'bourse_commentaire', 'remarques',
]

export function missingColumns(rows) {
  if (rows.length === 0) return [...REQUIRED_COLUMNS]
  return REQUIRED_COLUMNS.filter(c => !(c in rows[0]))
}

/**
 * Trouve la ligne lease_tenants d'une ligne CSV.
 * leaseTenants : [{ lease_id, tenant_id, last_name, first_name, apt, signing_date, move_in_inspection_date }]
 * Le nom du CSV est comparé dans les deux ordres (NOM Prénom / Prénom NOM).
 */
export function matchLeaseTenant(row, leaseTenants, tolerance = MATCH_TOLERANCE_DAYS) {
  const key = normalizeName(row.locataire)
  const apt = String(row.apt ?? '').trim()
  const entry = parseIsoDate(row.entree)
  let best = null
  let bestDelta = Infinity
  for (const lt of leaseTenants) {
    const names = [
      normalizeName(`${lt.last_name} ${lt.first_name}`),
      normalizeName(`${lt.first_name} ${lt.last_name}`),
    ]
    if (!names.includes(key) || String(lt.apt ?? '').trim() !== apt) continue
    const deltas = [lt.signing_date, lt.move_in_inspection_date]
      .map(parseIsoDate)
      .filter(Boolean)
      .map(d => (entry ? daysBetween(d, entry) : Infinity))
    const delta = deltas.length ? Math.min(...deltas) : Infinity
    if (delta < bestDelta) { best = lt; bestDelta = delta }
  }
  if (!best || bestDelta > tolerance) return null
  return { ...best, delta: bestDelta }
}

function notesOf(row) {
  return [row.etudes_commentaire, row.travaille_commentaire, row.bourse_commentaire, row.garant_revenu_commentaire, row.remarques]
    .map(x => String(x ?? '').trim())
    .filter(Boolean)
    .join(' | ') || null
}

/**
 * Construit le plan d'import.
 * guarantorTenantIds : Set des tenant_id qui ont au moins une ligne guarantors.
 * Retourne { tenants, guarantors, leaseTenants, unmatched, warnings } — chaque mise à jour est
 * { match: {colonne: valeur}, values: {colonne: valeur}, label }.
 */
export function buildAttributesImport(rows, leaseTenants, guarantorTenantIds) {
  const tenants = []
  const guarantors = []
  const leaseTenantUpdates = []
  const unmatched = []
  const warnings = []
  const tenantDone = new Set()
  const guarantorDone = new Set()
  const leaseTenantDone = new Set()

  for (const row of rows) {
    const label = `${String(row.locataire ?? '').trim()} — apt ${String(row.apt ?? '').trim()}, entrée ${String(row.entree ?? '').trim() || '?'}`
    const match = matchLeaseTenant(row, leaseTenants)
    if (!match) { unmatched.push(label); continue }
    const { tenant_id: tenantId, lease_id: leaseId } = match

    const ltKey = `${leaseId}|${tenantId}`
    if (leaseTenantDone.has(ltKey)) {
      warnings.push(`${label} : bail déjà apparié par une autre ligne du CSV — ligne ignorée`)
      continue
    }
    leaseTenantDone.add(ltKey)

    if (!tenantDone.has(tenantId)) {
      tenantDone.add(tenantId)
      tenants.push({
        label,
        match: { id: tenantId },
        values: {
          nationality: cleanText(row.nationalite),
          birth_country: cleanText(row.naissance_pays),
          nationality_source: nationalitySource(row.nationalite_commentaire, row.nationalite),
        },
      })
    }

    const hasGuarantor = normalizeName(row.garant) === 'OUI'
    if (hasGuarantor && !guarantorTenantIds.has(tenantId)) {
      warnings.push(`${label} : garant « oui » dans le CSV mais aucune ligne guarantors — non créée (création manuelle)`)
    } else if (hasGuarantor && !guarantorDone.has(tenantId)) {
      guarantorDone.add(tenantId)
      const income = parseAmount(row.garant_revenu_mensuel_eur)
      if (income.error) warnings.push(`${label} : revenu garant — ${income.error}`)
      guarantors.push({
        label,
        match: { tenant_id: tenantId },
        values: { relationship: cleanText(row.garant_type), monthly_income_eur: income.value },
      })
    }

    const tenantIncome = parseAmount(row.travaille_revenu_mensuel_eur)
    if (tenantIncome.error) warnings.push(`${label} : revenu locataire — ${tenantIncome.error}`)
    const scholarshipAmount = parseAmount(row.bourse_montant_annuel_eur)
    if (scholarshipAmount.error) warnings.push(`${label} : montant de bourse — ${scholarshipAmount.error}`)
    const status = scholarshipStatus(row.bourse)
    if (status.error) warnings.push(`${label} : ${status.error}`)

    leaseTenantUpdates.push({
      label,
      match: { lease_id: leaseId, tenant_id: tenantId },
      values: {
        studies_institution: cleanText(row.etudes_lieu),
        studies_type: cleanText(row.etudes_type),
        employment_type: cleanText(row.travaille_type),
        monthly_income_eur: tenantIncome.value,
        scholarship_status: status.value,
        scholarship_amount_year_eur: scholarshipAmount.value,
        scholarship_level: scholarshipLevel(row.bourse_commentaire),
        attributes_notes: notesOf(row),
      },
    })
  }

  return { tenants, guarantors, leaseTenants: leaseTenantUpdates, unmatched, warnings }
}

function sqlLiteral(v) {
  if (v === null || v === undefined) return 'NULL'
  if (typeof v === 'number') return String(v)
  return `'${String(v).replace(/'/g, "''")}'`
}

/** Traduit une mise à jour du plan en instruction SQL (fichier de revue du dry-run). */
export function toSql(table, update) {
  const set = Object.entries(update.values).map(([k, v]) => `${k} = ${sqlLiteral(v)}`).join(', ')
  const where = Object.entries(update.match).map(([k, v]) => `${k} = ${sqlLiteral(v)}`).join(' AND ')
  return `UPDATE public.${table} SET ${set} WHERE ${where};`
}
