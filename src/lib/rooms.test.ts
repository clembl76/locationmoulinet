// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOMS, toRoom } from '@/lib/rooms'
import { DEFAULT_INVENTORY, DEFAULT_INVENTORY_NAMED, DEFAULT_EDL } from '@/app/admin/inventory/defaultData'

describe('rooms — liste unique', () => {
  it('contient les neuf pièces, sans doublon', () => {
    expect(ROOMS).toEqual([
      'Partout', 'Parties communes', 'Cave', 'Chambre', 'Couloir', 'Cuisine', 'Salle de bains', 'Salon', 'Toilettes',
    ])
    expect(new Set(ROOMS).size).toBe(ROOMS.length)
  })

  it('conserve une pièce connue', () => {
    for (const room of ROOMS) expect(toRoom(room)).toBe(room)
  })

  it.each(['Indifférent', 'Autres', 'Divers', 'Bureau', 'Autres frais', ''])(
    'ramène « %s » à « Partout »',
    value => { expect(toRoom(value)).toBe('Partout') },
  )

  it('couvre toutes les pièces des données par défaut', () => {
    const used = [
      ...DEFAULT_INVENTORY.map(r => r.room),
      ...DEFAULT_INVENTORY_NAMED.flatMap(r => [r.room, r.item_default_room]),
      ...DEFAULT_EDL.flatMap(r => (r.room ? [r.room] : [])),
    ]
    expect(used.filter(r => toRoom(r) !== r)).toEqual([])
  })

  it('correspond à l’enum créé par la migration SQL', () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261130_unify_room_type.sql'), 'utf8')
    const body = sql.match(/CREATE TYPE room_type_unique AS ENUM \(([\s\S]*?)\);/)![1]
    expect([...body.matchAll(/'([^']+)'/g)].map(m => m[1])).toEqual([...ROOMS])
  })
})
