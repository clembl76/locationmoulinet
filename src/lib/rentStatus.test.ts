// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { getRentPaymentStatus, isRentPaid, RENT_IS_PAID, RENT_PAID_TOLERANCE, formatEuros } from '@/lib/rentStatus'

describe('getRentPaymentStatus', () => {
  it.each<[string, number | string | null, number | string | null, string]>([
    ['aucun versement', 440, null, 'unpaid'],
    ['versement nul', 440, 0, 'unpaid'],
    ['Aidaoui oct. 2026 : 188 € sur 440 €', 440, 188, 'partial'],
    ['Roques août 2022 : 161 € sur 161,29 €', 161.29, 161, 'partial'],
    ['montant exact', 1100, 1100, 'paid'],
    ['écart dans la tolérance (0,01 €)', 161.29, 161.28, 'paid'],
    ['trop-perçu (Diliberto : 550 € pour 319,35 €)', 319.35, 550, 'paid'],
    ['numeric reçus en chaîne', '485.00', '485', 'paid'],
    ['numeric partiel en chaîne', '440', '188.5', 'partial'],
    ['montant reçu non numérique', 440, 'abc', 'unpaid'],
  ])('%s', (_label, expected, received, status) => {
    expect(getRentPaymentStatus(expected, received)).toBe(status)
  })

  it('montant attendu absent : tout versement positif solde le loyer', () => {
    expect(getRentPaymentStatus(null, 10)).toBe('paid')
  })

  it('montant attendu non numérique : impayé par prudence', () => {
    expect(getRentPaymentStatus('abc', 10)).toBe('unpaid')
  })

  it('isRentPaid ne vaut vrai que pour un loyer soldé', () => {
    expect(isRentPaid(440, 440)).toBe(true)
    expect(isRentPaid(440, 188)).toBe(false)
    expect(isRentPaid(440, null)).toBe(false)
  })
})

describe('RENT_IS_PAID (fragment SQL)', () => {
  it('applique la même règle que getRentPaymentStatus, sans NULL', () => {
    expect(RENT_IS_PAID).toBe('COALESCE(r.amount_received > 0 AND r.amount_received >= r.amount_expected - 0.01, FALSE)')
    expect(RENT_IS_PAID).toContain(`- ${RENT_PAID_TOLERANCE}`)
  })
})

describe('formatEuros', () => {
  it('formate en euros à la française', () => {
    expect(formatEuros(188)).toBe('188 €')
    expect(formatEuros('319.35').replace(/\s/g, ' ')).toBe('319,35 €')
    expect(formatEuros(null)).toBe('0 €')
  })
})
