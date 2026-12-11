// @vitest-environment node
import { describe, it, expect } from 'vitest'
import {
  normalizeName,
  isNotFound,
  cleanText,
  parseAmount,
  parseIsoDate,
  nationalitySource,
  scholarshipLevel,
  scholarshipStatus,
  parseCsv,
  missingColumns,
  matchLeaseTenant,
  buildAttributesImport,
  toSql,
  REQUIRED_COLUMNS,
  SCHOLARSHIP_NOT_FOUND,
} from '@/scripts/lib/tenantAttributes.mjs'

type LeaseTenant = {
  lease_id: string
  tenant_id: string
  last_name: string
  first_name: string
  apt: string
  signing_date: string | null
  move_in_inspection_date: string | null
}

function lt(overrides: Partial<LeaseTenant> = {}): LeaseTenant {
  return {
    lease_id: 'L1',
    tenant_id: 'T1',
    last_name: 'DUPONT',
    first_name: 'Marie',
    apt: '12',
    signing_date: '2024-09-01',
    move_in_inspection_date: null,
    ...overrides,
  }
}

function row(overrides: Record<string, string> = {}): Record<string, string> {
  const base: Record<string, string> = Object.fromEntries(REQUIRED_COLUMNS.map((c: string) => [c, '']))
  return {
    ...base,
    locataire: 'DUPONT Marie',
    apt: '12',
    entree: '2024-09-01',
    nationalite: 'Française',
    naissance_pays: 'France',
    garant: 'non',
    bourse: 'non trouvée',
    ...overrides,
  }
}

describe('normalizeName', () => {
  it('retire accents, apostrophes, tirets et compacte les espaces', () => {
    expect(normalizeName("  d'Arc-Éloïse   Jeanne ")).toBe('D ARC ELOISE JEANNE')
  })
  it('accepte null / undefined', () => {
    expect(normalizeName(null)).toBe('')
    expect(normalizeName(undefined)).toBe('')
  })
})

describe('isNotFound / cleanText', () => {
  it.each(['non trouvée', 'Non Trouvee', 'non trouvé', 'NON TROUVÉES'])('reconnaît « %s »', v => {
    expect(isNotFound(v)).toBe(true)
  })
  it('ne confond pas « non » avec « non trouvée »', () => {
    expect(isNotFound('non')).toBe(false)
  })
  it('cleanText : vide et « non trouvée » → null, sinon valeur rognée', () => {
    expect(cleanText('')).toBeNull()
    expect(cleanText(undefined)).toBeNull()
    expect(cleanText('non trouvé')).toBeNull()
    expect(cleanText('  Université de Rouen ')).toBe('Université de Rouen')
  })
})

describe('parseAmount', () => {
  it('lit les formats français et anglais', () => {
    expect(parseAmount('7 560,33')).toEqual({ value: 7560.33 })
    expect(parseAmount('26695.08')).toEqual({ value: 26695.08 })
    expect(parseAmount('1 200 €')).toEqual({ value: 1200 })
  })
  it('arrondit au centime', () => {
    expect(parseAmount('10.005').value).toBeCloseTo(10.01, 2)
  })
  it('vide ou « non trouvée » → null sans erreur', () => {
    expect(parseAmount('')).toEqual({ value: null })
    expect(parseAmount('non trouvée')).toEqual({ value: null })
  })
  it('valeur illisible → null avec erreur explicite', () => {
    expect(parseAmount('environ mille')).toEqual({ value: null, error: 'montant illisible « environ mille »' })
    expect(parseAmount('€')).toEqual({ value: null, error: 'montant illisible « € »' })
  })
})

describe('parseIsoDate', () => {
  it('lit une date ISO (avec ou sans heure)', () => {
    expect(parseIsoDate('2024-09-01')?.toISOString()).toBe('2024-09-01T00:00:00.000Z')
    expect(parseIsoDate('2024-09-01T10:00:00')?.toISOString()).toBe('2024-09-01T00:00:00.000Z')
  })
  it('rejette vide, format inconnu et date impossible', () => {
    expect(parseIsoDate('')).toBeNull()
    expect(parseIsoDate(null)).toBeNull()
    expect(parseIsoDate('01/09/2024')).toBeNull()
    expect(parseIsoDate('2024-02-30')).toBeNull()
  })
})

describe('nationalitySource', () => {
  it('déduite du lieu de naissance', () => {
    expect(nationalitySource('Déduite du lieu de naissance (Casablanca)', 'Marocaine')).toBe('deduite')
  })
  it('confirmée de mémoire', () => {
    expect(nationalitySource('Confirmée de mémoire par Clémentine', 'Française')).toBe('memoire')
  })
  it('pièce par défaut', () => {
    expect(nationalitySource('Lue sur la CNI', 'Française')).toBe('piece')
    expect(nationalitySource('', 'Française')).toBe('piece')
  })
  it('null quand la nationalité est inconnue', () => {
    expect(nationalitySource('déduite du lieu de naissance', 'non trouvée')).toBeNull()
    expect(nationalitySource('x', '')).toBeNull()
  })
})

describe('scholarshipLevel', () => {
  it('lit l’échelon CROUS', () => {
    expect(scholarshipLevel('Notification CROUS, échelon 5')).toBe('5')
    expect(scholarshipLevel('Echelon 0bis')).toBe('0bis')
    expect(scholarshipLevel('échelon 0 bis')).toBe('0bis')
  })
  it('null sans échelon', () => {
    expect(scholarshipLevel('pas de notification')).toBeNull()
    expect(scholarshipLevel(undefined)).toBeNull()
  })
})

describe('scholarshipStatus', () => {
  it('« oui » → oui', () => {
    expect(scholarshipStatus(' Oui ')).toEqual({ value: 'oui' })
  })
  it('« non trouvée » est conservée comme valeur métier, jamais « non »', () => {
    expect(scholarshipStatus('non trouvée')).toEqual({ value: SCHOLARSHIP_NOT_FOUND })
    expect(SCHOLARSHIP_NOT_FOUND).toBe('non trouvee')
  })
  it('vide → null', () => {
    expect(scholarshipStatus('')).toEqual({ value: null })
  })
  it('« non » n’est pas converti et est signalé', () => {
    const r = scholarshipStatus('non')
    expect(r.value).toBeNull()
    expect(r.error).toContain('« non »')
  })
})

describe('parseCsv', () => {
  it('gère guillemets, virgules, guillemets doublés, CRLF et BOM', () => {
    const csv = '﻿a,b,c\r\n1,"x, y","dit ""oui"""\r\n\r\n2,"ligne\nsuivante",\n'
    expect(parseCsv(csv)).toEqual([
      { a: '1', b: 'x, y', c: 'dit "oui"' },
      { a: '2', b: 'ligne\nsuivante', c: '' },
    ])
  })
  it('dernière ligne sans retour final, cellules manquantes → chaîne vide', () => {
    expect(parseCsv('a,b\n1')).toEqual([{ a: '1', b: '' }])
  })
  it('fichier vide → []', () => {
    expect(parseCsv('')).toEqual([])
    expect(parseCsv(null)).toEqual([])
  })
})

describe('missingColumns', () => {
  it('liste les colonnes absentes', () => {
    expect(missingColumns([{ locataire: 'x' }])).toContain('apt')
    expect(missingColumns([row()])).toEqual([])
  })
  it('CSV sans ligne → toutes les colonnes manquent', () => {
    expect(missingColumns([])).toEqual(REQUIRED_COLUMNS)
  })
})

describe('matchLeaseTenant', () => {
  it('apparie par nom, appartement et date', () => {
    expect(matchLeaseTenant(row(), [lt()])).toMatchObject({ lease_id: 'L1', tenant_id: 'T1', delta: 0 })
  })
  it('accepte le nom dans l’ordre Prénom NOM et sans accents', () => {
    expect(matchLeaseTenant(row({ locataire: 'Marie DUPONT' }), [lt()])).not.toBeNull()
    expect(matchLeaseTenant(row({ locataire: 'Hélène D’Arc' }), [lt({ last_name: "D'ARC", first_name: 'Helene' })])).not.toBeNull()
  })
  it('choisit le bail le plus proche quand le locataire a eu deux baux dans le même appartement', () => {
    const r = matchLeaseTenant(row({ entree: '2023-09-05' }), [
      lt({ lease_id: 'L-old', signing_date: '2023-09-01' }),
      lt({ lease_id: 'L-new', signing_date: '2024-09-01' }),
    ])
    expect(r?.lease_id).toBe('L-old')
  })
  it('utilise la date d’état des lieux si elle est plus proche que la signature', () => {
    const r = matchLeaseTenant(row({ entree: '2024-10-01' }), [
      lt({ signing_date: '2023-01-01', move_in_inspection_date: '2024-10-02' }),
    ])
    expect(r?.delta).toBe(1)
  })
  it('refuse un autre appartement', () => {
    expect(matchLeaseTenant(row({ apt: '13' }), [lt()])).toBeNull()
  })
  it('refuse au-delà de la tolérance', () => {
    expect(matchLeaseTenant(row({ entree: '2026-01-01' }), [lt()])).toBeNull()
    expect(matchLeaseTenant(row({ entree: '2025-10-05' }), [lt()])).not.toBeNull()
  })
  it('refuse sans date d’entrée ou sans date de bail', () => {
    expect(matchLeaseTenant(row({ entree: '' }), [lt()])).toBeNull()
    expect(matchLeaseTenant(row(), [lt({ signing_date: null })])).toBeNull()
  })
})

describe('buildAttributesImport', () => {
  it('prépare les trois mises à jour d’un bail complet', () => {
    const plan = buildAttributesImport(
      [row({
        nationalite: 'Marocaine',
        nationalite_commentaire: 'déduite du lieu de naissance',
        naissance_pays: 'Maroc',
        garant: 'oui',
        garant_type: 'père',
        garant_revenu_mensuel_eur: '7560.33',
        garant_revenu_commentaire: 'avis 2023, revenus individuels',
        etudes_lieu: 'Université de Rouen',
        etudes_type: 'université',
        etudes_commentaire: 'certificat de scolarité',
        travaille_type: 'apprenti',
        travaille_revenu_mensuel_eur: '1 100,50',
        bourse: 'oui',
        bourse_montant_annuel_eur: '5506',
        bourse_commentaire: 'notification CROUS échelon 5',
        remarques: '',
      })],
      [lt()],
      new Set(['T1']),
    )
    expect(plan.unmatched).toEqual([])
    expect(plan.warnings).toEqual([])
    expect(plan.tenants).toEqual([expect.objectContaining({
      match: { id: 'T1' },
      values: { nationality: 'Marocaine', birth_country: 'Maroc', nationality_source: 'deduite' },
    })])
    expect(plan.guarantors).toEqual([expect.objectContaining({
      match: { tenant_id: 'T1' },
      values: { relationship: 'père', monthly_income_eur: 7560.33 },
    })])
    expect(plan.leaseTenants).toEqual([expect.objectContaining({
      match: { lease_id: 'L1', tenant_id: 'T1' },
      values: {
        studies_institution: 'Université de Rouen',
        studies_type: 'université',
        employment_type: 'apprenti',
        monthly_income_eur: 1100.5,
        scholarship_status: 'oui',
        scholarship_amount_year_eur: 5506,
        scholarship_level: '5',
        attributes_notes: 'certificat de scolarité | notification CROUS échelon 5 | avis 2023, revenus individuels',
      },
    })])
  })

  it('« non trouvée » devient NULL partout sauf scholarship_status', () => {
    const plan = buildAttributesImport(
      [row({ nationalite: 'non trouvée', naissance_pays: 'non trouvée', travaille_type: 'non trouvé', etudes_lieu: 'non trouvée' })],
      [lt()],
      new Set(),
    )
    expect(plan.tenants[0].values).toEqual({ nationality: null, birth_country: null, nationality_source: null })
    expect(plan.leaseTenants[0].values).toMatchObject({
      employment_type: null,
      studies_institution: null,
      scholarship_status: 'non trouvee',
      attributes_notes: null,
    })
  })

  it('ne crée jamais de garant : signale un garant « oui » sans ligne guarantors', () => {
    const plan = buildAttributesImport([row({ garant: 'oui' })], [lt()], new Set())
    expect(plan.guarantors).toEqual([])
    expect(plan.warnings[0]).toContain('aucune ligne guarantors')
  })

  it('n’enrichit pas les garants quand le CSV dit « non »', () => {
    const plan = buildAttributesImport([row({ garant: 'non' })], [lt()], new Set(['T1']))
    expect(plan.guarantors).toEqual([])
    expect(plan.warnings).toEqual([])
  })

  it('locataire à deux baux : identité et garant une seule fois, un lease_tenants par bail', () => {
    const plan = buildAttributesImport(
      [
        row({ apt: '12', entree: '2023-09-01', garant: 'oui' }),
        row({ apt: '14', entree: '2024-09-01', garant: 'oui' }),
      ],
      [lt({ lease_id: 'L1', apt: '12', signing_date: '2023-09-01' }), lt({ lease_id: 'L2', apt: '14', signing_date: '2024-09-01' })],
      new Set(['T1']),
    )
    expect(plan.tenants).toHaveLength(1)
    expect(plan.guarantors).toHaveLength(1)
    expect(plan.leaseTenants.map((u: { match: { lease_id: string } }) => u.match.lease_id)).toEqual(['L1', 'L2'])
  })

  it('ligne non appariée listée (cas Jeffray, appartement fictif)', () => {
    const plan = buildAttributesImport([row({ locataire: 'JEFFRAY Sylvie', apt: '1000', entree: '' })], [lt()], new Set())
    expect(plan.unmatched).toEqual(['JEFFRAY Sylvie — apt 1000, entrée ?'])
    expect(plan.tenants).toEqual([])
    expect(plan.leaseTenants).toEqual([])
  })

  it('deux lignes CSV sur le même bail : la seconde est ignorée et signalée', () => {
    const plan = buildAttributesImport([row(), row()], [lt()], new Set())
    expect(plan.leaseTenants).toHaveLength(1)
    expect(plan.warnings[0]).toContain('déjà apparié')
  })

  it('signale les montants illisibles et les bourses inattendues', () => {
    const plan = buildAttributesImport(
      [row({ garant: 'oui', garant_revenu_mensuel_eur: 'n/a', travaille_revenu_mensuel_eur: '?', bourse: 'non', bourse_montant_annuel_eur: 'x' })],
      [lt()],
      new Set(['T1']),
    )
    expect(plan.warnings).toHaveLength(4)
    expect(plan.warnings.join(' ')).toMatch(/revenu garant.*revenu locataire.*montant de bourse.*valeur de bourse inattendue/)
    expect(plan.leaseTenants[0].values.scholarship_status).toBeNull()
  })
})

describe('toSql', () => {
  it('échappe les apostrophes et écrit NULL / nombres', () => {
    expect(toSql('lease_tenants', {
      match: { lease_id: 'L1', tenant_id: 'T1' },
      values: { studies_institution: "École d'ingénieurs", monthly_income_eur: 1200.5, scholarship_level: null },
    })).toBe(
      "UPDATE public.lease_tenants SET studies_institution = 'École d''ingénieurs', monthly_income_eur = 1200.5, scholarship_level = NULL WHERE lease_id = 'L1' AND tenant_id = 'T1';",
    )
  })
})
