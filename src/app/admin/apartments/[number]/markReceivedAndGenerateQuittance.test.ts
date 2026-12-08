// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/session', () => ({
  getSession: vi.fn().mockResolvedValue({ sub: 'admin', role: 'admin' }),
}))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/quittance', () => ({
  getQuittanceData: vi.fn(),
  generateQuittancePdf: vi.fn(),
  createGmailDraft: vi.fn(),
}))
vi.mock('@/lib/adminData', () => ({ runSqlAdmin: vi.fn() }))
vi.mock('@/lib/pendingQuittances', () => ({ markQuittanceIssued: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))

import { createAdminClient } from '@/lib/supabaseAdmin'
import { getQuittanceData, generateQuittancePdf, createGmailDraft, type QuittanceData } from '@/lib/quittance'
import { markQuittanceIssued } from '@/lib/pendingQuittances'
import { revalidatePath } from 'next/cache'
import { markReceivedAndGenerateQuittance } from '@/app/admin/apartments/[number]/actions'

function mockAdmin() {
  const single = vi.fn().mockResolvedValue({ data: { amount_expected: 650 }, error: null })
  const selectEq = vi.fn().mockReturnValue({ single })
  const select = vi.fn().mockReturnValue({ eq: selectEq })
  const updateEq = vi.fn().mockResolvedValue({ error: null })
  const update = vi.fn().mockReturnValue({ eq: updateEq })
  const from = vi.fn().mockReturnValue({ select, update })
  vi.mocked(createAdminClient).mockReturnValue({ from } as unknown as ReturnType<typeof createAdminClient>)
  return { update }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mockAdmin()
  vi.mocked(getQuittanceData).mockResolvedValue({ apartment_number: '7' } as QuittanceData)
  vi.mocked(generateQuittancePdf).mockResolvedValue({ pdfBytes: new Uint8Array([1]), filename: '2026-12_Quittance_7-NGUYEN.pdf' })
  vi.mocked(createGmailDraft).mockResolvedValue('draft-9')
  vi.mocked(markQuittanceIssued).mockResolvedValue(undefined)
})

describe('markReceivedAndGenerateQuittance — marquage quittance_issued_at', () => {
  it('marque le loyer quittancé après création du brouillon', async () => {
    const res = await markReceivedAndGenerateQuittance('rent-1', 'lease-1', '7', 2026, 12)
    expect(res).toEqual({ ok: true, filename: '2026-12_Quittance_7-NGUYEN.pdf', draftId: 'draft-9' })
    expect(markQuittanceIssued).toHaveBeenCalledWith('rent-1')
    expect(revalidatePath).toHaveBeenCalledWith('/admin/payments')
  })

  it('ne marque pas si le brouillon échoue', async () => {
    vi.mocked(createGmailDraft).mockRejectedValueOnce(new Error('Gmail indisponible'))
    const res = await markReceivedAndGenerateQuittance('rent-1', 'lease-1', '7', 2026, 12)
    expect(res).toEqual({ ok: false, error: 'Gmail indisponible' })
    expect(markQuittanceIssued).not.toHaveBeenCalled()
  })

  it('renvoie un avertissement si le marquage échoue (le brouillon reste créé)', async () => {
    vi.mocked(markQuittanceIssued).mockRejectedValueOnce(new Error('colonne absente'))
    const res = await markReceivedAndGenerateQuittance('rent-1', 'lease-1', '7', 2026, 12)
    expect(res).toEqual({
      ok: true,
      filename: '2026-12_Quittance_7-NGUYEN.pdf',
      draftId: 'draft-9',
      warning: 'Loyer non marqué comme quittancé : colonne absente',
    })
    expect(console.error).toHaveBeenCalled()
  })

  it('avertissement générique pour une erreur non-Error', async () => {
    vi.mocked(markQuittanceIssued).mockRejectedValueOnce('boom')
    const res = await markReceivedAndGenerateQuittance('rent-1', 'lease-1', '7', 2026, 12)
    expect(res).toMatchObject({ ok: true, warning: 'Loyer non marqué comme quittancé : Erreur inconnue' })
  })
})
