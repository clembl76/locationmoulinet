// @vitest-environment node
import { describe, it, expect } from 'vitest'
import {
  sql, sqlDate, sqlInt, sqlText, sqlUuid, sqlUuidList, isIsoDate, isUuid, InvalidSqlValueError,
} from '@/lib/sqlSafe'

const ID = '11111111-1111-4111-8111-111111111111'
const ID_2 = '22222222-2222-4222-8222-222222222222'

// Relit un littéral PostgreSQL ('…' ou E'…') et échoue s'il se ferme avant la fin de la chaîne :
// c'est exactement la propriété qui empêche une valeur de sortir de son littéral.
function readLiteral(literal: string): string {
  let src = literal.trimStart()
  const escapes = src.startsWith("E'")
  if (escapes) src = src.slice(1)
  if (!src.startsWith("'")) throw new Error('pas un littéral')
  let value = ''
  for (let i = 1; i < src.length; i++) {
    if (src[i] === "'") {
      if (src[i + 1] === "'") { value += "'"; i++; continue }
      if (i !== src.length - 1) throw new Error('le littéral se ferme avant la fin')
      return value
    }
    if (escapes && src[i] === '\\') { value += src[++i]; continue }
    value += src[i]
  }
  throw new Error('littéral non fermé')
}

describe('sql', () => {
  it('assemble la requête avec les valeurs encodées', () => {
    expect(sql`SELECT * FROM t WHERE id = ${sqlUuid(ID)} AND year = ${sqlInt(2026)}`)
      .toBe(`SELECT * FROM t WHERE id = '${ID}' AND year = 2026`)
  })

  it('accepte une requête sans valeur et des fragments imbriqués', () => {
    const where = sql`a = ${sqlInt(1)}`
    expect(sql`SELECT 1`).toBe('SELECT 1')
    expect(sql`SELECT 1 WHERE ${where}`).toBe('SELECT 1 WHERE a = 1')
  })

  it('refuse à la compilation une chaîne ordinaire interpolée', () => {
    const userInput: string = 'x'
    // @ts-expect-error — une chaîne non validée n'est pas de type Sql
    void sql`SELECT ${userInput}`
  })
})

describe('sqlUuid / sqlUuidList / isUuid', () => {
  it('encode un UUID, majuscules comprises', () => {
    expect(sqlUuid(ID)).toBe(`'${ID}'`)
    expect(isUuid('AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE')).toBe(true)
  })

  it.each([
    'inconnu', '', `${ID}'`, `' OR '1'='1`, `${ID}\n`, '------------------------------------',
    undefined, null, 42, [ID], { toString: () => ID },
  ])('refuse %j', value => {
    expect(() => sqlUuid(value)).toThrow(InvalidSqlValueError)
  })

  it('donne un message sans reprendre la valeur reçue', () => {
    expect(() => sqlUuid('inconnu')).toThrow('Valeur invalide : identifiant attendu')
  })

  it('joint une liste d\'UUID', () => {
    expect(sqlUuidList([ID, ID_2])).toBe(`'${ID}','${ID_2}'`)
  })

  it.each([[[]], [[ID, "x') OR TRUE --"]], [ID], [undefined]])('refuse la liste %j', value => {
    expect(() => sqlUuidList(value)).toThrow(InvalidSqlValueError)
  })
})

describe('sqlInt', () => {
  it('encode un entier', () => {
    expect(sqlInt(0)).toBe('0')
    expect(sqlInt(2026)).toBe('2026')
  })

  it('met les négatifs entre parenthèses pour ne pas former un commentaire « -- »', () => {
    expect(sql`SELECT 5 -${sqlInt(-1)}`).toBe('SELECT 5 -(-1)')
  })

  it.each(['2026', '1 OR 1=1', 1.5, NaN, Infinity, null, undefined, [1]])('refuse %j', value => {
    expect(() => sqlInt(value)).toThrow(InvalidSqlValueError)
  })
})

describe('sqlDate / isIsoDate', () => {
  it('encode une date valide, 29 février bissextile compris', () => {
    expect(sqlDate('2026-11-30')).toBe(`'2026-11-30'`)
    expect(isIsoDate('2028-02-29')).toBe(true)
  })

  it.each([
    '2026-02-29', '2026-13-01', '2026-00-10', '30/11/2026', '2026-11-30T12:00:00',
    "2026-11-30' OR '1'='1", '', null, 20261130,
  ])('refuse %j', value => {
    expect(() => sqlDate(value)).toThrow(InvalidSqlValueError)
  })
})

describe('sqlText', () => {
  it('double les apostrophes', () => {
    expect(sqlText("N'Diaye")).toBe(`'N''Diaye'`)
  })

  it.each([
    "simple", "O'Brien", "'; DELETE FROM t; --", "\\", "\\' OR 1=1 --", "a\\\\'b", "''", "ligne 1\nligne 2",
    "%_", "$$ dollar $$", 'accents éàç',
  ])('la valeur %j reste enfermée dans son littéral', value => {
    expect(readLiteral(sqlText(value))).toBe(value)
  })

  it('n\'accole pas le préfixe E à ce qui précède', () => {
    expect(sql`x=${sqlText('a\\b')}`).toBe(`x= E'a\\\\b'`)
  })

  it.each(['a\0b', undefined, null, 7, ['a']])('refuse %j', value => {
    expect(() => sqlText(value)).toThrow(InvalidSqlValueError)
  })
})
