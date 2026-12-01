// Validation des entrées venant de pages publiques (formulaires, segments d'URL).
// Pour les identifiants et les dates, voir isUuid / isIsoDate dans lib/sqlSafe.ts.

// Refuse les espaces, retours à la ligne et séparateurs : ces adresses sont recopiées dans des
// en-têtes d'e-mail (To:, Cc:), où elles permettraient d'ajouter des destinataires ou des en-têtes.
export function isEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 &&
    /^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/.test(value)
}

export function isVisitTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)
}

export function isApartmentNumber(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,20}$/.test(value)
}

// Identifiant de fichier Google Drive. Il est inséré dans une URL d'API Google appelée avec notre
// jeton : aucun « / », « . », « ? » ou « % » ne doit pouvoir en modifier le chemin.
export function isDriveFileId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{10,200}$/.test(value)
}
