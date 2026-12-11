'use client'

import React, { useId, useState, useEffect, useTransition } from 'react'
import { useKeyedLoad } from '@/lib/useKeyedLoad'
import { useRouter } from 'next/navigation'
import type { ApartmentForInventory } from '@/lib/adminData'
import type { ItemRow, InventoryRow } from '@/app/admin/inventory/actions'
import {
  getInventoryForApartmentAction,
  getAllItemsAction,
  addInventoryItemAction,
  updateInventoryItemAction,
  deleteInventoryItemAction,
  createCatalogItemAction,
} from '@/app/admin/inventory/actions'
import { fillDefaultAction } from '@/app/admin/inventory/defaultActions'
import SurfacesEdl from '@/components/admin/SurfacesEdl'
import ApartmentSummaryPanel from '@/components/admin/ApartmentSummaryPanel'
import ApartmentKeysPanel from '@/components/admin/ApartmentKeysPanel'
import ApartmentInstallationPanel from '@/components/admin/ApartmentInstallationPanel'
import { buttonClass } from '@/lib/buttonStyles'
import { ROOMS, toRoom, type Room } from '@/lib/rooms'

const CONDITIONS: string[] = ['Neuf', 'Bon état', "État d'usage", 'Mauvais état']

const inputCls = 'border border-gray-200 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal/30'

// ─── Ligne item existant ───────────────────────────────────────────────────────

function InventoryItemRow({
  row,
  onSave,
  onDelete,
}: {
  row: InventoryRow
  onSave: (id: string, qty: number, room: string, condition: string | null, notes: string | null) => Promise<void>
  onDelete: (id: string) => Promise<void>
}) {
  const [qty, setQty] = useState(row.quantity)
  const [room, setRoom] = useState<string>(toRoom(row.room))
  const [condition, setCondition] = useState(row.condition ?? '')
  const [notes, setNotes] = useState(row.notes ?? '')
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)

  function markDirty() { setDirty(true) }

  async function handleSave() {
    setSaving(true)
    await onSave(row.id, qty, room, condition || null, notes || null)
    setSaving(false)
    setDirty(false)
  }

  return (
    <tr className="border-t border-gray-50 hover:bg-gray-50/50">
      <td className="px-4 py-2.5">
        <p className="text-sm font-medium text-gray-900">{row.item_name}</p>
        <p className="text-xs text-gray-400">{row.item_category}</p>
      </td>
      <td className="px-3 py-2.5">
        <select
          value={room}
          aria-label={`Pièce — ${row.item_name}`}
          onChange={e => { setRoom(e.target.value); markDirty() }}
          className={inputCls + ' w-full'}
        >
          {ROOMS.map(r => <option key={r} value={r}>{r}</option>)}
        </select>
      </td>
      <td className="px-3 py-2.5 text-right">
        <input
          type="number"
          min={1}
          value={qty}
          aria-label={`Quantité — ${row.item_name}`}
          onChange={e => { setQty(Number(e.target.value)); markDirty() }}
          className={inputCls + ' w-16 text-right'}
        />
      </td>
      <td className="px-3 py-2.5">
        <select
          value={condition}
          aria-label={`État — ${row.item_name}`}
          onChange={e => { setCondition(e.target.value); markDirty() }}
          className={inputCls + ' w-full'}
        >
          <option value="">—</option>
          {CONDITIONS.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </td>
      <td className="px-3 py-2.5">
        <input
          type="text"
          value={notes}
          placeholder="Commentaire…"
          aria-label={`Commentaire — ${row.item_name}`}
          onChange={e => { setNotes(e.target.value); markDirty() }}
          className={inputCls + ' w-full'}
        />
      </td>
      <td className="px-3 py-2.5 text-right whitespace-nowrap">
        {row.item_unit_price != null && (
          <span className="text-xs text-gray-400 mr-3">{row.item_unit_price} €</span>
        )}
        {row.item_reference_url && (
          <a href={row.item_reference_url} target="_blank" rel="noopener noreferrer"
            aria-label={`réf de ${row.item_name} (nouvel onglet)`}
            className="text-xs text-teal hover:underline mr-3">réf →</a>
        )}
      </td>
      <td className="px-3 py-2.5 text-right whitespace-nowrap">
        {dirty && (
          <button
            onClick={handleSave}
            disabled={saving}
            className={buttonClass({ size: 'sm', className: 'mr-2' })}
          >
            {saving ? '…' : 'Enregistrer'}
          </button>
        )}
        <button
          type="button"
          onClick={() => onDelete(row.id)}
          className="inline-flex items-center justify-center min-w-11 min-h-11 md:min-w-0 md:min-h-0 text-xs text-red-400 hover:text-red-600 transition-colors"
          title="Supprimer"
          aria-label={`Supprimer ${row.item_name}`}
        >
          <span aria-hidden="true">✕</span>
        </button>
      </td>
    </tr>
  )
}

const CATEGORIES = ['Meuble ou objet', 'Appareil électrique', 'Consommable', 'Service']

// ─── Formulaire ajout item ────────────────────────────────────────────────────

function AddItemForm({
  items,
  onAdd,
  onCancel,
  onItemCreated,
}: {
  items: ItemRow[]
  onAdd: (itemId: string, room: string, qty: number, condition: string | null, notes: string | null) => Promise<string | null>
  onCancel: () => void
  onItemCreated: (item: ItemRow) => void
}) {
  const uid = useId()
  const [search, setSearch] = useState('')
  const [itemId, setItemId] = useState(items[0]?.id ?? '')
  const [room, setRoom] = useState<string>(items[0] ? toRoom(items[0].default_room) : 'Chambre')
  const [qty, setQty] = useState(1)
  const [condition, setCondition] = useState('Bon état')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [addError, setAddError] = useState('')

  // Création à la volée
  const [showCreate, setShowCreate] = useState(false)
  const [newName, setNewName] = useState('')
  const [newCategory, setNewCategory] = useState('Meuble ou objet')
  const [newRoom, setNewRoom] = useState<string>('Chambre' satisfies Room)
  const [newPrice, setNewPrice] = useState('')
  const [newLabor, setNewLabor] = useState('')
  const [newRef, setNewRef] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')

  const filtered = search.trim()
    ? items.filter(i => i.name.toLowerCase().includes(search.toLowerCase()))
    : items
  const selected = items.find(i => i.id === itemId)

  const [prevItemId, setPrevItemId] = useState(itemId)
  if (itemId !== prevItemId) {
    setPrevItemId(itemId)
    if (selected) setRoom(toRoom(selected.default_room))
  }

  async function handleAdd() {
    if (!itemId) return
    setSaving(true)
    setAddError('')
    const error = await onAdd(itemId, room, qty, condition || null, notes || null)
    if (error) setAddError(error)
    setSaving(false)
  }

  async function handleCreate() {
    if (!newName.trim()) return
    setCreateError('')
    setCreating(true)
    const result = await createCatalogItemAction({
      name: newName.trim(),
      category: newCategory,
      default_room: newRoom,
      reference_url: newRef || undefined,
      unit_price: newPrice ? parseFloat(newPrice) : null,
      labor_cost: newLabor ? parseFloat(newLabor) : null,
    })
    setCreating(false)
    if (!result.ok) { setCreateError(result.error); return }
    onItemCreated(result.item)
    setItemId(result.item.id)
    setRoom(toRoom(result.item.default_room))
    setSearch(result.item.name)
    setShowCreate(false)
    setNewName(''); setNewCategory('Meuble ou objet'); setNewRoom('Chambre')
    setNewPrice(''); setNewLabor(''); setNewRef('')
  }

  return (
    <tr className="bg-blue-50/30 border-t border-blue-100">
      <td className="px-4 py-3" colSpan={6}>
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${uid}-f1`} className="block text-xs font-semibold text-gray-500 mb-1">Item</label>
              <input id={`${uid}-f1`}
                type="text"
                placeholder="Rechercher un item…"
                value={search}
                onChange={e => {
                  setSearch(e.target.value)
                  const first = items.find(i => i.name.toLowerCase().includes(e.target.value.toLowerCase()))
                  if (first) setItemId(first.id)
                }}
                className={inputCls + ' w-full mb-1.5'}
              />
              <select
                aria-label="Item à ajouter"
                value={itemId}
                onChange={e => setItemId(e.target.value)}
                className={inputCls + ' w-full'}
                size={Math.min(filtered.length, 6)}
              >
                {filtered.map(i => (
                  <option key={i.id} value={i.id}>{i.name} ({i.category})</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowCreate(v => !v)}
                className={buttonClass({ variant: 'link', size: 'sm', className: 'mt-1.5' })}
              >
                {showCreate ? '▲ Annuler la création' : '+ Créer un nouvel item dans la bibliothèque'}
              </button>
            </div>
            <div>
              <label htmlFor={`${uid}-f2`} className="block text-xs font-semibold text-gray-500 mb-1">Pièce</label>
              <select id={`${uid}-f2`} value={room} onChange={e => setRoom(e.target.value)} className={inputCls + ' w-full'}>
                {ROOMS.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
          </div>

          {/* Formulaire création à la volée */}
          {showCreate && (
            <div className="bg-white border border-blue-200 rounded-xl p-4 space-y-3">
              <p className="text-xs font-semibold text-blue-700 uppercase tracking-wider">Nouvel item dans la bibliothèque</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor={`${uid}-f3`} className="block text-xs text-gray-500 mb-1">Nom *</label>
                  <input id={`${uid}-f3`} value={newName} onChange={e => setNewName(e.target.value)}
                    placeholder="Ex. Lampe de chevet" className={inputCls + ' w-full'} />
                </div>
                <div>
                  <label htmlFor={`${uid}-f4`} className="block text-xs text-gray-500 mb-1">Catégorie *</label>
                  <select id={`${uid}-f4`} value={newCategory} onChange={e => setNewCategory(e.target.value)} className={inputCls + ' w-full'}>
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor={`${uid}-f5`} className="block text-xs text-gray-500 mb-1">Pièce par défaut *</label>
                  <select id={`${uid}-f5`} value={newRoom} onChange={e => setNewRoom(e.target.value)} className={inputCls + ' w-full'}>
                    {ROOMS.map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor={`${uid}-f6`} className="block text-xs text-gray-500 mb-1">Référence URL</label>
                  <input id={`${uid}-f6`} value={newRef} onChange={e => setNewRef(e.target.value)}
                    placeholder="https://…" className={inputCls + ' w-full'} />
                </div>
                <div>
                  <label htmlFor={`${uid}-f7`} className="block text-xs text-gray-500 mb-1">Prix unitaire (€)</label>
                  <input id={`${uid}-f7`} type="number" min={0} step={0.01} value={newPrice}
                    onChange={e => setNewPrice(e.target.value)} className={inputCls + ' w-full'} />
                </div>
                <div>
                  <label htmlFor={`${uid}-f8`} className="block text-xs text-gray-500 mb-1">Main d{"'"}œuvre (€)</label>
                  <input id={`${uid}-f8`} type="number" min={0} step={0.01} value={newLabor}
                    onChange={e => setNewLabor(e.target.value)} className={inputCls + ' w-full'} />
                </div>
              </div>
              {createError && <p role="alert" className="text-xs text-red-500">{createError}</p>}
              <button
                onClick={handleCreate}
                disabled={creating || !newName.trim()}
                className={buttonClass()}
              >
                {creating ? 'Création…' : 'Créer l\'item'}
              </button>
            </div>
          )}

          {selected && !showCreate && (
            <div className="flex flex-wrap gap-4 text-xs text-gray-500 bg-white rounded-lg px-3 py-2 border border-gray-100">
              <span><strong>Catégorie :</strong> {selected.category}</span>
              <span><strong>Pièce par défaut :</strong> {toRoom(selected.default_room)}</span>
              {selected.unit_price != null && <span><strong>Prix unitaire :</strong> {selected.unit_price} €</span>}
              {selected.labor_cost != null && <span><strong>Main d{"'"}œuvre :</strong> {selected.labor_cost} €</span>}
              {selected.reference_url && (
                <a href={selected.reference_url} target="_blank" rel="noopener noreferrer"
                  className="text-teal hover:underline">Référence →</a>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${uid}-f9`} className="block text-xs font-semibold text-gray-500 mb-1">Quantité</label>
              <input id={`${uid}-f9`} type="number" min={1} value={qty}
                onChange={e => setQty(Number(e.target.value))} className={inputCls + ' w-full'} />
            </div>
            <div>
              <label htmlFor={`${uid}-f10`} className="block text-xs font-semibold text-gray-500 mb-1">État</label>
              <select id={`${uid}-f10`} value={condition} onChange={e => setCondition(e.target.value)} className={inputCls + ' w-full'}>
                <option value="">—</option>
                {CONDITIONS.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor={`${uid}-f11`} className="block text-xs font-semibold text-gray-500 mb-1">Commentaire</label>
            <input id={`${uid}-f11`} type="text" value={notes} placeholder="Commentaire libre…"
              onChange={e => setNotes(e.target.value)} className={inputCls + ' w-full'} />
          </div>

          {addError && <p role="alert" className="text-xs text-red-500">Ajout impossible : {addError}</p>}

          <div className="flex gap-2">
            <button onClick={handleAdd} disabled={saving || !itemId}
              className={buttonClass()}>
              {saving ? 'Ajout…' : '+ Ajouter'}
            </button>
            <button onClick={onCancel} className={buttonClass({ variant: 'ghost' })}>
              Annuler
            </button>
          </div>
        </div>
      </td>
    </tr>
  )
}

// ─── Composant principal ──────────────────────────────────────────────────────

export default function InventoryManager({
  apartments,
  initialAptId,
}: {
  apartments: ApartmentForInventory[]
  initialAptId?: string
}) {
  const uid = useId()
  const router = useRouter()
  const [aptId, setAptId] = useState(initialAptId ?? '')
  const [selectedApt, setSelectedApt] = useState<ApartmentForInventory | null>(
    initialAptId ? (apartments.find(a => a.apartment_id === initialAptId) ?? null) : null
  )
  const [inventory, setInventory] = useState<InventoryRow[]>([])
  const [allItems, setAllItems] = useState<ItemRow[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)
  const [inventoryOpen, setInventoryOpen] = useState(true)
  const [filterRoom, setFilterRoom] = useState('')
  const [filterItem, setFilterItem] = useState('')
  const [filterCategory, setFilterCategory] = useState('')
  const [, startTransition] = useTransition()
  const [surfacesKey, setSurfacesKey] = useState(0)
  const [filling, setFilling] = useState(false)
  const [fillError, setFillError] = useState('')

  // Charger le catalogue d'items une fois
  useEffect(() => {
    getAllItemsAction().then(setAllItems).catch(() => {})
  }, [])

  // Charger l'inventaire de l'appartement sélectionné (URL ou liste)
  const { loading, error: loadError } = useKeyedLoad(
    aptId, () => getInventoryForApartmentAction(aptId), setInventory, 'Inventaire',
  )

  function selectApartment(id: string) {
    setAptId(id)
    setSelectedApt(apartments.find(a => a.apartment_id === id) ?? null)
    setShowAddForm(false)
    setFillError('')
    if (!id) setInventory([])
  }

  async function handleFillDefault() {
    if (!aptId) return
    setFilling(true)
    setFillError('')
    const result = await fillDefaultAction(aptId)
    if (!result.ok) {
      setFillError(result.error ?? 'Erreur inconnue')
      setFilling(false)
      return
    }
    const rows = await getInventoryForApartmentAction(aptId)
    setInventory(rows)
    setSurfacesKey(k => k + 1)
    setFilling(false)
  }

  async function handleSave(id: string, qty: number, room: string, condition: string | null, notes: string | null) {
    await updateInventoryItemAction(id, qty, room, condition, notes)
    setInventory(prev => prev.map(r => r.id === id ? { ...r, quantity: qty, room, condition, notes } : r))
  }

  async function handleDelete(id: string) {
    await deleteInventoryItemAction(id)
    setInventory(prev => prev.filter(r => r.id !== id))
  }

  async function handleAdd(itemId: string, room: string, qty: number, condition: string | null, notes: string | null) {
    const result = await addInventoryItemAction(aptId, itemId, room, qty, condition, notes)
    if (!result.ok) {
      const message = result.error ?? 'Erreur inconnue'
      console.error('Inventaire : ajout refusé', { aptId, itemId, room }, message)
      return message
    }
    setShowAddForm(false)
    setRefreshing(true)
    const rows = await getInventoryForApartmentAction(aptId)
    setInventory(rows)
    setRefreshing(false)
    return null
  }

  // Filtrer puis grouper par pièce
  const filteredInventory = inventory.filter(row => {
    if (filterRoom && row.room !== filterRoom) return false
    if (filterItem && !row.item_name.toLowerCase().includes(filterItem.toLowerCase())) return false
    if (filterCategory && row.item_category !== filterCategory) return false
    return true
  })

  const byRoom = new Map<string, InventoryRow[]>()
  for (const row of filteredInventory) {
    if (!byRoom.has(row.room)) byRoom.set(row.room, [])
    byRoom.get(row.room)!.push(row)
  }
  const sortedRooms = Array.from(byRoom.keys()).sort()

  // Options dynamiques pour les filtres
  const availableRooms = Array.from(new Set(inventory.map(r => r.room))).sort()
  const availableCategories = Array.from(new Set(inventory.map(r => r.item_category))).sort()

  return (
    <div className="space-y-6">
      {/* Sélecteur appartement */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <label htmlFor={`${uid}-f12`} className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
          Appartement
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <select id={`${uid}-f12`}
            value={aptId}
            onChange={e => selectApartment(e.target.value)}
            className="w-full sm:w-80 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal/30"
          >
            <option value="">— Sélectionner un appartement —</option>
            {apartments.map(a => (
              <option key={a.apartment_id} value={a.apartment_id}>
                Apt {a.apartment_number}{a.tenant_name ? ` — ${a.tenant_name}` : ' — Vacant'}
              </option>
            ))}
          </select>
          {aptId && (
            <button
              onClick={() => router.push(`/admin/inventory/edl-fige/${aptId}`)}
              className={buttonClass()}
            >
              Figer l&apos;EDL
            </button>
          )}
          {aptId && (
            <button
              onClick={handleFillDefault}
              disabled={filling}
              className={buttonClass()}
            >
              {filling ? 'Remplissage…' : 'Remplir par défaut'}
            </button>
          )}
          {fillError && (
            <span role="alert" className="text-xs text-red-500">{fillError}</span>
          )}
        </div>
      </div>

      {/* Dates du bail — uniquement si bail actif */}
      {aptId && selectedApt && selectedApt.lease_id && (
        <ApartmentSummaryPanel apartmentId={aptId} leaseId={selectedApt.lease_id} />
      )}

      {/* Clés de l'appartement */}
      {aptId && <ApartmentKeysPanel key={`keys-${aptId}`} apartmentId={aptId} />}

      {/* Installations */}
      {aptId && <ApartmentInstallationPanel key={`installation-${aptId}`} apartmentId={aptId} />}

      {/* Inventaire */}
      {aptId && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className={`px-6 py-4 flex items-center justify-between ${inventoryOpen ? 'border-b border-gray-100' : ''}`}>
            <button
              onClick={() => setInventoryOpen(v => !v)}
              className="flex items-center gap-2 text-base font-semibold text-gray-900 hover:text-teal transition-colors"
            >
              <span className="text-xs text-gray-400">{inventoryOpen ? '▼' : '▶'}</span>
              Inventaire
              {inventory.length > 0 && (
                <span className="text-sm font-normal text-gray-400">
                  {filteredInventory.length}{filteredInventory.length !== inventory.length ? `/${inventory.length}` : ''} item{inventory.length > 1 ? 's' : ''}
                </span>
              )}
            </button>
            {inventoryOpen && !loadError && (
              <button
                onClick={() => setShowAddForm(v => !v)}
                className={buttonClass()}
              >
                + Ajouter un item
              </button>
            )}
          </div>

          {/* Barre de filtres */}
          {inventoryOpen && !loadError && inventory.length > 0 && (
            <div className="px-6 py-3 border-b border-gray-100 flex flex-wrap gap-2 bg-gray-50/50">
              <input
                type="text"
                placeholder="Filtrer par nom d'item…"
                aria-label="Filtrer par nom d'item"
                value={filterItem}
                onChange={e => setFilterItem(e.target.value)}
                className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal/30 w-full sm:w-52"
              />
              <select
                aria-label="Filtrer par pièce"
                value={filterRoom}
                onChange={e => setFilterRoom(e.target.value)}
                className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal/30"
              >
                <option value="">Toutes les pièces</option>
                {availableRooms.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
              <select
                aria-label="Filtrer par catégorie"
                value={filterCategory}
                onChange={e => setFilterCategory(e.target.value)}
                className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal/30"
              >
                <option value="">Toutes les catégories</option>
                {availableCategories.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              {(filterItem || filterRoom || filterCategory) && (
                <button
                  onClick={() => { setFilterItem(''); setFilterRoom(''); setFilterCategory('') }}
                  className={buttonClass({ variant: 'ghost', size: 'sm' })}
                >
                  ✕ Réinitialiser
                </button>
              )}
            </div>
          )}

          {inventoryOpen && (loading || refreshing ? (
            <p className="text-sm text-gray-400 p-6">Chargement…</p>
          ) : loadError ? (
            <p role="alert" className="text-sm text-red-500 p-6">Impossible de charger l{"'"}inventaire : {loadError}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" style={{ minWidth: 700 }}>
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                    <th className="text-left px-4 py-3">Item</th>
                    <th className="text-left px-3 py-3">Pièce</th>
                    <th className="text-right px-3 py-3">Qté</th>
                    <th className="text-left px-3 py-3">État</th>
                    <th className="text-left px-3 py-3">Commentaire</th>
                    <th className="text-right px-3 py-3">Prix / Réf.</th>
                    <th className="px-3 py-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {showAddForm && (
                    <AddItemForm
                      items={allItems}
                      onAdd={handleAdd}
                      onCancel={() => setShowAddForm(false)}
                      onItemCreated={item => setAllItems(prev => [...prev, item].sort((a, b) => a.name.localeCompare(b.name, 'fr')))}
                    />
                  )}
                  {inventory.length === 0 && !showAddForm ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-sm text-gray-400 italic">
                        Aucun item dans l{"'"}inventaire. Cliquez sur {'"+ Ajouter un item"'}.
                      </td>
                    </tr>
                  ) : (
                    sortedRooms.map(room => (
                      <React.Fragment key={`room-${room}`}>
                        <tr className="bg-gray-50/70">
                          <td colSpan={6} className="px-4 py-2">
                            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">{room}</span>
                          </td>
                        </tr>
                        {byRoom.get(room)!
                          .sort((a, b) => a.item_name.localeCompare(b.item_name, 'fr'))
                          .map(row => (
                            <InventoryItemRow
                              key={row.id}
                              row={row}
                              onSave={handleSave}
                              onDelete={handleDelete}
                            />
                          ))}
                      </React.Fragment>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      {/* Section État des lieux */}
      {aptId && <SurfacesEdl key={`surfaces-${aptId}-${surfacesKey}`} apartmentId={aptId} />}
    </div>
  )
}
