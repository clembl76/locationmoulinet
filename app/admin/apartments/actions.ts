'use server'

import { denyUnlessAdmin } from '@/lib/auth'
import { sendTenantListEmailFull } from '@/lib/quittance'

export async function sendTenantListEmailAction(): Promise<{ ok: boolean; error?: string }> {
  const denied = await denyUnlessAdmin('sendTenantListEmailAction')
  if (denied) return denied
  try {
    await sendTenantListEmailFull()
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur inconnue' }
  }
}
