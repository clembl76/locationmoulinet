-- ⚠️  À EXÉCUTER MANUELLEMENT dans l'éditeur SQL du dashboard Supabase.
-- Ce projet n'a ni connexion Postgres directe ni RPC générique capable d'exécuter
-- du DDL (le seul RPC dispo, run_sql, est en lecture seule).
--
-- Lecture du magasin comptable (schéma banking) par l'admin.
--
-- Constat (2026-12-04) : run_sql appelée avec la clé service role répond
-- « permission denied for schema banking ». L'admin doit pouvoir LIRE :
--   • banking.transactions  — page Paiements et fiche appartement ;
--   • banking.accounts      — slug du compte affiché à côté de chaque transaction ;
--   • banking.rent_match_log — statut de rapprochement (lecture seule, pour la suite).
--
-- Lecture seule : aucun droit d'écriture n'est accordé. Les tables banking.* sont
-- alimentées uniquement par les scripts côté base (import, apply_category_rules.py,
-- match_rents.py). anon et authenticated n'obtiennent aucun droit.

GRANT USAGE ON SCHEMA banking TO service_role;

GRANT SELECT ON banking.transactions   TO service_role;
GRANT SELECT ON banking.accounts       TO service_role;
GRANT SELECT ON banking.rent_match_log TO service_role;

-- Vérification après exécution (doit renvoyer un nombre, pas une erreur de droits) :
-- SELECT public.run_sql('SELECT count(*) FROM banking.transactions');
-- (ou recharger /admin/payments : la liste des transactions bancaires doit s'afficher)
