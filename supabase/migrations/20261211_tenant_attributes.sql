-- Migration : attributs locataires enrichis (nationalité, études, travail, bourse, garant)
-- Projet Supabase : gestion-locative (rskfplsmhgbqbxnjxnmn)
-- Préparé le 11/12/2026 pour Claude Code — spec : proposition_migration_supabase.md
-- Migration PUREMENT ADDITIVE et idempotente (add column if not exists) : aucun DROP, aucun renommage.
-- À appliquer AVANT le script d'import scripts/import_attributs_locataires.mjs (portage Node du script Python fourni).
-- RLS : les colonnes ajoutées héritent des politiques de leur table hôte, aucune politique à créer.
-- À exécuter dans l'éditeur SQL Supabase (run_sql est en lecture seule depuis 20261130_secure_run_sql.sql).

begin;

-- ---------------------------------------------------------------------------
-- 1. Identité stable -> public.tenants
-- ---------------------------------------------------------------------------
alter table public.tenants
  add column if not exists nationality text,        -- ex. 'Française' ; NULL = non trouvée
  add column if not exists birth_country text,      -- ex. 'France' (birth_date / birth_place existent déjà)
  add column if not exists nationality_source text  -- provenance : 'piece', 'deduite', 'memoire'
    check (nationality_source in ('piece','deduite','memoire'));

-- ---------------------------------------------------------------------------
-- 2. Garant -> public.guarantors (la table existe ; on ajoute lien + revenu)
--    Le « garant oui/non » se déduit de l'existence d'une ligne : pas de booléen.
-- ---------------------------------------------------------------------------
alter table public.guarantors
  add column if not exists relationship text,             -- 'père','mère','parents','autre','non précisé'
  add column if not exists monthly_income_eur numeric(10,2); -- revenu mensuel INDIVIDUEL du garant

-- ---------------------------------------------------------------------------
-- 3. Photo à l'entrée dans le bail -> public.lease_tenants
--    (études / travail / bourse décrivent la situation à la signature du bail)
-- ---------------------------------------------------------------------------
alter table public.lease_tenants
  add column if not exists studies_institution text,        -- établissement, ex. 'Université de Rouen'
  add column if not exists studies_type text,               -- liste déroulante côté appli
  add column if not exists studies_program text,            -- programme / spécialité (texte libre)
  add column if not exists employment_type text,            -- 'apprenti','alternant','salarié','job étudiant','stage','non'
  add column if not exists monthly_income_eur numeric(10,2),-- revenu mensuel du locataire
  add column if not exists scholarship_status text
    check (scholarship_status in ('oui','non trouvee')),    -- 'non trouvee' = valeur métier, ≠ 'non'
  add column if not exists scholarship_amount_year_eur numeric(10,2), -- montant ANNUEL de bourse
  add column if not exists scholarship_level text,          -- échelon CROUS : '0bis' à '7'
  add column if not exists attributes_notes text;           -- provenance / commentaires d'extraction

-- ---------------------------------------------------------------------------
-- 4. Miroir côté candidats (collecte à la source — champs de saisie obligatoires
--    du formulaire ; dépôt des pièces libre, contrôle de cohérence à la validation)
-- ---------------------------------------------------------------------------
alter table public.candidates
  add column if not exists nationality text,
  add column if not exists birth_country text,
  add column if not exists nationality_source text
    check (nationality_source in ('piece','deduite','memoire')),
  add column if not exists studies_institution text,
  add column if not exists studies_type text,
  add column if not exists studies_program text,
  add column if not exists employment_type text,
  add column if not exists monthly_income_eur numeric(10,2),
  add column if not exists scholarship_status text
    check (scholarship_status in ('oui','non trouvee')),
  add column if not exists scholarship_amount_year_eur numeric(10,2),
  add column if not exists scholarship_level text;

alter table public.candidate_guarantors
  add column if not exists relationship text,
  add column if not exists monthly_income_eur numeric(10,2);

commit;

-- Vérification après migration :
-- select table_name, column_name from information_schema.columns
-- where table_schema='public' and column_name in
-- ('nationality','birth_country','nationality_source','relationship','monthly_income_eur',
--  'studies_institution','studies_type','studies_program','employment_type',
--  'scholarship_status','scholarship_amount_year_eur','scholarship_level','attributes_notes')
-- order by table_name, column_name;
