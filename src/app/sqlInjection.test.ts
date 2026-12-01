// @vitest-environment node
// Entrées hostiles sur les chemins qui construisent du SQL. La RPC est simulée : rien n'atteint
// une base de données.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const rpc = vi.fn()
const createClient = vi.fn<(url: string, key: string, options: unknown) => { rpc: typeof rpc }>(() => ({ rpc }))
vi.mock('@supabase/supabase-js', () => ({
  createClient: (url: string, key: string, options: unknown) => createClient(url, key, options),
}))
vi.mock('@/lib/session', () => ({
  getSession: vi.fn().mockResolvedValue({ sub: 'admin', role: 'admin' }),
}))
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => { throw new Error('NEXT_NOT_FOUND') }),
  redirect: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/fonts', () => ({ publicFontClassName: '' }))
vi.mock('@/components/ApartmentDetail', () => ({ default: () => null }))
vi.mock('@/components/admin/InventoryManager', () => ({ default: () => null }))

import {
  getAdminApartmentDetail, getCandidateDetail, getCandidateDocuments, getCandidateGuarantor,
  getGuarantorForLease, getRentForMonth, getRentsForLeaseYear, getUnpaidRentsForLease,
  getLinxoTransactionsForApartment, checkCautionTransaction, getCalendarLeases, getCaByMonth,
} from '@/lib/adminData'
import { getQuittanceData, getAttestationData, getAttestationLoyerCafData } from '@/lib/quittance'
import { learnMapping } from '@/lib/linxoCategorization'
import { getInventoryForApartmentAction } from '@/app/admin/inventory/actions'
import { getApartmentKeysAction } from '@/app/admin/inventory/keysActions'
import { getInstallationAction, getLeaseDatesAction, getEdlFigeHeaderAction } from '@/app/admin/inventory/summaryActions'
import { getSurfacesForApartmentAction } from '@/app/admin/inventory/surfacesActions'
import { getRentsForYearAction } from '@/app/admin/payments/quittancesActions'
import PublicApartmentPage from '@/app/apartments/[number]/page'
import AdminInventoryPage from '@/app/admin/inventory/page'

const ID = '11111111-1111-4111-8111-111111111111'
const HOSTILE = "x' OR '1'='1"
const sentQuery = (call = 0): string => rpc.mock.calls[call][1].query

beforeEach(() => {
  rpc.mockReset()
  rpc.mockResolvedValue({ data: [], error: null })
  createClient.mockClear()
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'cle-service-test'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'cle-anon-test'
})

describe('run_sql', () => {
  it('est appelée avec la clé service role, jamais avec la clé anon', async () => {
    await getCalendarLeases(2026)

    expect(createClient).toHaveBeenCalled()
    for (const call of createClient.mock.calls) expect(call[1]).toBe('cle-service-test')
  })
})

describe('identifiants et nombres invalides : aucune requête envoyée', () => {
  it.each<[string, () => Promise<unknown>]>([
    ['getInventoryForApartmentAction', () => getInventoryForApartmentAction('inconnu')],
    ['getSurfacesForApartmentAction', () => getSurfacesForApartmentAction(HOSTILE)],
    ['getApartmentKeysAction', () => getApartmentKeysAction(HOSTILE)],
    ['getInstallationAction', () => getInstallationAction(HOSTILE)],
    ['getLeaseDatesAction', () => getLeaseDatesAction(HOSTILE)],
    ['getEdlFigeHeaderAction', () => getEdlFigeHeaderAction(HOSTILE)],
    ['getRentsForYearAction (leaseId)', () => getRentsForYearAction(HOSTILE, 2026)],
    ['getRentsForYearAction (year typé number, reçu en texte)', () => getRentsForYearAction(ID, '2026 OR TRUE' as unknown as number)],
    ['getRentsForLeaseYear', () => getRentsForLeaseYear(HOSTILE, 2026)],
    ['getRentForMonth', () => getRentForMonth(ID, 2026, '1 OR 1=1' as unknown as number)],
    ['getUnpaidRentsForLease', () => getUnpaidRentsForLease(HOSTILE, 2026, 1)],
    ['getGuarantorForLease', () => getGuarantorForLease(HOSTILE)],
    ['getCandidateGuarantor', () => getCandidateGuarantor(HOSTILE)],
    ['getLinxoTransactionsForApartment (leaseId)', () => getLinxoTransactionsForApartment('7', HOSTILE)],
    ['getCaByMonth', () => getCaByMonth(HOSTILE as unknown as number)],
    ['getQuittanceData', () => getQuittanceData(HOSTILE)],
    ['getAttestationData', () => getAttestationData(HOSTILE)],
    ['getAttestationLoyerCafData', () => getAttestationLoyerCafData(HOSTILE, true)],
  ])('%s', async (_name, call) => {
    await expect(call()).rejects.toThrow(/^Valeur invalide/)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('une fiche candidat avec un identifiant d\'URL invalide est introuvable, sans erreur', async () => {
    expect(await getCandidateDetail(HOSTILE)).toBeNull()
    expect(await getCandidateDocuments(HOSTILE)).toEqual([])
    expect(rpc).not.toHaveBeenCalled()
  })

  it('une requête valide est envoyée avec l\'identifiant en littéral', async () => {
    await getInventoryForApartmentAction(ID)

    expect(sentQuery()).toContain(`WHERE inv.apartment_id = '${ID}'`)
  })
})

describe('textes : la valeur reste dans son littéral', () => {
  const ESCAPED = "'x'' OR ''1''=''1'"

  it.each<[string, () => Promise<unknown>]>([
    ['getAdminApartmentDetail (numéro d\'URL)', () => getAdminApartmentDetail(HOSTILE)],
    ['checkCautionTransaction', () => checkCautionTransaction(HOSTILE)],
    ['getLinxoTransactionsForApartment (numéro)', () => getLinxoTransactionsForApartment(HOSTILE)],
    ['getLinxoTransactionsForApartment (date)', () => getLinxoTransactionsForApartment('7', null, HOSTILE, null)],
    ['learnMapping (libellé bancaire)', async () => {
      createClient.mockReturnValueOnce({ rpc, from: () => ({ insert: vi.fn() }) } as never)
      await learnMapping(HOSTILE, 'EDF', 'SERVICES')
    }],
  ])('%s', async (_name, call) => {
    await call()

    expect(sentQuery()).toContain(ESCAPED)
    expect(sentQuery()).not.toContain(`'${HOSTILE}'`)
  })

  it('un paramètre ?lease= invalide est ignoré au profit du bail en cours', async () => {
    await getAdminApartmentDetail('7', HOSTILE)

    expect(sentQuery()).toContain('l.signing_date <= CURRENT_DATE')
    expect(sentQuery()).not.toContain(HOSTILE)
  })
})

describe('page publique /apartments/[number]', () => {
  it.each([HOSTILE, '7;--', '../7', '', 'a'.repeat(50)])('répond 404 sans requête pour %j', async number => {
    await expect(PublicApartmentPage({ params: Promise.resolve({ number }) })).rejects.toThrow('NEXT_NOT_FOUND')
    expect(rpc).not.toHaveBeenCalled()
  })

  it('interroge la base pour un numéro bien formé', async () => {
    await expect(PublicApartmentPage({ params: Promise.resolve({ number: '7' }) })).rejects.toThrow('NEXT_NOT_FOUND')

    expect(sentQuery()).toContain(`WHERE a.number = '7'`)
  })
})

describe('page /admin/inventory — paramètre ?apt=', () => {
  const apartments = [{ lease_id: null, apartment_id: ID, apartment_number: '7', tenant_name: null }]

  async function initialAptId(apt?: string) {
    rpc.mockResolvedValue({ data: apartments, error: null })
    const page = await AdminInventoryPage({ searchParams: Promise.resolve({ apt }) })
    return page.props.children[1].props.initialAptId
  }

  it('transmet l\'identifiant d\'un appartement connu', async () => {
    expect(await initialAptId(ID)).toBe(ID)
  })

  it.each(['inconnu', HOSTILE, '22222222-2222-4222-8222-222222222222', undefined])('ignore %j', async apt => {
    expect(await initialAptId(apt)).toBeUndefined()
  })

  it('journalise une liste d\'appartements indisponible', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })

    await AdminInventoryPage({ searchParams: Promise.resolve({}) })

    expect(error).toHaveBeenCalledWith('[AdminInventoryPage] liste des appartements indisponible', expect.any(Error))
    error.mockRestore()
  })
})
