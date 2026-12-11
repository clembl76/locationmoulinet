# Changelog

## [Non publié]

### 2026-12-11 — Schéma `martine` : comptes de Martine séparés de banking
- **⚠️ Migration à exécuter manuellement** dans l'éditeur SQL Supabase : `supabase/migrations/20261211_martine_schema.sql` (spec « Schéma Supabase séparé pour les comptes de Martine » du 11/12). Elle est purement additive et idempotente. Elle ne modifie rien dans `banking`, `public.rents`, `public.rent_payments` ni dans les vues existantes, et aucune vue existante ne lit `martine`
- Tables : `martine.accounts` et `martine.transactions` (répliques exactes de `banking`, unicité `account_id` + `source_hash`), `martine.rent_payments` (pont vers `public.rents`, un lien par transaction), `martine.rent_match_log` (journal du pointage, mêmes statuts que `banking`), `martine.rent_payer_mappings` (motifs BEGORRE / GUENARD → bail du 1000, à confirmer au 1er import), `martine.contrepartie_patterns` (mots-clés des flux croisés, modifiables sans migration). Aucun compte n'est créé : son slug sera fixé au premier import
- Vue `martine.v_contreparties` : appariement à ±5 jours des flux Clémentine (`banking`) ↔ Martine, en quatre types : `paire_directe`, `avance_remboursee` (débit de Clémentine pour l'appartement, compensé par un virement de Martine lui-même apparié — cas Louis Mathieu 01/07/2025), `orphelin_clementine` (cas Jeffray 09/12/2024), `orphelin_martine`. Seule la période couverte par l'import de Martine est examinée
- Protection (décision du 11/12 : « RLS + aucun accès API ») : RLS activée sans policy, aucun droit pour anon, authenticated ni service_role, vue en `security_invoker`. L'admin ne peut pas lire `martine` ; seuls les scripts en connexion directe (propriétaire) y écrivent. Ne pas ajouter `martine` aux schémas exposés de l'API
- Testé sur un Postgres local jetable (PGlite) : double exécution sans erreur, doublon de `source_hash` refusé, cas Louis apparié et Jeffray orphelin, accès service_role refusé. Les scripts d'import et de pointage (`linxo_to_sql.py --schema martine`, `guard_representations.py`, `fill-amount-eur.sql`, `match_rents_martine.py`) sont gérés par Muse, hors de ce dépôt

### 2026-12-11 — Accessibilité de la fiche candidat admin
- Suite de l'audit `reports/REPORT_2026-12-11_accessibilite.md` (plan d'action, point 7), dont la fiche candidat était restée hors périmètre
- **Lignes éditables (`EditableRow`)** : bouton annoncé « Modifier {libellé} : {valeur} » (« non renseigné » si vide), champ en édition nommé par le libellé de la ligne (texte, liste, zone de texte), erreur d'enregistrement annoncée (`role="alert"`) et rattachée au bouton, focus rendu au bouton après Entrée, Échap ou un choix dans la liste. Correction au passage : sans `preventDefault`, Entrée « cliquait » le bouton qui reprenait le focus et rouvrait l'édition. Zone tactile de 44 px sur mobile, libellé au-dessus de la valeur sous 640 px
- **Ajout de document** : choix Candidat / Garant en `<fieldset>`/`<legend>` (« Document du »), champ fichier libellé, erreur annoncée et rattachée au champ, focus sur le premier choix à l'ouverture et retour sur « + Ajouter un document » à la fermeture
- **Actions** : Rejeter / Choisir expliquent pourquoi ils sont désactivés (« Cochez « Revenus vérifiés »… »), libellés explicites pendant l'envoi (« Choisir… » au lieu de « … »), avertissements en `role="status"`, erreur de signature en `role="alert"`, pictogrammes masqués aux lecteurs d'écran, contraste du texte rouge sur fond rouge pâle corrigé
- **Page** : sections nommées par leur titre, statut annoncé « Statut : … », sous-titres Candidat / Garant des documents en `h3`, liens vers Drive signalant l'ouverture dans un nouvel onglet, valeurs vides annoncées « non renseigné » en lecture seule, en-tête et lignes empilés sur mobile
- Tests : `EditableRow.test.tsx`, `AddDocumentForm.test.tsx`, `CandidateActions.test.tsx`

### 2026-12-11 — Formulaire candidat : réserves mineures du rapport QA (décisions de Clémentine)
- Tous les champs sont obligatoires, y compris l'échelon de bourse quand la bourse est « oui » (formulaire et serveur). Le bouton d'envoi ne s'active que lorsque tous les champs sont remplis et bien formatés ; l'encadré « Pour activer le bouton d'envoi » liste les champs à compléter ou corriger (suffixe « (garant) » pour ceux du garant). Les pièces justificatives restent inchangées
- Nationalité et pays de naissance : listes déroulantes (Française / France en tête), plus de saisie libre
- Montants : le symbole € est refusé (navigateur et serveur, `parseAmountInput`), avec une aide permanente sous chaque champ (« En chiffres, sans le symbole € ») et un message d'erreur explicite ; côté serveur, un montant mal formaté renvoie ce même message au lieu de « Merci d'indiquer… »
- Contrôle de cohérence : la bourse (montant annuel / 12) compte désormais dans les revenus pour la règle des 3× le loyer CC ; le message détaille les sources (candidat + bourse + garant). « non trouvee » ne compte pas
- Accessibilité de tout le site : confiée à une session à part (audit global)
- Tests : `src/lib/tenantAttributes.test.ts`, `src/components/CandidateForm.test.tsx`

### 2026-12-11 — Fiche candidat : montants saisis à la française (réserve QA)
- Correction (rapport `reports/REPORT_2026-12-11_attributs-locataires.md`, point 🟠) : après la saisie d'un montant comme « 1 300,75 » ou « 1200 € » dans la fiche candidat, la ligne affichait « NaN €/mois » (ou « NaN €/an ») jusqu'au rechargement de la page, alors que la valeur était bien enregistrée. `EditableRow` normalise désormais espaces, symbole € et virgule décimale avant le formatage ; un texte illisible s'affiche tel quel plutôt que « NaN »
- Tests : `EditableRow.test.tsx` (montants au format français, espace insécable, symbole €, montant annuel, texte illisible)

### 2026-12-11 — Attributs locataires : import de l'historique et collecte à la source
- **Migration `supabase/migrations/20261211_tenant_attributes.sql`** (déjà exécutée le 11/12 dans l'éditeur SQL Supabase). Elle est purement additive. Elle ajoute `nationality`, `birth_country` et `nationality_source` sur `tenants` et `candidates`, `relationship` et `monthly_income_eur` sur `guarantors` et `candidate_guarantors`, et la « photo à la signature » (études, activité, revenu, bourse, `attributes_notes`) sur `lease_tenants` et `candidates`. Il n'y a pas de booléen « a un garant » : c'est la présence d'une ligne dans `guarantors` qui fait foi
- **Migration `supabase/migrations/20261211_scholarship_status_non.sql`** (exécutée le 11/12 dans l'éditeur SQL Supabase) : elle autorise la réponse « non » pour la bourse sur `candidates` et `lease_tenants`. « non » (réponse du candidat) reste distinct de « non trouvee » (historique sans justificatif)
- **Import de l'historique** (`scripts/import_attributs_locataires.mjs`, portage Node du script Python fourni ; logique dans `scripts/lib/tenantAttributes.mjs`) : dry-run par défaut, `--apply` refusé tant que la migration n'est pas appliquée. Il a été appliqué le 11/12 après une sauvegarde complète (`backups/backup_2026-12-11T16-50-16.json`). Résultat : 129 baux appariés sur 130, 350 UPDATE (126 tenants, 95 guarantors, 129 lease_tenants), aucune ligne créée, aucun doublon fusionné. « non trouvée » / « non trouvé » sont importés en NULL, sauf la bourse (« non trouvee »)
- **Formulaire /candidater** : nouvelle section « Votre situation » avec la finalité de la collecte. Champs obligatoires : nationalité et pays de naissance (listes avec recherche, Française / France en tête), type d'études (liste), établissement, programme, activité rémunérée, revenu mensuel. Bourse oui/non, avec montant annuel obligatoire si oui et échelon facultatif. Avec un garant : lien (père, mère, parents, autre) et revenu mensuel du garant seul. Validation serveur dans `lib/tenantAttributes.ts` (`parseCandidateAttributes`). Le dépôt des pièces reste tel qu'il était (décision du 11/12 : pièces obligatoires inchangées)
- **Fiche candidat (admin)** : section « Situation » éditable ; lien et revenu du garant éditables (montants saisis à la française, contrôlés). Nouvel encart « Contrôle de cohérence » qui signale sans bloquer : bourse « oui » sans montant ou « non » avec montant, garant sans revenu ou sans pièce, nationalité absente ou non vérifiable faute de pièce, études incomplètes, revenus (candidat + garant) inférieurs à 3× le loyer CC
- **Validation du dossier et « Bail signé »** : le contrôle de cohérence s'exécute aussi à ces étapes, ses remarques s'affichent dans les avertissements. À la signature, les attributs sont relus en base puis copiés : identité vers `tenants`, photo études / activité / bourse vers `lease_tenants`, lien et revenu vers `guarantors`. Correction : un échec de création du garant était ignoré sans message ; il est désormais signalé
- Tests : nouveaux `src/lib/tenantAttributes.test.ts`, `src/scripts/tenantAttributes.test.ts` ; `candidater/actions.test.ts`, `candidats/[id]/actions.test.ts`, `CandidateForm.test.tsx`, `EditableRow.test.tsx` mis à jour

### 2026-12-11 — Accessibilité du site public et de l'admin
- Audit complet : `reports/REPORT_2026-12-11_accessibilite.md` (9 défauts majeurs, 8 mineurs, contre-vérification incluse)
- **Formulaires** : chaque libellé est relié à son champ (`useId` + `htmlFor`/`id`) dans le formulaire candidat, le formulaire de visite, le nouveau bail, les disponibilités et les panneaux admin (DocuSign, installation, clés, surfaces, inventaire, quittances). Erreurs annoncées (`role="alert"`, `aria-describedby`, `aria-invalid`), confirmations en `role="status"`, questions à choix en `<fieldset>`/`<legend>`
- **Zones tactiles** : champs, filtres, boutons de suppression, sélecteur FR/EN et boutons de tri à 44 px minimum sur mobile ; règle de base dans `app/globals.css` pour tous les champs de saisie sous 768 px
- **Contrastes** : `gray-400`, `red-400/500`, `green-600`, `amber-500/600` redéfinis dans `@theme` à la teinte conforme la plus proche (≥ 4,5:1 sur blanc) ; textes informatifs en `gray-300` passés en `gray-400` ; badges rouges sur fond rouge pâle en `red-700`
- **Clavier et lecteurs d'écran** : dépliage de « Mise en location » et liste des appartements utilisables au clavier (boutons `aria-expanded`, liens, tri avec `aria-sort`) ; menus hamburger avec `aria-expanded`/`aria-controls`, fermeture par Échap, page active signalée (`aria-current`) ; filtres et bascules en `aria-pressed`, interrupteurs de disponibilité en `role="switch"` ; boutons-icônes nommés (« Supprimer … », « Mois précédent ») ; calendrier de visite avec dates complètes ; flèches décoratives masquées
- **Divers** : `lang` de la page suit le choix FR/EN ; textes alternatifs des photos (« Appartement 24 — photo 1/4 ») ; un seul `h1` sur le tableau de bord ; titres d'accordéon de la fiche appartement corrigés (`<h2><button>`)
- Non traité : fiche candidat admin (refonte en cours dans une autre branche)
- Tests : nouveaux cas d'accessibilité dans 23 fichiers de test existants, nouveau `src/context/LanguageContext.test.tsx`

### 2026-12-07 — Paiements : génération groupée des quittances en attente
- **⚠️ Migration à exécuter manuellement** dans l'éditeur SQL Supabase : `supabase/migrations/20261207_rents_quittance_issued_at.sql`. Elle ajoute `rents.quittance_issued_at` (timestamptz) et marque comme quittancés tous les loyers reçus d'avant décembre 2026. Sans elle, la page Paiements affiche « Quittances en attente indisponibles »
- Règle : un loyer est « quittance à générer » si `amount_received > 0 AND quittance_issued_at IS NULL`. La quittance porte le montant reçu, une seule par loyer, même payé en plusieurs virements (`lib/pendingQuittances.ts`)
- **Page Paiements** : nouveau bloc « Quittances en attente » (`PendingQuittancesButton`). Le bouton « Générer les quittances en attente (N) » affiche d'abord la liste des loyers concernés (appartement, locataire, mois, montant reçu), à confirmer. La génération réutilise le flux existant (même PDF, même nom de fichier, brouillon Gmail) puis renseigne `quittance_issued_at`. Elle est idempotente (un loyer déjà quittancé est ignoré) et continue après un échec. Récapitulatif en fin de traitement : générées N, échecs avec leur motif (`generatePendingQuittancesAction`)
- Les flux existants renseignent aussi `quittance_issued_at` après création du brouillon : le bloc « Générer des quittances » de la page Paiements (seulement pour un loyer reçu) et le bouton « Encaisser et quittance » de la fiche appartement. Si ce marquage échoue, le brouillon est conservé et un avertissement s'affiche
- Tests : nouveaux `pendingQuittances.test.ts`, `quittancesActions.test.ts`, `PendingQuittancesButton.test.tsx`, `markReceivedAndGenerateQuittance.test.ts` ; `QuittanceButton.test.tsx` et `QuittancesGenerator.test.tsx` mis à jour

### 2026-12-07 — État des lieux : refus d'enregistrement des notes affichés
- `updateDepositNotesAction` et `updateTenantNotesExitAction` contrôlent l'erreur de la base et renvoient `{ ok }` / `{ ok, error }`
- Les notes de caution et les réserves du locataire affichent et journalisent un enregistrement refusé, saisie conservée
- Commentaires de sortie des lignes d'inventaire et de surfaces : un enregistrement refusé est affiché et journalisé. Les deux cellules sont fusionnées (`ExitNotesCell`)
- Correction : effacer (ou rétablir) un commentaire de sortie sans recharger la page n'était pas enregistré
- Correction : replier une section (ou, pour les commentaires de sortie, passer par « Entrée ») réaffichait l'ancien texte alors que le nouveau était enregistré. La saisie et les messages d'erreur sont désormais conservés au niveau de la vue (`EdlFigeViewPersistence.test.tsx`)
- `InventoryManagerApartmentSwitch.test.tsx` : délai porté à 20 s (le test dépassait parfois 5 s sur la suite complète)
- Tests : `installationSave.test.ts`, `EdlFigeView.test.tsx`

### 2026-12-07 — Suppression d'un script d'import obsolète
- `scripts/import_inventaires.py` supprimé : il alimentait des tables retirées par `20260721_drop_legacy_edl_tables.sql` (`check_in_elements`, `inventory_items`) et gardait sa propre liste de pièces

### 2026-12-04 — Loyers : abandon de Linxo, lecture de banking.transactions et état « partiel »
- **⚠️ Migration à exécuter manuellement** dans l'éditeur SQL Supabase : `supabase/migrations/20261204_banking_read_access.sql` (lecture seule : `GRANT USAGE` sur le schéma `banking` et `SELECT` sur `transactions`, `accounts`, `rent_match_log` pour `service_role`). Sans elle, la page Paiements et la fiche appartement affichent « la base refuse l'accès au schéma banking »
- **Page Paiements** : la liste vient de `banking.transactions` en lecture seule (date, libellé, notes, montant, devise, catégorie, compte), triée par date décroissante, limitée aux comptes de location `lbp-moulinet`, `lbp-bons-enfants` et `lbp-perso` (`RENTAL_ACCOUNT_SLUGS` ; un autre compte passé dans `?account=` reste exclu), avec filtres compte / catégorie / recherche texte et pagination côté serveur (`lib/bankTransactions.ts`, `BankTransactionsTable.tsx`). Le générateur de quittances et les boutons de génération des loyers restent sur la page
- **Supprimé** : `LinxoTable` (import Drive, catégorisation, édition inline, case « validé », rattachement à un bail), `lib/linxoImport.ts`, `lib/linxoCategorization.ts`, les routes `/api/admin/import-linxo`, `/api/admin/categorize-linxo`, `/api/admin/linxo-transactions` (GET et PATCH). Les tables `transactions_linxo` et `transactions` restent en base
- **Indicateur payé** (`lib/rentStatus.ts`) : un loyer est soldé si `amount_received >= amount_expected - 0,01` (auparavant : dès le premier versement). Trois états : encaissé, partiel (montant reçu / attendu), non encaissé. Un loyer partiel compte comme non encaissé dans les filtres de la page Appartements et dans le camembert du tableau de bord
- **Fiche appartement** : la section « Transactions Linxo » devient « Paiements bancaires », c'est-à-dire les virements rattachés aux loyers du bail par le rapprochement côté base (`rent_payments` → `rents`). Le loyer du mois affiche l'état partiel. Retrait de l'appel à `checkCautionTransaction` (lisait `public.transactions`, résultat jamais affiché)
- Fonctions retirées de `lib/adminData.ts`, devenues inutilisées : `getLinxoTransactionsForApartment`, `getApartmentTransactions`, `checkCautionTransaction`, `getTenantOptions`, `getApartmentOptions`
- Tests : nouveaux `rentStatus.test.ts`, `bankTransactions.test.ts`, `BankTransactionsTable.test.tsx` ; `ApartmentsClient`, `MoisLoyersClient`, `adminData`, `sqlInjection` et `api/routes` mis à jour ; tests Linxo supprimés

### 2026-12-01 — Sécurité : les proxys Drive publics ne servent que les photos et vidéos du site
- **Constat** : `/api/photos/img/[fileId]` et `/api/videos/stream/[fileId]` servaient tout fichier Drive lisible par le compte OAuth du propriétaire dès qu'on en connaissait l'identifiant
- Nouveau `lib/driveAccess.ts` (`authorizeDriveFile`) : seuls les fichiers placés en `dossier racine / sous-dossier d'appartement / fichier` sont servis, sous `GDRIVE_PHOTOS_FOLDER_ID` pour les photos et `GDRIVE_VIDEOS_FOLDER_ID` pour les vidéos. Sinon 404 : fichier ailleurs, posé à la racine, plus profond, à la corbeille (ou dans un sous-dossier à la corbeille), inexistant, ou variable d'environnement absente
- Une erreur Drive autre que « introuvable » (panne, quota, jeton expiré) répond 502 sans rien servir. La route vidéo répondait auparavant par une erreur 500 pour un identifiant inexistant
- Coût : le verdict de chaque dossier est mis en cache 10 minutes par instance serveur (appels simultanés mutualisés). Vignettes et vidéos gardent le même nombre d'appels par fichier (parents lus avec les métadonnées déjà demandées) ; une photo en taille réelle en coûte un de plus ; s'ajoute une lecture par dossier et par période de cache. En-têtes de cache CDN inchangés. Un dossier déplacé hors de la racine peut rester servi jusqu'à 10 minutes (hors copies déjà en cache CDN ou navigateur)
- Refus et erreurs Drive journalisés (préfixe `[drive]`), y compris l'échec de la liste des sous-dossiers (`getFolderForApartment`, auparavant silencieux), le repli quand une vignette échoue et les échecs de téléchargement
- Listes `/api/photos/[number]` et `/api/videos/[number]` : le numéro reçu dans l'URL entrait sans validation dans une expression régulière (`matchesApartment`). Il passe désormais par `isApartmentNumber` avant tout appel à Drive ; un numéro invalide répond 404 avec `{ photos: [] }` / `{ videos: [] }` et est journalisé
- Téléchargement (nouveau `lib/driveDownload.ts`, utilisé par la route vidéo et par la photo en taille réelle) : après un contrôle d'accès réussi, un statut Drive 404 reste un 404, un 416 (plage vidéo hors limites) répond 416 avec le `Content-Range` de Drive, et toute autre réponse non valide (429, 5xx, 401, 403…), une coupure réseau (`fetch` rejeté) ou un jeton impossible à obtenir répondent 502 sans mise en cache (`Cache-Control: no-store`). Auparavant, ces cas donnaient un 404 trompeur, ou une exception (500) sans ligne `[drive]`. Le repli de la vignette sur l'image complète est conservé
- Listes `/api/photos/[number]` et `/api/videos/[number]` : une panne Drive (liste des sous-dossiers ou des fichiers) répond 502 avec `{ photos: [] }` / `{ videos: [] }`, journalisée et sans mise en cache ; un appartement sans dossier ou sans média reste un 200 avec une liste vide. `getFolderForApartment` ne masque plus l'erreur. `ApartmentCard`, `ApartmentDetail` et `RecapGrid` ne lisent que le JSON : ils gardent leur visuel de repli sur un 502, y compris quand le corps n'est pas du JSON (aucun changement de composant)
- Les journaux `[drive]` ne contiennent jamais le jeton ni l'objet erreur (message et statut seulement)
- Tests : `src/lib/driveAccess.test.ts`, `src/lib/driveDownload.test.ts`, `src/lib/drivePhotos.test.ts`, `src/app/api/driveProxies.test.ts`, `src/app/api/driveListRoutes.test.ts`, `src/components/RecapGrid.test.tsx` (nouveau), `ApartmentCard.test.tsx` et `ApartmentDetail.test.tsx` (repli sur un 502) et Drive simulé `src/test/fakeDrive.ts` (identifiants factices au format accepté par `isDriveFileId`)

### 2026-12-01 — Inventaire : saisie liée au bon appartement, refus d'enregistrement affichés
- `InventoryManager.tsx` : les panneaux Installations et Clés sont recréés à chaque changement d'appartement. La saisie non enregistrée est abandonnée (auparavant, la saisie des installations pouvait être enregistrée sur l'appartement suivant)
- `updateInstallationAction` et `updateChargesTypeAction` contrôlent l'erreur de la base et renvoient `{ ok }` / `{ ok, error }`
- Le panneau Installations et le relevé de l'état des lieux affichent et journalisent un enregistrement refusé ; la saisie est conservée, un changement de mode de charges refusé est annulé
- Tests : `InventoryManagerApartmentSwitch.test.tsx` et `installationSave.test.ts` (nouveaux), `ApartmentInstallationPanel.test.tsx`, `EdlFigeView.test.tsx`

### 2026-11-30 — Sécurité : injections SQL, contrôle d'accès des server actions et droits de `run_sql`
- **⚠️ Ordre de déploiement** : 1) déployer ce code (`SUPABASE_SERVICE_ROLE_KEY` doit être définie au build comme à l'exécution) ; 2) **aussitôt après**, exécuter à la main `supabase/migrations/20261130_secure_run_sql.sql` dans l'éditeur SQL Supabase. Tant que la migration n'est pas passée, la base reste lisible avec la seule clé anon
- **Constat en base** (catalogue, lecture seule) : `run_sql` est `SECURITY DEFINER`, propriété de `postgres` (BYPASSRLS), exécutable par `anon` et `authenticated`, et pas en lecture seule (contrairement à ce qu'indiquaient les commentaires du dépôt). La migration la réserve à `service_role`, la passe en `SECURITY INVOKER` + `STABLE` + `search_path` fixé, retire l'exécution de `rls_auto_enable`, les 6 policies `anon insert` et les 2 policies « Authenticated users can do everything »
- **Injections SQL** : des valeurs reçues du client étaient interpolées sans échappement, dont certaines accessibles sans connexion (segment d'URL de `/apartments/[number]`, date et `apartment_ids` des actions de `/visiter`). Nouveau `lib/sqlSafe.ts` (gabarit `sql` + `sqlUuid`, `sqlUuidList`, `sqlInt`, `sqlDate`, `sqlText`, validés à l'exécution) ; `runSql` / `runSqlAdmin` n'acceptent plus que le type `Sql`, une interpolation brute échoue à la compilation. Toutes les requêtes sont converties ; `run_sql` est désormais appelée avec la clé service role
- **Contrôle d'accès** : aucune server action ne vérifiait la session (`proxy.ts` ne les protège pas) et `/api/admin/*` n'était pas couvert par le proxy. Nouveau `lib/auth.ts` ; les 67 actions d'administration et les 5 routes `/api/admin/*` exigent un compte admin. Le rôle `viewer` ne peut plus rien modifier (les boutons encore visibles pour lui renvoient « Accès refusé »)
- **Validation des entrées** (`lib/inputValidation.ts`) : formulaires `/visiter` et `/candidater` (UUID, e-mails sans saut de ligne ni liste, dates, heure, numéro d'appartement), jokers ILIKE retirés du téléphone, listes blanches de colonnes vérifiées à l'exécution (édition fiche candidat, dates du bail, PATCH Linxo), format des identifiants de fichiers Drive sur les proxys photos/vidéos
- **Connexion** : un `ADMIN_PASSWORD` ou `VIEWER_PASSWORD` absent n'accepte plus une saisie vide
- `/admin/inventory?apt=inconnu` : le paramètre est ignoré au lieu de provoquer une erreur PostgreSQL
- Erreurs auparavant silencieuses désormais journalisées dans les blocs touchés (`getAvailableSlotsAction`, `createVisitorAction`, `savePreavisAction`, `archiveLeaseAction`, liste de `/admin/inventory`)
- `scripts/import_loyers_historique.mjs` et `import_revenus_courte_duree.mjs` : lecture avec la clé service role
- **À mettre à jour par le propriétaire du projet** (non modifiables par l'agent DEV) : `BUSINESS_RULES.md` §Accès base de données (« clé anon » → clé service role, requêtes via `sql`) et `TEST_PROTOCOL.md` (ligne sur `run_sql`)
- Tests : nouveaux `src/lib/sqlSafe.test.ts`, `inputValidation.test.ts`, `auth.test.ts`, `src/app/serverActionsAuth.test.ts` (chaque action refuse sans session et en `viewer` ; échoue si un nouveau fichier `'use server'` n'est pas classé), `src/app/sqlInjection.test.ts`, `src/app/api/routes.test.ts` ; tests existants adaptés (session simulée, vrais UUID) et complétés

### 2026-11-30 — Une seule liste de pièces
- **⚠️ Migration à exécuter manuellement** dans l'éditeur SQL Supabase : `supabase/migrations/20261130_unify_room_type.sql`. Elle réduit l'enum `room_type` aux neuf pièces et remplace toute autre valeur de `items`, `inventory` et `surfaces` par « Partout » (irréversible : lancer d'abord la requête de relevé en tête de fichier)
- Nouveau `lib/rooms.ts` (`ROOMS`, `toRoom`), qui remplace `ROOMS` d'`InventoryManager.tsx`, `ROOM_TYPES` de `surfacesConstants.ts` et `ROOM_MAP` de `scripts/seed_items.mjs`
- `scripts/items.csv` : 86 anciennes valeurs de la colonne « Pièce » remplacées par « Partout »
- Les formulaires affichent « Partout » pour une ancienne variante, et c'est cette valeur qui est enregistrée
- Un ajout refusé à l'inventaire affiche désormais un message (il était ignoré)
- Tests : `rooms.test.ts` (nouveau, dont la concordance avec la migration), `InventoryManager.test.tsx`, `surfacesConstants.test.ts`

### 2026-11-30 — Fix des 37 erreurs ESLint
- **Chargements (`react-hooks/set-state-in-effect`)** : nouveau hook `lib/useKeyedLoad.ts` (dates du bail, clés, installations, surfaces, loyers de l'année, inventaire). L'état de chargement est déduit de la clé déjà chargée, et la réponse en retard d'un appartement ou d'une année précédente est ignorée
- **Erreurs de chargement** : désormais journalisées et affichées dans ces six écrans (au lieu d'un « Chargement… » sans fin ou d'une erreur seulement journalisée) ; les boutons d'ajout et de modification concernés sont masqués
- `InventoryManager.tsx` : la pièce par défaut est ajustée pendant le rendu, sans effet
- **JSX** : apostrophes et guillemets échappés avec `{"'"}`, sans entités HTML
- **Navigation** : les liens statiques signalés utilisent `<Link />`. Les liens du menu admin restent des `<a>`
- `AdminActionsTable.tsx` : `SortBtn` sorti du composant parent
- `next.config.ts` : suppression du cast `as any`
- Nettoyage ciblé : variable, paramètre et import inutilisés, expressions ternaires de `MoisLoyersClient.tsx`
- Tests : `useKeyedLoad.test.tsx` (nouveau) et nouveaux cas sur les six écrans (erreurs, réponses en retard, sélection des mois, pièce par défaut)

### 2026-11-30 — Import Linxo : le fichier du compte Renard s'appelle « perso »
- `lib/linxoImport.ts` (`detectSource`) : un CSV dont le nom contient `perso` est rattaché à la source `renard` ; un fichier nommé `renard` n'est plus reconnu. La valeur enregistrée en base, le badge et le filtre « Renard » de l'écran Paiements sont inchangés (pas de migration, déduplication préservée)
- Nouvelle constante `EXPECTED_LINXO_FILENAMES` (`moulinet`, `bonsenfants`, `vieuxpalais`, `perso`), utilisée dans le message « Fichier ignoré (nom non reconnu, attendu : …) »
- Tests : `src/lib/linxoImport.test.ts` mis à jour (perso → renard, renard non reconnu, 2 cas sur `EXPECTED_LINXO_FILENAMES`)

### 2026-11-10 — Fiche appartement : désactiver temporairement la visibilité « vacant »
- **⚠️ Migration à exécuter manuellement** dans l'éditeur SQL Supabase : `supabase/migrations/20261110_apartments_temporarily_unavailable.sql` (`apartments.temporarily_unavailable BOOLEAN NOT NULL DEFAULT FALSE`). Avant la migration, le site fonctionne normalement (colonne lue via `to_jsonb` → `FALSE`) mais l'interrupteur admin renvoie une erreur visible.
- Fiche appartement admin (`app/admin/apartments/[number]/page.tsx`) : nouvelle carte « Site vitrine » avec l'interrupteur « Indisponible temporairement » (`components/admin/TemporarilyUnavailableToggle.tsx`, zone tactile 44px, retour à l'état précédent + message d'erreur en cas d'échec) et pastille « Indisponible » dans l'en-tête
- Server action `updateTemporarilyUnavailableAction` (`app/admin/apartments/[number]/actions.ts`) : met à jour la colonne, erreur journalisée et remontée, revalide la fiche admin, `/`, `/apartments/[number]`, `/visiter`, `/candidater`, `/recap`
- `lib/apartmentStatus.ts` : nouveau statut `unavailable` (sans bail actif + désactivé, y compris pendant un préavis) ; un bail actif reste « Loué ». Ordre de tri : disponible < prochainement < indisponible < loué
- Site vitrine : badge « Indisponible » / « Unavailable » sur la carte (`ApartmentCard`) et la fiche (`ApartmentDetail`, bouton « Visiter » masqué), nouveau filtre « Indisponible » sur l'accueil (`HomeClient`) ; l'appartement reste visible et cliquable. `/recap` (vue visites) l'exclut
- Formulaires : `getAvailableApartments` (visites) et donc `getApartmentsForCandidature` excluent les appartements désactivés
- Blocage serveur : `createVisitorAction` et `createCandidateAction` refusent avec « L'appartement N est temporairement indisponible : il ne peut pas recevoir de visite ni de candidature pour le moment. » (helpers `getTemporarilyUnavailableApartmentNumbers` / `temporarilyUnavailableMessage` dans `lib/adminData.ts`, fragment SQL `APT_TEMPORARILY_UNAVAILABLE`)
- Tests : `TemporarilyUnavailableToggle.test.tsx` et `src/app/visiter/actions.test.ts` (nouveaux), `apartmentStatus`, `adminData`, `ApartmentCard`, `ApartmentDetail`, `HomeClient`, actions admin et candidature mis à jour — 850 tests verts, build OK

### 2026-11-06 — Design system des boutons
- Nouveau module `lib/buttonStyles.ts` : `buttonClass({ variant, size, fullWidth, className })`, source unique des styles de boutons d'action (utilisable sur `<button>`, `<a>`, `<Link>`, côté serveur comme client)
  - Variantes : `primary` (rectangle sombre, une par zone d'action), `secondary` (rectangle blanc bordé), `ghost` (Annuler / Réinitialiser), `link` (action textuelle teal), `danger` / `success` (refuser / accepter une candidature)
  - Tailles : `sm` (compact dans les tableaux et lignes, 44px sur mobile), `md` (par défaut), `lg` (validation des formulaires publics)
  - Libellé toujours centré (fin des `text-left` sur les boutons pleine largeur de la fiche appartement), forme unique rectangulaire aux coins légèrement arrondis `rounded-lg` (fin des pilules `rounded-full` et des `rounded-xl`), focus clavier visible, zone tactile ≥ 44px sur mobile, état désactivé uniforme (50 %)
  - Les boutons `bg-blue-primary`, `bg-teal` et vert (hors acceptation de candidature) passent en `primary`
- Appliqué à ~70 boutons et liens-boutons dans 30 fichiers (admin et site public) ; hors périmètre, volontairement : filtres/chips, contrôles segmentés Entrée/Sortie et Forfait/Compteurs, interrupteurs, calendrier, cartes sélectionnables, accordéons, tri, icônes de suppression, hamburger, bouton Déconnexion de la navbar admin
- Tests : `src/lib/buttonStyles.test.ts` (nouveau, 27 cas), `QuittanceButton.test.tsx` (1 cas : libellé centré)

### 2026-11-06 — Fiche appartement : libellé du bouton de quittance raccourci
- `components/admin/QuittanceButton.tsx` : le bouton « Marquer encaissé et générer la quittance {mois} » devient « Encaisser et quittance » (loyer du mois courant et loyers impayés) ; la prop `mois`, devenue inutile, est retirée (et ses passages dans `app/admin/apartments/[number]/page.tsx`)
- Tests : `src/components/admin/QuittanceButton.test.tsx` mis à jour

### 2026-10-26 — Fiche appartement : marquer encaissé un loyer impayé des mois précédents
- `app/admin/apartments/[number]/page.tsx` — section « Loyers impayés » : ajout du bouton `QuittanceButton` (« Marquer encaissé et générer la quittance ») déjà utilisé pour le loyer du mois courant, affiché au-dessus du bouton « Passer en irrécouvrable » pour chaque loyer impayé non irrécouvrable ; réutilise `markReceivedAndGenerateQuittance` et `r.lease_id` (déjà présent sur chaque ligne retournée par `getUnpaidRentsForLease`) — aucune nouvelle server action ni nouveau composant nécessaire
- Masqué quand le loyer est déjà passé en irrécouvrable (`r.written_off_at`), cohérent avec le garde-fou existant de `setRentWrittenOffAction` qui refuse d'encaisser un loyer irrécouvrable
- `npm run test:coverage` (784 tests, 74 fichiers, tous verts — `QuittanceButton.test.tsx`/`RentFollowUp.test.tsx` inchangés, composants réutilisés tels quels) puis build isolé (`BUILD_DIST_DIR=.next-verify`) exécutés avant livraison

### 2026-10-21 — Attestation de loyer CAF : case « versement direct » cochée « non »
- `lib/quittance.ts` (`generateAttestationLoyerCafPdf`) : la case « non » de la question « Dans les autres cas, souhaitez-vous recevoir directement l'aide au logement ? » est désormais cochée sur le CERFA 10842*07
- Tests : `src/lib/attestationLoyerCafPdf.test.ts` (nouveau, 5 cas)

### 2026-10-19 — Compte admin dédié à l'agent IA Muse
- Nouvelles variables d'environnement `MUSE_EMAIL` / `MUSE_PASSWORD` : connexion sur `/admin/login` avec cet email + ce mot de passe → session `role: 'admin'`, `sub: 'muse'` (accès admin complet, distinct de l'admin principal) ; compte désactivé tant que l'une des deux variables est vide — **à ajouter dans les variables d'environnement de production avant de déployer**
- Logique de connexion extraite dans `lib/loginCredentials.ts` (`resolveLogin`) ; `app/admin/login/actions.ts` l'appelle, comportement admin/viewer inchangé
- Tests : `src/lib/loginCredentials.test.ts` (nouveau, 11 cas)

### 2026-10-08 — Revenus de courte durée (Airbnb / Le Bon Coin) + suivi des loyers sur la fiche appartement
- **Nouvelle table `short_term_revenues`** (migration `20261009_short_term_revenues.sql`, **à exécuter manuellement avant de déployer** — `getCaByMonth` et `getOccupationRateByBuildingMonth` la lisent) : une ligne par paiement et par appartement, sans locataire ni bail (`apartment_id`, `year`, `month`, `platform`, `amount`, `description`, `import_key` unique pour un import relançable)
- `lib/adminData.ts` : `getCaByMonth` additionne loyers encaissés + revenus de courte durée (montant compté tel quel en CC et en HC — pas de charges) ; `getOccupationRateByBuildingMonth` compte un appartement comme occupé le mois où il a un revenu de courte durée, même sans bail
- Nouveau script `scripts/import_revenus_courte_duree.mjs <loyers.tsv> [--apply]` (logique pure dans `scripts/lib/shortTermRevenue.mjs`) : importe les lignes Airbnb / Le Bon Coin du fichier historique ; un paiement groupé (« 24 25 28 29 BE ») est réparti à parts égales au centime près entre les 5 logements (BE = appt 80, Bons Enfants) ; « BE RDC » (loyers PIOCHELLE 2022) est lui aussi reconnu comme l'appt 80 dans l'import des loyers (`APARTMENT_ALIASES`, partagé par les deux imports)
- **Fiche appartement** : nouveau composant `RentFollowUp.tsx` sous le loyer du mois — zone de commentaire (colonne `rents.notes`) et, pour un loyer non encaissé, bouton « Passer en irrécouvrable » (avec confirmation, annulable) ; nouvelle carte « Loyers impayés » listant les loyers jamais encaissés des mois précédents du bail (irrécouvrables inclus), chacun avec les mêmes contrôles — y compris sur un bail archivé ; le bouton d'encaissement/quittance est masqué pour un loyer irrécouvrable
- `actions.ts` : `setRentWrittenOffAction` (refuse un loyer déjà encaissé) et `updateRentNotesAction` ; `RentRecord` expose `written_off_at`, nouvelle fonction `getUnpaidRentsForLease`
- Tests : `shortTermRevenue.test.ts` (nouveau, 10 cas), `RentFollowUp.test.tsx` (nouveau, 11 cas), `actions.test.ts` (7 nouveaux cas), `adminData.test.ts` (2 nouveaux cas)

### 2026-10-08 — Import de l'historique des loyers 2020 → 2025 dans `rents`
- Nouveau script `scripts/import_loyers_historique.mjs <loyers.tsv> [--apply]` : simulation par défaut (rapport détaillé, aucune écriture), insertion avec `--apply` ; relançable sans risque (upsert `ignoreDuplicates` sur `lease_id, year, month`, les loyers déjà présents ne sont jamais écrasés)
- Logique pure dans `scripts/lib/rentHistory.mjs` : rapprochement de chaque ligne avec son bail par nom de famille (casse/accents ignorés, alias `LOTHU ONEHI` → `ONEHI LHOTU`), numéro d'appartement et période du bail — un locataire ayant eu plusieurs baux (ex. ABASSA appt 14 puis 23, DILIBERTO appt 27 puis 30, BEN BRIK appt 30, 8 puis 2) est suivi bail par bail
- Chaque loyer est inséré comme payé (`amount_received = amount_expected`), `is_prorata = false`, `received_at` vide (date d'encaissement inconnue)
- Le mois retenu est la colonne MOIS du fichier ; la description ne sert qu'à corriger un MOIS hors bail ou à départager deux lignes du même mois ; deux loyers restants sur le même mois → le second est un loyer payé d'avance, reporté sur le mois suivant (en cascade)
- Non importés : locations courte durée (Airbnb, Le Bon Coin — pas de bail), lignes de caution à 0 €, loyers intégralement remboursés
- **Loyers irrécouvrables** : nouvelle colonne `rents.written_off_at` (migration `20261008_rents_written_off.sql`, **à exécuter manuellement**) — un loyer impayé dont on sait qu'on ne recevra jamais l'argent reste impayé (`amount_received` vide) mais ne génère plus d'action « loyer à payer » ; `lib/adminData.ts` : `getRentDueActions` filtre via `RENT_NOT_WRITTEN_OFF` (écrit avec `to_jsonb` pour rester valide tant que la migration n'est pas passée). Les lignes IMPAYE du fichier (KONTE, appt 21, sept. → déc. 2024) sont importées ainsi, avec la note « Impayé — créance irrécouvrable » ; tant que la colonne n'existe pas, le script les laisse de côté et le signale — il suffit de le relancer après la migration
- Un solde « caution moins loyer » (PERRINE, juil. 2022, 40 €) est importé comme loyer du mois, avec la note « loyer juil. 2022 »
- Données : 947 loyers insérés sur 68 baux (2020 : 151, 2021 : 75, 2022 : 138, 2023 : 221, 2024 : 193, 2025 : 169) + 4 loyers irrécouvrables en attente de la migration
- Tests : `src/scripts/rentHistory.test.ts` (nouveau, 35 cas — formats de montant, lecture du mois dans la description, choix du bail entre appartements/doublons/chevauchements, report des loyers payés d'avance, régularisations négatives, caution incluse dans un paiement, impayés irrécouvrables), `src/lib/adminData.test.ts` (1 cas — `RENT_NOT_WRITTEN_OFF`)

### 2026-09-26 — Fiche candidat : ajout d'un document depuis la section Documents (candidat ou garant)
- Nouveau composant `AddDocumentForm.tsx` : bouton « + Ajouter un document » sous la liste des documents, ouvrant un petit formulaire (choix Candidat/Garant — le choix Garant n'apparaît que si un garant est lié à la candidature —, sélecteur de fichier, Ajouter/Annuler) ; bouton Ajouter désactivé tant qu'aucun fichier n'est choisi
- `actions.ts` : nouvelle server action `addCandidateDocumentAction` — réutilise `uploadCandidateDocuments` (`lib/quittance.ts`, même logique/dossiers Drive que le dépôt initial via `/candidater`) pour déposer le fichier dans `{aptNumber}-{LASTNAME}/justificatifs/{candidate|guarantor}/`, puis référence le document dans `candidate_documents` (`application_id`, `owner`, `file_name`, `drive_url`) comme au dépôt initial
- `page.tsx` : formulaire affiché uniquement pour les rôles autorisés à éditer (`canEdit`), jamais pour le rôle `viewer`
- Tests : `actions.test.ts` (8 nouveaux cas — validations applicationId/owner/fichier manquants, routage candidat vs garant vers `uploadCandidateDocuments`, contenu de l'insertion `candidate_documents`, échec upload Drive, échec insertion en base), `AddDocumentForm.test.tsx` (nouveau, 9 cas — affichage ouvert/fermé, masquage du choix Garant sans garant, bouton désactivé sans fichier, soumission avec les bons champs de FormData, reset+fermeture au succès, message d'erreur affiché sans fermer le formulaire)

### 2026-09-26 — Fix : crash runtime sur la fiche candidat ("Functions cannot be passed directly to Client Components")
- **Cause** : la feature précédente (champs éditables) passait `formatDisplay={fmtDate}` et des fonctions fléchées (`v => fmtIncome(Number(v))`, etc.) en prop depuis `page.tsx` (Server Component) vers `EditableRow.tsx` (Client Component) — seules les Server Actions (`'use server'`) peuvent traverser cette frontière, une fonction ordinaire fait planter le rendu au runtime
- `EditableRow.tsx` : la prop `formatDisplay` (fonction) remplacée par `format` (clé string `'date' | 'uppercase' | 'duration' | 'income'`), résolue en interne vers des fonctions de formatage définies côté client — plus aucune fonction ne traverse la frontière serveur/client
- `page.tsx` : tous les appels `formatDisplay={...}` remplacés par `format="..."` ; `fmtDate`/`fmtIncome`/`fmtDuration` du fichier restent utilisées telles quelles pour l'affichage lecture seule (rôle viewer), où seul le résultat (une chaîne) est rendu côté serveur, sans traverser de frontière
- Tests : `EditableRow.test.tsx` mis à jour (`format` au lieu de `formatDisplay`), 3 nouveaux cas couvrant explicitement chaque valeur de `format` en régression de ce crash

### 2026-09-26 — Fiche candidat : tous les champs éditables au clic (Demande de bail / Candidat / Garant)
- Nouveau composant générique `EditableRow.tsx` (click-to-edit — même principe que `EditableLeaseDate` sur la fiche appartement), gérant text/email/tel/date/time/number/textarea/select, avec état optimiste et retour en arrière + message d'erreur si l'action échoue
- 4 nouvelles server actions dans `actions.ts` (une par table concernée, chacune avec sa propre liste blanche de champs) : `updateCandidateFieldAction`, `updateGuarantorFieldAction`, `updateApplicationFieldAction`, `updateVisitorFieldAction`
- `lib/adminData.ts` : ajout de `apartment_id` à `CandidateDetail` et `id` à `CandidateGuarantor` (nécessaires pour cibler les mises à jour) ; nouvelle fonction `getCandidateApartmentOptions()` pour le sélecteur d'appartement (distincte de `getApartmentOptions()`/`ApartmentOption` déjà existants, utilisés par `/visiter` avec un shape différent — collision de nom évitée)
- **Champs concernés** : Demande de bail (appartement — via sélecteur —, date de signature souhaitée, date de réception du dossier, date/heure de visite, ville d'études, durée souhaitée, revenus déclarés, commentaires), Candidat et Garant (titre, prénom, nom, email, téléphone, date/lieu de naissance, adresse)
- Les champs liés au visiteur (visite, revenus, durée, commentaires…) sont désormais éditables dès qu'un visiteur est lié à la candidature, même si le champ est encore vide (auparavant masqué tant que vide) — permet de compléter, pas seulement corriger
- Rôle `viewer` : toujours en lecture seule (nouveau composant `ReadOnly*Info` réutilisant l'affichage d'origine), cohérent avec le reste de l'admin
- Tests : `EditableRow.test.tsx` (nouveau, 15 cas : affichage, édition texte/select/textarea, dispatch par entité, erreurs), `actions.test.ts` (8 nouveaux cas pour les 4 actions)

### 2026-09-14 — Ajustements tableau de bord/paiements : cohérence légende, marges, réorganisation
- `components/admin/MoisLoyersClient.tsx` : la pastille de légende « Non encaissé » (rouge) ne correspondait pas à la piste neutre du donut — passée en gris (`bg-gray-300`) pour rester cohérente avec le graphique ; marge insuffisante entre les libellés « Occupation »/« Bâtiment » et leurs pastilles de filtre (`w-20` → `w-28 shrink-0`, même correctif que sur la page Appartements)
- `components/admin/DashboardAnnualClient.tsx` : même correctif de marge sur les libellés « Affichage »/« Bâtiment »
- `app/admin/page.tsx` : bloc « Départs dans les 30 jours » remonté juste au-dessus de « Loyers — {mois} » (au lieu d'après) ; boutons « Générer les loyers — {mois} » déplacés vers `app/admin/payments/page.tsx`, juste au-dessus de « Transactions Linxo » (retirés du bloc « Mois en cours » qui ne garde que son titre)
- `npm run test:coverage` (659 tests, 67 fichiers, tous verts) puis `npm run build` exécutés avant livraison

### 2026-09-14 — Fix (suite) : timeline d'occupation, donut CA encaissé et bar chart annuel hors charte
- **Cause** : même défaut que le fix précédent (implémentation faite sans relire la maquette source) — trois éléments supplémentaires du tableau de bord utilisaient encore des couleurs ou une forme héritées de l'ancien design
- `app/admin/page.tsx` — timeline « Occupation {année} » : le tableau `APT_COLORS` (12 couleurs hex saturées, arc-en-ciel) remplacé par une palette de teintes douces en oklch (même luminosité/chroma, teinte variable), cohérente avec le reste du site ; ajout d'une pastille « vacant » (fond beige, comme la maquette) pour les appartements sans aucun bail sur l'année, qui ne s'affichait pas du tout auparavant
- `components/admin/MoisLoyersClient.tsx` — le donut « CA encaissé » était un camembert plein (deux parts triangulaires vert/rouge calculées via `Math.cos/Math.sin`) ; reconstruit en anneau fin (`stroke-dasharray` sur un cercle SVG, comme la maquette) — vert pour la part encaissée sur une piste neutre, sans trigonométrie donc sans le risque de mismatch d'hydratation que l'ancien composant devait contourner
- `components/admin/CaBarChartClient.tsx` : `BUILDING_COLORS` (mélange de hex saturés + un premier ton teal isolé depuis le fix précédent) uniformisé sur la même palette douce en oklch que la timeline d'occupation, teal en premier (valeur exacte de la maquette)
- Tests : `MoisLoyersClient.test.tsx` — tests du donut réécrits pour la nouvelle structure (cercles SVG au lieu de paths)
- `npm run test:coverage` (659 tests, 67 fichiers, tous verts) puis `npm run build` exécutés avant livraison

### 2026-09-14 — Fix : le tableau de bord admin ne respectait pas le code couleur de la maquette
- **Cause** : la maquette approuvée (`AdminDashboard.dc.html`) n'avait pas été relue avant l'implémentation de la phase 2 — plusieurs couleurs de l'ancien code (pré-refonte) avaient été conservées par erreur en les prenant pour des « couleurs de données » à ne pas toucher, alors que la maquette les avait redessinées en monochrome/teal
- `components/admin/StatCard.tsx` : nouvelle prop optionnelle `valueColor` pour permettre une couleur de valeur par carte (défaut inchangé : `text-gray-900`)
- `app/admin/page.tsx` : cartes KPI « Mois en cours » recolorées conformément à la maquette — Loués en vert (`text-green-700`), Disponibles en teal (`text-teal`), Départ prévu en ambre (`text-amber-600`), Total inchangé
- `components/admin/MoisLoyersClient.tsx`, `components/admin/DashboardAnnualClient.tsx` : les pastilles de filtre (Loué/Disponible/Départ prévu, bâtiments, Loyers CC/HC) affichaient encore les couleurs pastel de l'ancien design (bleu/vert/ambre/violet) à l'état actif — remplacées par le noir plein (`bg-gray-900`) de la maquette, cohérent avec tous les autres boutons/pilules actifs du site ; suppression du tableau `BUILDING_TOGGLE_COLORS` devenu inutile (toutes les entrées résolvaient à la même couleur)
- `components/admin/CaBarChartClient.tsx` : première couleur de `BUILDING_COLORS` (utilisée par défaut pour le graphique à un seul bâtiment) passée de bleu (`#3b82f6`, résidu de l'ancienne palette) à teal (`oklch(40% 0.09 195)`, le token de marque du site)
- Tests : `StatCard.test.tsx` — 2 tests ajoutés pour la prop `valueColor`
- `npm run test:coverage` (659 tests, 67 fichiers, tous verts) puis `npm run build` exécutés avant livraison

### 2026-09-13 — Refonte visuelle de l'espace /admin (phase 2)
- **Contexte** : suite de la refonte visuelle démarrée sur les pages publiques (voir entrées du 2026-09-12) — 12 maquettes validées pour l'intégralité de `/admin*`. Contrairement au public, l'admin partageait déjà le même vocabulaire de carte (`bg-white rounded-xl border border-gray-100 shadow-sm`, badges en pilule) : travail de **recoloration + ajustements de forme uniquement**, sans changement de structure DOM, de balises, d'ordre des champs/colonnes ni de logique métier, sur l'ensemble des ~245 occurrences des tokens `blue-primary`/`blue-dark`/`blue-light` répartis dans une quarantaine de fichiers
- Recette appliquée partout : boutons pleins d'action `bg-blue-primary…hover:bg-blue-dark` → `bg-gray-900…hover:bg-black` (forme `rounded-lg/xl` → `rounded-full`) ; liens/accents `text-blue-primary(+hover:blue-dark)` → `text-teal(+hover:gray-900)` ; fonds doux `bg-blue-light+text-blue-primary` → `bg-teal/10+text-teal` ; emphase forte `text-blue-dark` → `text-gray-900` ; bordures/focus `border/ring-blue-primary` → `border/ring-teal` ; case à cocher `accent-blue-primary` → `accent-teal`
- `app/admin/layout.tsx` : ajout de la police Plus Jakarta Sans (`lib/fonts.ts`, déjà créé en phase 1) sur un seul point d'insertion englobant toutes les pages admin
- `components/admin/AdminNavbar.tsx` : recoloré + ajout de la mise en évidence du lien actif (`usePathname()`, soulignement teal) — ordre des liens de navigation inchangé
- Fiche appartement admin (`app/admin/apartments/[number]/page.tsx`) : glyphes Unicode `✓`/`✗` (indicateurs Encaissé/Non encaissé) remplacés par des icônes SVG au trait
- `components/admin/EdlFigeView.tsx` : bascule Entrée/Sortie et bouton "Générer le pdf" recolorés (`bg-gray-900`) ; `components/admin/AvailabilityManager.tsx` : interrupteurs (visites/candidatures) recolorés en pilule teal quand actifs
- **Conservé volontairement inchangé** : tous les badges de statut multi-couleurs existants (vert/ambre/rouge/violet — disponible/départ/loué, etc., dans `MoisLoyersClient.tsx`, `DashboardAnnualClient.tsx`, `ApartmentsClient.tsx`, `LettingTable.tsx`, `VisitsTable.tsx`, `AdminActionsTable.tsx`) : ce sont des couleurs de catégorisation de données, pas des couleurs de marque — seule l'entrée "Moulinet" de `LinxoTable.tsx` (qui réutilisait la teinte bleue de marque) est passée en teal, les 3 autres bâtiments (emerald/amber/violet) restent inchangés
- Tests : `AdminNavbar.test.tsx` (3 tests lien actif ajoutés), `EdlFigeView.test.tsx` (6 assertions de classe `bg-blue-primary` → `bg-gray-900`) ; nouveaux fichiers de test colocalisés (composants jusque-là non testés) : `StatCard`, `GenerateRentsButton`, `ExportLeasesButton`, `ApartmentsClient`, `QuittanceButton`, `DepositPaidCheckbox`, `InsuranceCheckbox`, `AttestationLocationButton`, `DocusignUrls`, `PreavisButton`, `SendTenantListButton`, `LettingTable`, `AvailabilityManager`, `QuittancesGenerator`, `QuittanceCautionButton`
- `npm run test:coverage` (657 tests, 67 fichiers, tous verts) puis `npm run build` exécutés avant livraison

### 2026-09-12 — Fix : la page d'accueil ne correspondait pas à la maquette validée
- **Retour utilisateur** : après la refonte ci-dessous, la home ne ressemblait pas à la maquette `Home.dc.html` — filtres différents, halos de couleur absents, cartes d'appartement d'un autre design
- `components/HomeClient.tsx` : ajout des deux halos dégradés (teal + chaud) derrière le hero (`radial-gradient`, absolus, `overflow-hidden` scopé au hero uniquement pour ne pas casser le `sticky` du Navbar) ; `FilterBar` simplifiée conforme à la maquette — pilules de statut monochromes (actif = noir plein, inactif = blanc contouré, au lieu des couleurs vert/ambre/rouge), sans carte englobante ni libellé "Statut", réglettes surface/prix intégrées dans des pilules compactes en bout de ligne
- `components/ApartmentCard.tsx` : carte reconstruite sur le modèle de la maquette — plus de carte blanche à bordure/ombre autour de la photo, photo en `aspect-[4/3]` avec le badge de statut flottant en bas à gauche (monochrome : blanc/noir selon disponible ou loué, comme sur la maquette), titre "Appartement {n}" en gras suivi de la ligne "{type} · {surface} m² · {étage}", prix sans séparateur au-dessus ; galerie de la carte simplifiée à la photo de couverture (la bande de vignettes cliquables reste sur la fiche appartement, absente de la maquette de la grille)
- Tests : `ApartmentCard.test.tsx` mis à jour (nouvelle structure de texte fusionnée type/surface/étage)
- `npm run test:coverage` (557 tests) puis `npm run build` exécutés avant livraison

### 2026-09-12 — Refonte visuelle des pages publiques (accueil, fiche appartement, candidater, visiter)
- **Contexte** : nouvelle direction visuelle explorée avec le skill de design Claude (voir `design/homepage-refresh-2026-09/README.md`) — tons clairs, police Plus Jakarta Sans, accent teal unique, boutons/badges en pilule — implémentée uniquement sur les pages publiques. `/admin*` volontairement non touché (phase 2 séparée) : nouveau token `--color-teal` ajouté à côté des tokens `blue-*` existants (jamais retirés), nouvelle police chargée via `lib/fonts.ts` et appliquée uniquement sur un wrapper par page publique (`app/page.tsx`, `app/apartments/[number]/page.tsx`, `app/candidater/page.tsx`, `app/visiter/page.tsx`) — `app/layout.tsx` et `/admin` gardent Geist et le bleu intacts
- `components/Navbar.tsx`, `LanguageSwitch.tsx` : recolorés (accent teal, CTA en pilule noire)
- `components/HomeClient.tsx`, `ApartmentCard.tsx` : hero et cartes recolorés ; `FilterBar` (pilules de statut + sliders de surface/prix) réhabillée sans changement de logique ; pied de page passé d'un bandeau bleu foncé à un pied de page clair
- `components/ApartmentDetail.tsx` : restructuration en une seule colonne (specs à plat, bloc "Loyer mensuel" compact avec CTA `Nous contacter`/`Visiter` intégrés, "Conditions de location", puis "Quartier & commodités" déplacé en dernière section et transformé en accordéon `useState`) ; suppression des constantes mortes `CONDITIONS_FR`/`CONDITIONS_EN` (jamais utilisées)
- `components/CandidateForm.tsx`, `VisitorForm.tsx` : recoloration complète de tous les champs/boutons/cartes, **aucun changement de logique, de validation ni d'ordre des champs** ; états vides ("candidature suspendue", `app/candidater/page.tsx` et `app/visiter/page.tsx`) recolorés, emoji 🗓️ remplacé par une icône SVG au trait
- Tests : `Navbar.test.tsx` inchangé (assertions par rôle/texte, toujours valides) ; `CandidateForm.test.tsx` — une assertion de classe (`border-blue-primary` → `border-teal`) mise à jour ; nouveaux fichiers de test colocalisés (composants jusque-là non testés) : `HomeClient.test.tsx`, `ApartmentCard.test.tsx`, `ApartmentDetail.test.tsx`, `VisitorForm.test.tsx`, `LanguageSwitch.test.tsx`
- `npm run test:coverage` (557 tests, 52 fichiers, tous verts) puis `npm run build` exécutés avant livraison

### 2026-09-11 — Bar chart reconstruit en HTML/CSS (abandon du SVG, design étiré corrigé)
- **Cause du fix précédent défaillant** : `viewBox` fixe (480×222) + `preserveAspectRatio="none"` pour rendre le graphique responsive déformait tout le rendu dès que la largeur réelle du conteneur différait du viewBox (étirement horizontal non uniforme — le cas quasi systématique, la largeur étant fluide) — 3e défaut de suite avec une approche SVG pour ce graphique (masquage, barres invisibles, puis étirement)
- `CaBarChartClient.tsx` entièrement reconstruit en HTML/CSS (flexbox + pourcentages) : plus aucun SVG, `calc()` ni `viewBox`. Colonne d'échelle à largeur fixe (40px) + colonne graphique flexible (`flex-1`) contenant les barres positionnées en `left`/`width` en pourcentages simples — les pourcentages CSS sur des éléments HTML n'ont ni le problème de fiabilité de `calc()` en attribut SVG, ni de risque de déformation par scaling
- Tests : `CaBarChartClient.test.tsx` réécrit pour la nouvelle structure DOM (absence de SVG, positions en % sans `calc()`, largeur fixe de la colonne d'échelle)

### 2026-09-10 — Fix : régression du bar chart (barres invisibles, collées à gauche) causée par calc() en attribut SVG
- **Cause du fix précédent défaillant** : `calc()` avec parenthèses imbriquées + multiplication (`calc(40px + (100% - 40px) * 0.5 + 2px)`) en attribut de présentation SVG (`x`, `width` sur `<rect>`) n'est pas fiable selon les navigateurs — contrairement à un `calc()` simple (%+px) qui fonctionnait déjà avant. Les barres retombaient toutes à une position invalide (~0), collées à gauche juste après l'échelle
- `CaBarChartClient.tsx` réécrit sans aucun `calc()`/`%` dans les attributs SVG : coordonnées internes fixes (`viewBox="0 0 480 222"`, `preserveAspectRatio="none"`) exprimées en nombres simples (x, width, etc.), le SVG s'étirant ensuite en CSS pour remplir son conteneur — approche standard pour un graphique SVG responsive, qui élimine ce problème à la racine plutôt que de continuer à contourner les limites de `calc()` en attribut
- Tests : `CaBarChartClient.test.tsx` mis à jour (coordonnées numériques réelles vérifiées, plus de `calc()`/`%` dans aucun attribut)

### 2026-09-10 — Vraie marge pour l'échelle du bar chart + fix hydratation PieChart
- **Retour utilisateur** : le fix précédent (réordonnancement z-index) ne convenait pas — l'échelle doit avoir sa propre place géométrique, le 1er mois démarrant à droite de celle-ci, pas seulement "peint par-dessus"
- `CaBarChartClient.tsx` : nouvelle marge `LEFT_MARGIN` (40px) dédiée à l'échelle Y — les 12 barres, leurs libellés de mois et les lignes de grille sont désormais calculés sur l'aire `(100% - 40px)` à droite de cette marge (via `calc()`), au lieu de partir de x=0% et chevaucher la zone de l'échelle
- **Fix hydratation** (erreur console signalée) : `MoisLoyersClient.tsx` (`PieChart`/`arc()`) — `Math.cos`/`Math.sin` produisaient un dernier chiffre de précision différent entre le rendu serveur et le rendu client sur le path SVG du camembert, cassant l'hydratation React. Coordonnées désormais arrondies à 4 décimales avant d'être insérées dans le path
- Tests : `CaBarChartClient.test.tsx` (barres jamais dans la zone de l'échelle), `MoisLoyersClient.test.tsx` (nouveau — précision du path SVG, reproduit le cas réel signalé 8420/1325)
- **Note** : la correction manuelle de la date de Renard (41 ans) a été faite directement par l'utilisateur via le champ "Entrée" éditable — rien à faire côté code

### 2026-09-10 — Fix : échelle du CA masquée par la barre de janvier + anomalie 41 ans (Renard)
- **Échelle masquée** : les libellés de l'axe Y (`CaBarChartClient.tsx`) étaient dessinés avant les barres dans le SVG — la barre de janvier, qui démarre exactement à leur emplacement (x≈2px, juste sous la zone x=0-36 réservée à l'échelle), les recouvrait visuellement dès qu'elle était assez haute. Libellés désormais dessinés après les barres (peints par-dessus, jamais masqués) ; les lignes de grille (repère discret) restent dessinées derrière
- **Durée moyenne d'occupation absurde (41 ans, bâtiment Renard)** : donnée en base incorrecte, pas un bug de calcul — l'unique bail de Renard (appt 84, Isabelle Thaille) a `move_in_inspection_date = 1985-08-01` alors que `signing_date = 2015-08-01` (confirmé par lecture directe en base) : erreur de saisie de 30 ans. Correction de la donnée **bloquée par le mode automatique** (écriture directe en base refusée) — à corriger via le champ "Entrée" éditable sur `/admin/apartments/84`, ou en autorisant explicitement l'action
- Tests : `CaBarChartClient.test.tsx` (ordre de dessin échelle/barres, échelle toujours visible avec une barre dominante)

### 2026-09-10 — Tableau de bord : CA avant Indicateurs, filtres partagés, fix troncature du bar chart
- **Ordre** : bloc "CA encaissé — {année}" déplacé avant le bloc "Indicateurs {année}"
- **Filtres partagés** : les filtres "Affichage" (Loyers CC/HC) et "Bâtiment", auparavant internes au bar chart, sont remontés dans un nouveau composant `DashboardAnnualClient.tsx` qui pilote à la fois le graphique et les 3 indicateurs annuels :
  - "CA encaissé YTD" suit le mode CC/HC et les bâtiments sélectionnés
  - "Taux d'occupation moyen" et "Durée moy. d'occupation" suivent les bâtiments sélectionnés (le mode CC/HC ne les affecte pas, non monétaires)
  - `lib/adminData.ts` : nouvelles fonctions `getOccupationRateByBuildingMonth()` et `getLeaseDurationsByBuilding()` (données par bâtiment nécessaires au filtrage) ; `getDashboardStats()` allégée de `caYtd`/`tauxOccupationMoyen`/`dureeMoyenneAns`, recalculés côté client à partir de ces nouvelles données (plus filtrables autrement)
  - `lib/dashboardStats.ts` (nouveau, fonctions pures) : `computeCaYtd`, `computeOccupationRate` (moyenne des ratios mensuels, pas ratio de la somme — reproduit la logique SQL d'origine), `computeAverageDurationYears`
  - `components/admin/StatCard.tsx` extrait (était dupliqué localement dans `page.tsx`)
- **Fix troncature** : les valeurs affichées au-dessus des barres les plus hautes du bar chart (`CaBarChartClient.tsx`) étaient positionnées à y≈-3, hors du SVG donc invisibles. Ajout d'une marge de 14px en haut (contenu du graphique déplacé via `<g transform="translate(0,14)">`) — `CaBarChartClient` ne gère plus son propre état de filtres, piloté par props (`mode`, `selectedBuildings`) depuis `DashboardAnnualClient`
- Tests : `dashboardStats.test.ts`, `CaBarChartClient.test.tsx`, `DashboardAnnualClient.test.tsx`
- **Fix incidental** : `apartmentStatus.test.ts` avait une deuxième date codée en dur (`2026-09-10`) devenue passée avec le temps — même correction que la fois précédente (date calculée relativement à aujourd'hui)

### 2026-08-28 — Tableau de bord, fiche appartement (dates éditables), page Actions (tri)
- **Tableau de bord** : titre "Tableau de bord annuel" déplacé juste avant "Indicateurs {année}" (n'est plus le titre de toute la page, seulement de la section KPIs annuels)
- **Fiche appartement** :
  - Bloc Locataire : "Départ prévu" renommé en "Sortie" (uniformisé avec le renommage précédent de "Départ")
  - Bloc Bail : "Signature" renommé en "Début" ; "Début" et "Fin" (signing_date/end_date) sont désormais éditables au clic, comme "Entrée" (move_in_inspection_date)
  - `components/admin/EditableMoveInDate.tsx` généralisé en `EditableLeaseDate.tsx` (prop `field`) plutôt que dupliqué trois fois — une seule action serveur `updateLeaseDateAction(leaseId, aptNumber, field, value)` avec liste blanche des champs autorisés, remplace `updateMoveInDateAction`
- **Page Actions** : tri au clic sur chaque en-tête de colonne (Titre, Appartement — tri numérique et non alphabétique —, Locataire/candidat, Owner, Date limite), tri par défaut sur Date limite croissante ; liste déroulante "Owner (tous)" supprimée
- Tests : `EditableLeaseDate.test.tsx` (remplace `EditableMoveInDate.test.tsx`, cas pour les 3 champs), `actions.test.ts` (`updateLeaseDateAction`), `AdminActionsTable.test.tsx` (tri, absence du filtre Owner)

### 2026-08-28 — Page Actions : retrait de la colonne "Date de création"
- **Note** : cet item est apparu dans `SPEC.md` en cours de session, après les deux précédents — traité dans la foulée
- `components/admin/AdminActionsTable.tsx` : colonne "Date de création" retirée du tableau (en-tête + cellule) ; le champ `createdAt` reste dans le type `AdminAction`/la donnée, seul l'affichage change
- Tests : `AdminActionsTable.test.tsx` (colonne absente, "Date limite" toujours présente)

### 2026-08-28 — Fusion de "Mois en cours" dans le Tableau de bord
- `app/admin/page.tsx` : contenu de `/admin/mois` (occupation, boutons de génération des loyers, loyers du mois, départs à 30 jours) déplacé en 1ère position, avant les KPIs annuels existants
- `app/admin/mois/page.tsx` : page vidée de son contenu, ne fait plus que rediriger vers `/admin` (liens/favoris existants toujours fonctionnels)
- `components/admin/AdminNavbar.tsx` : lien "Mois en cours" retiré du menu
- Tests : `AdminNavbar.test.tsx` mis à jour (lien retiré des assertions + nouveau test confirmant son absence)

### 2026-08-28 — Fiche appartement : réorganisation du bloc Bail et des colonnes
- `lib/adminData.ts` (`getAdminApartmentDetail`) : ajout de `end_date` (absent jusqu'ici)
- `app/admin/apartments/[number]/page.tsx` :
  - Bloc "Bail" déplacé de la colonne de gauche vers la colonne de droite, juste avant "État des lieux" ; affiche désormais aussi la date de signature et la date de fin
  - Bloc Locataire : libellé "Départ" renommé en "Sortie" (le libellé "Départ prévu", distinct, inchangé)
  - Bouton "Saisir un préavis de départ" et case "Listing republié" déplacés du bloc "Actions" (supprimé, devenu vide) vers le bloc "Bail"
  - Bouton "Générer mail arrivée" déplacé du bloc "Bail" vers le bloc "État des lieux"
  - Case "Attestation d'assurance fournie" déplacée du bloc "Bail" vers le bloc "Documents", juste après "Caution payée ?"

### 2026-08-28 — Fix : pièces jointes "obligatoires" jamais réellement vérifiées (candidature Anaëlle DANGLOT-NAKACHE reçue sans aucune pièce)
- **Cause** : l'astérisque rouge sur "Identité"/"Revenus" dans le formulaire de candidature n'était que visuel — ni `canSubmit` (client) ni `createCandidateAction` (serveur) ne vérifiaient la présence des fichiers. Un candidat pouvait soumettre son dossier sans aucune pièce jointe
- `components/CandidateForm.tsx` : `canSubmit` bloque désormais réellement tant que les pièces obligatoires ne sont pas jointes (identité candidat toujours ; revenus candidat si pas de garant ; identité + revenus garant si garant déclaré) ; messages ajoutés à la checklist "Pour activer le bouton d'envoi" ; garde-fou supplémentaire dans `handleSubmit`
- `app/candidater/actions.ts` : même validation côté serveur (défense en profondeur — la validation client seule est insuffisante, cf. `AGENTS.md`), rejetée **avant** toute création en base (candidat/candidature), pour ne plus jamais accepter un dossier incomplet même en cas de bug JS ou d'appel direct de l'action
- Tests : `CandidateForm.test.tsx` (bouton désactivé + messages tant que les pièces manquent, activé une fois jointes), `src/app/candidater/actions.test.ts` (nouveau — reproduit le bug exact et vérifie qu'aucune ligne `candidates` n'est créée sans pièce)

### 2026-08-17 — Fix (stopgap) : crash "This page couldn't load" à la soumission d'une candidature avec pièces jointes volumineuses
- **Signalé** : soumission d'un dossier de candidature avec garant (pièce d'identité + fiches de paie + avis d'imposition, 6,8 Mo au total) → page blanche navigateur, sans message d'erreur applicatif
- **Cause** : Vercel impose une limite plateforme **stricte et non configurable de 4,5 Mo** sur le corps d'une requête Server Action, indépendante de `next.config.ts`. Le formulaire affichait une limite de 18 Mo (jamais la vraie limite en production) ; au-delà de 4,5 Mo, la requête est rejetée par l'infrastructure avant d'atteindre le code de l'action — d'où l'absence de message exploitable et le crash générique du navigateur
- `components/CandidateForm.tsx` : `MAX_FILE_BYTES` et `MAX_TOTAL_BYTES` abaissés à 4 Mo (marge de sécurité sous la limite réelle ≈ 4,5 Mo) ; messages d'erreur corrigés pour référencer dynamiquement ces constantes (contenaient encore "5 Mo" en dur, désynchronisé)
- `next.config.ts` : `serverActions.bodySizeLimit` aligné de `20mb` (trompeur, sans effet réel sur Vercel) à `4.5mb`
- Tests : `CandidateForm.test.tsx` (rejet d'un fichier > 4 Mo avec le bon message, indicateur de poids affichant la vraie limite)
- **Limite assumée de ce stopgap** : un dossier candidat légitime avec plusieurs documents volumineux (ex. celui qui a déclenché ce bug) peut encore dépasser 4 Mo au total et être refusé — proprement cette fois, avec message clair, mais refusé quand même. Le fix correct (upload direct navigateur → stockage, contournant la limite Vercel) reste à faire si le besoin se confirme

### 2026-08-17 — Fix : 404 sur /admin/apartments/1 (build de vérification en conflit avec le serveur actif)
- **Signalé** : 404 sur `/admin/apartments/1` alors que l'appartement existe bien en base — confirmé via appel direct de `getAdminApartmentDetail('1')` (données valides) et via requête HTTP authentifiée (vraie 404 Next.js, pas un souci d'auth/données)
- **Cause** : `npm run build` (exécuté à chaque livraison pour validation) écrit dans `.next`, le même dossier que le serveur `next dev`/`next start` de l'utilisateur en cours d'exécution — désynchronise son état en mémoire des fichiers sur disque, cassant certaines routes dynamiques
- `next.config.ts` : `distDir` lit désormais `process.env.BUILD_DIST_DIR` (no-op si absent — aucun changement pour le dev/prod réels ni pour Vercel)
- `.gitignore` : ajout de `/.next-verify/`
- **Process à partir de maintenant** : les builds de vérification utilisent `BUILD_DIST_DIR=.next-verify npm run build` (jamais `npm run build` nu) pour ne plus jamais toucher au `.next` du serveur actif

### 2026-07-29 — Fiche appartement : date d'entrée éditable au clic
- `components/admin/EditableMoveInDate.tsx` (nouveau) : clic sur la date "Entrée" → input `type="date"` inline, sauvegarde au blur/Entrée, annulation avec Échap ou si la date est inchangée ; état optimiste avec retour en arrière + message d'erreur si l'action échoue
- `app/admin/apartments/[number]/actions.ts` : nouvelle action `updateMoveInDateAction(leaseId, aptNumber, moveInDate)` — met à jour `leases.move_in_inspection_date`
- `app/admin/apartments/[number]/page.tsx` : la date "Entrée" est éditable uniquement si le bail n'est pas archivé (cohérent avec le reste de la page — "consultation uniquement" une fois archivé) ; reste en lecture seule sinon
- Tests : `EditableMoveInDate.test.tsx` (nouveau), cas ajoutés dans `actions.test.ts`
- **Non traité** : la modification de cette date ne recalcule pas le loyer prorata (basé sur `signing_date`, une colonne distincte) ni aucun autre champ dérivé — pas mentionné dans la demande

### 2026-07-29 — Paiements : colonnes Libellé/Note interverties + retrait du tableau "Transactions"
- `components/admin/LinxoTable.tsx` : colonnes "Libellé" et "Note" interverties (Note passe juste après Montant, Libellé juste avant Source) — chaque colonne garde son propre comportement (Libellé toujours visible, Note masquée en dessous de `md`)
- Page `/admin/payments` : suppression du second tableau ("Transactions", table `transactions` distincte de `linxo_transactions`), devenu inutile — `components/admin/PaymentsClient.tsx` supprimé, `getAllTransactions`/`AllTransactionRow` retirés de `lib/adminData.ts` (plus aucun appelant)
- Tests : `LinxoTable.test.tsx` (ordre Libellé/Note, valeurs affichées à la nouvelle position)

### 2026-07-29 — Paiements : colonne Validé en 1ère position + Description sur plusieurs lignes
- **Demande** : le tableau des transactions Linxo obligeait à scroller horizontalement jusqu'à la colonne Validé, tout à droite, pour valider chaque ligne pendant qu'on descend la liste
- `components/admin/LinxoTable.tsx` : colonne "Validé" déplacée en 1ère position (en-tête + cellule, `<thead>` et `<tbody>`) ; colonne "Description" passe à la ligne (`whitespace-normal break-words`, largeur bornée `max-w-[280px]`) au lieu d'être tronquée avec ellipse — nouveau prop `wrap` sur `EditableCell`, activé uniquement pour cette colonne (Fournisseur reste tronqué)
- Tests : `LinxoTable.test.tsx` (ordre des colonnes, retour à la ligne de Description, non-régression du troncage des autres colonnes éditables)
- **Fix incidental** : `apartmentStatus.test.ts` utilisait une date codée en dur (`2026-08-01`) devenue passée avec l'avancée du temps, faisant échouer la suite — remplacée par une date calculée relativement à aujourd'hui

### 2026-07-29 — Fix : dossier Drive candidat→locataires jamais déplacé (autre erreur silencieuse)
- **Signalé** : après "Bail signé" pour le candidat appt 12 (D'Almeida), le dossier n'apparaît pas dans Drive locataires
- `lib/quittance.ts` (`moveCandidateFolderToTenants`) : deux `return` silencieux remplacés par des `throw` — env `GDRIVE_CANDIDATES_FOLDER_ID`/`GDRIVE_TENANTS_FOLDER_ID` manquant, et dossier source introuvable. Avant, ces cas ne remontaient absolument rien (ni erreur ni warning), même après le fix de découplage de la veille — le `catch` autour de l'appel ne capture que ce qui *throw*
- **Cause probable pour D'Almeida** : la requête de recherche du dossier source utilisait encore l'ancien code non corrigé (voir point suivant — déploiement en retard)

### 2026-07-29 — Découplage bail/webhook/Gmail/contacts + fin des erreurs silencieuses
- **Suite du fix D'Almeida** : même corrigé, le couplage restait fragile — une panne de génération du bail (n'importe laquelle, pas seulement l'apostrophe) aurait de nouveau bloqué le webhook Docusign et le brouillon Gmail, sans aucun message
- `app/admin/mise-en-location/candidats/[id]/actions.ts` (`updateApplicationStatusAction`) : les 4 actions best-effort après acceptation (bail, webhook Make.com, brouillon Gmail, contacts Google) ont chacune leur propre `try/catch` indépendant — l'échec de l'une n'empêche plus les autres d'être tentées. Chaque échec est ajouté à un tableau `warnings: string[]` retourné par l'action (remplace `irlWarning?: string`, qui n'était qu'un cas particulier)
- Même traitement pour `signLeaseAction` (déplacement du dossier Drive candidat → locataires)
- `CandidateActions.tsx` : affiche une bannière par warning (au lieu du seul avertissement IRL)
- `AGENTS.md` : nouvelle règle DEV — interdiction des `catch` silencieux, y compris pour les actions best-effort ; chaque action indépendante doit avoir son propre `try/catch` (ne pas imbriquer B dans le `try` de A)
- Tests : `actions.test.ts` (régression explicite du bug D'Almeida : webhook + Gmail toujours appelés même si le bail échoue), `CandidateActions.test.tsx`

### 2026-07-29 — Fix : bail/webhook/Gmail non générés pour un candidat au nom à apostrophe
- **Signalé** : candidat accepté pour l'appt 12 (Emmanuel D'Almeida) sans brouillon Gmail ni bail Docusign
- **Cause racine confirmée en conditions réelles** : les requêtes Google Drive API (`files.list` avec `q: ... name = '${nom}' ...`) n'échappaient pas les apostrophes. Pour "D'ALMEIDA", la requête devient syntaxiquement invalide → l'API Drive répond `Invalid Value` → `generateBailAndUploadToDrive()` lève une exception → dans `updateApplicationStatusAction`, le webhook Make.com (qui crée l'enveloppe Docusign) et le brouillon Gmail sont imbriqués **dans le même bloc try** que la génération du bail, donc jamais exécutés (silencieusement absorbé par le catch "non-bloquant")
- `lib/quittanceUtils.ts` : nouvelle fonction pure `escapeDriveQueryValue()` (échappe `'` en `\'`)
- `lib/quittance.ts` : appliquée aux 4 requêtes Drive concernées (`findTenantFolder`, `getOrCreateFolder`, `moveCandidateFolderToTenants`, `generateBailAndUploadToDrive`)
- Tests : `src/lib/quittanceUtils.test.ts` (nouveaux cas, dont la reproduction exacte "D'ALMEIDA")
- **Non traité ici** : le fait que l'échec de `generateBailAndUploadToDrive` bloque aussi le webhook/Gmail (couplage des 3 étapes dans un seul try) reste un problème structurel à part, non corrigé dans ce commit — cf. `AUDIT_DETTE_TECHNIQUE.md`

### 2026-07-28 — Bail : alerte si l'IRL utilisé est dépassé
- **Cause du signalement** : lors de la génération d'un bail, l'IRL affiché avait 2 trimestres de retard (4e trimestre 2025 au lieu du 2e trimestre 2026 attendu) sans qu'aucun signal ne le remonte
- `lib/quittanceUtils.ts` (nouveau, fonctions pures) : `getExpectedIrlQuarter()` calcule le dernier trimestre IRL qui devrait déjà être publié par l'INSEE selon son calendrier de publication (mi-avril/juillet/octobre/janvier) ; `parseIrlLabel()` parse un libellé du type "2e trimestre 2026" ; `checkIrlFreshness()` compare et retourne un message d'alerte si l'IRL utilisé est antérieur à celui attendu (best-effort : pas d'alerte si le libellé n'est pas reconnu, ex. valeur fixée manuellement au format libre)
- `lib/quittance.ts` : `generateBailAndUploadToDrive()` appelle `checkIrlFreshness()` sur l'IRL retenu (variables d'env `BAIL_IRL_DATE`/`BAIL_IRL_VALUE` ou API INSEE) — logge un `console.warn` et expose désormais `irlWarning?: string` dans son retour
- `app/admin/mise-en-location/candidats/[id]/actions.ts` : `updateApplicationStatusAction()` propage `irlWarning` dans son retour
- `app/admin/mise-en-location/candidats/[id]/CandidateActions.tsx` : bannière d'alerte affichée sous "Candidat retenu" quand `irlWarning` est renvoyé après le clic sur "Choisir"
- Tests : `src/lib/quittanceUtils.test.ts` (nouveaux cas, dont la reproduction exacte du bug signalé), `actions.test.ts` (propagation d'`irlWarning`, y compris en cas d'échec de génération du bail), `CandidateActions.test.tsx` (nouveau)
- **Limite assumée** : alerte seulement, pas de blocage de l'acceptation — conforme à la demande ("au moins un message d'alerte")

### 2026-07-28 — Fix : l'appel API INSEE pour l'IRL ne fonctionnait jamais
- **Découvert en vérifiant le point ci-dessus** : `.env.local` fixait `BAIL_IRL_DATE`/`BAIL_IRL_VALUE` en dur (prioritaires sur l'appel API), et la valeur était déjà dépassée (1er trimestre 2026 au lieu du 2e trimestre 2026 publié depuis le 15/07) — retirés de `.env.local` pour que l'API fasse foi
- **Bug plus profond** : même sans cet override, `fetchIrlFromInsee()` (`lib/quittance.ts`) ne fonctionnait pas — son regex cherchait des attributs `ObsDimension`/`ObsValue` (`value="..."`) qui n'existent pas dans la réponse réelle de l'API SDMX INSEE (attributs `TIME_PERIOD`/`OBS_VALUE`, vérifié par un appel direct à l'API). Le parsing échouait donc systématiquement (`Format INSEE inattendu`), silencieusement absorbé par le `catch` existant (`irl_date`/`irl_value` mis à `''`)
- `lib/quittanceUtils.ts` : parsing extrait dans `parseInseeIrlXml()` (fonction pure, testable), avec les bons noms d'attributs
- `lib/quittance.ts` : `fetchIrlFromInsee()` délègue à `parseInseeIrlXml()`
- Tests : `src/lib/quittanceUtils.test.ts` — fixture reprenant la vraie réponse de l'API (T2 2026, 148,37)

### 2026-07-26 — Actions : "edl à envoyer" pointe vers le bail concerné
- `lib/adminData.ts` : `getEdlToSendActions` génère désormais `linkUrl` avec `?lease={l.id}` en plus du numéro d'appartement — nécessaire car l'EDL doit être envoyé avant le début du bail, donc le bail concerné n'est pas forcément celui affiché par défaut sur la fiche appartement (`getAdminApartmentDetail` sait déjà résoudre un bail précis via ce paramètre)

### 2026-07-25 — Actions : suppression du texte "(en retard)"
- `components/admin/AdminActionsTable.tsx` : retrait du libellé "(en retard)" à côté de la date limite — la couleur rouge suffit
- `src/components/admin/AdminActionsTable.test.tsx` : tests adaptés (vérifient la classe `text-red-600` au lieu du texte)

### 2026-07-25 — Actions : possibilité de résoudre "date d'edl d'entrée à déterminer"
- `supabase/migrations/20260725_move_in_date_confirmed.sql` — ⚠️ à exécuter manuellement (pas de connexion Postgres directe ni RPC DDL) : `leases.move_in_date_confirmed_at`
- `lib/adminData.ts` : `getEntryEdlDateToConfirmActions` exclut désormais les baux où `move_in_date_confirmed_at IS NOT NULL` ; `AdminApartmentDetail`/`getAdminApartmentDetail` exposent `lease_move_in_date_confirmed`
- `app/admin/apartments/[number]/actions.ts` : nouvelle action `updateMoveInDateConfirmedAction`
- `components/admin/MoveInDateConfirmedCheckbox.tsx` (nouveau, même pattern que `EdlSentCheckbox`/`ListingPublishedCheckbox`) — affichée sur la fiche appartement uniquement quand `signing_date = move_in_inspection_date` (donc exactement quand l'action est active)
- Tests ajoutés : `MoveInDateConfirmedCheckbox.test.tsx`, cas dans `actions.test.ts` (apartments)
- **Demande initiale** : supprimer les alertes "date d'edl d'entrée à déterminer" pour tous les baux sauf l'appartement 31 (locataire Nahe Massot Confais) — traité via un backfill ciblé sur cette nouvelle colonne, cf. commande exécutée séparément

### 2026-07-25 — Fix : décalage d'un jour sur les dates affichées (fuseaux en retard sur UTC)
- **Cause** : `new Date("YYYY-MM-DD")` sans heure est toujours interprété comme minuit UTC — pour un visiteur dans un fuseau en retard sur UTC (ex. Ottawa, UTC-4/-5), ça affiche la veille. Règle déjà documentée dans `BUSINESS_RULES.md` (toujours ajouter `T12:00:00`) mais pas appliquée partout
- **10 occurrences corrigées** : `apt.move_in_date` (fiche appartement — bug signalé, ex. 01/08 affiché 31/07), `lib/apartmentStatus.ts` (calcul partagé de `availableFrom`, utilisé par le site public et les écrans admin), `lib/adminData.ts` (`days_until` des départs à venir — affectait aussi un calcul, pas seulement l'affichage), `app/admin/mois/page.tsx`, `components/admin/ApartmentsClient.tsx`, `app/admin/apartments/page.tsx`, `components/admin/LinxoTable.tsx`, `components/admin/PaymentsClient.tsx`, `app/admin/apartments/[number]/page.tsx` (transactions Linxo + date d'encaissement du loyer)
- `src/lib/apartmentStatus.test.ts` (nouveau, premier test pour ce fichier partagé) : 8 tests, dont un reproduisant exactement le cas signalé (sortie le 2026-08-01 → ne doit jamais afficher le 31/07)

### 2026-07-25 — Actions : nouvelle action "date d'EDL d'entrée à déterminer"
- Déclenchée quand `leases.signing_date = leases.move_in_inspection_date` (la date d'emménagement n'a jamais été confirmée/ajustée après la signature) — 9 baux concernés actuellement
- Owner `proprietaire`, date de création = passage au statut `signed` (même règle que assurance/caution/EDL à envoyer), date limite = création + 3 jours (règle par défaut) — **à confirmer**, non précisés explicitement dans la demande
- `lib/adminData.ts` : `getEntryEdlDateToConfirmActions()`, ajoutée à `getAdminActions()` (9ᵉ type d'action)

### 2026-07-25 — Actions : date de création = passage au statut "signed" (assurance, caution, EDL)
- **Constat** : ni `leases` ni `candidate_applications` ne traçaient la date à laquelle une candidature passe au statut `signed` — `leases` n'a même pas de colonne de création générique, et rien ne reliait un bail à sa candidature d'origine
- `supabase/migrations/20260725_lease_signed_at_tracking.sql` — ⚠️ à exécuter manuellement (pas de connexion Postgres directe ni RPC DDL) : `leases.candidate_application_id` (lien vers la candidature) + `candidate_applications.signed_at`
- `app/admin/mise-en-location/candidats/[id]/actions.ts` — `signLeaseAction` : renseigne `candidate_application_id` à la création du bail et `signed_at` au passage du statut à `signed`
- `lib/adminData.ts` : les 3 requêtes "attestation d'assurance non reçue", "caution non reçue" et "edl à envoyer" utilisent désormais `COALESCE(candidate_applications.signed_at, leases.signing_date)` comme date de création (repli sur `signing_date` pour les baux créés avant l'ajout du lien, faute de valeur connue) — fallback `.catch(() => [])` tant que la migration n'est pas appliquée
- Tests ajoutés à `src/app/admin/mise-en-location/candidats/[id]/actions.test.ts` pour `signLeaseAction` (candidate_application_id, signed_at)
- **Baux existants** : sans backfill, `signed_at` sera `NULL` pour tous les baux créés avant cette migration → repli automatique sur `signing_date` (comportement identique à avant pour l'historique)

### 2026-07-24 — Actions : lien vers la vraie destination (appartement ou candidat)
- `lib/adminData.ts` : ajout de `linkUrl` au type `AdminAction`, calculé par requête — `/admin/apartments/{number}` pour 6 des 8 types d'actions, `/admin/mise-en-location/candidats/{application_id}` pour "candidatures à approuver ou refuser" et "bail en attente de signature"
- `components/admin/AdminActionsTable.tsx` : le lien clique désormais sur le **titre** de l'action (pointant vers `linkUrl`) plutôt que sur la colonne "Appartement" (qui redirigeait toujours vers la fiche appartement même quand ce n'était pas la bonne destination)
- `src/components/admin/AdminActionsTable.test.tsx` : tests ajoutés vérifiant `linkUrl` pour le cas appartement et le cas candidat

### 2026-07-24 — Nouveau tableau de bord des actions (/admin/actions)
- **8 types d'actions** calculées à la volée (pas de table stockée) à partir de l'état déjà en base — chaque action disparaît automatiquement dès que le champ sous-jacent change :

  | Titre | Owner | Déclencheur | Création | Échéance |
  |---|---|---|---|---|
  | Attestation d'assurance non reçue | locataire | `leases.insurance_attestation = false` | `signing_date` | `move_in_inspection_date` |
  | Caution non reçue | locataire | `leases.deposit_paid = false` | `signing_date` | `move_in_inspection_date` |
  | Loyer à payer | locataire | `rents.amount_received IS NULL` | `rents.created_at` | 12 du mois du loyer |
  | EDL à envoyer | propriétaire | `leases.edl_sent_at IS NULL` | `signing_date` | `move_in_inspection_date - 7j` |
  | Candidatures à approuver ou refuser | propriétaire | `candidate_applications.status = 'pending'` | `created_at` | `created_at + 1j` |
  | Bail en attente de signature | candidat | `candidate_applications.status = 'accepted'` | `accepted_at` | `accepted_at + 1j` |
  | Caution à restituer | propriétaire | départ effectué, `leases.deposit_returned = false` | `move_out_inspection_date` | `move_out_inspection_date + 1 mois` |
  | Annonce à publier | propriétaire | `leases.listing_published_at IS NULL` | `notice_given_at` | `move_out_inspection_date - 7j` |

- `supabase/migrations/20260724_admin_actions_dashboard.sql` — ⚠️ à exécuter manuellement (pas de connexion Postgres directe ni RPC DDL) : 4 nouvelles colonnes — `leases.edl_sent_at`, `leases.notice_given_at`, `leases.listing_published_at`, `candidate_applications.accepted_at`
- `lib/adminData.ts` : `getAdminActions()` (+ type `AdminAction`/`AdminActionOwner`) — 8 requêtes composées via `Promise.all`, triées par date limite. Les requêtes sur les 3 colonnes `leases.*` neuves et sur `accepted_at` ont un fallback `.catch(() => [])` pour ne pas casser le tableau de bord tant que la migration n'a pas été appliquée
- `app/admin/apartments/[number]/actions.ts` : `savePreavisAction` renseigne `notice_given_at` au premier préavis seulement (jamais écrasée ensuite) ; nouvelles actions `updateEdlSentAction`/`updateListingPublishedAction`
- `app/admin/mise-en-location/candidats/[id]/actions.ts` : `updateApplicationStatusAction` renseigne `accepted_at` quand le statut passe à `accepted`
- `components/admin/EdlSentCheckbox.tsx`, `components/admin/ListingPublishedCheckbox.tsx` (nouveaux) — cases à cocher sur la fiche appartement, même pattern que `InsuranceCheckbox`/`DepositPaidCheckbox`
- `app/admin/actions/page.tsx` + `components/admin/AdminActionsTable.tsx` (nouveaux) — tableau trié par échéance, filtre par owner, mise en évidence des actions en retard
- `components/admin/AdminNavbar.tsx` : entrée "Actions" ajoutée à la nav admin
- Tests (nouveaux) : `EdlSentCheckbox.test.tsx`, `ListingPublishedCheckbox.test.tsx`, `AdminActionsTable.test.tsx`, cas ajoutés à `actions.test.ts` (apartments) et nouveau `actions.test.ts` (candidats/[id]) pour `notice_given_at`/`accepted_at`/les 2 nouvelles actions

### 2026-07-24 — Fix : /recap et fiche appartement affichaient tous les logements comme disponibles
- **Cause racine** : `app/recap/page.tsx` et `app/apartments/[number]/page.tsx` utilisaient le client Supabase anon (`lib/supabase.ts`) avec un embed `leases(move_out_inspection_date)`. La migration `20260419_reenable_rls_all_tables.sql` a supprimé la policy publique "Public can read leases" (correction de sécurité — les baux contiennent loyer, caution, dates de signature) sans la remplacer par un accès public restreint. Résultat : `leases` renvoyait systématiquement `[]` pour le rôle anon, donc `getApartmentStatus([])` retournait toujours `'available'`, peu importe l'occupation réelle
- **Fix** : les deux pages utilisent désormais `runSqlAdmin` (RPC `run_sql`, `SECURITY DEFINER`, contourne RLS) au lieu du client anon — même pattern déjà utilisé par `app/page.tsx` (page d'accueil), qui n'était donc pas affectée par ce bug
- Pas de nouvelle policy RLS ajoutée : rouvrir un accès public à la table `leases` réexposerait loyer/caution/dates de signature de tous les baux via l'API REST Supabase, ce qui était précisément ce que la migration de sécurité visait à empêcher
- Aucun test existant sur ces 2 pages (pages serveur Next.js sans logique pure extractible testée séparément)

### 2026-07-23 — buildings.charges_model : modèle de charges par immeuble (3 catégories)
- `supabase/migrations/20260723_buildings_charges_model.sql` — ⚠️ à exécuter manuellement (pas de connexion Postgres directe ni RPC DDL) : ajoute `buildings.charges_model` (`forfait_total` / `forfait_partiel` / `reel`), backfill des 4 immeubles : Moulinet=forfait_total, Vieux Palais=forfait_partiel, Bons Enfants=forfait_partiel, Renard=reel
- **Distinct de** `apartment_installation.charges_type` (relevé de compteurs pour l'EDL) — deux concepts différents malgré le nom proche, ne pas confondre
- `lib/apartmentContent.ts` : `getChargesBullets` prend désormais `charges_model` (3 branches + fallback `forfait_total`) au lieu de comparer le nom d'immeuble sur une liste `AUTRES_IMMEUBLES` groupée à tort (Vieux Palais/Bons Enfants/Renard traités identiquement avant, alors que Renard est en réalité "au réel" et non "forfait sans électricité")
- `app/apartments/[number]/page.tsx` : requête étendue pour sélectionner `buildings.charges_model`
- `components/ApartmentDetail.tsx` : type `ApartmentDetailData.buildings` étendu, appel à `getChargesBullets` mis à jour
- `src/lib/apartmentContent.test.ts` : tests `getChargesBullets` réécrits pour les 3 catégories (au lieu de 2), avec un cas confirmant que `reel` et `forfait_partiel` produisent des textes différents
- **Changement fonctionnel** : la fiche appartement publique de Renard affiche maintenant un texte "charges au réel" distinct de Vieux Palais/Bons Enfants ("forfait hors électricité et internet"), au lieu du même texte générique pour les 3 immeubles

### 2026-07-23 — Statut candidature : valeur unique pour "accepted" et "rejected"
- `lib/candidateStatus.ts` (nouveau) : `CANDIDATE_STATUS_LABELS` partagée — `accepted` = "Acceptée" (au lieu de "Retenu" côté détail candidat), `rejected` = "Rejetée" (au lieu de "Refusé" côté détail candidat)
- `app/admin/mise-en-location/LettingTable.tsx`, `app/admin/mise-en-location/candidats/[id]/page.tsx` : suppression de leur `STATUS_LABELS` local divergent, import depuis `lib/candidateStatus.ts`. Les couleurs (`STATUS_COLORS`) restent locales à chaque écran (styles différents : badge de tableau vs puce d'en-tête avec bordure)
- `src/lib/candidateStatus.test.ts` (nouveau) : vérifie les 5 libellés unifiés
- **Changement fonctionnel** : `candidats/[id]/page.tsx` affichait "Retenu"/"Refusé" — un candidat avec le statut `accepted` affiche désormais "Acceptée" sur cet écran (idem "Rejetée" pour `rejected`), pour correspondre au tableau récapitulatif

### 2026-07-23 — Noms de mois FR : unification des 3 listes dupliquées
- `lib/monthLabels.ts` (nouveau) : centralise les 3 formats de noms de mois utilisés dans le projet — `MONTHS_FULL` (noms complets), `MONTHS_SHORT` (abréviations 3 lettres sans point), `MONTH_LABELS` (abréviations avec point, indexées 1-12)
- `components/admin/CaBarChartClient.tsx`, `app/admin/page.tsx` : suppression de leur `MONTHS_SHORT` local dupliqué, import depuis `lib/monthLabels.ts`
- `components/admin/QuittancesGenerator.tsx` : `MOIS` (local) supprimé, remplacé par `MONTHS_FULL` importé
- `components/VisitorForm.tsx` : `MONTHS_FR` (local) supprimé, remplacé par `MONTHS_FULL` importé
- `lib/linxoCategorization.ts` : `MONTH_LABELS` (local) supprimé, importé depuis `lib/monthLabels.ts`
- `src/lib/monthLabels.test.ts` (nouveau) : vérifie le contenu exact des 3 constantes
- Refactor pur, aucun changement de comportement (mêmes valeurs partout, `MOIS`/`MONTHS_FR` renommés en `MONTHS_FULL` pour une nomenclature cohérente)

### 2026-07-23 — TYPE_LABELS (Studio/T1-T4) : constante partagée entre ApartmentCard et ApartmentDetail
- `lib/apartmentTypeLabels.ts` (nouveau) : constante `TYPE_LABELS` (libellés bilingues FR/EN par type d'appartement)
- `components/ApartmentCard.tsx`, `components/ApartmentDetail.tsx` : suppression de la constante locale dupliquée à l'identique, import depuis `lib/apartmentTypeLabels.ts`
- `src/lib/apartmentTypeLabels.test.ts` (nouveau) : vérifie le contenu exact de la liste
- Refactor pur, aucun changement de comportement (mêmes valeurs, même logique de lookup dans les deux composants)

### 2026-07-23 — Constante EXCLUDE_BUREAU : uniformisation de l'exclusion des locaux BUREAU
- `lib/adminData.ts` : deux constantes exportées — `APARTMENT_TYPE_BUREAU = 'BUREAU'` (valeur brute) et `EXCLUDE_BUREAU` (fragment SQL `` a.type::text != 'BUREAU' ``, dérivé de la première) — remplacent 13 occurrences dispersées, dont 5 sans cast `::text` (incohérence avec la règle documentée dans `BUSINESS_RULES.md`)
- `getApartmentOptions` : la requête (`FROM apartments` sans alias) reçoit l'alias `a` pour pouvoir réutiliser `EXCLUDE_BUREAU`
- `app/page.tsx` : requête SQL brute mise à jour pour utiliser `EXCLUDE_BUREAU`
- `app/recap/page.tsx` : utilise le query-builder Supabase (`.neq('type', ...)`, pas de SQL brut) — mis à jour pour utiliser `APARTMENT_TYPE_BUREAU` au lieu du littéral `'BUREAU'`
- `src/lib/adminData.test.ts` (nouveau, premier test pour ce fichier) : vérifie la valeur de `APARTMENT_TYPE_BUREAU` et que `EXCLUDE_BUREAU` en dérive bien (source unique)

### 2026-07-23 — Unification de la liste "Statut familial" (candidature + nouveau bail)
- `lib/familyStatus.ts` (nouveau) : constante partagée `FAMILY_STATUSES` (5 valeurs : Célibataire, Marié(e), Pacsé(e), Divorcé(e), Veuf/Veuve) + type `FamilyStatus`
- `app/admin/apartments/[number]/nouveau-bail/NouveauBailForm.tsx` : supprime sa constante locale (4 valeurs, sans "Veuf/Veuve") au profit de la liste partagée — le formulaire de bail propose désormais les mêmes 5 options que la candidature publique
- `components/CandidateForm.tsx` : les 5 `<option>` codés en dur remplacés par un `.map()` sur `FAMILY_STATUSES`
- `src/lib/familyStatus.test.ts` (nouveau) : vérifie le contenu exact de la liste
- `src/app/admin/apartments/[number]/nouveau-bail/NouveauBailForm.test.tsx` (nouveau, premier test pour ce composant) : vérifie que les 5 statuts (dont "Veuf/Veuve") sont bien proposés

### 2026-07-22 — Écran Paiements : remplacement du filtre/badge "Perso" par "Renard"
- `components/admin/LinxoTable.tsx` : `SOURCE_LABELS`/`SOURCE_COLORS` — entrée `perso` remplacée par `renard: 'Renard'` (couleur violet réutilisée) ; option du filtre Source `<option value="perso">Perso</option>` remplacée par `<option value="renard">Renard</option>`
- **Contexte** : la base ne contient plus aucune transaction `source = 'perso'` (réattribuées manuellement à `renard`) ; l'UI n'affichait plus correctement les transactions Renard (badge gris par défaut, pas de filtre dédié) alors même que `lib/linxoImport.ts` reconnaît `renard` depuis un peu plus tôt cette session
- `src/components/admin/LinxoTable.test.tsx` (nouveau) : 3 tests — badge "Renard" avec la bonne couleur, présence de l'option "Renard"/absence de "Perso" dans le filtre, filtrage effectif par source

### 2026-07-22 — Import Linxo : exclusion de "perso" de la liste fermée des fichiers acceptés
- `lib/linxoImport.ts` : `KNOWN_LINXO_SOURCES` réduite à `['moulinet', 'bonsenfants', 'vieuxpalais', 'renard']` — un fichier `perso.csv` (ou variante) est désormais ignoré comme n'importe quel fichier non reconnu, au lieu d'être importé sous `source = 'perso'`
- Le filtre "Perso" reste disponible dans `components/admin/LinxoTable.tsx` (transactions déjà importées avec ce tag avant ce changement) — seule l'acceptation de **nouveaux** fichiers est concernée
- `src/lib/linxoImport.test.ts` : test "reconnaît perso" remplacé par un test confirmant l'exclusion, `KNOWN_LINXO_SOURCES` mis à jour (4 sources)

### 2026-07-22 — Import Linxo : liste fermée des fichiers acceptés, fichiers non reconnus ignorés
- `lib/linxoImport.ts` :
  - `detectSource` retourne désormais `LinxoSource | null` (au lieu de retomber sur le nom de fichier brut) — liste fermée exportée `KNOWN_LINXO_SOURCES = ['moulinet', 'bonsenfants', 'vieuxpalais', 'renard', 'perso']`
  - `importLinxoCsvs` : un fichier CSV dont le nom ne correspond à aucune source connue est désormais ignoré (aucun téléchargement, aucun insert) et génère un message explicite dans `errors` : `Fichier ignoré (nom non reconnu, attendu : moulinet, bonsenfants, vieuxpalais, renard, perso) : <nom>` — visible dans le compteur d'erreurs de `LinxoTable` et loggé en console
- `src/lib/linxoImport.test.ts` : mise à jour du test "fichier non reconnu" (retourne `null` au lieu du fallback), ajout d'un test sur `KNOWN_LINXO_SOURCES`

### 2026-07-22 — Import Linxo : reconnaissance du fichier CSV pour l'immeuble Renard
- `lib/linxoImport.ts` — `detectSource` (désormais exportée) : ajout de la branche `if (lower.includes('renard')) return 'renard'`, manquante alors que Moulinet/Bons Enfants/Vieux Palais/perso étaient déjà reconnus. Sans cette branche, un fichier Renard tombait dans le fallback générique (nom de fichier brut sans normalisation), fragilisant la déduplication par fingerprint.
- `src/lib/linxoImport.test.ts` (nouveau) : 7 tests couvrant les 5 sources reconnues (avec variantes de séparateur), la casse, et le fallback sur fichier non reconnu

### 2026-07-22 — Quittance de loyer : dates réelles de la période en cas de mois au prorata
- `lib/quittanceUtils.ts` : nouvelle fonction pure exportée et testée `computeQuittancePeriod(year, month, leaseSigningDateIso, leaseMoveOutDateIso)` — détermine les bornes réelles de la période facturée :
  - prorata d'entrée (signature ce mois-ci) : période du jour de signature au dernier jour du mois
  - prorata de sortie (fin de bail ce mois-ci) : période du 1er du mois au jour de fin du bail
  - sinon (mois plein) : du 1er au dernier jour du mois, comme avant
- `lib/quittance.ts` :
  - `QuittanceData` : 2 nouveaux champs `lease_signing_date`, `lease_move_out_date` (ajoutés à la requête `getQuittanceData`)
  - `generateQuittancePdf` : `dateDebut`/`dateFin` calculés via `computeQuittancePeriod` + `fmtShortDate` au lieu du 1er/dernier jour du mois systématique
  - Suppression de la fonction locale `daysInMonth` devenue inutilisée
- `src/lib/quittanceUtils.test.ts` : 8 nouveaux tests pour `computeQuittancePeriod` (mois plein, prorata entrée, prorata sortie, bail signé et terminé le même mois, cas limites signature/sortie le 1er/dernier jour)

### 2026-07-21 — Fix v3 : transactions Linxo — filtre uniquement par lease_id + backfill au Catégoriser
- `lib/adminData.ts` — `getLinxoTransactionsForApartment` : revenu au filtre simple `WHERE lease_id = X` (suppression de toute logique OR/tenant_name/date)
- `lib/linxoCategorization.ts` — deux corrections :
  1. Requêtes tenant/garant sans `WHERE l.move_out_inspection_date IS NULL` — tous les baux (actifs et archivés) sont désormais candidats à la reconnaissance du nom
  2. Étape de backfill ajoutée en fin de `runCategorization` : pour toutes les transactions avec `apartment_num + tenant_name` mais sans `lease_id`, la fonction calcule et écrit le bon `lease_id` (matching sur `apartment_num` + sous-chaîne `tenant_name`)
- **Action requise** : cliquer "Catégoriser" une fois en prod pour que le backfill s'exécute sur les transactions de MASSON (juin 2026, caution)

### 2026-07-21 — Création automatique de contacts Google à l'acceptation d'un candidat
- `lib/quittance.ts` : nouvelle fonction exportée `createGoogleContacts` (Google People API v1)
  - Crée un contact pour le candidat (entreprise = "Apt X")
  - Crée un contact pour le garant si présent (entreprise = "Apt X Garant")
  - Champs : nom, prénom, email, téléphone
- `app/admin/mise-en-location/candidats/[id]/actions.ts` : appel best-effort de `createGoogleContacts` lors du passage en statut `accepted`
- `scripts/get_refresh_token.py` : ajout du scope `https://www.googleapis.com/auth/contacts`
- **Prérequis activés** : People API activée dans Google Cloud Console + `GMAIL_REFRESH_TOKEN` régénéré avec le scope contacts

### 2026-07-03 — Bail : placeholders état civil bailleur
- `lib/quittance.ts` — `generateBailAndUploadToDrive` :
  - 2 nouveaux placeholders `{{etat_civil_bailleur}}` et `{{naissance_bailleur}}` dans le dict `replacements`
  - `ownerNee` ("né"/"née" selon le titre de l'owner) calculé avant le dict pour alimenter `naissance_bailleur`
  - Suppression du raw text replacement combiné "Mariée née le 02/08/1983 à Paris 15e" (remplacé par les 2 placeholders qui fonctionnent sur des lignes séparées)
- **Mise à jour requise dans les 2 templates Google Docs** : remplacer `Mariée` par `{{etat_civil_bailleur}}` et `née le 02/08/1983 à Paris 15e` par `{{naissance_bailleur}}`

### 2026-07-03 — Bouton "Générer mail arrivée" étendu à tous les bâtiments
- `app/admin/apartments/[number]/page.tsx` : suppression de la condition `building_short_name === 'Moulinet'` — le bouton `EdlEntreeEmailButton` est maintenant visible pour tous les appartements occupés (non archivés), quel que soit le bâtiment

### 2026-07-03 — Génération du bail : remplacement du texte hardcodé du template (owner réel, adresse bâtiment)
- `lib/quittanceUtils.ts` : ajout de `fmtShortDate(iso)` (YYYY-MM-DD → DD/MM/YYYY) exportée et testée
- `lib/quittance.ts` — `generateBailAndUploadToDrive` :
  - Import de `fmtShortDate` depuis `quittanceUtils`
  - Requête SQL étendue : 5 nouveaux champs owner — `phone`, `email`, `etat_civil`, `birth_date::text`, `birth_place`
  - Migration `supabase/migrations/20260703_owners_personal_data.sql` : colonnes `etat_civil TEXT`, `birth_date DATE`, `birth_place TEXT` sur `owners`
  - `batchUpdate` étendu avec 5 opérations `replaceAllText` sur le texte hardcodé du template :
    - `"9 rue du Moulinet"` → `buildings.address` (page de garde + section adresse + ACTE DE CAUTIONNEMENT)
    - `"Clémentine ALAOUI M'HAMMEDI"` → `owners.first_name + owners.last_name` (bailleur + ACTE DE CAUTIONNEMENT)
    - `"Mariée née le 02/08/1983 à Paris 15e"` → état civil + "née/né" + birth_date + birth_place (si renseignés en DB)
    - `"06 28 07 67 29"` → `owners.phone`
    - `"location.moulinet@gmail.com"` → `owners.email`
- `src/lib/quittanceUtils.test.ts` : 3 tests ajoutés pour `fmtShortDate` (happy path, null, padding zéros)
- **Actions manuelles requises** : voir Handoff QA

### 2026-07-03 — Génération du bail : bailleur dynamique, adresse logement, IRL 2026, paragraphes équipements
- `lib/quittance.ts` — `generateBailAndUploadToDrive` :
  - Requête étendue avec `LEFT JOIN owners` pour récupérer le bailleur de l'immeuble (title, first_name, last_name, personal_address)
  - 4 nouveaux placeholders bailleur : `{{civilite_bailleur}}`, `{{prenom_bailleur}}`, `{{nom_bailleur}}`, `{{adresse_bailleur}}`
  - Nouveau placeholder `{{adresse_logement}}` alimenté par l'adresse du bâtiment (`buildings.address`)
  - `{{num_appt}}` vide pour l'appartement 1000 (Vieux Palais — immeuble mono-logement)
  - 2 nouveaux placeholders paragraphes : `{{chaudiere_compteurs}}` et `{{equipements_tech}}` avec les textes mis à jour
  - IRL : variables d'env (`BAIL_IRL_DATE` / `BAIL_IRL_VALUE`) prioritaires sur l'API INSEE (auparavant c'était l'inverse)
- `.env.local` : IRL mis à jour — 1er trimestre 2026, valeur 146,60
- **Mise à jour requise dans les templates Google Docs** : ajouter les 7 nouveaux placeholders (voir Handoff QA)

### 2026-07-03 — Formulaire candidature : regex téléphone + message d'aide bouton désactivé
- `components/CandidateForm.tsx` : regex téléphone étendue pour accepter les formats avec tirets (`06-37-04-38-55`) et points (`06.37.04.38.55`) qu'iOS peut générer via l'autofill ou la saisie de contacts
- `components/CandidateForm.tsx` : ajout d'un encadré orange visible au-dessus du bouton "Envoyer ma candidature" listant exactement les conditions non remplies (date, appartement, garant, erreur de format) — plus de bouton grisé sans explication
- `src/components/CandidateForm.test.tsx` : 7 tests ajoutés (formats téléphone tirets/points/sans séparateur, message d'aide et ses conditions)

### 2026-06-22 — Recalibrage précis du PDF CERFA + ajustements texte (retour utilisateur sur un cas réel)
- `lib/quittance.ts` : coordonnées de `generateAttestationLoyerCafPdf` entièrement recalculées à partir des positions exactes extraites du flux du gabarit (et non plus d'une estimation visuelle) — toutes les croix de case à cocher tombent désormais précisément dans leur case (chambre, colocation, à jour, sous-location, hôtel, décence), et chaque texte est positionné au-dessus de sa ligne continue avec une légère marge
- `lib/quittance.ts` : objet de l'email simplifié en "Attestation de loyer CAF - Appartement {n}" (suppression de "/MSA"), corps simplifié ("... à destination de la CAF.")
- `components/admin/AttestationLoyerCafButton.tsx` : libellé du bouton renommé en "Attestation CAF"
- Tests : `src/components/admin/AttestationLoyerCafButton.test.tsx` mis à jour avec le nouveau libellé — 333 passés / 0 échoué — Build : OK

### 2026-06-22 — Génération de l'attestation de loyer CAF/MSA (CERFA 10842*07)
- `lib/templates/attestation-loyer-cerfa.pdf` (nouveau) : gabarit officiel CERFA, formulaire plat sans champs AcroForm
- `supabase/migrations/20260622_owners_siret.sql` (nouveau) : ajout de la colonne `siret TEXT` sur `owners`. **Migration à appliquer manuellement sur Supabase.**
- `lib/quittance.ts` : nouvelle section "Attestation de loyer CAF/MSA" — `getAttestationLoyerCafData(leaseId, tenantIsUpToDate)` (lecture bailleur/locataire/logement, `owner_siret` en best-effort si migration non appliquée), `generateAttestationLoyerCafPdf(data)` (surimpression sur le gabarit via `pdf-lib`, coordonnées calibrées manuellement à partir d'une grille de test ; signature du bailleur réutilisée selon le building comme pour la quittance de caution), `createGmailDraftAttestationLoyerCaf(data, pdfBytes, filename)` (brouillon Gmail avec PDF en pièce jointe, jamais envoyé directement)
- `app/admin/apartments/[number]/actions.ts` : nouvelle action `generateAttestationLoyerCafAction(leaseId, aptNumber, tenantIsUpToDate)`
- `components/admin/AttestationLoyerCafButton.tsx` (nouveau, client) : bouton "Attestation de loyer CAF/MSA", remplace le placeholder désactivé "Attestation CAF"
- `app/admin/apartments/[number]/page.tsx` : bouton intégré au bloc "Documents", `tenantIsUpToDate` dérivé du même calcul que pour l'attestation de location (`!isUnpaid`)
- Champs pré-remplis automatiquement : identité bailleur (nom, adresse, téléphone, email, SIRET — table `owners`), identité locataire, date et mois d'entrée, adresse du logement, surface, loyer (sections "mois d'entrée" et "mois de juillet", valeurs identiques), statut "à jour des loyers"
- Cases à réponse fixe (toujours identiques pour ces studios meublés à locataire unique) : chambre = non, colocation = non, sous-location = non, hôtel/pension = non, décence = oui
- Tests : `src/components/admin/AttestationLoyerCafButton.test.tsx` (nouveau, 6 tests)
- Tests : 333 passés / 0 échoués — Build : OK
- **Action manuelle requise** : appliquer la migration `20260622_owners_siret.sql`, puis renseigner `personal_address`, `phone`, `email` et `siret` sur la table `owners` si pas déjà fait

### 2026-06-22 — Remplacement du cron par un bouton "Générer mail arrivée" (SPEC.md §Page Détail d'un appartement /admin/apartments/num)
- Remplace le déclenchement automatique par cron (entrée CHANGELOG précédente) par une génération manuelle depuis la fiche appartement
- Supprimés : `app/api/cron/edl-entree-email/route.ts`, `vercel.json`, `supabase/migrations/20260622_lease_edl_entree_email.sql`, et les fonctions `getLeasesNeedingEdlEntreeEmail`/`markEdlEntreeEmailCreated` dans `lib/adminData.ts` — plus de suivi `edl_entree_email_created` en base, le brouillon peut être régénéré à la demande comme pour la quittance et l'attestation de location
- `app/admin/apartments/[number]/actions.ts` : nouvelle action `generateEdlEntreeEmailAction(tenantEmail)` — crée le brouillon Gmail via `createGmailDraftEdlEntree` (déjà existant dans `lib/quittance.ts`)
- `components/admin/EdlEntreeEmailButton.tsx` (nouveau, client) : bouton "Générer mail arrivée", désactivé si email locataire manquant, affiche la confirmation "✓ Brouillon Gmail créé"
- `app/admin/apartments/[number]/page.tsx` : bouton ajouté en fin du bloc "Bail", visible uniquement pour le building **Moulinet** et pour un bail non archivé
- Tests : `src/components/admin/EdlEntreeEmailButton.test.tsx` (nouveau, 6 tests) — affichage, désactivation sans email, succès, erreur avec nouvelle tentative possible
- Tests : 327 passés / 0 échoués — Build : OK

### 2026-06-22 — Email automatique "informations d'arrivée" après EDL d'entrée (SPEC.md §Page Détail d'un appartement /admin/apartments/num)
- `supabase/migrations/20260622_lease_edl_entree_email.sql` (nouveau) : ajout de la colonne `edl_entree_email_created BOOLEAN NOT NULL DEFAULT FALSE` sur `leases`. **Migration à appliquer manuellement sur Supabase.**
- `lib/emailFormatting.ts` : nouvelles fonctions pures exportées `EDL_ENTREE_EMAIL_SUBJECT` et `buildEdlEntreeEmailBody()` — contenu statique défini dans SPEC.md (contacts, wifi, poubelles, laveries)
- `lib/quittance.ts` : nouvelle fonction `createGmailDraftEdlEntree(tenantEmail)` — crée un brouillon Gmail (non envoyé) via `gmail.users.drafts.create`
- `lib/adminData.ts` : nouvelles fonctions `getLeasesNeedingEdlEntreeEmail()` (baux du building Moulinet dont `move_in_inspection_date = CURRENT_DATE` et email pas encore créé) et `markEdlEntreeEmailCreated(leaseId)`
- `app/api/cron/edl-entree-email/route.ts` (nouveau) : route GET — pour chaque bail éligible, crée le brouillon puis marque le bail traité ; protégée par `CRON_SECRET` si défini
- `vercel.json` (nouveau) : planning du cron quotidien (`0 6 * * *`) appelant la route ci-dessus — **nécessite que la variable d'env `CRON_SECRET` soit définie sur le projet Vercel**
- `src/lib/edlEntreeEmail.test.ts` (nouveau) : 8 tests sur `buildEdlEntreeEmailBody()` et `EDL_ENTREE_EMAIL_SUBJECT`
- Tests : 321 passés / 0 échoués — Build : OK
- **Action manuelle requise après déploiement** : appliquer la migration Supabase, définir `CRON_SECRET` dans les variables d'environnement Vercel, vérifier l'activation du cron (Vercel Hobby : 1 exécution par jour max)

### 2026-06-19 — Filtrage Linxo par lease_id (SPEC.md §Page Détail d'un appartement /admin/apartments/num)
- `supabase/migrations/20260619_linxo_lease_id.sql` (nouveau) : ajout de la colonne `lease_id UUID REFERENCES leases(id)` sur `transactions_linxo`. **Migration à appliquer manuellement sur Supabase.**
- `scripts/backfill_linxo_lease_id.sql` (nouveau) : UPDATE de rétrobackfill — lie les transactions existantes à leur bail en matchant `apartment_num` + plage de dates (`signing_date <= date <= move_out_inspection_date`). À exécuter après la migration.
- `lib/linxoCategorization.ts` : ajout de `lease_id` dans les types `TenantInfo`, `GuarantorInfo` et `CategorizedResult` ; `categorize()` maintenant exportée pour les tests unitaires ; `runCategorization()` inclut `l.id AS lease_id` dans ses requêtes et l'écrit dans `transactions_linxo` lors de la mise à jour
- `lib/adminData.ts` : `getLinxoTransactionsForApartment(aptNumber, leaseId?, fromDate?, toDate?)` — filtre par `lease_id` quand disponible (requête précise), avec fallback automatique sur le filtrage par date si la colonne n'existe pas encore (migration non appliquée)
- `app/admin/apartments/[number]/page.tsx` : passage de `apt?.lease_id` comme 2e argument à `getLinxoTransactionsForApartment` — les transactions affichées correspondent désormais au bail en cours, non à l'appartement entier
- `src/lib/linxoCategorization.test.ts` (nouveau) : 14 tests unitaires sur `categorize()` — règle locataire (happy path, description, montant, notes, accents, nom court), règle garant, règle mapping (pattern long, non-match), cas aucune correspondance et libellé null
- Tests : 313 passés / 0 échoués — Build : OK

### 2026-06-19 — Archivage conditionnel + déplacement dossier Drive (SPEC.md §Page Appartements /admin/apartments)
- `components/admin/ClosingLeaseActions.tsx` : bouton "Archiver" désactivé (`disabled`) tant que les deux cases "EDL signé" et "Caution restituée" ne sont pas toutes cochées
- `lib/quittance.ts` : nouvelle fonction exportée `moveTenantFolderToArchive(aptNumber, tenantLastName)` — cherche le dossier `{aptNum}_{NOM}` dans `GDRIVE_TENANTS_FOLDER_ID`, trouve ou crée le sous-dossier "Archive", puis déplace le dossier locataire dedans via `drive.files.update` (addParents/removeParents). Retourne `{ ok, error? }`
- `app/admin/apartments/[number]/actions.ts` : `archiveLeaseAction` récupère le nom du locataire via `runSqlAdmin` et appelle `moveTenantFolderToArchive` de façon non-bloquante (best-effort `.catch()`) après avoir mis à jour le statut en DB
- Tests : 299 passés / 0 échoués — 4 nouveaux tests sur `ClosingLeaseActions` couvrant l'état désactivé (aucune case, une seule case, les deux cases) — Build : OK

### 2026-06-19 — Sections "Baux en cours de clôture" et "Archives" (SPEC.md §Page Appartements /admin/apartments)
- `supabase/migrations/20260619_lease_closing_status.sql` (nouveau) : ajout de 3 colonnes sur la table `leases` — `status TEXT NOT NULL DEFAULT 'active'`, `edl_signed BOOLEAN NOT NULL DEFAULT FALSE`, `deposit_returned BOOLEAN NOT NULL DEFAULT FALSE`. **Migration à appliquer manuellement sur Supabase.**
- `lib/adminData.ts` : nouveaux types `ClosingLease` et `ArchivedLease` ; nouvelles fonctions `getClosingLeases()` (baux dont `move_out_inspection_date < CURRENT_DATE` et `status != 'archived'`) et `getArchivedLeases()` (baux dont `status = 'archived'`) ; extension de `AdminApartmentDetail` avec `lease_status`, `lease_edl_signed`, `lease_deposit_returned` et mise à jour du SELECT correspondant dans `getAdminApartmentDetail`
- `app/admin/apartments/[number]/actions.ts` : 3 nouvelles server actions — `updateEdlSignedAction` (mise à jour `edl_signed`), `updateDepositReturnedAction` (mise à jour `deposit_returned`), `archiveLeaseAction` (passage `status = 'archived'` + revalidation)
- `components/admin/ClosingLeaseActions.tsx` (nouveau, client) : panneau de clôture — case "EDL signé", case "Caution restituée" (auto-save), bouton "Archiver" (confirmation + redirection `/admin/apartments`)
- `components/admin/ArchivesSection.tsx` (nouveau, client) : liste déroulante des baux archivés + bouton OK naviguant vers la fiche de l'appartement (`/admin/apartments/[number]?lease=[id]`)
- `app/admin/apartments/page.tsx` : ajout des sections "Baux en cours de clôture" (tableau identique au modèle "Futurs baux", visible si ≥1 bail en clôture) et "Archives" (toujours visible)
- `app/admin/apartments/[number]/page.tsx` : détection du statut du bail (`isArchived`, `isClosing`) — badge "En cours de clôture"/"Archivé" dans le header ; panneau "Clôture" (ClosingLeaseActions) affiché si bail en clôture ; toutes les actions masquées en mode archive ; bannière d'information "consultation uniquement" pour les baux archivés
- Tests : 295 passés / 0 échoués — `src/components/admin/ClosingLeaseActions.test.tsx` (13 tests) et `src/components/admin/ArchivesSection.test.tsx` (8 tests) — Build : OK

### 2026-06-15 — Contenu "Quartier & commodités" et puces charges spécifiques par immeuble (SPEC.md §Page Détail appartement /#apartments/num)
- `lib/apartmentContent.ts` (nouveau) : fonctions pures `getQuartierContent(buildingShortName, lang)` et `getChargesBullets(buildingShortName, lang)`
  - "Quartier & commodités" : contenu Moulinet inchangé par défaut ; nouveau contenu commun pour `Vieux Palais`/`Bons Enfants` (hyper centre, Vieux Marché, Métro Palais de Justice/Teor/Gare SNCF) ; nouveau contenu pour `Renard` (Teor T4, Teors T1-T3 + Fac Pasteur, Métro, Gare SNCF/Métro)
  - Puces "charges comprises" du bloc loyer : liste Moulinet inchangée (eau chaude/électricité/chauffage/wifi inclus) ; nouvelle liste commune pour `Vieux Palais`/`Bons Enfants`/`Renard` (charges = eau froide/TOM/syndic, électricité non incluse)
- `components/ApartmentDetail.tsx` : utilise `getQuartierContent`/`getChargesBullets` avec `apartment.buildings?.short_name` au lieu des constantes statiques `QUARTIER_FR`/`QUARTIER_EN` et de la liste de puces fixe
- Tests : `src/lib/apartmentContent.test.ts` (nouveau, 14 tests) — couvre les 4 immeubles (Moulinet, Vieux Palais, Bons Enfants, Renard) en FR/EN, le fallback Moulinet pour un immeuble inconnu/null, et l'équivalence Bons Enfants ≡ Vieux Palais / Renard pour les puces charges
- 276 passés / 0 échoués — Build : OK

### 2026-06-15 — Correction du garant non rattaché lors de la création du bail depuis un candidat (`signLeaseAction`)
- `app/admin/mise-en-location/candidats/[id]/actions.ts` : l'étape « Créer le garant si présent » insérait par erreur une nouvelle ligne `tenants` pour le garant puis une ligne `guarantors` avec `tenant_id` pointant vers ce nouveau locataire fantôme (sans nom/email/téléphone) — `getGuarantorForLease` (jointure `guarantors.tenant_id = lease_tenants.tenant_id`) ne pouvait donc jamais le retrouver. Corrigé pour insérer directement dans `guarantors` avec `tenant_id` = locataire principal du bail et les colonnes `title/first_name/last_name/email/phone/birth_date/birth_place/address`, comme le fait déjà `app/admin/apartments/[number]/nouveau-bail/actions.ts`
- Correction des données existantes pour le bail de Jade MASSON (appartement 11, signé le 19/06) : ajout de la ligne `guarantors` manquante pour Zéphirine ROMUALD (à partir des infos de `candidate_guarantors`) et suppression du locataire fantôme orphelin créé par l'ancien code
- Tests : 262 passés / 0 échoués (pas de test supplémentaire requis — `signLeaseAction` est une fonction d'intégration Supabase/Drive non couverte unitairement, comme le reste de ce fichier) — Build : OK

### 2026-06-15 — Filtrage des transactions Linxo affichées sur la fiche d'un bail (courant ou futur)
- `lib/adminData.ts` : `getLinxoTransactionsForApartment(aptNumber, fromDate?, toDate?)` accepte désormais des bornes de dates optionnelles et filtre `transactions_linxo.date` en conséquence (la table n'a pas de lien direct vers un bail/locataire, seul le filtrage par date permet de la rattacher au bon bail)
- `app/admin/apartments/[number]/page.tsx` : appel mis à jour avec `apt?.move_in_date` / `apt?.move_out_date` — la section "Transactions Linxo" n'affiche que les transactions de la période du bail affiché (ex. via `?lease=`, plus aucune transaction de l'ancien locataire HAMMOUM ne remonte sur la fiche du bail futur de MASSON)
- Tests : 262 passés / 0 échoués (pas de test supplémentaire requis — requête SQL et page serveur non couvertes unitairement, comme le reste de `lib/adminData.ts` et des pages `app/admin/apartments/**`) — Build : OK

### 2026-06-14 — Correction de l'affichage du locataire courant en cas de bail futur déjà signé + liste "Futurs baux" (Page Appartements /admin/apartments)
- `lib/adminData.ts` : `getAdminApartments` et `getAdminApartmentDetail` — la jointure vers `leases` ne retenait que `move_out_inspection_date IS NULL OR >= CURRENT_DATE`, ce qui faisait remonter arbitrairement (ordre non garanti) un bail futur déjà signé (ex. nouveau locataire à partir du 19/06) à la place du bail réellement en cours (locataire actuel jusqu'au 18/06). Ajout de la condition `l.signing_date <= CURRENT_DATE` et tri `ORDER BY a.id, l.signing_date DESC` pour retenir le bail le plus récent réellement actif aujourd'hui
- `lib/adminData.ts` : `getAdminApartmentDetail(number, leaseId?)` accepte désormais un `leaseId` optionnel — si fourni (et au format UUID), la fiche affiche ce bail précis (même futur) au lieu du bail "en cours aujourd'hui"
- `lib/adminData.ts` : nouvelle fonction exportée `getFutureLeases()` — retourne tous les baux dont `signing_date > CURRENT_DATE`, tous appartements confondus (n° appartement, immeuble, locataire, date d'entrée, loyer CC), triés par date d'entrée croissante
- `app/admin/apartments/page.tsx` : nouvelle section "Futurs baux" sous le tableau principal (uniquement si au moins un bail futur existe), chaque ligne renvoie vers `/admin/apartments/[number]?lease=[leaseId]` — la fiche de cet appartement affiche alors ce bail futur (et son locataire) comme s'il était le bail courant
- Tests : 262 passés / 0 échoués (aucun test supplémentaire requis — requêtes SQL et pages serveur non couvertes unitairement, comme le reste de `lib/adminData.ts` et des pages `app/admin/apartments/**`) — Build : OK

### 2026-06-11 — Loyer du 1er mois au prorata et titre du mail de confirmation candidat (SPEC.md §Page Détail d'un candidat /admin/mise-en-location/candidats/id)
- `app/admin/mise-en-location/candidats/[id]/actions.ts` : nouvelle fonction `computeFirstMonthRent(signingDate, rentCC)` calculant le loyer du 1er mois au prorata (même formule que l'étape 6 de `signLeaseAction` : `prorataDays = joursDuMois - jourSignature + 1`, `montant = round(prorataDays / joursDuMois × rentCC, 2)`, ou loyer plein si signature le 1er du mois). Ce calcul est uniquement utilisé pour l'affichage dans le mail de confirmation — aucune nouvelle écriture en base dans `rents` (la ligne `rents` au prorata reste générée à l'étape « Bail signé »)
- `lib/quittance.ts` : `createGmailDraftCandidateAccepted` accepte un nouveau paramètre `firstMonthRent: number`, utilisé pour « le loyer du 1er mois de X € » dans le corps du mail (le champ « Les loyers suivants de X € » continue d'utiliser `rentCC`)
- `lib/quittance.ts` : titre du mail de confirmation candidat changé de `Confirmation de location - Appartement {num} {adresse}` à `Confirmation de location - Appartement {num} - {adresse}` (ajout du tiret séparateur)
- Tests : 262 passés / 0 échoués (pas de test supplémentaire requis — `createGmailDraftCandidateAccepted` est une intégration Gmail best-effort non couverte unitairement, comme les autres fonctions d'envoi ; `computeFirstMonthRent` reproduit une formule déjà présente et non testée unitairement dans `signLeaseAction`) — Build : OK

### 2026-06-11 — Webhook Make.com à l'acceptation d'un candidat (SPEC.md §Page Détail d'un candidat /admin/mise-en-location/candidats/id)
- `lib/quittance.ts` : `generateBailAndUploadToDrive` retourne désormais `{ filename, webViewLink? }` (upload du PDF avec le champ `webViewLink`) au lieu de `void`. Lève une erreur si `GDRIVE_CANDIDATES_FOLDER_ID` est manquant (auparavant retour silencieux)
- `lib/quittance.ts` : nouvelle fonction exportée `triggerCandidateAcceptedWebhook({ apartmentNumber, candidateFirstName, candidateLastName, candidateEmail, candidatePhone, hasGuarantor, guarantorFirstName, guarantorLastName, guarantorEmail, signingDate, endDate, rentCC, filename, webViewLink? })` — envoie une requête `POST` JSON vers l'URL du webhook Make.com lue dans `process.env.MAKE_CANDIDATE_ACCEPTED_WEBHOOK_URL` (nouvelle variable d'environnement, renseignée dans `.env.local`), même pattern que `triggerEdlSignatureWebhook`. Renvoie `{ ok, error? }`. Le champ `hasGuarantor` (booléen) est calculé à partir de la présence d'un nom de garant lié au candidat
- `app/admin/mise-en-location/candidats/[id]/actions.ts` : dans `updateApplicationStatusAction`, après la génération réussie du bail (statut `accepted`), appel non-bloquant à `triggerCandidateAcceptedWebhook` avec les informations du candidat, du bail généré et le lien Drive du PDF
- `lib/quittance.ts` : nouvelle fonction exportée `createGmailDraftCandidateAccepted({ candidateEmail, aptNumber, buildingShortName, buildingAddress, moveInDate, rentCC, deposit, hasGuarantor })` — crée un **brouillon Gmail** (HTML, même pattern que `createGmailDraftPreavis`) confirmant au candidat son acceptation : appartement/adresse/date d'entrée, mention DocuSign (bail + garant le cas échéant), RDV état des lieux + assurance habitation, montants loyer 1er mois/caution/loyers suivants. Signature « Mme ALAOUI M'HAMMEDI »
- `lib/ribs/` : ajout des 4 RIB (PDF) par immeuble — `RIB_Moulinet.pdf`, `RIB_VieuxPalais.pdf`, `RIB_Renard.pdf`, `RIB_BonsEnfants.pdf`. Le RIB correspondant à l'immeuble de l'appartement est joint automatiquement au brouillon (mapping `RIB_FILES` par `building_short_name`)
- `app/admin/mise-en-location/candidats/[id]/actions.ts` : la requête SQL de `BailRow` récupère désormais `b.short_name AS building_short_name` et `b.address AS building_address` (jointure `buildings`) ; appel non-bloquant à `createGmailDraftCandidateAccepted` après le webhook Make.com
- Tests : 262 passés / 0 échoués (logique métier de `generateBailAndUploadToDrive` / `triggerCandidateAcceptedWebhook` / `createGmailDraftCandidateAccepted` non couverte unitairement, comme les autres intégrations Drive/Gmail/Make.com) — Build : OK

### 2026-06-11 — Correction : génération du bail non déclenchée à l'acceptation d'un candidat
- `app/admin/mise-en-location/candidats/[id]/actions.ts` : dans `updateApplicationStatusAction`, l'appel à `generateBailAndUploadToDrive` n'était pas attendu (`.catch()` sans `await`, en fire-and-forget) — la fonction serveur pouvait se terminer et couper l'exécution avant que la copie du modèle, le remplacement des champs, l'export PDF et le dépôt sur Drive n'aient eu le temps de s'exécuter. Le PDF est désormais généré avec `try { await generateBailAndUploadToDrive(...) } catch { /* non-bloquant */ }`, conforme au pattern déjà utilisé pour `createCalendarPreavisEvent`
- Régénération manuelle (one-off) du bail manquant pour le candidat Jade MASSON (appartement 11), déposé dans `/candidats/11-MASSON/`
- Tests : 262 passés / 0 échoués (logique métier de `generateBailAndUploadToDrive` non couverte unitairement, comme les autres intégrations Drive/Gmail) — Build : OK

### 2026-06-11 — Envoi réel (et non plus brouillon) de la notification de nouvelle candidature (SPEC.md §Page Candidater /candidater)
- `lib/quittance.ts` : `sendCandidateNotificationEmail` envoie désormais le mail directement via `gmail.users.messages.send` au lieu de créer un brouillon (`gmail.users.drafts.create`) — même mécanisme que `sendVisitNotificationEmail` pour la notification de réservation de visite. Destinataire inchangé : `location.moulinet@gmail.com`. Sujet/corps du mail inchangés
- Aucun changement côté `app/candidater/actions.ts` : l'appel à `sendCandidateNotificationEmail` était déjà en place, en best-effort non bloquant
- Tests : 262 passés / 0 échoués (aucun test supplémentaire requis — fonction d'envoi Gmail non couverte unitairement, comme `sendVisitNotificationEmail`/`sendTenantListEmail`) — Build : OK

### 2026-06-09 — Réduction de la liste des pièces dans les surfaces (SPEC.md §Page Inventaire /admin/inventory)
- `lib/surfacesConstants.ts` : `ROOM_TYPES` réduit à 9 valeurs (`Partout`, `Parties communes`, `Cave`, `Chambre`, `Couloir`, `Cuisine`, `Salle de bains`, `Salon`, `Toilettes`) — aligné sur la liste `ROOMS` de `InventoryManager.tsx`
- `src/lib/surfacesConstants.test.ts` : assertions sur `'Entrée'` et `'Indifférent'` (supprimées) retirées ; ajout des assertions sur les valeurs maintenues ; description du dernier `it` mise à jour
- Tests : 262 passés / 0 échoués — Build : OK

### 2026-06-09 — Ajout de Cave, Toilettes, Couloir dans la liste des pièces de l'inventaire (SPEC.md §Page Inventaire /admin/inventory)
- `components/admin/InventoryManager.tsx` : `ROOMS` passe de 6 à 9 valeurs : ajout de `Cave`, `Couloir` et `Toilettes`, triés alphabétiquement dans la liste
- Tests : 262 passés / 0 échoués — Build : OK

### 2026-06-09 — Réduction de la liste des pièces dans l'inventaire (SPEC.md §Page Inventaire /admin/inventory)
- `components/admin/InventoryManager.tsx` : `ROOMS` réduit à 6 valeurs (`Partout`, `Parties communes`, `Chambre`, `Salon`, `Cuisine`, `Salle de bains`) au lieu de la liste exhaustive de 24 entrées. Les états par défaut `room` et `newRoom` (anciennement `'Indifférent'`, valeur supprimée) sont mis à jour à `'Chambre'`. Note : `ROOM_TYPES` dans `lib/surfacesConstants.ts` (utilisé pour les surfaces, pas l'inventaire) est inchangé
- Tests : 262 passés / 0 échoués — Build : OK

### 2026-06-08 — Ajout de la date de l'EDL dans les données envoyées au webhook Make.com (SPEC.md §Page EDL /admin/inventory/edl-fige/)
- `lib/quittance.ts` : `triggerEdlSignatureWebhook` accepte et transmet désormais un champ `edlDate` (date d'entrée ou de sortie selon `edlType`, au format `YYYY-MM-DD`, ou `null` si non renseignée)
- `app/admin/inventory/edlFigePdfActions.ts` : `generateEdlFigePdfAction` calcule cette date à partir de `leaseDates` (`move_in_date` en mode Entrée, `move_out_date` en mode Sortie — même logique que `buildEdlPdfFilename`) et la transmet au webhook
- Tests : 262 passés / 0 échoués (pas de test supplémentaire requis — `edlDate` est un champ de payload transmis tel quel à une fonction d'intégration réseau best-effort déjà non couverte unitairement, cf. justification de l'entrée précédente) — Build : OK

### 2026-06-08 — Déclenchement d'un scénario Make.com (signature) après génération du PDF de l'EDL figé
- **Contexte** : en complément de l'enregistrement sur Google Drive (cf. entrée précédente), le bouton "Générer le pdf" déclenche désormais, en dernière étape, un scénario Make.com (webhook personnalisé côté Make, configuré par l'utilisateur) chargé de lancer le processus de signature électronique
- `lib/edlFigePdf.ts` : `generateEdlFigePdf` renvoie désormais aussi `pageCount` (nombre de pages du PDF généré, via `doc.getPageCount()` de `pdf-lib`), en plus de `pdfBytes`/`filename`
- `lib/quittance.ts` : nouvelle fonction exportée `triggerEdlSignatureWebhook({ apartmentNumber, tenantLastName, edlType, filename, pageCount, webViewLink? })` — envoie une requête `POST` JSON vers l'URL du webhook Make.com lue dans `process.env.MAKE_EDL_SIGNATURE_WEBHOOK_URL` (nouvelle variable d'environnement, à renseigner dans `.env.local`). Renvoie `{ ok, error? }`
- `app/admin/inventory/edlFigePdfActions.ts` : `generateEdlFigePdfAction` appelle `triggerEdlSignatureWebhook` juste après l'enregistrement réussi sur Google Drive, dans un `try/catch` non-bloquant (même pattern que `createCalendarPreavisEvent` dans `app/admin/apartments/[number]/actions.ts`) — un échec ou une absence de configuration du webhook n'empêche jamais la génération/l'enregistrement du PDF de réussir
- Aucune modification de l'interface : le contrat `GenerateEdlFigePdfResult` exposé au composant `EdlFigeView` est inchangé
- Tests : 262 passés / 0 échoués (aucun test supplémentaire requis — `triggerEdlSignatureWebhook` est une fonction d'intégration réseau best-effort, suivant le même principe de non-couverture unitaire que `uploadEdlFigePdfToDrive`/les autres wrappers Google API de `lib/quittance.ts`, dont le contrat côté UI ne change pas) — Build : OK

### 2026-06-08 — Génération du PDF de l'EDL figé : enregistrement direct dans le dossier locataire sur Google Drive (SPEC.md §Page EDL /admin/inventory/edl-fige/)
- **Contexte** : plutôt que de télécharger le PDF généré en local (comportement de l'itération précédente), le bouton "Générer le pdf" enregistre désormais le document directement dans le dossier Google Drive du locataire concerné (`/locataires/[numéro appartement]-[NOM]`), déjà utilisé par les fonctionnalités existantes (lien vers le bail, lien vers l'EDL d'entrée)
- `lib/quittance.ts` : nouvelle fonction exportée `uploadEdlFigePdfToDrive({ aptNumber, tenantLastName, filename, pdfBytes })` — réutilise le helper interne `findTenantFolder` (déjà utilisé par `getDriveTenantFolderUrl`/`getDriveEdlEntryUrl` pour localiser ce même dossier) pour retrouver le dossier locataire existant, puis y crée le fichier PDF (`drive.files.create` avec `media.body: Readable.from(...)`, même pattern que `generateBailAndUploadToDrive`). Renvoie `{ ok, webViewLink?, error? }`. Le nom de fichier produit par `buildEdlPdfFilename` (`[date]_EDLInventaire_[numéro]-[NOM]`) est intentionnellement compatible avec la recherche `_EDLInventaire_` déjà utilisée par `getDriveEdlEntryUrl` pour retrouver ce document
- `app/admin/inventory/edlFigePdfActions.ts` : `generateEdlFigePdfAction` ne renvoie plus les octets du PDF en base64 pour un téléchargement local — elle génère le PDF puis appelle `uploadEdlFigePdfToDrive` et renvoie un résultat typé `GenerateEdlFigePdfResult` (`{ ok: true, filename, webViewLink? } | { ok: false, error }`)
- `components/admin/EdlFigeView.tsx` : `handleGeneratePdf` ne construit plus de `Blob`/lien de téléchargement — elle déclenche la Server Action via `useTransition` et affiche le résultat sous le bouton (pattern repris de `QuittanceCautionButton`) : message de succès "✓ Enregistré sur Google Drive" avec lien cliquable vers le fichier si `webViewLink` est disponible, ou message d'erreur en rouge sinon. Le bouton affiche "Enregistrement…" et se désactive pendant la génération
- `src/components/admin/EdlFigeView.test.tsx` : describe "génération PDF" entièrement réécrit (5 tests : présence du bouton, confirmation avec lien Drive cliquable en mode Entrée, appel avec le type "sortie" après bascule du toggle, confirmation sans lien cliquable si `webViewLink` absent, message d'erreur si l'enregistrement Drive échoue) — remplace les tests de téléchargement local (`Blob`/`<a download>`) devenus obsolètes
- Tests : 262 passés / 0 échoués — Build : OK

### 2026-06-08 — Suppression d'une visite depuis la liste des visites (SPEC.md §Page Mise en location /admin/mise-en-location)
- `app/admin/mise-en-location/visitsActions.ts` (nouveau) : Server Action `deleteVisitAction(visitorId)` — suppression "propre" d'une visite via `createAdminClient()` (clé service role, conformément à `BUSINESS_RULES.md §Accès base de données`) : supprime d'abord les liens `visitor_apartments` du visiteur, détache le visiteur des candidatures éventuellement liées (`candidate_applications.visitor_id = NULL`, sans supprimer la candidature elle-même — cf. `BUSINESS_RULES.md §Funnel visiteur` qui impose des entités `visitor`/`candidate`/`tenant` séparées), puis supprime la ligne `visitors`. Renvoie `{ ok, error? }` et appelle `revalidatePath('/admin/mise-en-location')`
- `app/admin/mise-en-location/VisitsTable.tsx` : ajout d'une colonne "Action" avec un bouton de suppression (✕ rouge, `title="Supprimer la visite"`, conforme au style établi dans `InventoryManager`/`ApartmentKeysPanel`) à côté de chaque visite. Une confirmation `window.confirm` rappelant le nom du visiteur est demandée avant suppression (action irréversible). En cas de succès, la visite est retirée de la liste affichée (avec ajustement de la page courante si la page active devient vide) ; en cas d'échec, un message d'erreur est affiché et la visite reste dans la liste
- `src/app/admin/mise-en-location/VisitsTable.test.tsx` (nouveau) : 8 tests — affichage du message "Aucune visite.", présence du bouton de suppression par visite, demande de confirmation avant suppression (avec le nom du visiteur), annulation de la confirmation (aucun appel à l'action, visite conservée), suppression réussie (retrait de la liste), échec de suppression (message d'erreur affiché, visite conservée), disparition de la dernière visite (retour au message "Aucune visite."), pagination (navigation entre pages au-delà de 5 visites)
- Tests : 261 passés / 0 échoués — Build : OK

### 2026-06-08 — Génération du PDF de l'EDL figé : suppression du bloc de titre et nom de fichier limité au nom de famille (SPEC.md §Page EDL /admin/inventory/edl-fige/)
- `lib/edlFigePdf.ts` : suppression du bloc de titre en première page du PDF généré ("État des lieux d'entrée/de sortie — Appartement n°X" + nom complet du locataire), jugé redondant avec l'en-tête officiel EDL/bail qui suit immédiatement ; le document commence directement sur cette section. La fonction pure `buildEdlPdfFilename` utilise désormais `apt.tenant_last_name` (uniquement le nom de famille, en majuscules) au lieu de `apt.tenant_name` (prénom + nom) dans le nom de fichier généré, au format `[date AAAA-MM-JJ]_EDLInventaire_[numéro appartement]-[NOM]`
- `lib/adminData.ts` : ajout du champ `tenant_last_name` au type `ApartmentWithLease` et à la requête `getApartmentsWithActiveLease` (`UPPER(t.last_name) AS tenant_last_name`) — expose la donnée déjà disponible dans la jointure plutôt que de reparser la chaîne combinée `tenant_name`, qui resterait fragile pour les noms de famille composés
- `src/lib/edlFigePdf.test.ts` : mise à jour des 3 tests de `buildEdlPdfFilename` pour vérifier que seul le nom de famille (`DUPONT`) apparaît dans le nom de fichier généré, sans le prénom
- `src/components/admin/EdlFigeView.test.tsx` : ajout du champ `tenant_last_name: 'DUPONT'` au jeu de données `apt` (requis par le type `ApartmentWithLease` étendu)
- Tests : 253 passés / 0 échoués — Build : OK

### 2026-06-08 — Génération du PDF de l'EDL figé : abandon de l'impression navigateur au profit d'une génération côté serveur avec pdf-lib (SPEC.md §Page EDL /admin/inventory/edl-fige/)
- **Contexte** : malgré les correctifs CSS successifs (passage de `zoom` à `transform: scale`, `@page { size: landscape }`), le bouton "Générer le pdf" continuait à produire un PDF affiché en portrait avec les pages pivotées une fois enregistré et ouvert hors du navigateur, et le nom de fichier suggéré via `document.title` n'était pas repris par la fenêtre d'enregistrement native. Ces deux comportements sont pilotés par le pilote d'impression du navigateur/OS (boîte de dialogue "Imprimer → Enregistrer en PDF"), hors de portée du code web — aucun réglage CSS/HTML/JS ne peut les contrôler de façon fiable. Solution validée avec l'utilisateur : contourner entièrement ce pipeline en générant le PDF directement côté serveur, comme le fait déjà `lib/quittance.ts` pour les quittances
- `lib/edlFigePdf.ts` (nouveau) : génération programmatique du PDF avec `pdf-lib` — pages explicitement créées en format paysage `[842, 595]` (A4 paysage en points, 297×210mm), ce qui garantit une orientation paysage réelle dans le document produit (indépendante de tout pilote d'impression). Dessine le bloc de titre, l'en-tête officiel EDL/bail, les sections Installations/Clés, un tableau Inventaire groupé par pièce (saut de page avant), un tableau Surfaces & équipements, et la section Signatures (saut de page avant, blocs locataire/propriétaire côte à côte) ; gestion automatique des sauts de page et répétition des en-têtes de tableau via un contexte de dessin `Ctx` et un helper générique `drawTable`. Exporte également `buildEdlPdfFilename` (fonction pure, déplacée depuis `EdlFigeView.tsx`) au format `[date AAAA-MM-JJ]_EDLInventaire_[numéro appartement]-[nom locataire]`
- `app/admin/inventory/edlFigePdfActions.ts` (nouveau) : Server Action `generateEdlFigePdfAction(apartmentId, edlType)` — récupère les données de l'appartement/bail/installations/clés/inventaire/surfaces/en-tête, appelle `generateEdlFigePdf`, et renvoie `{ pdfBase64, filename }` (octets encodés en base64 pour le transport vers le client)
- `components/admin/EdlFigeView.tsx` : `handleGeneratePdf` ne déclenche plus `window.print()` mais appelle `generateEdlFigePdfAction`, décode la réponse base64 en `Blob`, et déclenche le téléchargement via un élément `<a download>` temporaire — le nom de fichier exact (renvoyé par le serveur) est ainsi garanti dans la boîte de dialogue d'enregistrement, sans dépendre de `document.title`. L'infrastructure CSS d'impression existante (`edl-print-area`, classes `print:`, sauts de page par section) est conservée telle quelle : elle ne sert plus à la génération du PDF via ce bouton, mais reste utile pour une impression manuelle (Ctrl+P) de la page
- `src/lib/edlFigePdf.test.ts` (nouveau) : 3 tests sur la fonction pure `buildEdlPdfFilename` (date d'entrée en mode Entrée, date de sortie en mode Sortie, repli sur chaîne vide si la date n'est pas renseignée)
- `src/components/admin/EdlFigeView.test.tsx` : describe "génération PDF" entièrement réécrit (4 tests : présence du bouton, déclenchement du téléchargement avec le nom de fichier renvoyé par le serveur en mode Entrée, appel avec le type "sortie" après bascule du toggle, absence de téléchargement si le serveur ne retrouve pas l'appartement) — remplace les anciens tests qui vérifiaient `window.print`/`document.title`, devenus obsolètes
- Tests : 253 passés / 0 échoués — Build : OK

### 2026-06-08 — Impression PDF de l'EDL figé : sauts de page par section et correction de l'orientation paysage (SPEC.md §Page EDL /admin/inventory/edl-fige/)
- `components/admin/EdlFigeView.tsx` : `CollapsibleSection` accepte une nouvelle prop optionnelle `printBreakBefore` qui ajoute `print:break-before-page` sur le conteneur de la section — appliquée aux sections "Inventaire" et "Signatures" pour qu'elles démarrent chacune sur une nouvelle page à l'impression
- `app/globals.css` : remplacement de `zoom: 0.62` par `transform: scale(0.62)` + `transform-origin: top left` + `width: calc(100% / 0.62)` sur `.edl-print-area` — la propriété non standard `zoom`, combinée à `@page { size: landscape }`, produisait un PDF dont la page était orientée portrait avec le contenu pivoté (l'aperçu d'impression affichait correctement le paysage, mais le fichier PDF enregistré s'ouvrait pivoté/portrait sur l'ordinateur de l'utilisateur). La mise à l'échelle via `transform` conserve le même effet de compaction visuelle sans perturber le calcul de l'orientation/format de page lors de l'export PDF, et garantit un véritable rendu paysage à l'ouverture du fichier
- `src/components/admin/EdlFigeView.test.tsx` : 3 nouveaux tests dans le describe "mise en forme impression" — présence de `print:break-before-page` sur les sections Inventaire et Signatures, absence sur les autres sections (ex. Surfaces & équipements)
- Tests : 250 passés / 0 échoués — Build : OK

### 2026-06-08 — Impression PDF de l'EDL figé : compaction supplémentaire du tableau Inventaire (SPEC.md §Page EDL /admin/inventory/edl-fige/)
- `components/admin/EdlFigeView.tsx` : suppression de la colonne "Pièce" et de la sous-information de catégorie ("Meuble ou objet" / "Appareil électrique") dans le tableau Inventaire — l'information de pièce reste disponible via les titres de section qui regroupent déjà les lignes par pièce, ce qui rendait la colonne redondante ; ajustement de `colSpan` (5/4 au lieu de 6/5) et `minWidth` (650/520 au lieu de 750/600) en conséquence
- `src/components/admin/EdlFigeView.test.tsx` : 2 nouveaux tests dans le describe "inventaire" — absence de la colonne "Pièce" dans le tableau Inventaire (avec vérification que l'information de pièce reste affichée une seule fois via les titres de section, en utilisant `within(table)` pour ne pas confondre avec la colonne "Pièce" du tableau Surfaces qui, lui, n'est pas groupé par section et conserve donc cette colonne), absence du texte de catégorie d'item
- Tests : 247 passés / 0 échoués — Build : OK

**Limite signalée** : il n'existe pas de mécanisme web (CSS/HTML/JS) permettant de précocher ou décocher par défaut l'option "En-têtes et pieds de page" de la boîte de dialogue d'impression du navigateur — ce réglage est entièrement piloté par le navigateur et la page web ne peut ni le lire ni le modifier. L'utilisateur souhaitant masquer l'en-tête/pied de page natif doit décocher cette option manuellement dans "Plus de paramètres" lors de l'impression (l'option est généralement décochée par défaut dans Chrome/Edge récents).

### 2026-06-08 — Impression PDF de l'EDL figé : suppression navigation et compaction (SPEC.md §Page EDL /admin/inventory/edl-fige/)
- `components/admin/AdminNavbar.tsx` : ajout de `print:hidden` sur le `<header>` — la barre de navigation "Location Moulinet" disparaît à l'impression sur toutes les pages admin
- `app/admin/inventory/edl-fige/[apartmentId]/page.tsx` : ajout de `print:hidden` sur le conteneur du lien "← Retour à l'inventaire"
- `components/admin/EdlFigeView.tsx` : ajout de la classe `edl-print-area` sur le conteneur principal pour cibler la compaction à l'impression
- `app/globals.css` : règle `@media print { .edl-print-area { zoom: 0.62; } }` — réduit proportionnellement la taille du texte, les interlignes et les marges du contenu de l'EDL pour viser 5-10 pages maximum à l'impression, en complément du format paysage et des classes `print:` déjà en place
- `src/components/admin/AdminNavbar.test.tsx` : nouveau describe "impression" (1 test : `print:hidden` sur le header)
- `src/components/admin/EdlFigeView.test.tsx` : 1 nouveau test vérifiant la présence de la classe `edl-print-area` sur le conteneur principal
- Tests : 245 passés / 0 échoués — Build : OK

**Limite signalée (inchangée)** : la suppression complète de l'en-tête et du pied de page générés par le navigateur lors de l'impression (titre, URL, date, numérotation des pages) reste hors de portée du code web — c'est un réglage de la boîte de dialogue d'impression ("En-têtes et pieds de page" dans "Plus de paramètres"), généralement désactivé par défaut. Si l'utilisateur les voit apparaître, il doit décocher cette option côté navigateur ; aucune CSS/HTML ne permet de les piloter depuis la page.

### 2026-06-08 — Mise en forme de l'impression PDF de l'EDL figé (SPEC.md §Page EDL /admin/inventory/edl-fige/)
- `components/admin/EdlFigeView.tsx` : ajout de classes Tailwind `print:` pour une impression "mise en forme" plutôt qu'une simple capture de la page web — masquage du 1er bloc de titre et de ses boutons (`print:hidden` sur le bandeau Apt/locataire + toggle Entrée-Sortie + bouton "Générer le pdf"), suppression des cadres/ombres/arrondis des sections (`sectionCls` étendu avec `print:rounded-none print:border-0 print:shadow-none print:overflow-visible`), réduction des marges/paddings inutiles (`print:p-2 print:space-y-2` sur les conteneurs), zones de saisie sans cadre ni placeholder visible à l'impression (`printTextareaCls` : `print:border-0 print:shadow-none print:bg-transparent print:resize-none print:px-0 print:placeholder:text-transparent` appliqué à tous les `<textarea>`) ; suppression définitive du badge "État des lieux d'entrée / de sortie" (texte rouge/orange en bas de page), retiré de la page ET de l'impression
- `app/globals.css` : ajout `@page { margin: 1cm; }` en complément du format paysage existant
- `src/components/admin/EdlFigeView.test.tsx` : 3 tests du badge supprimé remplacés par des assertions sur le style actif des boutons Entrée/Sortie (le badge textuel n'existe plus), nouveau describe "mise en forme impression" (5 tests : masquage du bloc titre, présence du bouton PDF dans le bloc masqué, classes `print:` sur les textareas Commentaire sortie, classes `print:` sur les sections, absence définitive du badge de type d'EDL)
- Tests : 243 passés / 0 échoués — Build : OK

**Limite signalée** : la mention de l'URL de la page dans le pied de page imprimé (avec date / titre / numérotation) est générée par le navigateur lui-même via l'option "En-têtes et pieds de page" de la boîte de dialogue d'impression — il n'existe pas de mécanisme web (CSS/HTML) permettant de supprimer sélectivement l'URL tout en conservant la numérotation des pages. Pour l'enlever, l'utilisateur doit décocher "En-têtes et pieds de page" dans "Plus de paramètres" de la boîte de dialogue d'impression (ce qui retire aussi la numérotation, les deux étant liés côté navigateur).

### 2026-06-08 — Génération PDF de l'EDL figé en paysage (SPEC.md §Page EDL /admin/inventory/edl-fige/)
- `components/admin/EdlFigeView.tsx` : nouveau bouton "Générer le pdf" déclenchant l'impression navigateur (`window.print()`) ; nom de fichier suggéré construit via `buildEdlPdfFilename` au format `[date AAAA-MM-JJ]_EDLInventaire_[numéro appartement]-[nom locataire]` (date d'entrée si EDL d'entrée, date de sortie si EDL de sortie), appliqué temporairement sur `document.title` puis restauré à l'évènement `afterprint`
- `app/globals.css` : règle `@media print { @page { size: landscape; } }` pour forcer le format paysage à l'impression
- `src/components/admin/EdlFigeView.test.tsx` : nouveau describe "génération PDF" (4 tests : présence du bouton, nom de fichier en mode Entrée avec appel à `window.print`, nom de fichier en mode Sortie, restauration du titre après `afterprint`)
- Tests : 238 passés / 0 échoués — Build : OK

### 2026-06-05 — EDL figé : bloc locataire dans les signatures (SPEC.md §Page EDL /admin/inventory/edl-fige/)
- `supabase/migrations/20260605_tenant_notes_exit.sql` : nouvelle colonne `tenant_notes_exit TEXT` sur `apartment_installation`
- `lib/adminData.ts` : champ `tenant_notes_exit: string | null` ajouté au type `EdlInstallation`
- `app/admin/inventory/summaryActions.ts` : sélection de `tenant_notes_exit` dans `getInstallationAction` + nouvelle action `updateTenantNotesExitAction`
- `components/admin/EdlFigeView.tsx` : label bailleur renommé en "Bailleur - Commentaires, réserves et retenues éventuelles sur caution :", nouveau bloc "Locataire - Commentaires ou réserves :" avec textarea auto-save (`onBlur`), états `savingDeposit` / `savingTenant` distincts
- `src/components/admin/EdlFigeView.test.tsx` : mock `updateTenantNotesExitAction`, champ `tenant_notes_exit` dans la fixture, 4 nouveaux tests footer (label bailleur, bloc locataire visible en Sortie, masqué en Entrée, pré-remplissage)
- Tests : 50 passés / 0 échoués

### 2026-06-05 — Tous les appartements dans la liste déroulante de l'inventaire (SPEC.md §Page Inventaire)
- `lib/adminData.ts` : nouveau type `ApartmentForInventory` (lease_id et tenant_name nullables) + fonction `getAllApartmentsForInventory()` — LEFT JOIN apartments/leases/tenants, retourne tous les appartements valides non-BUREAU qu'ils aient un bail actif ou non
- `app/admin/inventory/page.tsx` : remplace `getApartmentsWithActiveLease` par `getAllApartmentsForInventory`
- `components/admin/InventoryManager.tsx` : type mis à jour vers `ApartmentForInventory`, label "Vacant" pour les appartements sans locataire, `ApartmentSummaryPanel` conditionnel à `lease_id !== null`
- `src/components/admin/InventoryManager.test.tsx` : données de test `vacantApartments`, 3 nouveaux tests (label Vacant, pas de SummaryPanel, boutons présents)
- Tests : 232 passés — Build : OK

### 2026-06-05 — Catalogue dynamique de surfaces : persistance dans la bibliothèque (SPEC.md §Page Inventaire)
- `app/admin/inventory/surfacesActions.ts` : nouvelle action `getAllDistinctSurfaceNamesAction` — requête `SELECT DISTINCT surface::text` sur toute la table `surfaces`
- `components/admin/SurfacesEdl.tsx` : chargement du catalogue DB au montage (`useEffect` + `getAllDistinctSurfaceNamesAction`), fusion avec `SURFACE_TYPES` via `useMemo` (dédupliqué, trié fr), mise à jour immédiate du catalogue local après ajout d'un nom personnalisé
- `src/components/admin/SurfacesEdl.test.tsx` : mock `getAllDistinctSurfaceNamesAction` ajouté dans tous les `beforeEach`, nouveau describe "catalogue dynamique" (4 tests : appel au montage, noms DB dans dropdown, pas de doublon, mise à jour après ajout)
- Tests : 229 passés — Build : OK

### 2026-06-05 — Ajout de Saladier, Passoire et Porte-serviette à l'inventaire par défaut (SPEC.md §Page Inventaire)
- `app/admin/inventory/defaultData.ts` : nouveau type `DefaultNamedInventoryRow` + export `DEFAULT_INVENTORY_NAMED` (3 items : Saladier / Cuisine, Passoire / Cuisine, Porte-serviette / Salle de bains)
- `app/admin/inventory/defaultActions.ts` : étape find-or-create dans `fillDefaultAction` — pour chaque item nommé, recherche par `name` dans le catalogue `items` ; création automatique si absent ; insertion unitaire dans `inventory`
- `src/app/admin/inventory/defaultActions.test.ts` : mock renforcé (select chaîné, invBulkError / invSingleError distincts), 7 nouveaux tests (item existant, item créé, erreur création, erreur insert, contenu Cuisine / Salle de bains, validation données)
- Tests : 225 passés — Build : OK

### 2026-06-03 — Bouton "Créer un nouvel item dans la bibliothèque" dans Surfaces EDL (SPEC.md §Page Inventaire)
- `components/admin/SurfacesEdl.tsx` : ajout du toggle "+ Créer un nouvel item dans la bibliothèque" dans le formulaire d'ajout — bascule entre le select des types prédéfinis et un champ texte libre ; validation nom vide ; réinitialisation après ajout réussi
- `src/components/admin/SurfacesEdl.test.tsx` : 6 nouveaux tests (affichage toggle, bascule dropdown/texte, annuler création, ajout avec nom libre, erreur nom vide, réinitialisation)
- Tests : 218 passés — Build : OK

### 2026-06-03 — Bouton "Remplir par défaut" sur la page Inventaire (SPEC.md §Page Inventaire)
- `app/admin/inventory/defaultActions.ts` (nouveau) : server action `fillDefaultAction` — insère en masse 87 lignes d'inventaire et 24 surfaces/EDL standards depuis les CSV fournis
- `components/admin/InventoryManager.tsx` : bouton "Remplir par défaut" affiché à droite de "Figer l'EDL" après sélection d'un appartement ; rechargement automatique inventaire + surfaces après succès ; gestion état de chargement et affichage d'erreur
- `src/app/admin/inventory/defaultActions.test.ts` (nouveau) : 8 tests (inserts OK, erreurs inventaire/surfaces, validité données)
- `src/components/admin/InventoryManager.test.tsx` (nouveau) : 9 tests (visibilité bouton, appel action, rechargement, erreur, état disabled)
- Tests nouveaux fichiers : 17 passés — Build : OK

### 2026-06-03 — Correction répartition loyer/charges dans quittance au prorata (spec SPEC.md §Détail appartement)
- `lib/quittanceUtils.ts` (nouveau) : `calcProrataBreakdown()` — calcule la répartition loyer HC / charges proportionnellement au montant reçu, en centimes entiers pour éviter les erreurs de virgule flottante
- `lib/quittance.ts` : `generateQuittancePdf()` utilise désormais `calcProrataBreakdown` au lieu des valeurs brutes du bail
- `src/lib/quittanceUtils.test.ts` : 8 tests (cas plein, prorata entrée/sortie, charges nulles, division par zéro)
- Tests : 195 passés — Build : OK

### 2026-06-03 — Suppression bouton "Contacter" (spec SPEC.md §Détail appartement)
- `app/admin/apartments/[number]/page.tsx` : `<DisabledBtn>Contacter</DisabledBtn>` retiré
- Tests : 187 passés — Build : OK

### 2026-06-02 — Toggle "Candidatures activées" sur /admin/disponibilites (spec SPEC.md §Disponibilités)
- `supabase/migrations/20260602_applications_active.sql` : colonne `applications_active BOOLEAN DEFAULT true` ajoutée à `visit_settings`
- `lib/adminData.ts` : `VisitSettings` + `getVisitSettings()` incluent `applications_active`
- `app/admin/disponibilites/actions.ts` : `setCandidatureActiveAction()` + revalidation `/candidater`
- `app/admin/disponibilites/AvailabilityManager.tsx` : toggle "Candidatures activées" dans la section Paramètres généraux
- `app/candidater/page.tsx` : si `applications_active = false`, affiche le message de suspension (même style que Visiter)
- Tests : 187 passés — Build : OK

### 2026-06-02 — Tableau Linxo : colonnes Date / Montant / Description (spec SPEC.md §Détail appartement)
- `lib/adminData.ts` : `ApartmentLinxoTransaction` — champ `type` remplacé par `montant`, query SQL mise à jour (`SELECT montant` au lieu de `type`)
- `app/admin/apartments/[number]/page.tsx` : colonne "Type" (badge bleu) remplacée par "Montant" (valeur numérique colorée — vert si > 0)
- Tests : 187 passés

### 2026-06-02 — Email automatique liste locataires lors d'une entrée/sortie (spec SPEC.md §Admin)
- Nouvelle fonction `buildTenantListEmailBody()` (pure, testable) dans `lib/quittance.ts`
- Nouvelle fonction `sendTenantListEmail()` : envoie un email à `hmicout@hotmail.com` avec le locataire concerné en gras + liste complète des locataires actifs
- `createBailAction()` : email envoyé automatiquement à la création d'un bail (entrée)
- `savePreavisAction()` : email envoyé automatiquement à la saisie d'un préavis (sortie) — requête SQL étendue pour récupérer titre/prénom/nom/téléphone du locataire
- Les deux appels sont best-effort (`.catch(() => {})`) — non bloquants
- Tests : 10 passés (`buildTenantListEmailBody` — happy path, cas limites, dates, titres, champs manquants)

### 2026-05-26 — EDL figé : renommage titre principal (spec SPEC.md)
- Titre de page "EDL figé — Apt {n}" renommé "Etat des lieux - Apt {n}"
- Tests : 169 passés

### 2026-05-26 — EDL figé : espacement signatures, libellés charges (spec SPEC.md)
- Section Signatures : `space-y-8` → `space-y-1` sur les blocs locataire et propriétaire (titre, nom, "Lu et approuvé" resserrés)
- Label "Charges :" renommé "Relevé des consommations"
- Texte par défaut et placeholder forfait : "Charges au forfait" → "Charges au forfait, aucun relevé des compteurs."
- Tests : 169 passés (mise à jour du test valeur textarea forfait)

### 2026-05-26 — EDL figé : pivot gauche, titre section, ligne Appartement conditionnelle, Signatures (spec SPEC.md)
- `CollapsibleSection` : chevron ▼/▶ déplacé à gauche du titre (cohérent avec ApartmentInstallationPanel)
- Bloc "En-tête" renommé "État des lieux / Inventaire des meubles"
- Ligne "Appartement [numéro]" dans l'entête officiel : affichée uniquement quand `building_short_name === 'Moulinet'`
- Bloc footer renommé "Signatures" (suppression du suffixe "— Entrée" / "— Sortie")
- `summaryActions.ts` : `EdlFigeHeader` étendu avec `building_short_name`, query SQL inclut `b.short_name`
- Tests : 169 passés (3 nouveaux : section title button, appartement conditionnel Moulinet, appartement absent autre building)

### 2026-05-26 — EDL figé : blocs collapsibles, COMMENTAIRE SORTIE surfaces, footer signatures (spec SPEC.md)
- Tous les blocs de la page EDL figé sont désormais pliables/dépliables (chevron toggle, état local par section)
- Nouveau composant `CollapsibleSection` (module-level) utilisé pour Bail/En-tête, Installations, Clés, Inventaire, Surfaces, Signatures
- Surfaces & équipements : colonne "COMMENTAIRE SORTIE" ajoutée en mode Sortie (textarea auto-save via `updateSurfaceNotesExitAction`)
- Bloc footer Signatures en fin de page : date d'entrée/sortie, caution, texte légal, "Fait en 2 exemplaires à Rouen le…", signatures locataire/propriétaire ; en mode Sortie uniquement, textarea "Commentaires, réserves et retenues éventuelles sur caution" (auto-save via `updateDepositNotesAction`)
- Migration `20260526_edl_footer_surfaces.sql` : `surfaces.notes_exit TEXT` + `apartment_installation.deposit_notes TEXT`
- `surfacesActions.ts` : `SurfaceRow` étendu avec `notes_exit`, ajout `updateSurfaceNotesExitAction`
- `adminData.ts` : `EdlInstallation` étendu avec `deposit_notes`
- `summaryActions.ts` : `getInstallationAction` inclut `deposit_notes`, ajout `updateDepositNotesAction`
- Tests : 166 passés (15 nouveaux tests : collapsible, surfaces COMMENTAIRE SORTIE, footer entrée/sortie, signatures)

### 2026-05-26 — EDL figé : en-tête officiel, date sortie conditionnelle, colonne COMMENTAIRE SORTIE, charges éditables (spec SPEC.md)
- `EdlFigeView` : en-tête officiel EDL (titre, adresse, dates, blocs Bailleur et Locataire avec coordonnées) affiché quand le `header` est fourni
- Migration `20260526_edl_fige_enhancements.sql` : ajout colonnes `birth_date, birth_place, address, phone, email` sur `owners` ; colonne `notes_exit TEXT` sur `inventory`
- En mode Entrée : date de sortie masquée dans l'en-tête et dans la section bail de repli
- En mode Sortie : colonne "COMMENTAIRE SORTIE" ajoutée à l'inventaire (textarea auto-save au blur via `updateInventoryNotesExitAction`)
- Section Charges désormais un textarea éditable (auto-save au blur via `updateChargesTypeAction`)
- `summaryActions.ts` : ajout de `getEdlFigeHeaderAction(leaseId)` (JOIN apartments/buildings/owners/tenants), `updateInstallationAction` et `updateChargesTypeAction` inchangés
- `actions.ts` : ajout de `updateInventoryNotesExitAction`, `InventoryRow` étendu avec `notes_exit`
- Page `edl-fige/[apartmentId]/page.tsx` : récupération du header via `getEdlFigeHeaderAction` et passage au composant
- Tests : 151 passés (27 nouveaux/mis à jour : en-tête officiel, date sortie conditionnelle, COMMENTAIRE SORTIE, charges éditables, lecture seule)

### 2026-05-26 — Inventaire : Figer l'EDL + toggle Charges/Compteurs (spec SPEC.md)
- Bouton "Figer l'EDL" dans `InventoryManager` (visible quand un appartement est sélectionné), redirige vers `/admin/inventory/edl-fige/[apartmentId]`
- Nouvelle page `/admin/inventory/edl-fige/[apartmentId]` (server component) : affiche toutes les informations de l'appartement en lecture seule — bail, installations, clés, inventaire, surfaces
- Nouveau composant `EdlFigeView` : toggle Entrée/Sortie, affichage read-only de toutes les sections, badge coloré en bas de page
- Toggle "Charges au forfait" / "Relevé des compteurs" dans `ApartmentInstallationPanel`, persisté en BDD (`charges_type`, `meter_readings` via `updateChargesTypeAction`)
- Zone de texte modifiable pré-remplie avec le template de relevés (auto-save au blur) quand "Relevé des compteurs" est sélectionné
- Migration SQL `20260526_installation_charges.sql` : ajout colonnes `charges_type TEXT DEFAULT 'forfait'` et `meter_readings TEXT` à `apartment_installation`
- Tests : 140 passés (19 nouveaux tests : EdlFigeView + toggle charges ApartmentInstallationPanel)

### 2026-05-25 — Inventaire : ajout et modification des installations (spec SPEC.md)
- `ApartmentInstallationPanel` : section désormais éditable — bouton "Modifier" (si installation existante) ou "+ Ajouter" (si nulle), formulaire inline Eau chaude / Chauffage, sauvegarde via upsert
- `summaryActions.ts` : ajout de `updateInstallationAction(apartmentId, hot_water, heating)` avec upsert sur `apartment_installation`
- Fix config Vitest : suppression de `pool: 'forks'` qui causait des échecs intermittents en mode non-coverage
- Tests : 116 passés (8 nouveaux tests : Modifier/+ Ajouter, pré-remplissage, Annuler, Enregistrer avec args, mise à jour affichage, formulaire vide si null)

### 2026-05-25 — Inventaire : modification quantité clé + caution dans panel dates (spec SPEC.md)
- `ApartmentKeysPanel` : quantité de chaque clé désormais éditable inline (input avec sauvegarde au blur via `updateApartmentKeyQuantityAction`, minimum 1)
- `ApartmentSummaryPanel` : ajout de la section Caution (lease.deposit) dans le panel dates — grille passée à 3 colonnes (Entrée / Sortie / Caution)
- Tests : 108 passés (4 nouveaux tests : modification quantité + validation min + caution montant + caution nulle)

### 2026-05-25 — Inventaire : séparation clés/installations + table key_type (spec SPEC.md)
- Nouvelle table `key_type` (migration `20260525_key_type_table.sql`) avec 4 valeurs : Vigik Immeuble, Porte palière appartement, Boite aux lettres, Cave
- `ApartmentSummaryPanel` simplifié : affiche uniquement les dates Entrée/Sortie du bail
- Nouveau composant `ApartmentKeysPanel` : section collapsible autonome avec liste des clés, ajout (type_type depuis la table, quantité) et suppression optimiste
- Nouveau composant `ApartmentInstallationPanel` : section collapsible autonome eau chaude + chauffage (lecture seule)
- Nouveaux server actions : `app/admin/inventory/keysActions.ts` (getKeyTypes, getApartmentKeys, add, delete), `app/admin/inventory/summaryActions.ts` refactorisé (getLeaseDatesAction, getInstallationAction)
- `InventoryManager` : intègre les 3 nouveaux panneaux dans l'ordre Dates → Clés → Installations → Inventaire → EDL
- Fix config Vitest : ajout `pool: 'forks'` pour résoudre le bug de couverture en parallèle
- Tests : 104 passés (19 nouveaux tests sur ApartmentKeysPanel, ApartmentInstallationPanel, ApartmentSummaryPanel mis à jour)

### 2026-05-25 — Inventaire : panel résumé appartement (spec SPEC.md)
- Nouveau composant `ApartmentSummaryPanel` affiché en haut de page après sélection d'un appartement
- 4 sections : Entrée (move_in_date), Sortie (move_out_inspection_date), Installations (hot_water + heating), Clés (apartment_keys avec qté entrée/sortie éditables)
- Grille responsive : 1 col mobile → 2 col sm → 4 col lg
- Fichiers : `app/admin/inventory/summaryActions.ts`, `components/admin/ApartmentSummaryPanel.tsx`, `components/admin/InventoryManager.tsx`
- Tests : `src/components/admin/ApartmentSummaryPanel.test.tsx` (8 tests)

### 2026-05-23 — EDL surfaces : ajout Plafonnier et Spot (spec SPEC.md)
- `SURFACE_TYPES` : ajout de Plafonnier (Ampoule + Douille), Spot 1 lumière, Spot 2 lumières, Spot 3 lumières (insérés à leur position alphabétique)

### 2026-05-23 — Inventaire/EDL : repliage, nouveaux types Prise, tri Matière (spec SPEC.md)
- `SURFACE_TYPES` : ajout de Prise câble, Prise Fibre, Prise RJ45, Prise téléphone, Prise télévision
- `SURFACE_MATERIALS` : trié alphabétiquement (fr)
- Sections Inventaire et EDL repliables indépendamment (▼/▶ dans le titre)
- Migration `20260523_surfaces_text_columns.sql` : colonnes `surface` et `material` converties en `text` — résout définitivement l'erreur "invalid input value for enum surface_type"
- Tests : 80 passés (5 tests repliage ajoutés)

### 2026-05-23 — EDL surfaces : tri + ajout Bois (spec SPEC.md)
- `SURFACE_TYPES` : liste triée alphabétiquement (fr)
- `SURFACE_MATERIALS` : ajout de Bois
- Migration : `supabase/migrations/20260523_surfaces_material_bois.sql`

### 2026-05-23 — EDL surfaces : nouveaux types et matières (spec SPEC.md)
- `SURFACE_TYPES` : ajout de Prises électriques, Interrupteurs, Point lumière, Ventilation
- `SURFACE_MATERIALS` : ajout de PVC (Peinture était déjà présente)
- Migration : `supabase/migrations/20260523_surfaces_enum_additions.sql`

### 2026-05-23 — EDL surfaces : lien avec room_type (spec SPEC.md)
- Ajout colonne `room` (enum `room_type` existante) sur la table `surfaces`
- `SurfacesEdl` : colonne "Pièce" éditée inline avec la liste complète des `room_type`
- Formulaire d'ajout : champ Pièce optionnel (enum `room_type`)
- `surfacesActions.ts` : `addSurfaceAction`/`updateSurfaceAction` acceptent et persistem `room`
- `lib/surfacesConstants.ts` : export `ROOM_TYPES` (source de vérité partagée avec `InventoryManager`)
- Migration : `supabase/migrations/20260523_surfaces_add_room.sql`
- Tests : `src/components/admin/SurfacesEdl.test.tsx`, `src/lib/surfacesConstants.test.ts` (72 tests, tous verts)

### 2026-05-23 — Inventaire : section État des lieux surfaces & équipements (spec SPEC.md)
- Enums `surface_type` (15 valeurs) et `surface_material` (10 valeurs) + table `surfaces`
- Composant `SurfacesEdl` : ajout/édition inline/suppression de surfaces par appartement
- Colonnes : surface, matière, état (item_condition), commentaire libre
- Affiché sous l'inventaire dès qu'un appartement est sélectionné
- Fichiers : `supabase/migrations/20260523_surfaces_edl.sql`, `app/admin/inventory/surfacesActions.ts`, `components/admin/SurfacesEdl.tsx`, `components/admin/InventoryManager.tsx`

### 2026-05-23 — Inventaire : création à la volée dans la bibliothèque (spec SPEC.md)
- Bouton "+ Créer un nouvel item dans la bibliothèque" dans le formulaire d'ajout
- Formulaire inline : nom, catégorie, pièce par défaut, prix unitaire, main d'œuvre, URL référence
- Après création : item sélectionné automatiquement, ajouté à la liste locale sans rechargement
- Action `createCatalogItemAction` dans `app/admin/inventory/actions.ts`
- Fichiers : `app/admin/inventory/actions.ts`, `components/admin/InventoryManager.tsx`

### 2026-05-23 — Inventaire : état par défaut "Bon état" + recherche (spec SPEC.md)
- Formulaire ajout : état initialisé à "Bon état" au lieu de vide
- Barre de recherche filtrante sur le nom de l'item (liste mise à jour en temps réel)
- Fichier : `components/admin/InventoryManager.tsx`

### 2026-05-22 — Page Inventaire /admin/inventory (spec SPEC.md §Page Mois en cours)
- Table `items` (catalogue) + table `inventory` (lien appartement/items) avec enums `room_type` et `item_condition`
- Trigger `updated_at` sur inventory
- Page /admin/inventory : sélection appartement → inventaire groupé par pièce, trié alphabétiquement
- Ajout items : sélection dans le catalogue, pièce (modifiable), quantité, état
- Modification quantité/pièce/état inline avec bouton "Enregistrer"
- Suppression d'un item
- Script seed `scripts/seed_items.mjs` pour importer `scripts/items.csv` dans Supabase
- Fichiers : `supabase/migrations/20260522_inventory_tables.sql`, `scripts/items.csv`, `scripts/seed_items.mjs`, `lib/adminData.ts`, `app/admin/inventory/actions.ts`, `app/admin/inventory/page.tsx`, `components/admin/InventoryManager.tsx`, `components/admin/AdminNavbar.tsx`

### 2026-05-21 — Préavis : brouillon Gmail confirmation locataire (spec SPEC.md)
- Brouillon Gmail créé automatiquement à la saisie du préavis (best-effort non bloquant)
- Destinataire : email du locataire ; objet : "Préavis de sortie Appartement [n°] - [adresse]"
- Corps HTML : dates fin de bail / EDL, loyer prorata, rappels état des lieux, restitution caution
- Fichiers : `lib/quittance.ts`, `app/admin/apartments/[number]/actions.ts`

### 2026-05-21 — Préavis : mise à jour end_date + loyer prorata (spec SPEC.md)
- `savePreavisAction` : met à jour `leases.end_date = moveOutDate` en plus de `move_out_inspection_date`
- Génère le loyer prorata du mois de départ : `moveOutDay / daysInMonth × rentCC` (arrondi au centime)
- Si un loyer existe déjà pour ce mois → mis à jour (upsert) ; sinon → créé
- Non-bloquant : le préavis est enregistré même si la création du loyer échoue
- Fichier : `app/admin/apartments/[number]/actions.ts`

### 2026-05-21 — Fix déconnexion viewer + date préavis (spec SPEC.md)
- Déconnexion viewer : `/admin/logout` ajouté aux chemins passants dans `proxy.ts` (était intercepté par la restriction viewer et redirigé vers /admin/apartments)
- Préavis : date par défaut = aujourd'hui + 1 mois (getFullYear/getMonth/getDate), plus de contrainte min, n'importe quelle date acceptée
- Fichiers : `proxy.ts`, `components/admin/PreavisButton.tsx`

### 2026-05-14 — Email alerte nouvelle visite (spec SPEC.md §Page Visiter)
- Envoi d'un brouillon Gmail à location.moulinet@gmail.com à chaque nouvelle visite programmée
- Objet : "Nouvelle visite le [date] à [heure]" — Corps : date/heure, appartements, nom/prénom, email, téléphone, situation, garant, revenus, durée souhaitée, commentaires
- Best-effort non bloquant — la réservation est enregistrée même si l'email échoue
- Fichiers : `lib/quittance.ts`, `app/visiter/actions.ts`

### 2026-04-19 — Générateur de quittances à la demande sur /admin/payments (spec SPEC.md)
- Sélection appartement + année + un/plusieurs/tous les mois
- Affiche les montants réels (prorata inclus) par mois
- Génère autant de brouillons Gmail que de mois sélectionnés
- Retour visuel par mois : ✓ brouillon créé ou message d'erreur
- Fichiers : `lib/adminData.ts`, `app/admin/payments/quittancesActions.ts` (nouveau), `components/admin/QuittancesGenerator.tsx` (nouveau), `app/admin/payments/page.tsx`

### 2026-04-19 — Fix régression quittance (spec SPEC.md §Page Détail appartement)
- `markReceivedAndGenerateQuittance` : lecture et mise à jour de `rents` via `runSqlAdmin` au lieu de `createAdminClient()` — bypasse le RLS sans dépendre des policies service_role
- `sendCandidateNotificationEmail` : corrigé pour utiliser `drafts.create` (scope `gmail.compose`) au lieu de `messages.send` (scope `gmail.send` non disponible) — évitait une erreur OAuth pouvant perturber les tokens Google
- Fichiers : `app/admin/apartments/[number]/actions.ts`, `lib/quittance.ts`

### 2026-04-19 — Email notification nouvelle candidature + fix LettingTable mobile (spec SPEC.md)
- Candidater : envoi d'un email à location.moulinet@gmail.com à chaque soumission (objet, nom/prénom, date bail souhaitée, durée 1 an) via Gmail API — best-effort non bloquant
- LettingTable : scroll horizontal sur mobile via `overflow-x-auto` + `minWidth: 560` sur la table principale, les lignes et candidatures sont désormais accessibles sur mobile
- Fichiers : `lib/quittance.ts`, `app/candidater/actions.ts`, `app/admin/mise-en-location/LettingTable.tsx`

### 2026-04-19 — Fix régression filtre home page (disponible/prochainement/loué)
- Root cause : le client anon de la home page ne pouvait plus lire `leases` après activation du RLS (pas de policy anon sur leases)
- Fix : réécriture de `app/page.tsx` via `runSqlAdmin` (bypass RLS) — cohérent avec les autres pages server-side
- La jointure LEFT JOIN sur leases filtre désormais sur baux actifs/futurs uniquement
- `lease_id IS NULL` distingue "pas de bail" de "bail actif sans date de départ" → statuts corrects
- Fichier : `app/page.tsx`

### 2026-04-19 — Page Visiter : filtre créneaux passés + buffer 2h (spec SPEC.md)
- Pour le jour courant, seuls les créneaux >= heure Paris + 2h sont proposés
- Exemple : il est 9h31 → premier créneau proposé est 11h45 (slot >= 11h31)
- Calcul en heure Europe/Paris (pas UTC) pour éviter les décalages DST
- Fichier : `app/visiter/actions.ts`

### 2026-04-19 — Correction sécurité : ré-activation RLS sur toutes les tables
- RLS ré-activé sur les 21 tables (service role bypasse automatiquement, aucune policy nécessaire)
- Corrige la vulnérabilité : clé anon publique ne peut plus accéder directement aux tables via REST API
- Migration : `supabase/migrations/20260419_reenable_rls_all_tables.sql`

### 2026-04-19 — Fix soumission formulaire candidature : limite fichiers + config serveur
- Config `serverActions.bodySizeLimit: '20mb'` dans `next.config.ts` (syntaxe Next.js 16)
- Validation côté client : max 5 Mo par fichier, max 18 Mo total — message d'erreur explicite
- Barre de progression du poids total visible en temps réel (bleu → orange → rouge)
- Compression images inchangée (canvas 1400px JPEG 75%)
- Fichiers : `next.config.ts`, `components/CandidateForm.tsx`

### 2026-04-19 — Admin mobile-first : hamburger menu + sidebars responsive
- `AdminNavbar` (client component) : hamburger animé sur mobile, dropdown vertical, nav horizontale sur desktop ≥768px
- Page détail candidat : sidebar droite empilée verticalement sur mobile (`flex-col lg:flex-row`, `w-full lg:w-72`)
- `LettingTable` : tableau des candidatures expandable avec `overflow-x-auto` + `minWidth: 600`
- Fichiers : `components/admin/AdminNavbar.tsx` (nouveau), `app/admin/layout.tsx`, `app/admin/mise-en-location/candidats/[id]/page.tsx`, `app/admin/mise-en-location/LettingTable.tsx`

### 2026-04-19 — Désactivation RLS sur toutes les tables serveur
- Root cause : nouveau format de clé Supabase (`sb_publishable_*`) empêche le bypass RLS via `createAdminClient()`
- Toutes les tables accédées uniquement via Server Actions Next.js ont leur RLS désactivé (21 tables)
- Migration : `supabase/migrations/20260419_disable_rls_all_server_tables.sql`

### 2026-04-18 — Navbar mobile-first avec menu hamburger
- Menu hamburger (3 lignes animées → croix) sur mobile (<768px), dropdown vertical avec tous les liens + switch FR/EN
- Navigation horizontale conservée sur desktop (≥768px)
- Standards mobile-first ajoutés à `AGENTS.md` (NAVBAR/GRILLE/HERO/Règles générales)
- Fichiers : `components/Navbar.tsx`, `AGENTS.md`

### 2026-04-18 — Page détail appartement : boutons et coches (spec SPEC.md)
- Boutons "Nous contacter" et "Visiter" : taille réduite (py-2 px-4 text-sm rounded-lg), espacement mt-2 entre les deux
- Conditions de location : remplacement des bullets • par des coches ✓ (même style que le bloc Loyer mensuel)
- Fichiers : `components/ApartmentDetail.tsx`

### 2026-04-18 — Header responsive + bouton Visiter sur détail appartement (spec SPEC.md)
- Navbar : suppression des liens "Appartements" et "Contact", whitespace-nowrap sur le titre et les boutons, gap réduit sur mobile
- Page détail appartement : ajout du bouton "Visiter" / "Book a visit" sous le bouton "Nous contacter", lien vers /visiter
- Fichiers : `components/Navbar.tsx`, `components/ApartmentDetail.tsx`

### 2026-04-14 — Attestation CAF (spec SPEC.md §Page Détail d'un appartment)
- Bouton "Attestation CAF" activé sur la page /admin/apartments/[num] (section Documents)
- Génère un PDF "ATTESTATION DE LOYER" (sections bailleur, locataire, logement, loyer mensuel + signature)
- Upload du PDF dans le dossier Drive du locataire (best-effort, non bloquant)
- Crée un brouillon Gmail avec le PDF en pièce jointe, destinataire = email locataire
- Objet : "Votre attestation de loyer pour la CAF"
- Nom fichier : `yyyy-mm_AttestationCAF_[numéro appt]-[NOM].pdf`
- Infos contact propriétaire hardcodées par immeuble (Vieux Palais → FRANCOIS, autres → ALAOUI)
- Fichiers : `lib/quittance.ts`, `app/admin/apartments/[number]/actions.ts`, `components/admin/AttestationCafButton.tsx`, `app/admin/apartments/[number]/page.tsx`

### 2026-04-14 — Détail appartement : Linxo au lieu de transactions + ordre Paiements (spec SPEC.md)
- Page /admin/apartments/[num] : bloc "Transactions récentes" remplacé par "Transactions Linxo" (filtrées par apartment_num), colonnes Date / Type / Description
- Nouvelle fonction `getLinxoTransactionsForApartment()` dans adminData.ts
- Page /admin/payments : Transactions Linxo affichée en premier, puis Transactions
- Fichiers : `lib/adminData.ts`, `app/admin/apartments/[number]/page.tsx`, `app/admin/payments/page.tsx`

### 2026-04-14 — Scripts de sauvegarde/restauration base de données (spec SPEC.md)
- `scripts/backup.mjs` : exporte toutes les tables (26) en JSON horodaté dans `backups/`
- `scripts/restore.mjs` : restaure depuis un fichier JSON (TRUNCATE CASCADE + INSERT par chunks de 200)
- Lecture automatique de `.env.local` (pas besoin de passer les vars à la main)
- `/backups/` ajouté au `.gitignore`
- Usage : `node scripts/backup.mjs` / `node scripts/restore.mjs backups/backup_YYYY-MM-DDTHH-MM-SS.json`

### 2026-04-14 — LinxoTable : fix requête locataires (GROUP BY + bool_or, sans CTE) (spec SPEC.md)
- Réécriture de `getTenantOptions()` sans CTE ni window functions (incompatibles avec run_sql RPC)
- Utilise GROUP BY + bool_or pour détecter les locataires actuels, COALESCE pour préférer l'appt actuel
- Fichiers : `lib/adminData.ts`

### 2026-04-14 — LinxoTable : fix requête locataires + ajout CAUTION (spec SPEC.md)
- Fix requête `getTenantOptions()` : utilise ROW_NUMBER() + cast sécurisé pour éviter crash SQL silencieux
- Locataires actuels en premier (triés par appt), puis anciens locataires — groupés en optgroup
- Ajout de "CAUTION" dans les types disponibles (colonne Type et filtre)
- Fichiers : `lib/adminData.ts`, `components/admin/LinxoTable.tsx`

### 2026-04-14 — LinxoTable : dropdown Locataire inclut les anciens locataires (spec SPEC.md)
- `getTenantOptions()` retourne maintenant tous les locataires (actuels + anciens), triés : actuels par appt croissant, puis anciens par nom
- `TenantOption` : ajout du champ `is_current: boolean`
- `SelectCell` : supporte les `<optgroup>` via un prop `groups`
- Dropdown Locataire (cellule + filtre) : groupes "Locataires actuels" / "Anciens locataires"
- Fichiers : `lib/adminData.ts`, `components/admin/LinxoTable.tsx`

### 2026-04-14 — LinxoTable : filtre Type, tri locataires par appt, Appt sans dropdown (spec SPEC.md)
- Filtre Type ajouté (liste déroulante alphabétique : ACHAT, ENTRETIEN, GESTION, IMPOTS, INTERNE, LOYER, PRET, SERVICES, TRAVAUX)
- Liste déroulante Locataire dans les lignes triée par numéro d'appartement croissant
- Colonne Appt : plus de liste déroulante (texte lecture seule, déjà fait cycle précédent)
- Fichiers : `components/admin/LinxoTable.tsx`, `lib/adminData.ts`

### 2026-04-14 — LinxoTable : tri toutes colonnes, Type dropdown, Appt en lecture seule (spec SPEC.md)
- Toutes les colonnes désormais triables (Fournisseur, Type, Description, Appt, Locataire, Validé)
- Colonne Type remplacée par une liste déroulante (LOYER, ACHAT, ENTRETIEN, GESTION, IMPOTS, INTERNE, PRET, SERVICES, TRAVAUX)
- Colonne Appt en lecture seule (texte), mise à jour automatique lors du choix du locataire
- Suppression de `apartmentOptions` (plus nécessaire)
- Fichiers : `components/admin/LinxoTable.tsx`, `app/admin/payments/page.tsx`

### 2026-04-14 — Filtres Fournisseur/Locataire + dropdowns Appt/Locataire dans LinxoTable (spec SPEC.md)
- Filtre Fournisseur (liste déroulante dynamique depuis les données)
- Filtre Locataire (liste déroulante depuis les locataires actifs)
- Colonne Appt : remplacée par une `SelectCell` liée aux appartements réels
- Colonne Locataire : remplacée par une `SelectCell` liée aux locataires actifs ; sélection auto-remplit apartment_num
- Fichiers : `components/admin/LinxoTable.tsx`, `lib/adminData.ts`, `app/admin/payments/page.tsx`

### 2026-04-14 — Catégorisation transactions Linxo (spec SPEC.md)
- Nouveaux champs sur `transactions_linxo` : supplier, type, description, apartment_num, tenant_name, validated
- Table `linxo_mappings` avec ~120 mappings libellé → type + fournisseur (migration SQL)
- Catégorisation automatique : priorité locataire/garant → mappings table
- Apprentissage : validation d'une transaction insère un nouveau mapping si absent
- UI : colonnes éditables inline (clic → input → blur/Enter), case à cocher Validé
- Filtre "Validé" dans la barre de filtres, lignes validées en fond vert
- Bouton "Catégoriser" qui appelle POST /api/admin/categorize-linxo
- Règles documentées dans BUSINESS_RULES.md §Catégorisation des transactions Linxo
- Fichiers : `supabase/migrations/20260414_categorisation_linxo.sql`, `lib/linxoCategorization.ts`, `app/api/admin/categorize-linxo/route.ts`, `app/api/admin/linxo-transactions/[id]/route.ts`, `components/admin/LinxoTable.tsx`, `lib/linxoImport.ts`

### 2026-04-14 — Tableau de bord annuel : corrections bar chart (spec SPEC.md)
- Filtre bâtiment : même style avec bordures que le filtre Affichage (BUILDING_TOGGLE_COLORS)
- Correction hydration error : suppression de `<title>` dans `<rect>` SVG (locale-dépendant)
- Fichiers : `components/admin/CaBarChartClient.tsx`

### 2026-04-14 — Tableau de bord annuel : bar chart CA mensuel (spec SPEC.md)
- Bar chart SVG du CA encaissé par mois sur l'année, barres empilées par bâtiment
- Filtre bâtiment (toggles dynamiques, tous actifs par défaut)
- Deux modes d'affichage : Loyers CC (montant reçu) et Loyers HC (reçu - charges)
- YTD dynamique selon filtres actifs
- Fichiers : `lib/adminData.ts` (getCaByMonth), `components/admin/CaBarChartClient.tsx` (nouveau), `app/admin/page.tsx`

### 2026-04-14 — Mois en cours : filtres Occupation + Bâtiment dans section Loyers (spec SPEC.md)
- Section Loyers remplacée par composant client `MoisLoyersClient`
- Filtre Occupation (Loué / Disponible / Départ prévu) identique à la page Appartements
- Filtre Bâtiment (toggles dynamiques issus des données, tous actifs par défaut)
- CA encaissé et pie chart réactifs aux deux filtres combinés
- Fichiers : `components/admin/MoisLoyersClient.tsx` (nouveau), `app/admin/mois/page.tsx`

### 2026-04-14 — Corrections UX vitrine + formulaire nouveau bail (spec SPEC.md)
- Vitrine appartement : bloc "Conditions de location" rendu sticky avec le bloc loyer (colonne droite entière sticky)
- Formulaire nouveau bail : tous les champs obligatoires (required HTML5 + label avec *)
- Fichiers : `components/ApartmentDetail.tsx`, `app/admin/apartments/[number]/nouveau-bail/NouveauBailForm.tsx`

### 2026-04-14 — Saisie manuelle d'un bail (spec SPEC.md)
- Nouvelle page `/admin/apartments/[number]/nouveau-bail` avec formulaire complet
- Sections : Bail, Locataire, Garant (optionnel via checkbox)
- Champs bail : date signature (peut être dans le passé), date EDL entrée, durée, loyer HC/charges/CC, caution, type résidence, type bail, notes
- Champs locataire : civilité, prénom/nom, email, téléphone, date/lieu de naissance, situation familiale
- Champs garant : civilité, prénom/nom, email, téléphone, date/lieu de naissance, adresse
- Bouton "+ Créer un bail" affiché sur la fiche appartement quand vacant
- Redirection vers la fiche appartement après création
- Fichiers : `app/admin/apartments/[number]/nouveau-bail/page.tsx`, `NouveauBailForm.tsx`, `actions.ts`
- Modifié : `app/admin/apartments/[number]/page.tsx`

### 2026-04-13 — Nettoyage base et code mort (spec SPEC.md)
- Script SQL de truncate des tables de test : `supabase/migrations/20260413_truncate_test_data.sql`
- Suppression de la route morte `/admin/visitors` (remplacée par mise-en-location)
- Inspection complète : toutes les autres tables et colonnes sont effectivement utilisées dans le code
- Fichiers supprimés : `app/admin/visitors/page.tsx`

### 2026-04-13 — Linxo : ajout source Vieux Palais (spec SPEC.md)
- Détection du fichier `vieux palais.csv` (variantes : vieuxpalais, vieux-palais, vieux_palais)
- Badge amber dans la table, option dans le filtre Source
- Fichiers : `lib/linxoImport.ts`, `components/admin/LinxoTable.tsx`

### 2026-04-13 — Linxo : filtres, tri et colonnes (spec SPEC.md)
- Colonnes affichées : Date, Montant, Libellé, Note, Catégorie, Source (Compte supprimé)
- Tri sur toutes les colonnes (clic sur l'en-tête)
- Recherche texte sur Libellé et Note
- Filtres déroulants Catégorie (dynamique) et Source
- Fichiers : `components/admin/LinxoTable.tsx`

### 2026-04-13 — Paiements : pagination + import Linxo (spec SPEC.md)
- Pagination 10 éléments/page sur la table Paiements (contrôles précédent/suivant + numéros de pages)
- Table `transactions_linxo` : colonnes Date, Libellé, Catégorie, Montant, Notes, N° de chèque, Labels, Nom du compte, Nom de la connexion, source, fingerprint, imported_at
- Import depuis Google Drive (dossier 1PRij2TBgU1I8e7jI5ubnS5Cd-T5-cJmQ) : lit les CSV moulinet/bonsenfants/perso, parse le format Linxo (date DD/MM/YYYY, montant français), déduplique par fingerprint SHA-256
- Bouton "Importer depuis Drive" avec filtre par source + pagination propre
- Migration SQL : `supabase/migrations/20260413_transactions_linxo.sql`
- Fichiers : `lib/linxoImport.ts`, `app/api/admin/import-linxo/route.ts`, `app/api/admin/linxo-transactions/route.ts`, `components/admin/PaymentsClient.tsx`, `components/admin/LinxoTable.tsx`, `app/admin/payments/page.tsx`

### 2026-04-13 — Tableau de bord : déplacement "Occupation" vers Mois en cours (spec SPEC.md)
- Section "Occupation" (stat cards Total/Loués/Disponibles/Départ prévu) déplacée de `/admin` vers `/admin/mois`
- Fichiers : `app/admin/page.tsx`, `app/admin/mois/page.tsx`

### 2026-04-13 — Tableau de bord : séparation en deux pages (spec SPEC.md)
- `/admin` → "Tableau de bord annuel" : occupation (stat cards), indicateurs annuels (CA YTD, taux, durée), calendrier
- `/admin/mois` → "Mois en cours" : génération des loyers, CA mois, camembert payé/impayé, départs dans 30 jours
- Navigation mise à jour avec les deux liens
- Fichiers : `app/admin/page.tsx`, `app/admin/mois/page.tsx`, `app/admin/layout.tsx`

### 2026-04-13 — Calendrier : démarrage du prévisionnel (spec SPEC.md)
- Correction : pour les baux futurs (signing_date > aujourd'hui), le segment pointillé démarrait à la position d'aujourd'hui au lieu de la date de début du bail
- Ex: appt 31 GAZAGNES (24/05/2026) → pointillé commence en mai, pas en avril
- Fichiers : `app/admin/page.tsx`

### 2026-04-13 — Calendrier : appartements manquants (spec SPEC.md)
- Correction du filtre SQL : `a.type != 'BUREAU'` → `(a.type IS NULL OR a.type::text != 'BUREAU')` — les appartements sans type étaient exclus
- Correction du JOIN : utilisation de `move_out_inspection_date` seul (sans COALESCE avec end_date) — un bail dont end_date est expiré mais sans départ effectif était exclu à tort
- Idem dans l'export CSV
- Fichiers : `lib/adminData.ts`, `app/api/admin/export-leases/route.ts`, `app/admin/page.tsx`

### 2026-04-13 — Export CSV : corrections (spec SPEC.md)
- Sélecteur d'année : plage 2016 → année en cours (ordre décroissant), au lieu de ±2 ans
- Loyer HC, Charges, Loyer CC : COALESCE sur les valeurs de l'appartement quand le bail ne les renseigne pas
- Fichiers : `components/admin/ExportLeasesButton.tsx`, `app/api/admin/export-leases/route.ts`

### 2026-04-13 — Calendrier : export CSV des baux par année (spec SPEC.md)
- Bouton "Exporter CSV" avec sélecteur d'année (±2 ans) dans l'en-tête du calendrier
- Route API `/api/admin/export-leases?year=YYYY` : génère un CSV UTF-8 avec BOM (compatible Excel)
- Colonnes : Appartement, Nom Prénom, Date entrée, Date sortie, Loyer HC, Charges, Loyer CC, Date de naissance
- Un appartement avec plusieurs locataires dans l'année génère plusieurs lignes
- Fichiers : `app/api/admin/export-leases/route.ts`, `components/admin/ExportLeasesButton.tsx`, `app/admin/page.tsx`

### 2026-04-13 — Calendrier : nom dans pointillés + zones cliquables (spec SPEC.md)
- Nom du locataire affiché aussi dans les zones prévisionnelles (pointillées), en couleur
- Chaque barre (solide ou pointillée) est cliquable vers /admin/apartments/{number}
- Fichiers : `app/admin/page.tsx`

### 2026-04-13 — Calendrier : positionnement au jour près + label sans numéro (spec SPEC.md)
- Positionnement des barres au jour près (helpers startDayPct/endDayPct) — un bail démarrant le 15 commence visuellement au milieu de la colonne du mois
- Suppression du numéro d'appartement dans la barre colorée (nom du locataire uniquement)
- Fichiers : `app/admin/page.tsx`

### 2026-04-13 — Calendrier : vue prévisionnelle en pointillés (spec SPEC.md)
- Segment solide = occupation confirmée (passé jusqu'à aujourd'hui)
- Segment pointillé = prévisionnel futur :
  - Sans date de départ → barres pointillées jusqu'en décembre
  - Avec date de départ programmée → barres pointillées jusqu'à cette date, vide après
  - Locataire parti (move_out dans le passé) → barre pleine seulement
- `CalendarLease` : `lease_end` → `end_date` + `move_out_date` séparés
- Fichiers : `lib/adminData.ts`, `app/admin/page.tsx`

### 2026-04-13 — Dashboard : calendrier d'occupation + script purge (spec SPEC.md)
- **Calendrier occupation** : vue annuelle en bas du dashboard — une ligne par appartement, barres colorées par locataire, appartements vacants affichés vides
- Nouvelle fonction `getCalendarLeases(year)` dans `lib/adminData.ts`
- Composants `OccupationCalendar` et `buildCalendarRows` ajoutés dans `app/admin/page.tsx`
- **Script purge** : `scripts/purge_visites_candidatures.py` — supprime en cascade visitors/candidates dans Supabase et les dossiers Drive dans /candidats
- Fichiers : `lib/adminData.ts`, `app/admin/page.tsx`, `scripts/purge_visites_candidatures.py`

### 2026-04-13 — Mise en location : lien "Page Disponibilités" (spec SPEC.md)
- Renommage "Page visites →" → "Page Disponibilités →" dans le header de la page mise-en-location
- Fichiers : `app/admin/mise-en-location/page.tsx`

### 2026-04-13 — Multiples ajustements UI (spec SPEC.md)
- **Navbar** : "Prendre RDV" → "Visiter" ; ajout bouton "Déposer mon dossier" (→ /candidater)
- **Home** : suppression du bouton "Prendre rendez-vous pour une visite" sous le filtre
- **CandidateActions** : bouton "Plus intéressé" reste visible à l'état `accepted` (disparaît seulement après "Bail signé")
- **Admin header** : suppression du lien "Visites" ; ordre → Mise en location, Appartements, Paiements, Tableau de bord
- **Dashboard** : "locataires payés" → "locataires ont payé"
- **Détail appartement** : vignette "Départ prévu" (amber) alignée à droite dans la ligne de titre si `move_out_date` renseigné
- **Mise en location** : ajout du lien "Page visites →" (→ /admin/disponibilites) dans le header de la page
- **Visites** : URL `/admin/visites` → `/admin/disponibilites` (dossier renommé, revalidatePath mis à jour)
- Fichiers : `components/Navbar.tsx`, `components/HomeClient.tsx`, `CandidateActions.tsx`, `app/admin/layout.tsx`, `app/admin/page.tsx`, `app/admin/apartments/[number]/page.tsx`, `app/admin/mise-en-location/page.tsx`, `app/admin/disponibilites/` (ex-visites)

### 2026-04-12 — PDF bail : description appartement depuis apartments.description (spec SPEC.md)
- `{{description_appartement}}` remplacé par `apartments.description` au lieu du champ calculé type/surface/étage
- Fichiers : `lib/quittance.ts`

### 2026-04-12 — PDF bail : déplacement vers dossier candidat au clic "Choisir" (spec SPEC.md)
- PDF généré au clic "Choisir" (`accepted`) via `updateApplicationStatusAction` au lieu de `signLeaseAction`
- Données candidat/garant/appartement récupérées depuis la DB dans `updateApplicationStatusAction`
- PDF enregistré dans `/candidats/[aptNum]-[NOM]/` (via `GDRIVE_CANDIDATES_FOLDER_ID`) au lieu de `/locataires/`
- Fichiers : `lib/quittance.ts`, `app/admin/mise-en-location/candidats/[id]/actions.ts`

### 2026-04-12 — Génération PDF bail depuis template Google Docs (spec SPEC.md)
- `generateBailAndUploadToDrive()` dans `lib/quittance.ts` : copie le template Docs, remplace les champs `{{FIELD}}`, exporte en PDF, upload dans le dossier Drive du locataire
- 2 templates : sans garant (`GDOCS_BAIL_SANS_GARANT_ID`) et avec garant (`GDOCS_BAIL_AVEC_GARANT_ID`)
- Déclenché au clic "Bail signé" en step 11 de `signLeaseAction` (non-bloquant)
- Fichier nommé : `{signing_date}_Bail_{aptNum}-{NOM}.pdf`
- Garant : ajout de `title`, `birthDate`, `birthPlace`, `address` dans les opts de `signLeaseAction` et le type de `CandidateActions`
- Scope Google requis : `https://www.googleapis.com/auth/documents` (pour batchUpdate Docs API)
- Fichiers : `lib/quittance.ts`, `app/admin/mise-en-location/candidats/[id]/actions.ts`, `CandidateActions.tsx`, `page.tsx`

### 2026-04-12 — Corrections insurance_attestation, URLs Docusign, déplacement checkbox (spec SPEC.md)
- `insurance_attestation` déplacé de `tenants` vers `leases` (migration `add_insurance_attestation_to_leases.sql`)
- `InsuranceCheckbox` : prop `tenantId` → `leaseId`, action cible `leases`
- DocuSign URLs : normaliseur (UUID → URL complète, ajout `https://` si manquant), placeholder correct `apps.docusign.com/send/documents/details/…`
- Case attestation déplacée du bloc Locataire vers le bloc Bail (sous les liens Docusign)
- Fichiers : `scripts/add_insurance_attestation_to_leases.sql`, `lib/adminData.ts`, `actions.ts`, `InsuranceCheckbox.tsx`, `DocusignUrls.tsx`, `page.tsx`

### 2026-04-12 — Attestation assurance, caution payée, DocuSign, renommage lien EDL (spec SPEC.md)
- Locataire : case "Attestation d'assurance fournie" cochable en temps réel (colonne `tenants.insurance_attestation`)
- Documents : remplace bouton "Quittance de caution" par case "Caution payée ?" avec montant caution ; cochage propose de générer la quittance (colonne `leases.deposit_paid`)
- Bail : lien DocuSign "Bail signé sur Docusign" si envelope trouvée
- EDL : lien DocuSign "EDL Entrée sur Docusign" si envelope trouvée ; renommage "PDF d'entrée → Ouvrir l'EDL d'entrée sur Google Drive"
- DocuSign : stockage manuel des URLs (colonnes `leases.docusign_lease_url` / `docusign_edl_url`) — composant `DocusignUrls` avec 2 champs éditables dans le bloc Bail
- Migrations SQL : `scripts/add_insurance_deposit_paid.sql` + `scripts/add_docusign_urls.sql`
- Fichiers : `lib/adminData.ts`, `lib/docusign.ts`, `app/admin/apartments/[number]/page.tsx`, `app/admin/apartments/[number]/actions.ts`, `components/admin/InsuranceCheckbox.tsx`, `components/admin/DepositPaidCheckbox.tsx`

### 2026-04-11 — Page confirmation visite enrichie + description agenda (spec SPEC.md)
- Page confirmation `/visiter` : affiche date, heure, adresse, contact complet, instructions et conditions
- Description événement Google Agenda : "Visite programmée appartement(s) : ..." (suppression de "de l'(des)")
- `AvailabilityData` étendu avec `contactName/Phone/Email/Website` passés depuis `page.tsx`
- Fichiers : `components/VisitorForm.tsx`, `app/visiter/page.tsx`, `lib/quittance.ts`

### 2026-04-10 — Prorata loyer 1er mois à la signature du bail (spec SPEC.md)
- "Bail signé" génère maintenant la 1ère ligne `rents` avec prorata si signing_date > 1er du mois
- Formule : `prorataDays = daysInMonth - signingDay + 1`, `amount = round(prorataDays / daysInMonth × loyer CC, 2)`
- Récupération du `rent_including_charges` depuis la jointure `candidate_applications → apartments`
- Règle de prorata documentée dans `BUSINESS_RULES.md §Loyers et prorata`
- Fichiers : `app/admin/mise-en-location/candidats/[id]/actions.ts`, `BUSINESS_RULES.md`

### 2026-04-10 — Fix statuts candidats dans LettingTable + nomenclature Drive (spec SPEC.md)
- LettingTable : statuts en français (Nouvelle/Acceptée/Rejetée/Plus intéressé/Bail signé), couleurs cohérentes avec page détail (Bleu/Vert/Rouge/Gris/Vert foncé)
- `moveCandidateFolderToTenants` : ne renomme plus le dossier, conserve `{aptNum}-NOM` dans `/locataires`
- Fichiers : `app/admin/mise-en-location/LettingTable.tsx`, `lib/quittance.ts`

### 2026-04-10 — Actions candidat : Rejeter/Choisir/Plus intéressé/Bail signé (spec SPEC.md)
- `/candidater` : lookup visiteur rendu strictement non-bloquant (try/catch)
- Bloc "Demande de bail" : ajout durée de location souhaitée du visiteur (`desired_duration_months`)
- Boutons Actions refondus : "Rejeter" et "Choisir" mettent à jour le statut candidat ET le statut visiteur lié (best-effort)
- Nouveau bouton "Plus intéressé" : statut `withdrawn`, désactive toutes les actions après
- Après "Choisir" : bouton "Bail signé" → crée locataire, bail, `lease_tenants`, garant si présent, déplace dossier Drive `/candidats` → `/locataires`, marque candidature `signed`
- Tous les statuts terminaux (`accepted`, `rejected`, `withdrawn`, `signed`) affichent un message et désactivent les boutons
- Nouveaux statuts : `withdrawn`, `signed` dans `candidate_applications` (script `scripts/add_candidate_statuses.sql`)
- `lib/quittance.ts` : nouvelle fonction `moveCandidateFolderToTenants` (déplace + renomme dossier Drive)
- Fichiers : `app/candidater/actions.ts`, `lib/adminData.ts`, `lib/quittance.ts`, `app/admin/mise-en-location/candidats/[id]/actions.ts`, `CandidateActions.tsx`, `page.tsx`

### 2026-04-10 — Liaison candidat/visiteur + refonte page détail candidat (spec SPEC.md)
- Nouveau script SQL : `scripts/add_visitor_link.sql` — colonne `visitor_id` dans `candidate_applications`
- `createCandidateAction` : recherche un visiteur par email (exact) puis téléphone (9 derniers chiffres) et enregistre le lien `visitor_id` à la création
- `getCandidateDetail` : enrichi avec les données du visiteur lié (visit_date, visit_time, total_income, comments)
- Page détail candidat : layout 2 colonnes, "Demande de bail" remonté en premier, infos visiteur intégrées dedans (date visite, revenus, commentaires), statut retiré du bloc demande
- Nouveau bloc Actions (colonne droite) : case "Revenus vérifiés" + boutons "Rejeter" / "Choisir" activés uniquement si cochée
- Documents déplacés en colonne droite sous Actions
- Nouvelles fichiers : `app/admin/mise-en-location/candidats/[id]/actions.ts`, `CandidateActions.tsx`
- Fichiers modifiés : `lib/adminData.ts`, `app/candidater/actions.ts`, `app/admin/mise-en-location/candidats/[id]/page.tsx`

### 2026-04-10 — Corrections mise en location post-QA (spec SPEC.md)
- Fix "Invalid date" : `ca.created_at::text` → `::date::text` dans `getRecentCandidates` et `getCandidateDetail` (timestamp complet incompatible avec fmtDate)
- Fix "Dossier reçu le" dans le détail candidat : utilise désormais `ca.created_at` (date de la demande) et non `c.created_at` (date d'enregistrement du candidat)
- Fix React key warning : `<>` → `<Fragment key={apt.id}>` dans LettingTable
- Fix statut "Nouvelle" non propagé : corrigé dans la page détail candidat (STATUS_LABELS + STATUS_COLORS cohérents avec LettingTable)
- Script SQL de nettoyage du schéma : `scripts/cleanup_candidates_schema.sql` — supprime colonnes orphelines (`apartment_id`, `desired_signing_date`, `visitor_id`, colonnes `g_*`) dans `candidates` si elles existent
- Fichiers : `lib/adminData.ts`, `app/admin/mise-en-location/LettingTable.tsx`, `app/admin/mise-en-location/candidats/[id]/page.tsx`, `scripts/cleanup_candidates_schema.sql`

### 2026-04-10 — Améliorations mise en location + fix candidater (spec SPEC.md)
- Fix bug UUID "undefined" sur page détail candidat : `params` est une Promise en Next.js 15, ajout de `await params`
- Statut candidature "Nouvelle" remplace "En attente"
- Appartements + candidatures fusionnés en un seul accordion : clic sur une ligne d'appartement déplie les candidatures
- Suppression du lien "Fiche →" dans la section appartements
- Visites : affichage de toutes les visites avec pagination 5 items/page (composant client)
- CandidateForm : bloc "Vos justificatifs" masqué jusqu'à ce qu'une valeur soit sélectionnée pour "Avez-vous un garant ?"
- Nouveaux composants : `LettingTable.tsx`, `VisitsTable.tsx` (client components)
- Fichiers : `app/admin/mise-en-location/page.tsx`, `app/admin/mise-en-location/LettingTable.tsx`, `app/admin/mise-en-location/VisitsTable.tsx`, `app/admin/mise-en-location/candidats/[id]/page.tsx`, `lib/adminData.ts`, `components/CandidateForm.tsx`

### 2026-04-10 — Tableau de bord mise en location /admin/mise-en-location (spec SPEC.md)
- Nouvelle page `/admin/mise-en-location` remplaçant `/admin/visitors`
- KPIs : visites en attente / total, candidatures en attente / total, appartements disponibles, prochainement libres
- Section appartements disponibles ou prochainement libres avec compteurs visites et candidatures
- Section candidatures regroupées par appartement avec accès au détail
- Page de détail candidat `/admin/mise-en-location/candidats/[id]` : infos perso, garant, demande de bail, documents Drive cliquables
- Section visites récentes (10 dernières)
- Nav admin : "Visites" → "Mise en location"
- Nouvelles fonctions : `getLettingKpis`, `getLettingApartments`, `getRecentCandidates`, `getRecentVisits`, `getCandidateDetail`, `getCandidateGuarantor`, `getCandidateDocuments`
- Fichiers : `lib/adminData.ts`, `app/admin/mise-en-location/page.tsx`, `app/admin/mise-en-location/candidats/[id]/page.tsx`, `app/admin/layout.tsx`

### 2026-04-09 — Fix référencement candidate_documents dans Supabase (spec SPEC.md)
- Séparation en deux blocs try/catch indépendants : upload Drive d'un côté, insert Supabase `candidate_documents` de l'autre
- Avant : erreur Supabase masquée par le catch Drive → message "documents non envoyés" affiché alors que Drive avait réussi
- Après : si Drive OK et Supabase OK → aucun avertissement ; chaque bloc rapporte sa propre erreur si elle se produit
- Fichiers : `app/candidater/actions.ts`

### 2026-04-09 — Fix soumission /candidater + agent QA E2E (spec SPEC.md)
- Fix "File not found" : upload Drive rendu non-bloquant, candidat sauvegardé en base même si Drive échoue
- Validation explicite de GDRIVE_CANDIDATES_FOLDER_ID (rejette "À_REMPLIR")
- Avertissement affiché sur la page de succès si Drive a échoué
- TEST_PROTOCOL.md : ajout Étape 2b — Tests E2E obligatoires (formulaires, pages cibles, vérification Supabase)
- Fichiers : `app/candidater/actions.ts`, `components/CandidateForm.tsx`, `TEST_PROTOCOL.md`

### 2026-04-09 — Fix upload Drive + ajout fichiers par section (spec SPEC.md)
- Fix erreur "File not found: ." : `import { Readable } from 'stream'` était au milieu du fichier (illégal en ES modules) → déplacé en tête de `lib/quittance.ts`
- Nouvelle UI FileSection : ajout de fichiers un par un avec liste visible et bouton ×, jusqu'à 5 par section
- Injection des fichiers depuis le state React directement dans FormData au submit (fiable, sans DataTransfer/input caché)
- Fichiers : `lib/quittance.ts`, `components/CandidateForm.tsx`

### 2026-04-09 — Corrections formulaire /candidater (spec SPEC.md)
- Fix date bail : même jour que move_out autorisé (`<` strict au lieu de `<=`)
- Étoile rouge sur pièces jointes obligatoires (Identité, Revenus si pas garant, pièces garant)
- Pièces garant affichées avant pièces locataire
- Limite 5 fichiers par section validée au submit côté client
- SQL de création des tables dans `scripts/create_candidates_tables.sql` (tables manquantes → erreur corrigée une fois le script exécuté dans Supabase)
- Fichiers : `components/CandidateForm.tsx`, `scripts/create_candidates_tables.sql`

### 2026-04-09 — Fix calendrier sortie + améliorations /candidater (spec SPEC.md)
- Fix calendrier : renommé en "Etat des lieux de sortie" (et non d'entrée)
- CandidateForm : validation email/phone (blur, clear on change) identique à VisitorForm
- CandidateForm : date naissance avec défaut 01/01/2000, max = aujourd'hui - 16 ans, obligatoire
- CandidateForm : adresse placeholder "N° rue, code postal, ville, pays"
- CandidateForm : bloc "Date souhaitée" séparé avant "Appartement souhaité"
- CandidateForm : justificatifs décomposés en sous-sections (Identité obligatoire, Revenus conditionnel garant, Statut facultatif) pour candidat et garant
- Fichiers : `lib/quittance.ts`, `components/CandidateForm.tsx`, `app/candidater/actions.ts`

### 2026-04-09 — Événement calendrier préavis enrichi + page /candidater (spec SPEC.md)
- Fix événement calendrier : dateTime 14h-14h30 Europe/Paris, nom "Etat des lieux d'entrée [apt] [NOM]", description complète (signing_date, deposit, lease_type, garant)
- Nouvelle page `/candidater` : formulaire candidature (infos perso, garant conditionnel, appartement, date souhaitée, upload justificatifs Drive)
- Upload fichiers vers Google Drive `/candidats/{num}-{NOM}/justificatifs/candidate` et `guarantor`
- Nouveaux fichiers : `app/candidater/page.tsx`, `app/candidater/actions.ts`, `components/CandidateForm.tsx`
- `lib/adminData.ts` : ajout `getApartmentsForCandidature`, `lib/quittance.ts` : ajout `uploadCandidateDocuments`
- Tables Supabase à créer : voir note Handoff QA

### 2026-04-09 — Corrections garant, token Google, nomenclature Drive (spec SPEC.md)
- Fix root cause bloc garant vide : `guarantors.tenant_id` (pas `lease_id`) → requête via `JOIN lease_tenants`
- Fix CC garant quittance caution + attestation : même correction FK → email garant maintenant récupéré
- Fix token Google Calendar : `GOOGLE_REFRESH_TOKEN` n'avait pas le scope calendar → utilisation de `GMAIL_REFRESH_TOKEN` pour tout (drive + calendar + gmail.compose)
- Fix nomenclature Drive : dossiers `{num}_{NOM.UPPER()}`, fichiers bail `_Bail_`, fichiers EDL `_EDLInventaire_`
- Suppression de `makeGmailAuth` redondante → une seule fonction `makeGoogleAuth`
- Fichiers : `lib/adminData.ts`, `lib/quittance.ts`

### 2026-04-09 — Page détail appartement : garant, CC, EDL Drive, sections post-préavis (spec SPEC.md)
- Ajout bloc Garant (nom, email, téléphone / message si aucun) entre Locataire et Bail
- Correction CC garant sur quittance de caution et attestation : utilisation du client service role (createAdminClient) au lieu du client anon qui échouait silencieusement
- Ajout lien Google Drive vers le PDF d'EDL d'entrée dans la section État des lieux
- Correction : sections Actions, EDL, Documents restent visibles après saisie d'un préavis (`isOccupied = !!lease_id` sans `&& !move_out_date`)
- Ajout `getGuarantorForLease` dans `lib/adminData.ts`, `getDriveEdlEntryUrl` dans `lib/quittance.ts`
- Fichiers : `lib/adminData.ts`, `lib/quittance.ts`, `app/admin/apartments/[number]/page.tsx`

### 2026-04-09 — Corrections page /visiter (spec SPEC.md)
- Adresse complète du bâtiment affichée à la place du short_name
- Liens "Voir tous les appartements" et "Voir la fiche" ouverts dans un nouvel onglet
- Corrigé props manquantes sur AptCard (isSelected, onToggle) → sélection, warnings revenus et bouton submit fonctionnels
- Fichiers : `components/VisitorForm.tsx`

### 2026-04-09 — Déplacement CTA "Visiter" sous le filtre de recherche
- Supprimé le bouton "Prendre rendez-vous" du hero (section `bg-blue-light`)
- Ajouté le même bouton centré sous `FilterBar`, au-dessus de la grille d'appartements
- Fichiers : `components/HomeClient.tsx`

<!-- L'agent DEV doit ajouter une entrée ici après chaque feature. Format :
### YYYY-MM-DD — Titre de la feature
- Ce qui a été ajouté / modifié / corrigé
- Fichiers touchés
-->
