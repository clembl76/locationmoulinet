// Construction sûre des requêtes envoyées à la RPC run_sql.
//
// run_sql ne reçoit qu'une chaîne (pas de paramètres liés) : chaque valeur doit donc être
// validée puis encodée en littéral SQL par une des fonctions ci-dessous. runSql n'accepte que le
// type `Sql`, et le gabarit `sql` n'accepte que des valeurs `Sql` : une chaîne ordinaire
// interpolée dans une requête est refusée à la compilation.
//
// La validation est faite à l'exécution : les types TypeScript des arguments d'une server action
// ne garantissent rien, un client peut envoyer n'importe quelle valeur.

declare const sqlBrand: unique symbol

export type Sql = string & { readonly [sqlBrand]: true }

export class InvalidSqlValueError extends Error {
  constructor(expected: string) {
    super(`Valeur invalide : ${expected} attendu`)
    this.name = 'InvalidSqlValueError'
  }
}

export function sql(strings: TemplateStringsArray, ...values: Sql[]): Sql {
  return strings.reduce((query, part, i) => query + part + (values[i] ?? ''), '') as Sql
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value)
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

export function sqlUuid(value: unknown): Sql {
  if (!isUuid(value)) throw new InvalidSqlValueError('identifiant')
  return `'${value}'` as Sql
}

/** Liste pour une clause IN (...). Refuse la liste vide et tout élément qui n'est pas un UUID. */
export function sqlUuidList(values: unknown): Sql {
  if (!Array.isArray(values) || values.length === 0) throw new InvalidSqlValueError("liste d'identifiants")
  return values.map(sqlUuid).join(',') as Sql
}

export function sqlInt(value: unknown): Sql {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new InvalidSqlValueError('nombre entier')
  // Parenthèses sur les négatifs : « x -${n} » deviendrait sinon « x --1 », un commentaire SQL.
  return (value < 0 ? `(${value})` : String(value)) as Sql
}

export function sqlDate(value: unknown): Sql {
  if (!isIsoDate(value)) throw new InvalidSqlValueError('date AAAA-MM-JJ')
  return `'${value}'` as Sql
}

/** Texte libre encodé en littéral SQL (équivalent de quote_literal côté PostgreSQL). */
export function sqlText(value: unknown): Sql {
  if (typeof value !== 'string' || value.includes('\0')) throw new InvalidSqlValueError('texte')
  const quoted = value.replace(/'/g, "''")
  if (!quoted.includes('\\')) return `'${quoted}'` as Sql
  // Chaîne E'' explicite : le résultat ne dépend pas de standard_conforming_strings.
  return ` E'${quoted.replace(/\\/g, '\\\\')}'` as Sql
}
