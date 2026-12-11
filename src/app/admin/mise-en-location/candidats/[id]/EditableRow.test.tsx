import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import EditableRow from '@/app/admin/mise-en-location/candidats/[id]/EditableRow'

const mockUpdateCandidate = vi.fn()
const mockUpdateGuarantor = vi.fn()
const mockUpdateApplication = vi.fn()
const mockUpdateVisitor = vi.fn()

vi.mock('@/app/admin/mise-en-location/candidats/[id]/actions', () => ({
  updateCandidateFieldAction: (...args: unknown[]) => mockUpdateCandidate(...args),
  updateGuarantorFieldAction: (...args: unknown[]) => mockUpdateGuarantor(...args),
  updateApplicationFieldAction: (...args: unknown[]) => mockUpdateApplication(...args),
  updateVisitorFieldAction: (...args: unknown[]) => mockUpdateVisitor(...args),
}))

// Le bouton de chaque ligne est annoncé « Modifier {libellé} : {valeur} » : on cible la valeur affichée.
const escapeRe = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const val = (v: string) => new RegExp(`: ${escapeRe(v)}$`)

beforeEach(() => {
  mockUpdateCandidate.mockReset().mockResolvedValue({ ok: true })
  mockUpdateGuarantor.mockReset().mockResolvedValue({ ok: true })
  mockUpdateApplication.mockReset().mockResolvedValue({ ok: true })
  mockUpdateVisitor.mockReset().mockResolvedValue({ ok: true })
})

describe('EditableRow — affichage', () => {
  it('affiche le libellé et la valeur', () => {
    render(<EditableRow label="Prénom" entity="candidate" id="c1" applicationId="app-1" field="first_name" initialValue="Jean" />)
    expect(screen.getByText('Prénom')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: val('Jean') })).toBeInTheDocument()
  })

  it('affiche un tiret cliquable quand la valeur est vide (champ à compléter)', () => {
    render(<EditableRow label="Adresse" entity="candidate" id="c1" applicationId="app-1" field="address" initialValue={null} />)
    expect(screen.getByRole('button', { name: val('non renseigné') })).toBeInTheDocument()
  })

  it('applique format="uppercase" pour l\'affichage (ex. nom en majuscules)', () => {
    render(<EditableRow label="Nom" entity="candidate" id="c1" applicationId="app-1" field="last_name" initialValue="dupont" format="uppercase" />)
    expect(screen.getByRole('button', { name: val('DUPONT') })).toBeInTheDocument()
  })
})

describe('EditableRow — édition texte au clic', () => {
  it('affiche un input au clic et sauvegarde au blur, en appelant l\'action de la bonne entité', async () => {
    const user = userEvent.setup()
    render(<EditableRow label="Prénom" entity="candidate" id="c1" applicationId="app-1" field="first_name" initialValue="Jean" />)

    await user.click(screen.getByRole('button', { name: val('Jean') }))
    const input = screen.getByDisplayValue('Jean')
    await user.clear(input)
    await user.type(input, 'Anaëlle')
    await user.tab()

    expect(mockUpdateCandidate).toHaveBeenCalledWith('c1', 'first_name', 'Anaëlle', 'app-1')
    expect(await screen.findByRole('button', { name: val('Anaëlle') })).toBeInTheDocument()
  })

  it('sauvegarde avec Entrée', async () => {
    const user = userEvent.setup()
    render(<EditableRow label="Prénom" entity="candidate" id="c1" applicationId="app-1" field="first_name" initialValue="Jean" />)

    await user.click(screen.getByRole('button', { name: val('Jean') }))
    const input = screen.getByDisplayValue('Jean')
    await user.clear(input)
    await user.type(input, 'Marie{Enter}')

    expect(mockUpdateCandidate).toHaveBeenCalledWith('c1', 'first_name', 'Marie', 'app-1')
  })

  it('annule avec Échap sans appeler l\'action', async () => {
    const user = userEvent.setup()
    render(<EditableRow label="Prénom" entity="candidate" id="c1" applicationId="app-1" field="first_name" initialValue="Jean" />)

    await user.click(screen.getByRole('button', { name: val('Jean') }))
    const input = screen.getByDisplayValue('Jean')
    await user.type(input, '{Escape}')

    expect(screen.getByRole('button', { name: val('Jean') })).toBeInTheDocument()
    expect(mockUpdateCandidate).not.toHaveBeenCalled()
  })

  it('ne fait rien si la valeur est inchangée', async () => {
    const user = userEvent.setup()
    render(<EditableRow label="Prénom" entity="candidate" id="c1" applicationId="app-1" field="first_name" initialValue="Jean" />)

    await user.click(screen.getByRole('button', { name: val('Jean') }))
    await user.tab()

    expect(mockUpdateCandidate).not.toHaveBeenCalled()
  })

  it('revient à la valeur précédente et affiche une erreur si l\'action échoue', async () => {
    mockUpdateCandidate.mockResolvedValue({ ok: false, error: 'Erreur serveur' })
    const user = userEvent.setup()
    render(<EditableRow label="Prénom" entity="candidate" id="c1" applicationId="app-1" field="first_name" initialValue="Jean" />)

    await user.click(screen.getByRole('button', { name: val('Jean') }))
    const input = screen.getByDisplayValue('Jean')
    await user.clear(input)
    await user.type(input, 'Marie')
    await user.tab()

    expect(await screen.findByText('Erreur serveur')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: val('Jean') })).toBeInTheDocument()
  })

  it('enregistre null quand le champ est vidé (pas une chaîne vide)', async () => {
    const user = userEvent.setup()
    render(<EditableRow label="Adresse" entity="candidate" id="c1" applicationId="app-1" field="address" initialValue="1 rue Test" />)

    await user.click(screen.getByRole('button', { name: val('1 rue Test') }))
    const input = screen.getByDisplayValue('1 rue Test')
    await user.clear(input)
    await user.tab()

    expect(mockUpdateCandidate).toHaveBeenCalledWith('c1', 'address', '', 'app-1')
    expect(await screen.findByRole('button', { name: val('non renseigné') })).toBeInTheDocument()
  })
})

describe('EditableRow — dispatch par entité', () => {
  it('appelle updateGuarantorFieldAction pour entity="guarantor"', async () => {
    const user = userEvent.setup()
    render(<EditableRow label="Email" entity="guarantor" id="g1" applicationId="app-1" field="email" initialValue="a@b.com" type="email" />)

    await user.click(screen.getByRole('button', { name: val('a@b.com') }))
    const input = screen.getByDisplayValue('a@b.com')
    await user.clear(input)
    await user.type(input, 'c@d.com')
    await user.tab()

    expect(mockUpdateGuarantor).toHaveBeenCalledWith('g1', 'email', 'c@d.com', 'app-1')
    expect(mockUpdateCandidate).not.toHaveBeenCalled()
  })

  it('appelle updateApplicationFieldAction pour entity="application"', async () => {
    const user = userEvent.setup()
    render(<EditableRow label="Date de signature souhaitée" entity="application" id="app-1" applicationId="app-1" field="desired_signing_date" initialValue="2026-10-01" type="date" />)

    await user.click(screen.getByRole('button'))
    const input = screen.getByDisplayValue('2026-10-01')
    await user.clear(input)
    await user.type(input, '2026-11-15')
    await user.tab()

    // updateApplicationFieldAction ne prend pas de 4e paramètre applicationId (l'id EST déjà
    // l'application) — contrairement aux 3 autres entités, qui en ont besoin pour revalider.
    expect(mockUpdateApplication).toHaveBeenCalledWith('app-1', 'desired_signing_date', '2026-11-15')
  })

  it('appelle updateVisitorFieldAction pour entity="visitor"', async () => {
    const user = userEvent.setup()
    render(<EditableRow label="Commentaires" entity="visitor" id="v1" applicationId="app-1" field="comments" initialValue="RAS" type="textarea" />)

    await user.click(screen.getByRole('button', { name: val('RAS') }))
    const textarea = screen.getByDisplayValue('RAS')
    await user.clear(textarea)
    await user.type(textarea, 'Très motivé')
    await user.tab()

    expect(mockUpdateVisitor).toHaveBeenCalledWith('v1', 'comments', 'Très motivé', 'app-1')
  })
})

describe('EditableRow — type select', () => {
  const options = [
    { value: '', label: '—' },
    { value: 'M.', label: 'M.' },
    { value: 'Mme', label: 'Mme' },
  ]

  it('affiche le libellé résolu depuis les options (pas la valeur brute)', () => {
    render(<EditableRow label="Titre" entity="candidate" id="c1" applicationId="app-1" field="title" initialValue="Mme" type="select" options={options} />)
    expect(screen.getByRole('button', { name: val('Mme') })).toBeInTheDocument()
  })

  it('sauvegarde immédiatement au changement de sélection (pas besoin de blur)', async () => {
    const user = userEvent.setup()
    render(<EditableRow label="Titre" entity="candidate" id="c1" applicationId="app-1" field="title" initialValue="M." type="select" options={options} />)

    await user.click(screen.getByRole('button', { name: val('M.') }))
    const select = screen.getByRole('combobox')
    await user.selectOptions(select, 'Mme')

    expect(mockUpdateCandidate).toHaveBeenCalledWith('c1', 'title', 'Mme', 'app-1')
    expect(await screen.findByRole('button', { name: val('Mme') })).toBeInTheDocument()
  })
})

describe('EditableRow — prop format (clé, jamais une fonction — cf. crash runtime réel)', () => {
  // Régression du bug réel : passer une fonction (formatDisplay={fmtDate}) d'un Server
  // Component vers ce Client Component provoquait un crash au runtime ("Functions cannot be
  // passed directly to Client Components"). `format` est désormais une clé string résolue en
  // interne, jamais une fonction traversant la frontière serveur/client.

  it('format="duration" affiche la durée formatée à partir d\'une valeur numérique stockée en chaîne', () => {
    render(
      <EditableRow
        label="Durée souhaitée" entity="visitor" id="v1" applicationId="app-1" field="desired_duration_months"
        initialValue="14" type="number" format="duration"
      />
    )
    expect(screen.getByRole('button', { name: val('1 an et 2 mois') })).toBeInTheDocument()
  })

  it('format="income" affiche les revenus formatés', () => {
    render(
      <EditableRow
        label="Revenus déclarés" entity="visitor" id="v1" applicationId="app-1" field="total_income"
        initialValue="1500" type="number" format="income"
      />
    )
    // toLocaleString('fr-FR') utilise une espace insécable comme séparateur de milliers.
    expect(screen.getByRole('button', { name: /: 1.500 €\/mois$/ })).toBeInTheDocument()
  })

  it.each([
    ['1 300,75', /: 1.300,75 €\/mois$/],
    ['1 300,75', /: 1.300,75 €\/mois$/],
    ['1200 €', /: 1.200 €\/mois$/],
    ['850.5', /: 850,5 €\/mois$/],
  ])('régression QA 11/12 : après saisie de « %s », affiche le montant et jamais NaN', async (typed, expected) => {
    const user = userEvent.setup()
    render(
      <EditableRow
        label="Revenu mensuel net" entity="candidate" id="c1" applicationId="app-1"
        field="monthly_income_eur" initialValue="1250.5" type="text" format="income"
      />
    )
    await user.click(screen.getByRole('button', { name: /€\/mois$/ }))
    const input = screen.getByDisplayValue('1250.5')
    await user.clear(input)
    await user.type(input, `${typed}{Enter}`)

    expect(mockUpdateCandidate).toHaveBeenCalledWith('c1', 'monthly_income_eur', typed.trim(), 'app-1')
    expect(await screen.findByRole('button', { name: expected })).toBeInTheDocument()
    expect(screen.queryByText(/NaN/)).toBeNull()
  })

  it('format="yearlyAmount" : saisie française affichée correctement après enregistrement', async () => {
    const user = userEvent.setup()
    render(
      <EditableRow
        label="Montant annuel de bourse" entity="candidate" id="c1" applicationId="app-1"
        field="scholarship_amount_year_eur" initialValue={null} type="text" format="yearlyAmount"
      />
    )
    await user.click(screen.getByRole('button', { name: val('non renseigné') }))
    await user.type(screen.getByRole('textbox'), '5 506,50{Enter}')

    expect(await screen.findByRole('button', { name: /: 5.506,5 €\/an$/ })).toBeInTheDocument()
  })

  it('montant illisible : affiche le texte saisi plutôt que « NaN »', () => {
    render(
      <EditableRow
        label="Revenu mensuel net" entity="candidate" id="c1" applicationId="app-1"
        field="monthly_income_eur" initialValue="beaucoup" type="text" format="income"
      />
    )
    expect(screen.getByRole('button', { name: val('beaucoup') })).toBeInTheDocument()
  })

  it('format="yearlyAmount" affiche un montant annuel (bourse)', () => {
    render(
      <EditableRow
        label="Montant annuel de bourse" entity="candidate" id="c1" applicationId="app-1"
        field="scholarship_amount_year_eur" initialValue="5506.5" type="text" format="yearlyAmount"
      />
    )
    expect(screen.getByRole('button', { name: /: 5.506,5 €\/an$/ })).toBeInTheDocument()
  })

  it('format="date" affiche une date longue en français à partir d\'une valeur ISO', () => {
    render(
      <EditableRow
        label="Date de naissance" entity="candidate" id="c1" applicationId="app-1" field="birth_date"
        initialValue="2004-04-03" type="date" format="date"
      />
    )
    expect(screen.getByRole('button', { name: val('3 avril 2004') })).toBeInTheDocument()
  })
})

describe('EditableRow — accessibilité', () => {
  it('nomme le bouton « Modifier {libellé} : {valeur} » et signale une valeur vide', () => {
    render(
      <dl>
        <EditableRow label="Prénom" entity="candidate" id="c1" applicationId="app-1" field="first_name" initialValue="Jean" />
        <EditableRow label="Adresse" entity="candidate" id="c1" applicationId="app-1" field="address" initialValue={null} />
      </dl>
    )
    expect(screen.getByRole('button', { name: 'Modifier Prénom : Jean' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Modifier Adresse : non renseigné' })).toBeInTheDocument()
  })

  it('donne au champ en édition le libellé de la ligne (texte, liste, zone de texte)', async () => {
    const user = userEvent.setup()
    render(
      <dl>
        <EditableRow label="Prénom" entity="candidate" id="c1" applicationId="app-1" field="first_name" initialValue="Jean" />
        <EditableRow
          label="Titre" entity="candidate" id="c1" applicationId="app-1" field="title" initialValue="Mme" type="select"
          options={[{ value: 'M.', label: 'M.' }, { value: 'Mme', label: 'Mme' }]}
        />
        <EditableRow label="Commentaires" entity="visitor" id="v1" applicationId="app-1" field="comments" initialValue="RAS" type="textarea" />
      </dl>
    )
    await user.click(screen.getByRole('button', { name: 'Modifier Prénom : Jean' }))
    expect(screen.getByRole('textbox', { name: 'Prénom' })).toHaveFocus()
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Modifier Titre : Mme' }))
    expect(screen.getByRole('combobox', { name: 'Titre' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Modifier Commentaires : RAS' }))
    expect(screen.getByRole('textbox', { name: 'Commentaires' })).toBeInTheDocument()
  })

  it('rend le focus au bouton après Entrée ou Échap (navigation clavier)', async () => {
    const user = userEvent.setup()
    render(<EditableRow label="Prénom" entity="candidate" id="c1" applicationId="app-1" field="first_name" initialValue="Jean" />)

    await user.click(screen.getByRole('button', { name: 'Modifier Prénom : Jean' }))
    await user.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Modifier Prénom : Jean' })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Modifier Prénom : Jean' }))
    const input = screen.getByRole('textbox', { name: 'Prénom' })
    await user.clear(input)
    await user.type(input, 'Anaëlle{Enter}')
    expect(await screen.findByRole('button', { name: 'Modifier Prénom : Anaëlle' })).toHaveFocus()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('ne reprend pas le focus quand on quitte le champ en cliquant ailleurs', async () => {
    const user = userEvent.setup()
    render(
      <>
        <EditableRow label="Prénom" entity="candidate" id="c1" applicationId="app-1" field="first_name" initialValue="Jean" />
        <button type="button">Ailleurs</button>
      </>
    )
    await user.click(screen.getByRole('button', { name: 'Modifier Prénom : Jean' }))
    await user.click(screen.getByRole('button', { name: 'Ailleurs' }))
    expect(screen.getByRole('button', { name: 'Ailleurs' })).toHaveFocus()
  })

  it('choix dans la liste : enregistre et rend le focus au bouton', async () => {
    const user = userEvent.setup()
    render(
      <EditableRow
        label="Titre" entity="candidate" id="c1" applicationId="app-1" field="title" initialValue="M." type="select"
        options={[{ value: 'M.', label: 'M.' }, { value: 'Mme', label: 'Mme' }]}
      />
    )
    await user.click(screen.getByRole('button', { name: 'Modifier Titre : M.' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Titre' }), 'Mme')
    expect(await screen.findByRole('button', { name: 'Modifier Titre : Mme' })).toHaveFocus()
  })

  it("annonce l'erreur d'enregistrement et la rattache au bouton", async () => {
    mockUpdateCandidate.mockResolvedValueOnce({ ok: false, error: 'Montant invalide (ex. 1 200,50)' })
    const user = userEvent.setup()
    render(<EditableRow label="Prénom" entity="candidate" id="c1" applicationId="app-1" field="first_name" initialValue="Jean" />)
    await user.click(screen.getByRole('button', { name: 'Modifier Prénom : Jean' }))
    await user.type(screen.getByRole('textbox', { name: 'Prénom' }), 'x{Enter}')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Montant invalide (ex. 1 200,50)')
    expect(screen.getByRole('button', { name: 'Modifier Prénom : Jean' })).toHaveAccessibleDescription('Montant invalide (ex. 1 200,50)')
  })

  it('zone tactile de 44px sur mobile pour le bouton de la ligne', () => {
    render(<EditableRow label="Prénom" entity="candidate" id="c1" applicationId="app-1" field="first_name" initialValue="Jean" />)
    expect(screen.getByRole('button', { name: 'Modifier Prénom : Jean' })).toHaveClass('min-h-11', 'md:min-h-0')
  })
})
