-- Sécurité : verrouillage de la RPC run_sql et des accès anonymes.
--
-- Constat (lecture du catalogue le 2026-11-30) : public.run_sql(query text) est
--   • SECURITY DEFINER, propriétaire postgres (BYPASSRLS) ;
--   • exécutable par PUBLIC, anon et authenticated ;
--   • VOLATILE, sans search_path fixé.
-- La clé anon étant publique par conception, quiconque la possède peut appeler
-- /rest/v1/rpc/run_sql directement, sans passer par l'application, et exécuter ses requêtes
-- avec les droits de postgres : la RLS ne protège alors aucune table.
--
-- ⚠️ ORDRE OBLIGATOIRE : déployer d'abord le code qui appelle run_sql avec la clé service role
-- (lib/adminData.ts), PUIS exécuter ce fichier dans l'éditeur SQL Supabase. Dans l'ordre inverse,
-- le site ne peut plus rien lire. Ne pas attendre entre les deux : la faille reste ouverte
-- tant que ce fichier n'est pas exécuté.

BEGIN;

-- ─── 1. run_sql : réservée au serveur ────────────────────────────────────────

REVOKE EXECUTE ON FUNCTION public.run_sql(text) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.run_sql(text) TO service_role;

-- La fonction s'exécute avec les droits de l'appelant et non plus ceux de postgres : si le droit
-- EXECUTE était un jour rendu à anon par erreur, la RLS s'appliquerait.
ALTER FUNCTION public.run_sql(text) SECURITY INVOKER;

-- STABLE : PostgreSQL exécute alors le SQL dynamique en lecture seule (INSERT / UPDATE / DELETE /
-- DDL directs refusés). Cela ne couvre pas les effets d'une fonction VOLATILE appelée par la requête.
ALTER FUNCTION public.run_sql(text) STABLE;
ALTER FUNCTION public.run_sql(text) SET search_path = public, pg_temp;

-- ─── 2. Autre fonction SECURITY DEFINER exposée ──────────────────────────────
-- Fonction de trigger d'événement : personne n'a besoin de l'exécuter directement.

REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

-- ─── 3. Écritures anonymes ───────────────────────────────────────────────────
-- Les formulaires publics écrivent via des server actions avec la clé service role. Ces policies
-- permettaient d'insérer directement dans les tables, sans aucune des validations de l'application.

DROP POLICY IF EXISTS "anon insert" ON public.visitors;
DROP POLICY IF EXISTS "anon insert" ON public.visitor_apartments;
DROP POLICY IF EXISTS "anon insert" ON public.candidates;
DROP POLICY IF EXISTS "anon insert" ON public.candidate_guarantors;
DROP POLICY IF EXISTS "anon insert" ON public.candidate_applications;
DROP POLICY IF EXISTS "anon insert" ON public.candidate_documents;

-- L'application n'utilise pas Supabase Auth : ces policies donneraient tous les droits à tout
-- compte « authenticated » (créé par exemple via une inscription laissée ouverte).
DROP POLICY IF EXISTS "Authenticated users can do everything" ON public.transactions;
DROP POLICY IF EXISTS "Authenticated users can do everything" ON public.electricity_consumption;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- ─── Vérification (à lancer après exécution) ─────────────────────────────────
-- Attendu : anon = false, authenticated = false, service_role = true,
--           security_definer = false, volatility = 's'
--
-- SELECT has_function_privilege('anon', p.oid, 'EXECUTE')          AS anon,
--        has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated,
--        has_function_privilege('service_role', p.oid, 'EXECUTE')  AS service_role,
--        p.prosecdef AS security_definer, p.provolatile AS volatility
-- FROM pg_proc p WHERE p.oid = 'public.run_sql(text)'::regprocedure;
