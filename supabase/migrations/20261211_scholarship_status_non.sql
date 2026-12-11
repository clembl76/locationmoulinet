-- Bourse : autoriser la réponse « non » déclarée par le candidat (formulaire /candidater).
-- La migration 20261211_tenant_attributes.sql n'acceptait que 'oui' et 'non trouvee' (historique) :
-- un candidat qui répond « non » ne pouvait donc pas être enregistré.
-- 'non' (réponse déclarée) et 'non trouvee' (historique : pas de justificatif) restent deux valeurs
-- distinctes, jamais converties l'une en l'autre.
-- Concerne candidates (saisie) et lease_tenants (copie à la conversion candidat → locataire).
-- À exécuter dans l'éditeur SQL Supabase. Idempotent. Aucune donnée modifiée.

begin;

alter table public.candidates drop constraint if exists candidates_scholarship_status_check;
alter table public.candidates add constraint candidates_scholarship_status_check
  check (scholarship_status in ('oui', 'non', 'non trouvee'));

alter table public.lease_tenants drop constraint if exists lease_tenants_scholarship_status_check;
alter table public.lease_tenants add constraint lease_tenants_scholarship_status_check
  check (scholarship_status in ('oui', 'non', 'non trouvee'));

commit;
