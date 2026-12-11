-- Migration : schéma « martine » — comptes bancaires de Martine François (appartement 1000, Vieux Palais)
-- Projet Supabase : gestion-locative (rskfplsmhgbqbxnjxnmn)
-- Spec : spec-schema-martine-claude-code.pdf (décision de Clémentine du 11/12/2026)
-- ⚠️  À EXÉCUTER MANUELLEMENT dans l'éditeur SQL Supabase (run_sql est en lecture seule).
--
-- Principe : schéma séparé qui réplique banking.accounts / banking.transactions à l'identique,
-- plus une table-pont vers public.rents. Les comptes de Martine ne sont JAMAIS mélangés à banking :
--   • aucune table, vue ou fonction existante n'est modifiée (banking, public.rents,
--     public.rent_payments, v_macro_monthly, v_monthly_summary… restent intacts) ;
--   • aucune vue existante ne lit martine ; seule martine.v_contreparties lit banking (sens unique).
--
-- Protection (décision du 11/12/2026 : « RLS + aucun accès API ») :
--   • RLS activée sur toutes les tables, SANS aucune policy ;
--   • aucun droit pour anon, authenticated ni service_role (ni sur le schéma, ni sur les tables) ;
--   • seul le propriétaire (postgres, connexion directe des scripts d'import) lit et écrit.
--   L'admin locationmoulinet.fr (service_role) ne voit donc rien du schéma martine.
--   Ne PAS ajouter « martine » aux schémas exposés de l'API (Settings → API → Exposed schemas).
--
-- Migration purement additive et idempotente (if not exists / on conflict do nothing).

begin;

create schema if not exists martine;
revoke all on schema martine from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 1. martine.accounts — même structure que banking.accounts
-- ---------------------------------------------------------------------------
create table if not exists martine.accounts (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique,          -- ex. 'lbp-martine-courant' (confirmé au 1er import)
  label      text not null,
  bank       text not null,
  country    text,
  currency   character(3) not null,
  purpose    text,
  owner      text default 'Martine François',
  notes      text,
  created_at timestamptz not null default now()
);
-- Aucun compte n'est créé ici : le slug, l'intitulé et la banque seront confirmés au premier import.

-- ---------------------------------------------------------------------------
-- 2. martine.transactions — même structure que banking.transactions
--    Déduplication : UNIQUE (account_id, source_hash), même hash que linxo_to_sql.py.
-- ---------------------------------------------------------------------------
create table if not exists martine.transactions (
  id                uuid primary key default gen_random_uuid(),
  account_id        uuid not null references martine.accounts(id),
  transaction_date  date not null,
  value_date        date,
  label             text not null,
  amount            numeric not null,
  currency          character(3) not null,
  amount_eur        numeric,
  category          text,                   -- catégorie brute Linxo
  project           text,
  source            text not null,
  source_id         text,
  source_hash       text not null,
  raw               jsonb,
  imported_at       timestamptz not null default now(),
  notes             text,
  category_perso    text,
  subcategory_perso text,
  unique (account_id, source_hash)
);
create index if not exists idx_martine_transactions_account_date
  on martine.transactions (account_id, transaction_date);
create index if not exists idx_martine_transactions_project_date
  on martine.transactions (project, transaction_date);

-- ---------------------------------------------------------------------------
-- 3. martine.rent_payments — table-pont transaction de Martine → ligne de loyer
--    Calquée sur public.rent_payments (qui reste intacte et ne sert que banking).
-- ---------------------------------------------------------------------------
create table if not exists martine.rent_payments (
  id                     uuid primary key default gen_random_uuid(),
  rent_id                uuid not null references public.rents(id) on delete cascade,
  martine_transaction_id uuid not null unique references martine.transactions(id),
  amount                 numeric not null,
  matched_by             text not null check (matched_by in ('auto', 'manual')),
  match_rule             text,
  created_at             timestamptz not null default now()
);
create index if not exists martine_rent_payments_rent_id_idx
  on martine.rent_payments (rent_id);

-- ---------------------------------------------------------------------------
-- 4. martine.rent_match_log — journal du pointage (cas appariés ET non appariés)
--    Calqué sur banking.rent_match_log : une ligne par transaction examinée.
-- ---------------------------------------------------------------------------
create table if not exists martine.rent_match_log (
  id                     uuid primary key default gen_random_uuid(),
  martine_transaction_id uuid not null unique references martine.transactions(id),
  status                 text not null check (status in
    ('matched', 'partial', 'overpaid', 'ambiguous', 'unmatched', 'excluded', 'already_paid')),
  reason                 text,
  details                jsonb,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 5. martine.rent_payer_mappings — libellés payeur → bail (comme public.rent_payer_mappings)
--    Séparée de la table publique pour ne pas influencer match_rents.py côté Clémentine.
--    Orthographes à compléter après le premier import réel.
-- ---------------------------------------------------------------------------
create table if not exists martine.rent_payer_mappings (
  id         uuid primary key default gen_random_uuid(),
  pattern    text not null,
  lease_id   uuid not null references public.leases(id),
  note       text,
  created_at timestamptz not null default now(),
  unique (pattern, lease_id)
);
insert into martine.rent_payer_mappings (pattern, lease_id, note) values
  ('BEGORRE', 'b146dd7d-7fce-4148-8f14-5d4aa84dc193', 'Bail Begorre-Guenard, appartement 1000 (Vieux Palais) — orthographe à confirmer au 1er import'),
  ('GUENARD', 'b146dd7d-7fce-4148-8f14-5d4aa84dc193', 'Bail Begorre-Guenard, appartement 1000 (Vieux Palais) — orthographe à confirmer au 1er import')
on conflict (pattern, lease_id) do nothing;

-- ---------------------------------------------------------------------------
-- 6. martine.contrepartie_patterns — mots-clés qui désignent l'autre famille
--    side = 'clementine' : motifs cherchés dans banking.transactions (libellé + notes)
--                          pour repérer les flux avec Martine ;
--    side = 'martine'    : motifs cherchés dans martine.transactions
--                          pour repérer les flux avec Clémentine / Jawad.
--    Ajustables sans migration (INSERT / DELETE dans l'éditeur SQL).
-- ---------------------------------------------------------------------------
create table if not exists martine.contrepartie_patterns (
  id         uuid primary key default gen_random_uuid(),
  side       text not null check (side in ('clementine', 'martine')),
  pattern    text not null,
  note       text,
  created_at timestamptz not null default now(),
  unique (side, pattern)
);
insert into martine.contrepartie_patterns (side, pattern, note) values
  ('clementine', 'MARTINE',     'Libellés LBP : « FRANCOIS MARTINE », « MARTINE JEANNE BERTHE FR »'),
  ('clementine', 'FRANCOIS',    null),
  ('clementine', 'FRANÇOIS',    null),
  ('clementine', 'VIEUX PALA',  'Couvre « vieux palais » et la troncature « vieux pala »'),
  ('martine',    'BLANCHON',    'Clémentine — orthographes à confirmer au 1er import'),
  ('martine',    'CLEMENTINE',  null),
  ('martine',    'CLÉMENTINE',  null),
  ('martine',    'JAWAD',       null)
on conflict (side, pattern) do nothing;

-- ---------------------------------------------------------------------------
-- 7. martine.v_contreparties — contrôle des flux croisés Clémentine ↔ Martine
--
--    Candidats : côté Clémentine, transactions de banking dont libellé/notes contiennent un
--    motif 'clementine' ; côté Martine, transactions de martine dont libellé/notes contiennent
--    un motif 'martine'. Seule la période couverte par l'import de Martine est examinée
--    (sinon tout l'historique de Clémentine antérieur ressortirait orphelin).
--
--    type_flux :
--      • paire_directe      : un flux et sa contrepartie de signe opposé, même montant, ±5 jours
--                             (débit Clémentine ↔ crédit Martine, ou débit Martine ↔ crédit Clémentine).
--                             En cas de plusieurs candidats, la paire à l'écart de dates le plus
--                             faible l'emporte (appariement 1 pour 1).
--      • avance_remboursee  : débit de Clémentine fait POUR Martine (ex. caution rendue au locataire,
--                             charges avancées), compensé par un crédit de Martine sur les comptes de
--                             Clémentine de même montant à ±5 jours, lui-même apparié côté Martine.
--                             Cas test Louis Mathieu 01/07/2025 : −478 (à Louis) compensé par +478
--                             (de Martine), qui s'apparie avec le −478 chez Martine.
--      • orphelin_clementine: flux Clémentine sans contrepartie (cas test Jeffray 09/12/2024 : −580).
--      • orphelin_martine   : flux Martine sans contrepartie.
--
--    security_invoker : la vue s'exécute avec les droits de l'appelant ; sans GRANT, elle ne
--    peut pas servir de porte d'entrée vers banking.
-- ---------------------------------------------------------------------------
create or replace view martine.v_contreparties with (security_invoker = true) as
with periode as (
  select min(transaction_date) as debut, max(transaction_date) as fin
  from martine.transactions
),
cote_clementine as (
  select t.id, a.slug as compte, t.transaction_date, t.amount, t.label, t.notes
  from banking.transactions t
  join banking.accounts a on a.id = t.account_id
  cross join periode p
  where t.transaction_date between p.debut - 5 and p.fin + 5
    and exists (
      select 1 from martine.contrepartie_patterns cp
      where cp.side = 'clementine'
        and concat_ws(' ', t.label, t.notes) ilike '%' || cp.pattern || '%'
    )
),
cote_martine as (
  select t.id, a.slug as compte, t.transaction_date, t.amount, t.label, t.notes
  from martine.transactions t
  join martine.accounts a on a.id = t.account_id
  where exists (
    select 1 from martine.contrepartie_patterns cp
    where cp.side = 'martine'
      and concat_ws(' ', t.label, t.notes) ilike '%' || cp.pattern || '%'
  )
),
-- Paires directes : montants opposés, ±5 jours, le plus proche des deux côtés.
candidats_directs as (
  select c.id as c_id, m.id as m_id,
         abs(m.transaction_date - c.transaction_date) as ecart,
         row_number() over (partition by c.id order by abs(m.transaction_date - c.transaction_date), m.id) as rang_c,
         row_number() over (partition by m.id order by abs(m.transaction_date - c.transaction_date), c.id) as rang_m
  from cote_clementine c
  join cote_martine m
    on m.amount = -c.amount
   and abs(m.transaction_date - c.transaction_date) <= 5
),
paires_directes as (
  select c_id, m_id, ecart from candidats_directs where rang_c = 1 and rang_m = 1
),
-- Avances remboursées : débit Clémentine non apparié ↔ crédit Clémentine (apparié à Martine)
-- de même montant à ±5 jours.
candidats_avances as (
  select d.id as debit_id, k.id as credit_id, pd.m_id,
         abs(k.transaction_date - d.transaction_date) as ecart,
         row_number() over (partition by d.id order by abs(k.transaction_date - d.transaction_date), k.id) as rang_d,
         row_number() over (partition by k.id order by abs(k.transaction_date - d.transaction_date), d.id) as rang_k
  from cote_clementine d
  join cote_clementine k
    on k.amount = -d.amount
   and k.amount > 0
   and abs(k.transaction_date - d.transaction_date) <= 5
  join paires_directes pd on pd.c_id = k.id
  where d.id not in (select c_id from paires_directes)
),
avances as (
  select debit_id, credit_id, m_id, ecart from candidats_avances where rang_d = 1 and rang_k = 1
)
select 'paire_directe'::text as type_flux,
       c.id as clementine_tx_id, c.compte as clementine_compte, c.transaction_date as clementine_date,
       c.amount as clementine_montant, concat_ws(' — ', c.label, c.notes) as clementine_libelle,
       m.id as martine_tx_id, m.compte as martine_compte, m.transaction_date as martine_date,
       m.amount as martine_montant, concat_ws(' — ', m.label, m.notes) as martine_libelle,
       pd.ecart as ecart_jours,
       null::uuid as compense_par_tx_id
from paires_directes pd
join cote_clementine c on c.id = pd.c_id
join cote_martine m on m.id = pd.m_id
union all
select 'avance_remboursee',
       d.id, d.compte, d.transaction_date, d.amount, concat_ws(' — ', d.label, d.notes),
       m.id, m.compte, m.transaction_date, m.amount, concat_ws(' — ', m.label, m.notes),
       av.ecart,
       av.credit_id
from avances av
join cote_clementine d on d.id = av.debit_id
join cote_martine m on m.id = av.m_id
union all
select 'orphelin_clementine',
       c.id, c.compte, c.transaction_date, c.amount, concat_ws(' — ', c.label, c.notes),
       null, null, null, null, null, null, null
from cote_clementine c
where c.id not in (select c_id from paires_directes)
  and c.id not in (select debit_id from avances)
union all
select 'orphelin_martine',
       null, null, null, null, null,
       m.id, m.compte, m.transaction_date, m.amount, concat_ws(' — ', m.label, m.notes),
       null, null
from cote_martine m
where m.id not in (select m_id from paires_directes);

-- ---------------------------------------------------------------------------
-- 8. Verrouillage : RLS sans policy + aucun droit API
-- ---------------------------------------------------------------------------
alter table martine.accounts              enable row level security;
alter table martine.transactions          enable row level security;
alter table martine.rent_payments         enable row level security;
alter table martine.rent_match_log        enable row level security;
alter table martine.rent_payer_mappings   enable row level security;
alter table martine.contrepartie_patterns enable row level security;

revoke all on all tables    in schema martine from public, anon, authenticated, service_role;
revoke all on all sequences in schema martine from public, anon, authenticated, service_role;
revoke all on all functions in schema martine from public, anon, authenticated, service_role;
alter default privileges in schema martine revoke all on tables    from public, anon, authenticated, service_role;
alter default privileges in schema martine revoke all on sequences from public, anon, authenticated, service_role;
alter default privileges in schema martine revoke all on functions from public, anon, authenticated, service_role;

commit;

-- ---------------------------------------------------------------------------
-- Vérifications après exécution (dans l'éditeur SQL)
-- ---------------------------------------------------------------------------
-- 1) Aucun droit API sur martine (doit renvoyer 0 ligne) :
--    select grantee, table_name, privilege_type from information_schema.role_table_grants
--    where table_schema = 'martine' and grantee in ('anon','authenticated','service_role');
-- 2) RLS active partout (doit renvoyer 6 lignes à true) :
--    select relname, relrowsecurity from pg_class
--    where relnamespace = 'martine'::regnamespace and relkind = 'r';
-- 3) Aucune vue hors martine ne référence le schéma martine (doit renvoyer 0 ligne) :
--    select view_schema, view_name from information_schema.view_table_usage
--    where table_schema = 'martine' and view_schema <> 'martine';
-- 4) L'admin ne voit rien (depuis l'appli, doit échouer en « permission denied for schema martine ») :
--    select public.run_sql('select count(*) from martine.transactions');
