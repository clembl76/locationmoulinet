# Rapport QA — Attributs locataires (import de l'historique + collecte à la source)
**Date** : 2026-12-11
**Statut** : ⚠️ Approuvé avec réserves
**Problèmes** : 0 critique(s) — 1 majeur(s) — 5 mineur(s)

## Matrice des tests
| Catégorie | Statut | Détail |
|-----------|--------|--------|
| Fonctionnel | ⚠️ | E2E /candidater OK avec et sans garant, données correctes en base. Fiche admin OK. Bug d'affichage « NaN €/mois » après une saisie de montant à la française dans la fiche admin (🟠) |
| Accessibilité | ⚠️ | Titres h1 > h2 corrects, aucun défilement horizontal à 320 / 768 / 1280 px. Libellés non reliés aux champs et champs de 38 px de haut : défauts hérités du composant `Field` existant (🟡) |
| Performance | ✅ | Aucune requête supplémentaire côté client. Les datalists (161 options) sont rendues une seule fois |
| Sécurité | ✅ | Actions admin protégées par `denyUnlessAdmin`, requêtes via le gabarit `sql` + `sqlUuid`, liste blanche des colonnes éditables, validation serveur des champs publics (seuls les champs analysés sont insérés) |
| Qualité du code | ✅ | Pas de `console.log` ni de TODO. Logique pure isolée et testée (`lib/tenantAttributes.ts` 100 % des lignes, `scripts/lib/tenantAttributes.mjs` 100 % des lignes). Aucune erreur silencieuse ajoutée ; une erreur silencieuse existante corrigée (création du garant dans `signLeaseAction`) |
| Checks projet | ✅ | Colonnes lues présentes en base et visibles par PostgREST (vérifié via l'API). `force-dynamic` présent. Aucun composant défini dans un autre. Pas de `toISOString().slice(0,10)` ajouté |

## Tests exécutés

### Résultats des tests
- 1 554 tests passés / 0 échoué — 100 fichiers — 123 s

### Couverture
| Fichier | % Stmts | % Branch | % Funcs | % Lines | Ce qui n'est pas couvert (et pourquoi) |
|---------|---------|----------|---------|---------|----------------------------------------|
| lib/tenantAttributes.ts | 100 | 98,97 | 100 | 100 | Branche l. 215 : montant sans valeur dans une branche de formatage, sans effet observable |
| scripts/lib/tenantAttributes.mjs | 100 | 93,89 | 100 | 100 | Branches `?? ''` des champs absents du CSV (l. 152-161, 175-197) : impossibles une fois `missingColumns` passé |
| app/admin/mise-en-location/candidats/[id]/actions.ts | 90,43 | 79,47 | 100 | 91,58 | Branches d'erreur Supabase de `addCandidateDocumentAction` et de quelques mises à jour best-effort : déjà non couvertes avant la feature |
| app/admin/mise-en-location/candidats/[id]/EditableRow.tsx | 92,75 | 78,84 | 95,83 | 98,36 | l. 124 (Échap sur un textarea) : existant |
| app/candidater/actions.ts | 80,18 | 67,52 | 63,63 | 83 | Upload Drive réel et référencement des documents (l. 178-213) : dépendent de l'API Google, vérifiés en E2E |
| components/CandidateForm.tsx | 54,77 | 67,05 | 68,57 | 61,72 | Envoi complet (FormData + `startTransition` + compression d'images par Canvas) : Canvas non disponible dans jsdom, vérifié en E2E |
| app/admin/mise-en-location/candidats/[id]/page.tsx | — | — | — | — | Server Component asynchrone sans test de rendu (existant) : vérifié dans le navigateur |

`tsc --noEmit` : aucune erreur dans le code source. Les 15 erreurs restantes, dans des fichiers de test, existaient avant la feature.

### E2E (navigateur intégré, serveur local branché sur la base de production — avec l'accord de Clémentine)
1. **Champ obligatoire vide** (bourse non renseignée) : l'envoi est bloqué par la validation native, le focus va sur « Êtes-vous boursier(e) ? » avec le message « Sélectionnez un élément dans la liste. ». Rien n'est créé.
2. **Nationalité hors liste** (« francaise ») : refusée avec « Choisissez une nationalité dans la liste. ». « Française » est acceptée.
3. **Sans garant** : Mme Sansgarant QATEST-SANSGARANT, apt 24, marocaine, née au Maroc, école d'ingénieur / INSA Rouen / Génie civil 3e année, job étudiant, 1 250,50 €, bourse oui 5 506 €/an échelon 5, 2 PDF. Message « Candidature envoyée ! », aucune erreur en console. En base : tous les champs conformes (`monthly_income_eur` = 1250.5, `scholarship_amount_year_eur` = 5506, `scholarship_level` = '5'), 2 documents avec un lien Drive.
4. **Avec garant** : M. Avecgarant QATEST-AVECGARANT, française, université / Université de Rouen / Licence 1 de droit, aucune activité, 0 €, bourse « non ». Garant QATEST-GARANT, père, 3 209,33 €, 3 PDF. Succès, aucune erreur en console. En base : `scholarship_status` = 'non' (migration complémentaire effective), `candidate_guarantors.relationship` = 'père', `monthly_income_eur` = 3209.33.
5. **Fiche admin** : la section « Situation » et le lien / revenu du garant s'affichent correctement. Le contrôle de cohérence affiche « Revenus insuffisants… 1 250,5 €/mois (candidat) pour 1 950 € requis » pour le dossier sans garant, et « Aucune incohérence détectée » pour le dossier avec garant.
6. **Id inexistant** (`/admin/mise-en-location/candidats/00000000-0000-4000-8000-000000000000`) : 404, pas de plantage.
7. **Non exécuté en E2E** : « Choisir » et « Bail signé ». En production, ces actions génèrent un bail, un brouillon Gmail, un webhook Make et des contacts Google. Elles sont couvertes par les tests unitaires (copie champ à champ, cohérence, erreur de création du garant).
8. **Nettoyage** : les 2 candidatures, le garant et les 5 documents ont été supprimés de Supabase ; les 2 dossiers Drive `24-QATEST-*` ont été mis à la corbeille. Les 2 e-mails de notification envoyés au moment des soumissions ne peuvent pas être rappelés.

### Import de l'historique (lecture seule)
- Critères du §8 vérifiés le 11/12 (voir le handoff DEV). PostgREST expose bien les nouvelles colonnes de `candidates`, `candidate_guarantors` et `lease_tenants`.
- Un seul locataire a plusieurs lignes `guarantors` : BEN BRIK Hayat (4 lignes identiques, même garante). L'import les a toutes enrichies de la même valeur, ce qui est cohérent. Le doublon existait avant l'import et relève de la déduplication, hors périmètre.

## Problèmes détectés

### 🔴 Critiques
- Aucun.

### 🟠 Majeurs
- **Fichier** : `app/admin/mise-en-location/candidats/[id]/EditableRow.tsx` **Ligne** : 100 (et `FORMATTERS`, l. 47-52)
  **Problème** : après la saisie d'un montant au format français (« 1 300,75 ») dans la fiche candidat, la ligne affiche « NaN €/mois » (ou « NaN €/an »). L'état local garde la chaîne brute et `Number("1 300,75")` vaut `NaN`. La valeur enregistrée est correcte (1300.75) et l'affichage se corrige au rechargement de la page. Reproduit dans le navigateur et en test.
  **Correction** : voir le plan d'action, point 1.

### 🟡 Mineurs
- **Fichier** : `components/CandidateForm.tsx` **Ligne** : 558 et 836
  **Problème** : `canSubmit` et l'encadré « Pour activer le bouton d'envoi » ignorent les nouveaux champs obligatoires. Le bouton s'active alors que la situation est incomplète ; la validation native bloque quand même l'envoi.
- **Fichier** : `components/CandidateForm.tsx` **Ligne** : 391 (et `lib/tenantAttributes.ts`, `parseCandidateAttributes`)
  **Problème** : la nationalité et le pays doivent être tapés exactement comme dans la liste (« francaise », « FRANÇAISE » sont refusés). C'est contraignant pour un public peu à l'aise en informatique, surtout sur mobile où la datalist n'apparaît pas toujours.
- **Fichier** : `components/CandidateForm.tsx` **Ligne** : 366
  **Problème** : `AMOUNT_PATTERN` refuse « 1200€ » côté navigateur alors que `parseAmountInput` l'accepte côté serveur. La règle client est plus stricte que la règle serveur.
- **Fichier** : `lib/tenantAttributes.ts` **Ligne** : 233-247
  **Problème** : la bourse n'entre pas dans le calcul des revenus. Un boursier à 5 506 €/an sans garant est toujours signalé « Revenus insuffisants ». Par ailleurs, un dossier antérieur à la feature (champs vides) cumule « Revenu mensuel du candidat non renseigné » et « Revenus insuffisants : 0 €/mois », ce qui fait doublon. À arbitrer par Clémentine (règle métier : « revenus mensuels nets »).
- **Fichier** : `components/CandidateForm.tsx` (composant `Field`, existant)
  **Problème** : les `<label>` ne sont pas reliés aux champs (`htmlFor` / `id` absents, `input.labels.length === 0`), et les champs font 38 px de haut au lieu des 44 px minimum du standard mobile. Défaut existant, désormais étendu aux nouveaux champs.

## Ce qui fonctionne bien
- Les champs obligatoires sont validés côté navigateur ET côté serveur, avec des messages en français ; la requête n'insère que les champs analysés (pas d'injection de colonnes).
- « non » (réponse du candidat) et « non trouvee » (historique) restent distincts de bout en bout : contrainte en base, formulaire, fiche admin, contrôle de cohérence.
- À la signature, les attributs sont relus en base et non transmis par le client.
- Le contrôle de cohérence signale sans jamais bloquer, et les avertissements sont remontés à l'interface.
- Le dépôt des pièces est inchangé, conformément à la décision du 11/12.
- Les montants à la française sont correctement enregistrés (1 250,50 → 1250.5 ; 3209,33 → 3209.33).
- Responsive correct (1 colonne < 640 px, 2 colonnes au-delà), aucun débordement horizontal.

## Plan d'action
1. `MODE DEV : EditableRow — après l'enregistrement d'un champ de montant (format "income" ou "yearlyAmount"), l'affichage montre « NaN €/mois » si la saisie est au format français ("1 300,75"). Dans app/admin/mise-en-location/candidats/[id]/EditableRow.tsx, faire en sorte que fmtIncomeDisplay et le formateur yearlyAmount acceptent une saisie française (espaces, espaces insécables, virgule décimale) avant Number(), ou normaliser la valeur locale après un commit réussi. Ajouter un test dans EditableRow.test.tsx : saisir "1 300,75" + Entrée → affiche "1 300,75 €/mois", jamais "NaN".`
2. `MODE DEV : CandidateForm — intégrer les nouveaux champs de situation à canSubmit et à l'encadré « Pour activer le bouton d'envoi » (nationalité, pays de naissance, type d'études, établissement, programme, activité, revenu, bourse et montant si oui ; lien et revenu du garant si garant), en suivant le modèle des pièces manquantes. Mettre à jour CandidateForm.test.tsx.`
3. `MODE DEV : Nationalité / pays de naissance — accepter une saisie sans tenir compte de la casse ni des accents ("francaise" → "Française") côté client (ListInput) et côté serveur (parseCandidateAttributes), en ramenant la valeur à l'entrée canonique de la liste avant l'enregistrement. Aligner AMOUNT_PATTERN sur parseAmountInput (tolérer le symbole €). Tests associés.`
4. `MODE DEV (après arbitrage de Clémentine) : checkCandidateConsistency — décider si la bourse (montant annuel / 12) compte dans les revenus pour la règle des 3× le loyer CC, et ne pas émettre « Revenus insuffisants » quand le revenu du candidat est absent (le message « non renseigné » suffit).`
5. `MODE DEV : Field (CandidateForm) — relier chaque <label> à son champ (htmlFor + id via useId) et porter la hauteur des champs à 44 px minimum (py-2.5 / min-h-11) pour respecter le standard mobile. Correction transverse au formulaire.`
