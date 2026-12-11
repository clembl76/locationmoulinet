/**
 * Import des attributs locataires extraits en décembre 2026 (nationalité, études, travail, bourse, garant).
 * Portage Node du script Python fourni avec la spec (import_attributs_locataires.py).
 *
 * Usage :
 *   node scripts/import_attributs_locataires.mjs <chemin/extraction_complete_baux.csv>           → dry-run
 *   node scripts/import_attributs_locataires.mjs <chemin/extraction_complete_baux.csv> --apply   → écriture
 *
 * Le dry-run écrit les UPDATE prévus dans import_attributs.sql (à côté du CSV) pour revue, sans rien exécuter.
 * PRÉREQUIS de --apply : migration supabase/migrations/20261211_tenant_attributes.sql appliquée (vérifié au démarrage).
 * Les UPDATE sont idempotents : en cas d'échec, corriger puis relancer.
 * Aucune ligne n'est créée ni supprimée ; les doublons de tenants ne sont pas fusionnés.
 * Règles d'appariement et de conversion : voir scripts/lib/tenantAttributes.mjs.
 */

import { readFileSync, writeFileSync } from 'fs'
import { createClient } from '@supabase/supabase-js'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { parseCsv, missingColumns, buildAttributesImport, toSql } from './lib/tenantAttributes.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))

const csvPath = process.argv[2]
const apply = process.argv.includes('--apply')
if (!csvPath || csvPath.startsWith('--')) {
  console.error('Usage : node scripts/import_attributs_locataires.mjs <chemin/extraction_complete_baux.csv> [--apply]')
  process.exit(1)
}

// Lire .env.local
const env = {}
for (const line of readFileSync(resolve(__dirname, '../.env.local'), 'utf-8').split('\n')) {
  const stripped = line.trim()
  if (!stripped || stripped.startsWith('#')) continue
  const eq = stripped.indexOf('=')
  if (eq === -1) continue
  let val = stripped.slice(eq + 1).trim()
  if ((val.startsWith("'") && val.endsWith("'")) || (val.startsWith('"') && val.endsWith('"'))) val = val.slice(1, -1)
  env[stripped.slice(0, eq).trim()] = val
}

const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

async function read(query, what) {
  const { data, error } = await db.rpc('run_sql', { query })
  if (error) {
    console.error(`❌ Lecture impossible (${what}) :`, error.message)
    process.exit(1)
  }
  return data ?? []
}

// ─── Prérequis : la migration est appliquée ──────────────────────────────────
const EXPECTED = {
  tenants: ['nationality', 'birth_country', 'nationality_source'],
  guarantors: ['relationship', 'monthly_income_eur'],
  lease_tenants: [
    'studies_institution', 'studies_type', 'studies_program', 'employment_type', 'monthly_income_eur',
    'scholarship_status', 'scholarship_amount_year_eur', 'scholarship_level', 'attributes_notes',
  ],
}
const columns = await read(
  `SELECT table_name, column_name FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name IN ('tenants', 'guarantors', 'lease_tenants')`,
  'schéma',
)
const missing = Object.entries(EXPECTED).flatMap(([t, cols]) =>
  cols.filter(c => !columns.some(r => r.table_name === t && r.column_name === c)).map(c => `${t}.${c}`),
)
if (missing.length && apply) {
  console.error('❌ Migration 20261211_tenant_attributes.sql non appliquée — colonnes absentes :', missing.join(', '))
  process.exit(1)
}
if (missing.length) {
  console.warn(`⚠️ Migration 20261211_tenant_attributes.sql pas encore appliquée (${missing.length} colonnes absentes) — dry-run possible, --apply refusé.`)
}

// ─── Référentiel ─────────────────────────────────────────────────────────────
const leaseTenants = await read(
  `SELECT lt.lease_id, lt.tenant_id, t.last_name, t.first_name, a.number::text AS apt,
          l.signing_date::text AS signing_date, l.move_in_inspection_date::text AS move_in_inspection_date
   FROM lease_tenants lt
   JOIN tenants t ON t.id = lt.tenant_id
   JOIN leases l ON l.id = lt.lease_id
   JOIN apartments a ON a.id = l.apartment_id`,
  'baux',
)
const guarantorRows = await read('SELECT DISTINCT tenant_id FROM guarantors', 'garants')
const guarantorTenantIds = new Set(guarantorRows.map(r => r.tenant_id))

// ─── Plan ────────────────────────────────────────────────────────────────────
const rows = parseCsv(readFileSync(csvPath, 'utf-8'))
const absent = missingColumns(rows)
if (absent.length) {
  console.error('❌ Colonnes absentes du CSV :', absent.join(', '))
  process.exit(1)
}
const plan = buildAttributesImport(rows, leaseTenants, guarantorTenantIds)
const steps = [
  ...plan.tenants.map(u => ({ table: 'tenants', u })),
  ...plan.guarantors.map(u => ({ table: 'guarantors', u })),
  ...plan.leaseTenants.map(u => ({ table: 'lease_tenants', u })),
]

const sqlPath = resolve(dirname(resolve(csvPath)), 'import_attributs.sql')
writeFileSync(sqlPath, steps.map(s => toSql(s.table, s.u)).join('\n') + '\n', 'utf-8')

console.log(`Lignes CSV : ${rows.length}`)
console.log(`Baux appariés : ${plan.leaseTenants.length} / ${rows.length}`)
console.log(`UPDATE prévus : ${steps.length} (tenants ${plan.tenants.length}, guarantors ${plan.guarantors.length}, lease_tenants ${plan.leaseTenants.length})`)
console.log(`Fichier de revue : ${sqlPath}`)
if (plan.unmatched.length) {
  console.log(`\nBaux NON appariés (${plan.unmatched.length}) — à traiter à la main :`)
  for (const u of plan.unmatched) console.log('  -', u)
}
if (plan.warnings.length) {
  console.log(`\nAvertissements (${plan.warnings.length}) :`)
  for (const w of plan.warnings) console.log('  -', w)
}

if (!apply) {
  console.log('\nDRY-RUN : rien n\'a été écrit dans Supabase. Relancer avec --apply pour appliquer.')
  process.exit(0)
}

// ─── Application : une instruction à la fois, arrêt à la première erreur ─────
console.log(`\nApplication de ${steps.length} UPDATE…`)
for (const [i, { table, u }] of steps.entries()) {
  let query = db.from(table).update(u.values)
  for (const [k, v] of Object.entries(u.match)) query = query.eq(k, v)
  const { error } = await query
  if (error) {
    console.error(`❌ Échec ${i + 1}/${steps.length} sur ${table} (${u.label}) : ${error.message}`)
    console.error('Les instructions précédentes sont appliquées ; corriger puis relancer (UPDATE idempotents).')
    process.exit(1)
  }
}
console.log('✅ Import terminé sans erreur.')
