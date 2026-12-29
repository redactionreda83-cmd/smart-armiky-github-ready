-- ===== Smart Armiky — Module Articles et nomenclatures =====
-- À exécuter dans Supabase > SQL Editor (après 001_profiles.sql)

-- 1. Articles : produits finis ET composants dans la même table
create table if not exists public.articles (
  id           bigint generated always as identity primary key,
  reference    text not null unique,
  designation  text not null,
  description  text,
  type         text not null check (type in ('produit', 'composant')),
  unite        text not null default 'pièce',
  created_at   timestamptz not null default now()
);

-- 2. Nomenclatures : quels composants (et combien) pour fabriquer un produit
create table if not exists public.nomenclatures (
  id            bigint generated always as identity primary key,
  produit_id    bigint not null references public.articles (id) on delete cascade,
  composant_id  bigint not null references public.articles (id) on delete restrict,
  quantite      numeric not null check (quantite > 0),
  unique (produit_id, composant_id),
  check (produit_id <> composant_id)
);

-- 3. Qui peut modifier les articles ? admin et responsable de production
create or replace function public.can_edit_articles()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and active and role in ('admin', 'responsable_production')
  );
$$;

-- 4. Sécurité (RLS)
alter table public.articles enable row level security;
alter table public.nomenclatures enable row level security;

-- Lecture : tout utilisateur connecté
create policy "Lecture articles"      on public.articles      for select to authenticated using (true);
create policy "Lecture nomenclatures" on public.nomenclatures for select to authenticated using (true);

-- Écriture : admin et responsable de production uniquement
create policy "Ajout articles"        on public.articles for insert to authenticated with check (public.can_edit_articles());
create policy "Modif articles"        on public.articles for update to authenticated using (public.can_edit_articles()) with check (public.can_edit_articles());
create policy "Suppression articles"  on public.articles for delete to authenticated using (public.can_edit_articles());

create policy "Ajout nomenclatures"       on public.nomenclatures for insert to authenticated with check (public.can_edit_articles());
create policy "Modif nomenclatures"       on public.nomenclatures for update to authenticated using (public.can_edit_articles()) with check (public.can_edit_articles());
create policy "Suppression nomenclatures" on public.nomenclatures for delete to authenticated using (public.can_edit_articles());

-- 5. Exemples (FACULTATIF) — à remplacer par vos vraies références et descriptions
-- insert into public.articles (reference, designation, description, type) values
--   ('PF-001', 'Fiche mâle',    'Description à compléter', 'produit'),
--   ('PF-002', 'Prise femelle', 'Description à compléter', 'produit'),
--   ('PF-003', 'Rallonge',      'Description à compléter', 'produit');
