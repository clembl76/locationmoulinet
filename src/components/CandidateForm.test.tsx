import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CandidateForm from '@/components/CandidateForm'
import type { CandidateApartment } from '@/lib/adminData'

const mockCreateCandidateAction = vi.fn().mockResolvedValue({ ok: true, applicationId: 'test-id' })

vi.mock('@/app/candidater/actions', () => ({
  createCandidateAction: (...args: unknown[]) => mockCreateCandidateAction(...args),
}))

// Remplit tous les champs obligatoires du formulaire (pièces, date, appartement et garant exceptés).
const CANDIDATE_FIELDS: Record<string, string> = {
  title: 'Mme', first_name: 'Anaëlle', last_name: 'Martin', email: 'anaelle@example.com', phone: '06 12 34 56 78',
  birth_date: '2004-05-06', birth_place: 'Rouen, France', address: '1 rue du Test, 76000 Rouen', family_status: 'Célibataire',
  nationality: 'Française', birth_country: 'France', studies_type: 'université', studies_institution: 'Université de Rouen',
  studies_program: 'Licence 2 de droit', employment_type: 'non', monthly_income_eur: '0', scholarship_status: 'non',
}
const GUARANTOR_FIELDS: Record<string, string> = {
  g_title: 'M.', g_first_name: 'Paul', g_last_name: 'Martin', g_email: 'paul@example.com', g_phone: '06 98 76 54 32',
  g_birth_date: '1970-01-01', g_birth_place: 'Rouen, France', g_address: '1 rue du Test, 76000 Rouen',
  g_relationship: 'père', g_monthly_income_eur: '3 200',
}
function fillFields(container: HTMLElement, values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) {
    const el = container.querySelector(`[name="${name}"]`)
    if (!el) throw new Error(`champ introuvable : ${name}`)
    fireEvent.change(el, { target: { value } })
  }
}

const mockApartments: CandidateApartment[] = [
  {
    id: 'apt-1',
    number: '101',
    building_address: '1 rue du Test',
    surface_area: 25,
    rent_including_charges: 650,
    status: 'available',
    available_from: null,
  },
]

describe('CandidateForm — rendu initial', () => {
  it("affiche la carte de l'appartement disponible", () => {
    render(<CandidateForm apartments={mockApartments} />)
    expect(screen.getByText(/Appartement 101/i)).toBeInTheDocument()
    expect(screen.getByText(/650 €\/mois/i)).toBeInTheDocument()
  })

  it('affiche la question sur le garant', () => {
    render(<CandidateForm apartments={mockApartments} />)
    expect(screen.getByText(/avez-vous un garant/i)).toBeInTheDocument()
  })

  it('le bouton soumettre est désactivé par défaut', () => {
    render(<CandidateForm apartments={mockApartments} />)
    expect(screen.getByRole('button', { name: /envoyer/i })).toBeDisabled()
  })

  it("n'affiche pas l'indicateur de poids si aucun fichier ajouté", () => {
    render(<CandidateForm apartments={mockApartments} />)
    expect(screen.queryByText(/poids total des pièces jointes/i)).not.toBeInTheDocument()
  })
})

describe('CandidateForm — section garant', () => {
  it("n'affiche pas les champs garant si 'Non' sélectionné", async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    await user.click(screen.getByRole('radio', { name: /^non$/i }))
    expect(screen.queryByText(/informations du garant/i)).not.toBeInTheDocument()
  })

  it("affiche les champs garant si 'Oui' sélectionné", async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    await user.click(screen.getByRole('radio', { name: /^oui$/i }))
    expect(screen.getByText(/informations du garant/i)).toBeInTheDocument()
  })

  it("affiche la section justificatifs garant si 'Oui'", async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    await user.click(screen.getByRole('radio', { name: /^oui$/i }))
    expect(screen.getByText(/justificatifs garant/i)).toBeInTheDocument()
  })
})

describe('CandidateForm — sélection appartement', () => {
  it('sélectionne un appartement au clic sur la carte', async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    const card = screen.getByText(/Appartement 101/i).closest('button')
    await user.click(card!)
    // La carte sélectionnée a la classe border-teal
    expect(card?.className).toContain('border-teal')
  })
})

describe('CandidateForm — validation email/téléphone', () => {
  it("affiche une erreur pour un email invalide au blur", async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    const emailInputs = document.querySelectorAll('input[type="email"]')
    const emailInput = emailInputs[0] as HTMLInputElement
    await user.type(emailInput, 'pas-un-email')
    await user.tab()
    expect(screen.getByText(/adresse email invalide/i)).toBeInTheDocument()
  })

  it("affiche une erreur pour un téléphone invalide au blur", async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    const telInput = document.querySelector('input[type="tel"]') as HTMLInputElement
    await user.type(telInput, '123')
    await user.tab()
    expect(screen.getByText(/format invalide/i)).toBeInTheDocument()
  })

  it("accepte un email valide sans erreur", async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    const emailInputs = document.querySelectorAll('input[type="email"]')
    const emailInput = emailInputs[0] as HTMLInputElement
    await user.type(emailInput, 'test@example.com')
    await user.tab()
    expect(screen.queryByText(/adresse email invalide/i)).not.toBeInTheDocument()
  })

  it("accepte un téléphone français valide sans séparateur", async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    const telInput = document.querySelector('input[type="tel"]') as HTMLInputElement
    await user.type(telInput, '0637043855')
    await user.tab()
    expect(screen.queryByText(/format invalide/i)).not.toBeInTheDocument()
  })

  it("accepte un téléphone avec espaces", async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    const telInput = document.querySelector('input[type="tel"]') as HTMLInputElement
    await user.type(telInput, '06 12 34 56 78')
    await user.tab()
    expect(screen.queryByText(/format invalide/i)).not.toBeInTheDocument()
  })

  it("accepte un téléphone avec tirets (format iOS)", async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    const telInput = document.querySelector('input[type="tel"]') as HTMLInputElement
    await user.type(telInput, '06-37-04-38-55')
    await user.tab()
    expect(screen.queryByText(/format invalide/i)).not.toBeInTheDocument()
  })

  it("accepte un téléphone avec points", async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    const telInput = document.querySelector('input[type="tel"]') as HTMLInputElement
    await user.type(telInput, '06.37.04.38.55')
    await user.tab()
    expect(screen.queryByText(/format invalide/i)).not.toBeInTheDocument()
  })
})

describe('CandidateForm — limite de poids des pièces jointes (4 Mo, contrainte plateforme Vercel)', () => {
  it("refuse un fichier de plus de 4 Mo avec un message mentionnant la vraie limite", async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    await user.click(screen.getByRole('radio', { name: /^non$/i }))

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    const bigFile = new File([new Uint8Array(4.5 * 1024 * 1024)], 'gros-fichier.pdf', { type: 'application/pdf' })
    await user.upload(fileInput, bigFile)

    expect(await screen.findByText(/fichier trop volumineux/i)).toBeInTheDocument()
    expect(screen.getByText(/maximum 4[.,]0 Mo par fichier/i)).toBeInTheDocument()
  })

  it('accepte un fichier de moins de 4 Mo et affiche l\'indicateur de poids avec la limite à 4.0 Mo', async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    await user.click(screen.getByRole('radio', { name: /^non$/i }))

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    const smallFile = new File([new Uint8Array(1024)], 'identite.pdf', { type: 'application/pdf' })
    await user.upload(fileInput, smallFile)

    expect(await screen.findByText('identite.pdf')).toBeInTheDocument()
    expect(screen.getByText(/4[.,]0 Mo/)).toBeInTheDocument()
  })
})

describe('CandidateForm — pièces jointes réellement obligatoires (pas seulement l\'astérisque visuel)', { timeout: 20_000 }, () => {
  async function fillBaseRequiredFields(user: ReturnType<typeof userEvent.setup>) {
    const card = screen.getByText(/Appartement 101/i).closest('button')
    await user.click(card!)
    const dateInput = document.querySelector('input[name="desired_signing_date"]') as HTMLInputElement
    fireEvent.change(dateInput, { target: { value: '2026-09-15' } })
  }

  function makeFile(name: string) {
    return new File([new Uint8Array(1024)], name, { type: 'application/pdf' })
  }

  it('reproduit le bug réel : sans garant, le bouton reste désactivé tant qu\'aucune pièce d\'identité n\'est jointe', async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    await fillBaseRequiredFields(user)
    await user.click(screen.getByRole('radio', { name: /^non$/i }))

    expect(screen.getByRole('button', { name: /envoyer/i })).toBeDisabled()
    expect(screen.getByText(/joignez votre pièce d'identité/i)).toBeInTheDocument()
  })

  it('sans garant : signale le justificatif de revenus manquant une fois l\'identité jointe', async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    await fillBaseRequiredFields(user)
    await user.click(screen.getByRole('radio', { name: /^non$/i }))

    const fileInputs = document.querySelectorAll('input[type="file"]')
    await user.upload(fileInputs[0] as HTMLInputElement, makeFile('identite.pdf')) // candidate_docs_identity

    expect(screen.getByRole('button', { name: /envoyer/i })).toBeDisabled()
    expect(screen.queryByText(/joignez votre pièce d'identité/i)).not.toBeInTheDocument()
    expect(screen.getByText(/joignez un justificatif de revenus/i)).toBeInTheDocument()
  })

  it('sans garant : active le bouton une fois identité + revenus joints', async () => {
    const user = userEvent.setup()
    const { container } = render(<CandidateForm apartments={mockApartments} />)
    await fillBaseRequiredFields(user)
    fillFields(container, CANDIDATE_FIELDS)
    await user.click(screen.getByRole('radio', { name: /^non$/i }))

    const fileInputs = document.querySelectorAll('input[type="file"]')
    await user.upload(fileInputs[0] as HTMLInputElement, makeFile('identite.pdf'))
    await user.upload(fileInputs[1] as HTMLInputElement, makeFile('revenus.pdf'))

    expect(screen.getByRole('button', { name: /envoyer/i })).toBeEnabled()
  })

  it('avec garant : signale les pièces du garant manquantes même si celles du candidat sont jointes', async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    await fillBaseRequiredFields(user)
    await user.click(screen.getByRole('radio', { name: /^oui$/i }))

    // Avec garant, l'ordre des inputs est : guarantor_identity, guarantor_income,
    // candidate_identity, candidate_income, candidate_status
    const fileInputs = document.querySelectorAll('input[type="file"]')
    await user.upload(fileInputs[2] as HTMLInputElement, makeFile('identite-candidat.pdf'))

    expect(screen.getByRole('button', { name: /envoyer/i })).toBeDisabled()
    expect(screen.getByText(/joignez la pièce d'identité du garant/i)).toBeInTheDocument()
    expect(screen.getByText(/joignez un justificatif de revenus du garant/i)).toBeInTheDocument()
  })

  it('avec garant : active le bouton une fois identité candidat + identité et revenus garant joints (revenus candidat optionnels)', async () => {
    const user = userEvent.setup()
    const { container } = render(<CandidateForm apartments={mockApartments} />)
    await fillBaseRequiredFields(user)
    fillFields(container, CANDIDATE_FIELDS)
    await user.click(screen.getByRole('radio', { name: /^oui$/i }))
    fillFields(container, GUARANTOR_FIELDS)

    const fileInputs = document.querySelectorAll('input[type="file"]')
    await user.upload(fileInputs[0] as HTMLInputElement, makeFile('identite-garant.pdf'))
    await user.upload(fileInputs[1] as HTMLInputElement, makeFile('revenus-garant.pdf'))
    await user.upload(fileInputs[2] as HTMLInputElement, makeFile('identite-candidat.pdf'))

    expect(screen.getByRole('button', { name: /envoyer/i })).toBeEnabled()
  })

  it('empêche l\'appel de createCandidateAction si les pièces obligatoires manquent (garde-fou handleSubmit)', async () => {
    mockCreateCandidateAction.mockClear()
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    await fillBaseRequiredFields(user)
    await user.click(screen.getByRole('radio', { name: /^non$/i }))

    // Le bouton est disabled, donc le clic ne déclenche rien — on vérifie l'absence d'appel
    await user.click(screen.getByRole('button', { name: /envoyer/i }))
    expect(mockCreateCandidateAction).not.toHaveBeenCalled()
  })
})

describe('CandidateForm — message aide bouton désactivé', () => {
  it("affiche le message d'aide quand le bouton est désactivé", () => {
    render(<CandidateForm apartments={mockApartments} />)
    expect(screen.getByText(/pour activer le bouton d'envoi/i)).toBeInTheDocument()
  })

  it("mentionne la date manquante quand le formulaire est vide", () => {
    render(<CandidateForm apartments={mockApartments} />)
    expect(screen.getByText(/renseignez la date de début/i)).toBeInTheDocument()
  })

  it("mentionne l'appartement manquant quand le formulaire est vide", () => {
    render(<CandidateForm apartments={mockApartments} />)
    expect(screen.getByText(/sélectionnez un appartement/i)).toBeInTheDocument()
  })

  it("mentionne la question garant manquante quand le formulaire est vide", () => {
    render(<CandidateForm apartments={mockApartments} />)
    expect(screen.getByText(/précisez si vous avez un garant/i)).toBeInTheDocument()
  })
})

describe('CandidateForm — situation du candidat (spec 11/12/2026 §7.2)', () => {
  it('affiche les champs de situation obligatoires et la finalité de la collecte', () => {
    const { container } = render(<CandidateForm apartments={mockApartments} />)
    expect(screen.getByText(/votre situation/i)).toBeInTheDocument()
    expect(screen.getByText(/uniquement à l'étude de votre candidature locative/i)).toBeInTheDocument()
    for (const name of ['nationality', 'birth_country', 'studies_type', 'studies_institution', 'studies_program', 'employment_type', 'monthly_income_eur', 'scholarship_status']) {
      expect(container.querySelector(`[name="${name}"]`)).toBeRequired()
    }
  })

  it('nationalité et pays de naissance : listes déroulantes, « Française » / « France » en tête (pas de saisie libre)', () => {
    const { container } = render(<CandidateForm apartments={mockApartments} />)
    for (const [name, first] of [['nationality', 'Française'], ['birth_country', 'France']]) {
      const select = container.querySelector(`[name="${name}"]`) as HTMLSelectElement
      expect(select.tagName).toBe('SELECT')
      expect(select).toBeRequired()
      expect(select.value).toBe('')
      expect(select.options[1].value).toBe(first)
      expect(select.options.length).toBeGreaterThan(100)
    }
    expect(container.querySelector('datalist')).toBeNull()
  })

  it('montant avec le symbole € : refusé avec un message d’information', async () => {
    const user = userEvent.setup()
    const { container } = render(<CandidateForm apartments={mockApartments} />)
    const input = container.querySelector('[name="monthly_income_eur"]') as HTMLInputElement
    expect(screen.getAllByText('En chiffres, sans le symbole € (ex. 1 250,50).').length).toBeGreaterThan(0)

    await user.type(input, '1200 €')
    const message = 'Saisissez le montant en chiffres uniquement, sans le symbole € (ex. 1 250,50).'
    expect(input.validationMessage).toBe(message)
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText(message)).toBeInTheDocument()

    await user.clear(input)
    await user.type(input, '1 200,50')
    expect(input.validationMessage).toBe('')
    expect(input).not.toHaveAttribute('aria-invalid')
    expect(screen.queryByText(message)).not.toBeInTheDocument()
  })

  it("n'affiche le montant et l'échelon de bourse que si « Oui »", async () => {
    const user = userEvent.setup()
    const { container } = render(<CandidateForm apartments={mockApartments} />)
    const select = container.querySelector('[name="scholarship_status"]') as HTMLSelectElement
    expect(container.querySelector('[name="scholarship_amount_year_eur"]')).toBeNull()
    await user.selectOptions(select, 'oui')
    expect(container.querySelector('[name="scholarship_amount_year_eur"]')).toBeRequired()
    expect(container.querySelector('[name="scholarship_level"]')).toBeRequired()
    await user.selectOptions(select, 'non')
    expect(container.querySelector('[name="scholarship_amount_year_eur"]')).toBeNull()
  })

  it('demande le lien et le revenu individuel du garant quand il y a un garant', async () => {
    const user = userEvent.setup()
    const { container } = render(<CandidateForm apartments={mockApartments} />)
    expect(container.querySelector('[name="g_monthly_income_eur"]')).toBeNull()
    await user.click(screen.getByRole('radio', { name: /^oui$/i }))
    expect(container.querySelector('[name="g_relationship"]')).toBeRequired()
    expect(container.querySelector('[name="g_monthly_income_eur"]')).toBeRequired()
    expect(screen.getByText(/revenu mensuel net du garant seul/i, { selector: 'label' })).toBeInTheDocument()
    expect(screen.getByText(/revenus du seul garant \(pas du foyer\)/i)).toBeInTheDocument()
  })
})

describe('CandidateForm — tous les champs obligatoires conditionnent le bouton (décision du 11/12/2026)', { timeout: 20_000 }, () => {
  function makeFile(name: string) {
    return new File([new Uint8Array(1024)], name, { type: 'application/pdf' })
  }

  async function fillEverythingButFields(user: ReturnType<typeof userEvent.setup>, container: HTMLElement) {
    await user.click(screen.getByText(/Appartement 101/i).closest('button')!)
    fireEvent.change(container.querySelector('input[name="desired_signing_date"]')!, { target: { value: '2026-09-15' } })
    await user.click(screen.getByRole('radio', { name: /^non$/i }))
    const fileInputs = document.querySelectorAll('input[type="file"]')
    await user.upload(fileInputs[0] as HTMLInputElement, makeFile('identite.pdf'))
    await user.upload(fileInputs[1] as HTMLInputElement, makeFile('revenus.pdf'))
  }

  it('formulaire vide : liste les champs à compléter', () => {
    render(<CandidateForm apartments={mockApartments} />)
    const item = screen.getByText(/complétez ou corrigez/i)
    for (const label of ['Civilité', 'Prénom', 'Situation familiale', 'Nationalité', 'Pays de naissance', 'Êtes-vous boursier(e) ?']) {
      expect(item).toHaveTextContent(label)
    }
  })

  it('pièces, date, appartement et garant OK mais un champ vide : bouton désactivé et champ nommé', async () => {
    const user = userEvent.setup()
    const { container } = render(<CandidateForm apartments={mockApartments} />)
    await fillEverythingButFields(user, container)
    fillFields(container, { ...CANDIDATE_FIELDS, nationality: '' })

    expect(screen.getByRole('button', { name: /envoyer/i })).toBeDisabled()
    expect(screen.getByText(/complétez ou corrigez/i)).toHaveTextContent(/^• Complétez ou corrigez : Nationalité$/)

    fillFields(container, { nationality: 'Française' })
    expect(screen.getByRole('button', { name: /envoyer/i })).toBeEnabled()
    expect(screen.queryByText(/complétez ou corrigez/i)).not.toBeInTheDocument()
  })

  it('un montant mal formaté (symbole €) bloque le bouton', async () => {
    const user = userEvent.setup()
    const { container } = render(<CandidateForm apartments={mockApartments} />)
    await fillEverythingButFields(user, container)
    fillFields(container, CANDIDATE_FIELDS)
    expect(screen.getByRole('button', { name: /envoyer/i })).toBeEnabled()

    fillFields(container, { monthly_income_eur: '1200€' })
    expect(screen.getByRole('button', { name: /envoyer/i })).toBeDisabled()
    expect(screen.getByText(/complétez ou corrigez/i)).toHaveTextContent('Votre revenu mensuel net (€)')
  })

  it('bourse « oui » : montant et échelon deviennent nécessaires pour activer le bouton', async () => {
    const user = userEvent.setup()
    const { container } = render(<CandidateForm apartments={mockApartments} />)
    await fillEverythingButFields(user, container)
    fillFields(container, CANDIDATE_FIELDS)
    await user.selectOptions(container.querySelector('[name="scholarship_status"]') as HTMLSelectElement, 'oui')

    expect(screen.getByRole('button', { name: /envoyer/i })).toBeDisabled()
    const item = screen.getByText(/complétez ou corrigez/i)
    expect(item).toHaveTextContent('Montant annuel de la bourse (€)')
    expect(item).toHaveTextContent('Échelon')

    fillFields(container, { scholarship_amount_year_eur: '5 506', scholarship_level: '5' })
    expect(screen.getByRole('button', { name: /envoyer/i })).toBeEnabled()
  })

  it('avec garant : les champs du garant sont nommés « (garant) »', async () => {
    const user = userEvent.setup()
    const { container } = render(<CandidateForm apartments={mockApartments} />)
    fillFields(container, CANDIDATE_FIELDS)
    await user.click(screen.getByRole('radio', { name: /^oui$/i }))

    const item = screen.getByText(/complétez ou corrigez/i)
    expect(item).toHaveTextContent('Prénom (garant)')
    expect(item).toHaveTextContent('Lien avec le garant,')
    expect(item).not.toHaveTextContent('Lien avec le garant (garant)')
    expect(item).not.toHaveTextContent('Nationalité')
  })
})

describe('CandidateForm — accessibilité', () => {
  it('relie aussi les nouveaux champs de situation à leur libellé (listes déroulantes et montants)', async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    expect(screen.getByLabelText(/^Nationalité/)).toHaveAttribute('name', 'nationality')
    expect(screen.getByLabelText(/^Pays de naissance/)).toHaveAttribute('name', 'birth_country')
    const income = screen.getByLabelText(/^Votre revenu mensuel net/)
    expect(income).toHaveAttribute('name', 'monthly_income_eur')
    expect(income).toHaveAccessibleDescription('En chiffres, sans le symbole € (ex. 1 250,50).')
    await user.type(income, '1200 €')
    expect(income).toHaveAccessibleDescription('Saisissez le montant en chiffres uniquement, sans le symbole € (ex. 1 250,50).')
    expect(screen.getByRole('alert')).toHaveTextContent('sans le symbole €')
  })

  function makeFile(name: string, bytes = 1024) {
    return new File([new Uint8Array(bytes)], name, { type: 'application/pdf' })
  }

  it('relie chaque libellé à son champ (défaut QA : input.labels.length === 0)', () => {
    render(<CandidateForm apartments={mockApartments} />)
    const controls = document.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
      'input:not([type="hidden"]):not([type="file"]):not([type="radio"]), select',
    )
    expect(controls.length).toBeGreaterThan(0)
    controls.forEach(c => expect(c.labels?.length, c.name).toBe(1))
    expect(screen.getByLabelText(/^Civilité/).tagName).toBe('SELECT')
    expect(screen.getByLabelText(/^Prénom/)).toHaveAttribute('name', 'first_name')
    expect(screen.getByLabelText(/^Nom/)).toHaveAttribute('name', 'last_name')
    expect(screen.getByLabelText(/^Email/)).toHaveAttribute('name', 'email')
    expect(screen.getByLabelText(/^Téléphone/)).toHaveAttribute('name', 'phone')
    expect(screen.getByLabelText(/^Date de naissance/)).toHaveAttribute('name', 'birth_date')
    expect(screen.getByLabelText(/^Lieu de naissance/)).toHaveAttribute('name', 'birth_place')
    expect(screen.getByLabelText(/^Adresse actuelle/)).toHaveAttribute('name', 'address')
    expect(screen.getByLabelText(/^Situation familiale/)).toHaveAttribute('name', 'family_status')
    expect(screen.getByLabelText(/^Date souhaitée/)).toHaveAttribute('name', 'desired_signing_date')
  })

  it('génère des ids distincts pour le candidat et le garant', async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    await user.click(screen.getByRole('radio', { name: /^oui$/i }))
    const prenoms = screen.getAllByLabelText(/^Prénom/)
    expect(prenoms.map(p => p.getAttribute('name'))).toEqual(['first_name', 'g_first_name'])
    expect(prenoms[0].id).not.toBe(prenoms[1].id)
  })

  it('donne aux champs une hauteur tactile de 44px (min-h-11, défaut QA : 38px)', () => {
    render(<CandidateForm apartments={mockApartments} />)
    expect(screen.getByLabelText(/^Prénom/).className).toContain('min-h-11')
    expect(screen.getByLabelText(/^Civilité/).className).toContain('min-h-11')
    expect(screen.getByLabelText(/^Date souhaitée/).className).toContain('min-h-11')
  })

  it("annonce l'erreur d'email et la rattache au champ (role=alert, aria-describedby, aria-invalid)", async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    const email = screen.getByLabelText(/^Email/)
    expect(email).not.toHaveAttribute('aria-invalid')
    await user.type(email, 'pas-un-email')
    await user.tab()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Adresse email invalide')
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAttribute('aria-describedby', alert.id)
    // La classe d'erreur est conservée par le clonage du contrôle.
    expect(email.className).toContain('border-red-300')
  })

  it("retire l'état d'erreur du téléphone une fois corrigé", async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    const phone = screen.getByLabelText(/^Téléphone/)
    await user.type(phone, '123')
    await user.tab()
    expect(phone).toHaveAttribute('aria-invalid', 'true')
    await user.clear(phone)
    await user.type(phone, '0612345678')
    expect(phone).not.toHaveAttribute('aria-invalid')
    expect(phone).not.toHaveAttribute('aria-describedby')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('regroupe la question du garant dans un fieldset nommé', () => {
    render(<CandidateForm apartments={mockApartments} />)
    const group = screen.getByRole('group', { name: /avez-vous un garant/i })
    expect(group.tagName).toBe('FIELDSET')
    expect(group).toContainElement(screen.getByRole('radio', { name: /^oui$/i }))
    expect(group).toContainElement(screen.getByRole('radio', { name: /^non$/i }))
  })

  it("expose l'appartement sélectionné (aria-pressed)", async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    const card = screen.getByRole('button', { name: /Appartement 101/i })
    expect(card).toHaveAttribute('aria-pressed', 'false')
    await user.click(card)
    expect(card).toHaveAttribute('aria-pressed', 'true')
  })

  it('nomme les boutons d\'ajout et de suppression de fichier', async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    await user.click(screen.getByRole('radio', { name: /^non$/i }))
    expect(screen.getByRole('button', { name: 'Ajouter un fichier — Identité' })).toBeInTheDocument()
    const fileInputs = document.querySelectorAll('input[type="file"]')
    await user.upload(fileInputs[0] as HTMLInputElement, makeFile('passeport.pdf'))
    expect(screen.getByRole('button', { name: 'Ajouter un fichier — Identité (1/5)' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Supprimer passeport.pdf' }))
    expect(screen.queryByText('passeport.pdf')).not.toBeInTheDocument()
  })

  it('annonce le refus d\'un fichier trop lourd (role=alert)', async () => {
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    await user.click(screen.getByRole('radio', { name: /^non$/i }))
    const fileInputs = document.querySelectorAll('input[type="file"]')
    await user.upload(fileInputs[0] as HTMLInputElement, makeFile('gros.pdf', 5 * 1024 * 1024))
    expect(screen.getByRole('alert')).toHaveTextContent(/fichier trop volumineux/i)
  })

  it('annonce poliment le récapitulatif des conditions manquantes (aria-live)', () => {
    render(<CandidateForm apartments={mockApartments} />)
    expect(screen.getByText(/pour activer le bouton d'envoi/i).parentElement).toHaveAttribute('aria-live', 'polite')
  })

  async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: /Appartement 101/i }))
    fireEvent.change(screen.getByLabelText(/^Date souhaitée/), { target: { value: '2099-09-15' } })
    await user.click(screen.getByRole('radio', { name: /^non$/i }))
    const fileInputs = document.querySelectorAll('input[type="file"]')
    await user.upload(fileInputs[0] as HTMLInputElement, makeFile('identite.pdf'))
    await user.upload(fileInputs[1] as HTMLInputElement, makeFile('revenus.pdf'))
    fireEvent.submit(screen.getByRole('button', { name: /envoyer/i }).closest('form')!)
  }

  it("annonce l'erreur serveur (role=alert)", async () => {
    mockCreateCandidateAction.mockResolvedValueOnce({ ok: false, error: 'Envoi impossible' })
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    await fillAndSubmit(user)
    expect(await screen.findByRole('alert')).toHaveTextContent('Envoi impossible')
  })

  it('annonce la confirmation d\'envoi (role=status)', async () => {
    mockCreateCandidateAction.mockResolvedValueOnce({ ok: true, applicationId: 'app-1' })
    const user = userEvent.setup()
    render(<CandidateForm apartments={mockApartments} />)
    await fillAndSubmit(user)
    expect(await screen.findByRole('status')).toHaveTextContent(/candidature envoyée/i)
  })
})
