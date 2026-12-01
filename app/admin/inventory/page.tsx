import { getAllApartmentsForInventory } from '@/lib/adminData'
import InventoryManager from '@/components/admin/InventoryManager'

export const dynamic = 'force-dynamic'

export default async function AdminInventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ apt?: string }>
}) {
  const { apt } = await searchParams
  const apartments = await getAllApartmentsForInventory().catch(e => {
    console.error('[AdminInventoryPage] liste des appartements indisponible', e)
    return []
  })
  // ?apt= vient de l'URL : on ne transmet que l'identifiant d'un appartement de la liste
  const initialAptId = apartments.some(a => a.apartment_id === apt) ? apt : undefined

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">Inventaire</h1>
      <InventoryManager apartments={apartments} initialAptId={initialAptId} />
    </div>
  )
}
