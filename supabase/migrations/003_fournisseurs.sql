-- ===== Smart Armiky — Fournisseurs des composants =====
-- À exécuter dans Supabase > SQL Editor (après 002_articles.sql)

-- 1. Table des fournisseurs
create table if not exists public.fournisseurs (
  id          bigint generated always as identity primary key,
  nom         text not null unique,
  contact     text,
  telephone   text,
  email       text,
  ville       text,
  created_at  timestamptz not null default now()
);

-- 2. Chaque composant (matière première) est lié à un fournisseur
alter table public.articles
  add column if not exists fournisseur_id bigint references public.fournisseurs (id) on delete set null;

-- 3. Qui peut gérer les fournisseurs ? admin et acheteur
create or replace function public.can_edit_fournisseurs()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and active and role in ('admin', 'acheteur')
  );
$$;

-- 4. Sécurité (RLS)
alter table public.fournisseurs enable row level security;

create policy "Lecture fournisseurs"     on public.fournisseurs for select to authenticated using (true);
create policy "Ajout fournisseurs"       on public.fournisseurs for insert to authenticated with check (public.can_edit_fournisseurs());
create policy "Modif fournisseurs"       on public.fournisseurs for update to authenticated using (public.can_edit_fournisseurs()) with check (public.can_edit_fournisseurs());
create policy "Suppression fournisseurs" on public.fournisseurs for delete to authenticated using (public.can_edit_fournisseurs());
