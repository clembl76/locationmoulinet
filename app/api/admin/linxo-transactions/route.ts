import { denyApiUnlessAdmin } from '@/lib/auth'
import { getLinxoTransactions } from '@/lib/linxoImport'

export async function GET() {
  const denied = await denyApiUnlessAdmin('GET /api/admin/linxo-transactions')
  if (denied) return denied
  try {
    const rows = await getLinxoTransactions()
    return Response.json(rows)
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 500 })
  }
}
