// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { isApartmentNumber, isDriveFileId, isEmail, isVisitTime } from '@/lib/inputValidation'

describe('isEmail', () => {
  it.each(['lea@example.com', 'jean.dupont+bail@etu.univ-rouen.fr', "o'brien@test.fr"])('accepte %j', v => {
    expect(isEmail(v)).toBe(true)
  })

  it.each([
    '', 'lea', 'lea@example', 'a@b.fr, c@d.fr', 'a@b.fr\r\nBcc: x@y.fr', 'a@b.fr\n', 'a b@c.fr',
    'Léa <a@b.fr>', `${'a'.repeat(250)}@b.fr`, null, 3,
  ])('refuse %j', v => {
    expect(isEmail(v)).toBe(false)
  })
})

describe('isVisitTime', () => {
  it.each(['09:00', '17:45', '23:59', '10:15:00'])('accepte %j', v => {
    expect(isVisitTime(v)).toBe(true)
  })

  it.each(['24:00', '9:00', '10:60', '10h00', '', null])('refuse %j', v => {
    expect(isVisitTime(v)).toBe(false)
  })
})

describe('isApartmentNumber', () => {
  it.each(['7', '30', 'BUREAU', '2-bis'])('accepte %j', v => {
    expect(isApartmentNumber(v)).toBe(true)
  })

  it.each(['', "7'", '7 OR 1=1', '../7', 'a'.repeat(21), null, 7])('refuse %j', v => {
    expect(isApartmentNumber(v)).toBe(false)
  })
})

describe('isDriveFileId', () => {
  it('accepte un identifiant Drive', () => {
    expect(isDriveFileId('1PRij2TBgU1I8e7jI5ubnS5Cd-T5-cJmQ')).toBe(true)
  })

  it.each(['', 'court', '../../../autre/api', 'abcdefghijk?alt=json', 'abcdefghijk%2F..', 'abcdefghijk/x', null])('refuse %j', v => {
    expect(isDriveFileId(v)).toBe(false)
  })
})
