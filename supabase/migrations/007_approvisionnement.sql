-- ===== Smart Armiky : module Approvisionnement intelligent =====
-- À exécuter UNE SEULE FOIS dans Supabase > SQL Editor, après 006_nomenclature_multiniveau.sql.

-- 1) Historique mensuel des demandes : une ligne par article et par mois.
create table public.demandes_historique (
  id          bigint generated always as identity primary key,
  article_id  bigint not null references public.articles (id) on delete restrict,
  annee       integer not null check (annee between 2000 and 2100),
  mois        integer not null check (mois between 1 and 12),
  quantite    numeric not null check (quantite >= 0),
  source      text not null default 'manuel' check (source in ('manuel', 'excel')),
  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at  timestamptz not null default now(),
  unique (article_id, annee, mois)
);

-- 2) Prévisions enregistrées. On n'écrase jamais une prévision : chaque calcul est une nouvelle ligne.
--    lignes = [{ "mois": 1, "prevision": 120, "bas": 95, "haut": 145, "connu": false }, ... 12 mois]
create table public.previsions (
  id           bigint generated always as identity primary key,
  article_id   bigint not null references public.articles (id) on delete restrict,
  annee        integer not null check (annee between 2000 and 2100),
  modele       text not null check (modele in ('ADDITIF', 'MULTIPLICATIF', 'NON DÉTERMINÉ')),
  methode      text not null,
  total        numeric not null,
  mae          numeric,
  rmse         numeric,
  mape         numeric,
  hist_debut   date not null,
  hist_fin     date not null,
  lignes       jsonb not null check (jsonb_typeof(lignes) = 'array' and jsonb_array_length(lignes) = 12),
  origine      text not null default 'manuel' check (origine in ('manuel', 'automatique')),
  created_by   uuid default auth.uid() references auth.users (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index previsions_article_annee_idx on public.previsions (article_id, annee, created_at desc);

-- 3) Vue pour les autres modules (stocks, PDP, achats) :
--    dernière prévision enregistrée, une ligne par article et par mois.
create view public.previsions_mensuelles with (security_invoker = true) as
select p.article_id, a.reference, a.designation, a.unite, p.annee,
       (l->>'mois')::int as mois,
       (l->>'prevision')::numeric as quantite_prevue,
       (l->>'bas')::numeric as borne_basse,
       (l->>'haut')::numeric as borne_haute,
       p.id as prevision_id, p.created_at
from (select distinct on (article_id, annee) * from public.previsions
      order by article_id, annee, created_at desc, id desc) p
join public.articles a on a.id = p.article_id
cross join lateral jsonb_array_elements(p.lignes) l;

-- 4) Date de mise à jour automatique
create or replace function public.touch_demande()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger trg_touch_demande before update on public.demandes_historique
for each row execute function public.touch_demande();

-- 5) Droits : lecture pour tous les connectés, écriture pour admin, acheteur et responsable de production.
create or replace function public.can_manage_appro()
returns boolean language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and active and role in ('admin', 'acheteur', 'responsable_production')
  );
$$;

alter table public.demandes_historique enable row level security;
alter table public.previsions enable row level security;

create policy "Lecture demandes"     on public.demandes_historique for select to authenticated using (true);
create policy "Ajout demandes"       on public.demandes_historique for insert to authenticated with check (public.can_manage_appro());
create policy "Modif demandes"       on public.demandes_historique for update to authenticated using (public.can_manage_appro()) with check (public.can_manage_appro());
create policy "Suppression demandes" on public.demandes_historique for delete to authenticated using (public.can_manage_appro());

create policy "Lecture previsions"     on public.previsions for select to authenticated using (true);
create policy "Ajout previsions"       on public.previsions for insert to authenticated with check (public.can_manage_appro());
create policy "Suppression previsions" on public.previsions for delete to authenticated using (public.can_manage_appro());

-- 6) Droits API (obligatoires sur les projets Supabase récents)
grant select, insert, update, delete on public.demandes_historique to authenticated;
grant select, insert, delete on public.previsions to authenticated;
grant select on public.previsions_mensuelles to authenticated;
grant all on public.demandes_historique, public.previsions, public.previsions_mensuelles to service_role;
grant execute on function public.can_manage_appro() to authenticated, service_role;
