/** Seule liste des pièces : l'enum SQL `room_type` doit contenir exactement ces valeurs. */
export const ROOMS = [
  'Partout', 'Parties communes', 'Cave', 'Chambre', 'Couloir', 'Cuisine', 'Salle de bains', 'Salon', 'Toilettes',
] as const

export type Room = (typeof ROOMS)[number]

/** Ramène une valeur inconnue (ancienne variante) à « Partout ». */
export function toRoom(value: string): Room {
  return (ROOMS as readonly string[]).includes(value) ? (value as Room) : 'Partout'
}
