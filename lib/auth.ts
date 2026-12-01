// Contrôle d'accès des server actions et des routes d'API.
//
// proxy.ts ne protège pas les server actions : Next.js les reçoit comme des POST sur n'importe
// quelle route, y compris publique, et le matcher ne couvre pas /api. Chaque action et chaque
// route d'administration doit donc vérifier la session elle-même.
// Le rôle `viewer` est en lecture seule : il n'a accès à aucune action.

import { getSession } from '@/lib/session'

export const ACCESS_DENIED_MESSAGE = 'Accès refusé : cette action est réservée à un compte administrateur connecté.'

async function adminAccess(context: string): Promise<'granted' | 'anonymous' | 'forbidden'> {
  const session = await getSession()
  if (session?.role === 'admin') return 'granted'
  console.warn(`[auth] accès refusé à ${context} (rôle : ${session?.role ?? 'non connecté'})`)
  return session ? 'forbidden' : 'anonymous'
}

/** Pour les actions qui renvoient { ok, error } : le message remonte jusqu'à l'interface. */
export async function denyUnlessAdmin(context: string): Promise<{ ok: false; error: string } | null> {
  return (await adminAccess(context)) === 'granted' ? null : { ok: false, error: ACCESS_DENIED_MESSAGE }
}

/** Pour les actions sans canal d'erreur dans leur valeur de retour. */
export async function requireAdmin(context: string): Promise<void> {
  if ((await adminAccess(context)) !== 'granted') throw new Error(ACCESS_DENIED_MESSAGE)
}

/** Pour les routes /api/admin/* : 401 sans session, 403 pour un compte en lecture seule. */
export async function denyApiUnlessAdmin(context: string): Promise<Response | null> {
  const access = await adminAccess(context)
  if (access === 'granted') return null
  return Response.json({ error: ACCESS_DENIED_MESSAGE }, { status: access === 'anonymous' ? 401 : 403 })
}
