# Rapport QA — Accessibilité de tout le site (pages publiques et `/admin/*`)

**Date** : 2026-12-11
**Version testée** : branche `claude/a11y-audit-45b042`, commit `f431cb7` (= `main`)
**Statut** : ❌ Rejeté sur `f431cb7` — voir « Contre-vérification des corrections » en fin de rapport pour l'état après corrections (non commitées)
**Problèmes** : 0 critique — 9 majeurs — 8 mineurs

L'accessibilité n'avait jamais été auditée globalement. Les défauts les plus gênants sont deux tableaux admin inutilisables au clavier, des champs sans libellé associé (formulaire candidat, nouveau bail, disponibilités…) et un gris de texte secondaire illisible (contraste 2,6:1) utilisé 193 fois.

## Méthode et limites

- **Analyse statique** de `app/` et `components/` : `<label>` sans `htmlFor`, boutons-icônes, `onClick` sur des éléments non interactifs, titres, `role="alert"` / `aria-live`, attributs `alt`.
- **Mesures dans le navigateur intégré** (serveur `next-dev` de `.claude/launch.json`, base de production branchée) avec un script injecté qui relève : contrôles sans nom accessible, contrôles de moins de 44 px de haut, boutons sans nom, `alt` des images, ordre des titres, ratio de contraste de chaque texte visible (formule WCAG 2.1), défilement horizontal, `lang` de `<html>`.
  - Public, à 375 px **et** 1024 px : `/`, `/apartments/1` (loué, sans photo), `/apartments/24` (disponible, 4 photos), `/visiter`, `/candidater`.
  - Admin, à 375 px (session déjà ouverte dans le navigateur intégré, aucun mot de passe saisi) : `/admin`, `/admin/mise-en-location`, `/admin/apartments`, `/admin/apartments/1`, `/admin/apartments/24`, `/admin/apartments/24/nouveau-bail`, `/admin/inventory`, `/admin/payments`, `/admin/actions`, `/admin/disponibilites`. `/admin/mois` redirige vers `/admin`.
- **Clavier** : menu hamburger ouvert au clic puis touche Échap ; parcours des lignes de tableau cliquables (`tabIndex` relevé).
- **Non testé dans le navigateur** :
  - `/visiter` n'affiche pas le formulaire aujourd'hui (« Nous ne proposons pas de visites actuellement ») : `VisitorForm` audité en statique et par les tests.
  - Fiche candidat admin (`/admin/mise-en-location/candidats/[id]`) : aucune candidature rattachée à un appartement en location au moment du test, donc pas de lien vers une fiche. Audit statique seulement.
  - Aucune soumission de formulaire (base de production) ; aucune action admin déclenchée.
  - Pas de lecteur d'écran réel : les noms accessibles sont déduits du DOM (`labels`, `aria-*`).

## Matrice des tests

| Catégorie | Statut | Détail |
|-----------|--------|--------|
| Libellés de champs | ❌ | Formulaire candidat : 12 champs, `input.labels.length === 0` pour tous. 18 champs sans nom sur `/nouveau-bail`, 23 sur `/disponibilites`, 2 sur la fiche appartement (Docusign), sélecteurs sans libellé sur 4 pages |
| Zones tactiles 44 px | ❌ | Champs du formulaire candidat 38 px ; admin 29-38 px ; filtres 26-34 px ; FR/EN 28 px ; boutons « × » 12×18 px |
| Clavier / focus | ❌ | Lignes dépliables de « Mise en location » et lignes de « Appartements » (`tabIndex -1`) ; tri des colonnes « Appartements » sur des `<th onClick>` ; Échap ne ferme pas le menu mobile |
| Contrastes | ❌ | `text-gray-400` 2,60:1 (193 occurrences) ; `text-red-500` ≈ 3,8:1 (47) ; `text-green-600` 3,22:1 (19) ; `text-amber-600` ≈ 3,2:1 (10) |
| ARIA / noms des boutons | ⚠️ | Hamburgers sans `aria-expanded` ; 9 boutons sans nom sur `/disponibilites` ; accordéons admin sans `aria-expanded` ; filtres sans `aria-pressed` |
| Messages d'erreur annoncés | ⚠️ | 8 `role="alert"` dans tout le site, aucun sur les formulaires publics |
| Titres | ⚠️ | `/admin` : 3 titres avant le `<h1>` ; accordéon public : `<h2>` dans un `<button>` |
| Textes alternatifs | ⚠️ | `alt` = nom de fichier (`24-1-lit.jpg`) partout |
| Langue de la page | ⚠️ | `<html lang="fr">` fixe, même quand l'utilisateur passe en anglais |
| Responsivité | ✅ | Aucun défilement horizontal sur les 15 pages mesurées à 375 px |

## Problèmes détectés

### 🔴 Critiques

Aucun.

### 🟠 Majeurs

- **M1 — Libellés du formulaire candidat non reliés.** **Fichier** : `components/CandidateForm.tsx` **Ligne** : 89-109 (composant `Field`)
  **Problème** : le `<label>` n'a pas de `htmlFor` et le contrôle pas d'`id` ; mesuré : `labels.length === 0` sur les 12 champs. Un lecteur d'écran annonce « zone d'édition » sans nom ; cliquer sur le libellé ne place pas le curseur. La question « Avez-vous un garant ? » est aussi un `<label>` qui n'étiquette rien (groupe radio sans `<fieldset>`/`<legend>`).
  **Correction** : dans `Field`, générer un id avec `useId`, le poser sur le `<label htmlFor>` et sur l'enfant (`cloneElement`), avec `aria-invalid` + `aria-describedby` vers l'erreur. Créer un `ChoiceGroup` (`<fieldset>` + `<legend>`) pour la question du garant.

- **M2 — Champs de saisie sous 44 px.** **Fichiers** : `components/CandidateForm.tsx:111-112` (`inputCls`, 38 px), `components/VisitorForm.tsx:66-82` (42 px), et tous les champs admin (29-38 px, ex. `/admin/disponibilites`, `/nouveau-bail`).
  **Problème** : standard mobile d'`AGENTS.md` (zones tactiles ≥ 44 px) non respecté.
  **Correction** : `min-h-11` sur les classes des champs publics ; règle de base dans `app/globals.css` qui impose 44 px aux champs (hors cases à cocher, radios, curseurs, fichiers) sous 768 px pour couvrir l'admin.

- **M3 — Candidatures inaccessibles au clavier.** **Fichier** : `app/admin/mise-en-location/LettingTable.tsx` **Ligne** : 68-70
  **Problème** : la ligne d'appartement se déplie par `onClick` sur un `<tr>` (`tabIndex -1`, aucun rôle) : impossible d'atteindre les candidatures et le lien « Détail → » sans souris.
  **Correction** : mettre dans la première cellule un `<button aria-expanded aria-controls>` qui porte le dépliage ; garder le clic sur la ligne pour la souris.

- **M4 — Fiches appartement inaccessibles au clavier depuis la liste.** **Fichier** : `components/admin/ApartmentsClient.tsx` **Lignes** : 186-201, 212-215
  **Problème** : navigation par `router.push` sur `<tr onClick>` et tri par `<th onClick>` : ni focusables ni annoncés.
  **Correction** : lien `<Link>` sur le numéro d'appartement ; bouton dans chaque `<th>` avec `aria-sort` sur le `<th>` actif.

- **M5 — Contraste des textes secondaires.** **Fichiers** : 38 fichiers (`text-gray-400` ×193, `text-red-500` ×47, `text-red-400` ×8, `text-green-600` ×19, `text-amber-600` ×10, `text-amber-500` ×1)
  **Problème** : ratios mesurés 2,60:1 (gris), 3,22:1 (vert « Disponible maintenant »), 3,91:1 (rouge « Loué »), sous le minimum de 4,5:1 pour du texte courant : titres de section du formulaire candidat, pied de page, compteurs, libellés de tableau admin, messages d'erreur.
  **Correction** : assombrir ces teintes dans `@theme` (`app/globals.css`) plutôt que dans 38 fichiers, pour ne pas entrer en conflit avec les modifications en cours et couvrir le code futur.

- **M6 — Champs admin sans libellé associé.** **Fichiers** : `app/admin/apartments/[number]/nouveau-bail/NouveauBailForm.tsx:29` (18 champs), `app/admin/disponibilites/AvailabilityManager.tsx:228-241` + plages horaires et exceptions (23 champs), `components/admin/DocusignUrls.tsx:66,82`, `ApartmentInstallationPanel.tsx:155,165`, `ApartmentKeysPanel.tsx:117,127`, `InventoryManager.tsx` (12 libellés + champs en ligne), `SurfacesEdl.tsx` (5 + champs en ligne), `QuittancesGenerator.tsx:72,94`, `ArchivesSection.tsx:31`, `ExportLeasesButton.tsx:12`.
  **Problème** : `<label>` sans `htmlFor`, ou champ sans libellé du tout (heures début/fin, sélecteurs de tableau).
  **Correction** : `useId` + `htmlFor`/`id`, ou `aria-label` explicite pour les champs en ligne de tableau (avec le nom de l'élément).

- **M7 — Boutons-icônes sans nom et interrupteurs muets.** **Fichiers** : `AvailabilityManager.tsx:33-40` (interrupteurs), `:87-92` et `:164-169` (« × »), `ApartmentKeysPanel.tsx:178-184`, `InventoryManager.tsx:118-123`, `SurfacesEdl.tsx:82-85` (« ✕ » avec `title` seul), `VisitorForm.tsx:216-234` (‹ ›).
  **Problème** : annoncés « bouton » ou « multiplication » ; les interrupteurs n'exposent ni nom ni état ; cibles de 12×18 px.
  **Correction** : `aria-label` précis (« Supprimer la plage 09:00–12:00 du lundi »…), `role="switch"` + `aria-checked` sur les interrupteurs, cible 44 px.

- **M8 — Erreurs non annoncées.** **Fichiers** : `CandidateForm.tsx:106,196,675`, `VisitorForm.tsx:80,692`, `app/admin/login/page.tsx:46`, `EditableRow.tsx:171`, `AddDocumentForm.tsx:101`, `CandidateActions.tsx:142`, etc.
  **Problème** : messages d'erreur insérés sans `role="alert"` ni `aria-live` : un utilisateur de lecteur d'écran ne sait pas que l'envoi a échoué.
  **Correction** : `role="alert"` sur les erreurs, `role="status"` sur les confirmations, `aria-live="polite"` sur le récapitulatif « Pour activer le bouton d'envoi ».

- **M9 — Formulaire de visite : libellés et groupes.** **Fichier** : `components/VisitorForm.tsx` **Lignes** : 56-62, 94-126, 216-300
  **Problème** : même défaut que M1 (`Label` sans `htmlFor`) ; groupes radio « Situation » / « Garant » sans `<fieldset>` et radios `sr-only` sans focus visible ; jours du calendrier annoncés « 12 » sans mois ni état sélectionné ; curseur de revenus sans nom.
  **Correction** : `htmlFor`/`id`, `<fieldset>`/`<legend>`, `has-[:focus-visible]:outline` sur les pastilles, `aria-label` de date complète + `aria-pressed` sur jours et créneaux, `aria-valuetext` sur le curseur.

### 🟡 Mineurs

- **m1 — Menus hamburger.** `components/Navbar.tsx:37-45`, `components/admin/AdminNavbar.tsx:56-64` : pas d'`aria-expanded`/`aria-controls`, Échap ne ferme pas le menu, page active non signalée (`aria-current`).
- **m2 — Sélecteur FR/EN.** `components/LanguageSwitch.tsx` : 28 px de haut, langue active non exposée (`aria-pressed`), `lang` absent sur « EN ».
- **m3 — `lang` de la page figé.** `app/layout.tsx:25` : `<html lang="fr">` même en anglais ; le contexte `LanguageContext` ne le met pas à jour.
- **m4 — Textes alternatifs.** `components/ApartmentCard.tsx:53`, `ApartmentDetail.tsx:75,100` : `alt` = nom de fichier. La vignette de carte est dans un lien déjà nommé (« Appartement 24 … ») : `alt=""` suffit. Visionneuse : « Studio — photo 1 sur 4 ». Miniatures : boutons sans `aria-label` ni `aria-pressed`.
- **m5 — Titres.** `app/admin/page.tsx:203-243` : `h2`/`h3` avant le seul `h1` (« Tableau de bord annuel », au milieu de la page). `ApartmentDetail.tsx:122-128` : `<h2>` à l'intérieur d'un `<button>` (contenu interdit).
- **m6 — Filtres.** `HomeClient.tsx:109-140`, `ApartmentsClient.tsx:50-63`, `DashboardAnnualClient.tsx:12-28`, `MoisLoyersClient.tsx:15-30` : boutons-filtres sans `aria-pressed`, 26-34 px de haut ; curseurs surface/prix sans nom ; compteur « 20 / 20 » non annoncé.
- **m7 — Accordéons admin.** `ApartmentInstallationPanel.tsx:126`, `ApartmentKeysPanel.tsx:84`, `SurfacesEdl.tsx:177` : pas d'`aria-expanded` ; flèches ▼/▶ lues à voix haute.
- **m8 — Interrupteur admin sans focus visible.** `AvailabilityManager.tsx:34` : `focus:outline-none` sans remplacement.

Hors accessibilité, relevé en passant (non corrigé) :
- `components/ApartmentCard.tsx:46` : `.catch(() => setPhotos([]))` sans `console.error` — contraire à la règle « jamais d'erreur silencieuse ».
- `components/VisitorForm.tsx` : entités `&apos;` dans le JSX (13 occurrences), contraire à `AGENTS.md`. Rendu correct, mais convention non respectée.

## Ce qui fonctionne bien

- Pas de défilement horizontal à 375 px sur les 15 pages mesurées.
- Hamburgers 44×44 px avec `aria-label="Menu"` ; liens du menu mobile ≥ 44 px.
- Design system des boutons (`lib/buttonStyles.ts`) : `min-h-11` et focus visible déjà en place.
- Formulaire de connexion admin : libellés reliés (`htmlFor`).
- Cases à cocher admin (`EdlSentCheckbox`, `InsuranceCheckbox`…) : libellés reliés.
- `BankTransactionsTable` : recherche et filtres nommés, pagination dans un `<nav aria-label>`, erreurs en `role="alert"`.
- Fiche appartement publique : accordéon avec `aria-expanded`.

## Plan d'action

1. MODE DEV : dans `components/CandidateForm.tsx`, relier chaque `<label>` de `Field` à son contrôle (`useId` + `cloneElement`), annoncer les erreurs (`role="alert"`, `aria-describedby`, `aria-invalid`), passer la question du garant en `<fieldset>`/`<legend>` et porter les champs à 44 px (`min-h-11`).
2. MODE DEV : rendre accessibles au clavier le dépliage de `LettingTable` (bouton `aria-expanded`) et la liste `ApartmentsClient` (lien sur le numéro, tri par boutons + `aria-sort`).
3. MODE DEV : corriger les contrastes en assombrissant `gray-400`, `red-400/500`, `green-600`, `amber-500/600` dans `@theme`, et imposer 44 px aux champs sous 768 px dans `app/globals.css`.
4. MODE DEV : `VisitorForm` — libellés reliés, `<fieldset>`, calendrier nommé, curseur nommé, erreurs annoncées.
5. MODE DEV : formulaires admin (M6, M7) — `htmlFor`/`id` ou `aria-label`, interrupteurs `role="switch"`, boutons de suppression nommés.
6. MODE DEV : mineurs m1 à m8.
7. Fiche candidat admin (`candidats/[id]/EditableRow.tsx`, `AddDocumentForm.tsx`, `CandidateActions.tsx`) : en cours de modification dans une autre session — à reprendre après fusion : bouton d'édition nommé « Modifier {label} », éditeur avec `aria-label={label}`, erreurs en `role="alert"`, radios « Candidat / Garant » en `<fieldset>`.

## Contre-vérification des corrections (2026-12-11, copie de travail non commitée)

Mesures refaites dans le navigateur intégré (serveur de dev de la copie de travail, cache Turbopack vidé), à 375 px puis à 1024 px, avec le même script que l'audit initial.

| Page | Champs sans libellé | Contrôles < 44 px (mobile) | Contraste < 4,5:1 | Défilement horizontal 375 px |
|---|---|---|---|---|
| `/` | 0 | curseurs surface/prix (4 px, dans un `<label>` de 44 px) | 0 (hors séparateur décoratif `\|`) | non |
| `/apartments/24` | 0 | 0 | 0 | non |
| `/candidater` | 0 | 0 | 0 | non |
| `/visiter` | 0 (formulaire fermé en production ; couvert par les tests) | 0 | 0 | non |
| `/admin` | 0 | liens de noms de locataires dans les tableaux (20 px, liens en ligne) | 0 | non |
| `/admin/apartments` | 0 | 0 | 0 (hors `↕`, `—` décoratifs) | non |
| `/admin/apartments/24` | 0 | 0 | 0 | non |
| `/admin/mise-en-location` | 0 | 0 | 0 (hors `\|` décoratif) | non |
| `/admin/disponibilites` | 0 | 0 | 0 | non |
| `/admin/inventory` | 0 | 0 | 0 | non |
| `/admin/payments` | 0 | 0 | 0 (hors `…` décoratif) | non |
| `/admin/actions` | 0 | 0 | 0 | non |

Contrastes des teintes redéfinies, mesurés sur fond blanc : `gray-400` 4,84:1, `red-400`/`red-500` 4,77:1, `green-600` 4,95:1, `amber-500`/`amber-600` 5,03:1. `lang` de `<html>` suit le sélecteur FR/EN.

Points découverts pendant la contre-vérification et corrigés :
- Régression introduite par la correction M3 : les `<span class="sr-only">` des en-têtes de `LettingTable` sortaient du conteneur défilant et élargissaient la page à 584 px sur mobile. Corrigé (`relative` sur les conteneurs `overflow-x-auto`).
- Textes informatifs en `gray-300` (1,5:1) : pied de page, « Non renseigné », « Aucune clé », « Vacant », « Aucun item », « Aucune surface », compteurs à 0 de `LettingTable`, « Total attendu », « (CC/HC) ». Passés en `gray-400`. Restent en `gray-300` les éléments décoratifs (séparateurs, tirets, jours désactivés du calendrier, icône 📄).
- Badges d'erreur `text-red-600` sur `bg-red-50` (4,36:1) passés en `text-red-700`.
- Bouton « × » de suppression des disponibilités (icône 1,5:1) passé en `gray-400`.
- « Voir les appartements → » et « Exporter CSV » : 44 px sur mobile.
- `/admin/actions` : boutons de tri à 16 px, flèches lues à voix haute, pas d'`aria-sort`. Corrigés comme `ApartmentsClient`.

Restent ouverts :
- Fiche candidat admin (`candidats/[id]/EditableRow.tsx`, `AddDocumentForm.tsx`, `CandidateActions.tsx`) : non modifiée, en cours de refonte dans une autre session (plan d'action, point 7). `CandidateActions.tsx:142` garde aussi `text-red-600` sur `bg-red-50`.
- Liens de noms dans les tableaux du tableau de bord (20 px de haut) : liens en ligne dans du texte tabulaire, tolérés par WCAG 2.5.8 ; non agrandis.
- Hors accessibilité : `.catch(() => setPhotos([]))` dans `ApartmentCard.tsx` et les `catch` de `ApartmentDetail.tsx` (`Gallery`) sans journalisation ; bascules d'`AvailabilityManager` qui reviennent en arrière sans message en cas d'échec ; entités `&apos;` dans `VisitorForm.tsx`.

**Statut après corrections : ✅ conforme sur le périmètre corrigé, sous réserve de la fiche candidat admin.**
