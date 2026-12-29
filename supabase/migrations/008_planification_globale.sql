-- ===== Smart Armiky : Planification Globale de Production (PGP) =====
-- À exécuter UNE SEULE FOIS dans Supabase > SQL Editor, après 007_approvisionnement.sql.

-- 1) Scénarios enregistrés. Un scénario n'est jamais modifié : chaque enregistrement est une nouvelle ligne.
create table public.pgp_scenarios (
  id                     bigint generated always as identity primary key,
  nom                    text not null check (length(trim(nom)) between 1 and 120),
  annee                  integer not null check (annee between 2000 and 2100),
  parametres             jsonb not null check (jsonb_typeof(parametres) = 'object'),  -- paramètres, dont la liste des hypothèses
  demande                jsonb not null check (jsonb_typeof(demande) = 'array'),      -- quantités mensuelles et leur origine
  resultats              jsonb not null check (jsonb_typeof(resultats) = 'object'),   -- coûts et indicateurs des 3 stratégies
  strategie_recommandee  text check (strategie_recommandee in ('nivellement', 'synchrone', 'mixte')),
  strategie_retenue      text not null check (strategie_retenue in ('nivellement', 'synchrone', 'mixte')),
  cout_total             numeric not null,
  plan                   jsonb not null check (jsonb_typeof(plan) = 'array'),         -- plan mensuel de la stratégie retenue
  created_by             uuid default auth.uid() references auth.users (id) on delete set null,
  created_at             timestamptz not null default now()
);
create index pgp_scenarios_annee_idx on public.pgp_scenarios (annee, created_at desc);

-- 2) Vue pour les autres modules (PDP, ordres de fabrication) : une ligne par scénario, produit et mois.
create view public.pgp_plan_mensuel with (security_invoker = true) as
select s.id as scenario_id, s.nom as scenario, s.annee, s.strategie_retenue, s.created_at,
       a.id as article_id, a.reference, a.designation,
       (l->>'mois')::int as mois,
       (l->>'demande')::numeric as demande,
       (l->>'normale')::numeric as production_normale,
       (l->>'hs')::numeric as production_heures_sup,
       (l->>'st')::numeric as sous_traitance,
       (l->>'stock')::numeric as stock_final
from public.pgp_scenarios s
cross join lateral jsonb_array_elements(s.plan) l
join public.articles a on a.id = (l->>'article_id')::bigint;

-- 3) Droits : lecture pour tous les connectés, écriture pour admin et responsable de production.
alter table public.pgp_scenarios enable row level security;
create policy "Lecture scenarios"     on public.pgp_scenarios for select to authenticated using (true);
create policy "Ajout scenarios"       on public.pgp_scenarios for insert to authenticated with check (public.can_manage_products());
create policy "Suppression scenarios" on public.pgp_scenarios for delete to authenticated using (public.can_manage_products());

grant select, insert, delete on public.pgp_scenarios to authenticated;
grant select on public.pgp_plan_mensuel to authenticated;
grant all on public.pgp_scenarios, public.pgp_plan_mensuel to service_role;
