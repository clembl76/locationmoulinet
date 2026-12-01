// @vitest-environment node
// Chaque server action doit contrôler elle-même la session : proxy.ts ne les protège pas.
// Une nouvelle action sans garde, ou un nouveau fichier 'use server' non listé, fait échouer ce test.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

vi.mock('@/lib/session', () => ({ getSession: vi.fn() }))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/adminData')
vi.mock('@/lib/quittance')
vi.mock('@/lib/edlFigePdf')
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))

import { getSession } from '@/lib/session'
import { createAdminClient } from '@/lib/supabaseAdmin'
import * as adminData from '@/lib/adminData'
import * as quittance from '@/lib/quittance'
import * as edlFigePdf from '@/lib/edlFigePdf'
import { ACCESS_DENIED_MESSAGE } from '@/lib/auth'

import * as dashboard from '@/app/admin/actions'
import * as apartmentsList from '@/app/admin/apartments/actions'
import * as apartment from '@/app/admin/apartments/[number]/actions'
import * as newLease from '@/app/admin/apartments/[number]/nouveau-bail/actions'
import * as availability from '@/app/admin/disponibilites/actions'
import * as inventory from '@/app/admin/inventory/actions'
import * as inventoryDefaults from '@/app/admin/inventory/defaultActions'
import * as edlPdf from '@/app/admin/inventory/edlFigePdfActions'
import * as keys from '@/app/admin/inventory/keysActions'
import * as summary from '@/app/admin/inventory/summaryActions'
import * as surfaces from '@/app/admin/inventory/surfacesActions'
import * as candidate from '@/app/admin/mise-en-location/candidats/[id]/actions'
import * as visits from '@/app/admin/mise-en-location/visitsActions'
import * as quittances from '@/app/admin/payments/quittancesActions'

const ADMIN_MODULES: Record<string, object> = {
  'app/admin/actions.ts': dashboard,
  'app/admin/apartments/actions.ts': apartmentsList,
  'app/admin/apartments/[number]/actions.ts': apartment,
  'app/admin/apartments/[number]/nouveau-bail/actions.ts': newLease,
  'app/admin/disponibilites/actions.ts': availability,
  'app/admin/inventory/actions.ts': inventory,
  'app/admin/inventory/defaultActions.ts': inventoryDefaults,
  'app/admin/inventory/edlFigePdfActions.ts': edlPdf,
  'app/admin/inventory/keysActions.ts': keys,
  'app/admin/inventory/summaryActions.ts': summary,
  'app/admin/inventory/surfacesActions.ts': surfaces,
  'app/admin/mise-en-location/candidats/[id]/actions.ts': candidate,
  'app/admin/mise-en-location/visitsActions.ts': visits,
  'app/admin/payments/quittancesActions.ts': quittances,
}

// Actions volontairement publiques (formulaires du site vitrine et connexion)
const PUBLIC_MODULES = ['app/admin/login/actions.ts', 'app/candidater/actions.ts', 'app/visiter/actions.ts']

const root = resolve(__dirname, '../..')

function findDirectiveFiles(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap(entry => {
    const path = `${dir}/${entry.name}`
    if (entry.isDirectory()) return findDirectiveFiles(path)
    if (!/\.tsx?$/.test(entry.name)) return []
    // La directive peut être en tête de fichier ou dans le corps d'une fonction
    const hasDirective = /^\s*['"]use server['"]/m.test(readFileSync(join(root, path), 'utf8'))
    return hasDirective ? [relative(root, join(root, path)).replace(/\\/g, '/')] : []
  })
}

const cases = Object.entries(ADMIN_MODULES).flatMap(([file, mod]) =>
  Object.entries(mod)
    .filter(([, value]) => typeof value === 'function')
    .map(([name, action]) => [name, file, action as (...args: unknown[]) => Promise<unknown>] as const))

function sideEffects() {
  return [createAdminClient, ...[adminData, quittance, edlFigePdf].flatMap(m => Object.values(m))]
    .filter(f => vi.isMockFunction(f))
    .filter(f => (f as unknown as { mock: { calls: unknown[] } }).mock.calls.length > 0)
}

describe('inventaire des fichiers \'use server\'', () => {
  it('chaque fichier est soit protégé (testé ci-dessous), soit explicitement public', () => {
    const found = ['app', 'components', 'lib'].flatMap(findDirectiveFiles).sort()
    expect(found).toEqual([...Object.keys(ADMIN_MODULES), ...PUBLIC_MODULES].sort())
  })

  it('couvre toutes les actions d\'administration', () => {
    expect(cases.length).toBeGreaterThanOrEqual(67)
  })
})

describe.each([
  ['sans session', null],
  ['avec un compte viewer', { sub: 'viewer@test.fr', role: 'viewer' as const }],
])('actions d\'administration appelées %s', (_label, session) => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getSession).mockResolvedValue(session)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  it.each(cases)('%s (%s) refuse sans lire ni écrire', async (_name, _file, action) => {
    const outcome = await action('x', 'x', 'x', 'x').then(
      result => (result as { error?: string } | undefined)?.error,
      (error: Error) => error.message,
    )

    expect(outcome).toBe(ACCESS_DENIED_MESSAGE)
    expect(sideEffects()).toEqual([])
  })
})
