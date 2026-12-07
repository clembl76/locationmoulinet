-- ⚠️  À EXÉCUTER MANUELLEMENT dans l'éditeur SQL du dashboard Supabase.
-- Ce projet n'a ni connexion Postgres directe ni RPC générique capable d'exécuter
-- du DDL (le seul RPC dispo, run_sql, est en lecture seule).
--
-- rents.quittance_issued_at : date de génération de la quittance du loyer.
-- Un loyer est « quittance à générer » ssi amount_received > 0 AND quittance_issued_at IS NULL
-- (bouton « Générer les quittances en attente » de la page Paiements).

ALTER TABLE public.rents
  ADD COLUMN IF NOT EXISTS quittance_issued_at timestamptz NULL;

-- Initialisation de l'historique (une seule fois) : tous les loyers reçus d'avant
-- décembre 2026 sont considérés comme déjà quittancés.
UPDATE public.rents
SET quittance_issued_at = COALESCE(received_at::timestamptz, now())
WHERE (year < 2026 OR (year = 2026 AND month < 12))
  AND amount_received > 0
  AND quittance_issued_at IS NULL;
