-- ===== Smart Armiky — table des profils utilisateurs =====
-- Relie chaque compte Supabase Auth à un nom d'utilisateur et un rôle ERP.

create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  username    text unique not null check (username = lower(username)),
  email       text not null,
  full_name   text,
  role        text not null default 'operateur'
              check (role in ('admin', 'responsable_production', 'magasinier', 'acheteur', 'operateur')),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Sécurité : RLS activée
alter table public.profiles enable row level security;

-- Chaque utilisateur connecté ne lit que son propre profil
create policy "Lecture de son profil"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

-- Fonction utilitaire : l'utilisateur connecté est-il admin ?
-- (security definer pour éviter une boucle RLS sur la table profiles)
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- Les admins lisent tous les profils
create policy "Admins lisent tout"
  on public.profiles for select
  to authenticated
  using (public.is_admin());

-- Pas de politique insert/update/delete pour les utilisateurs :
-- la gestion des comptes se fait par un admin (tableau Supabase ou fonction serveur).

-- ===== Exemple : créer un profil après avoir créé l'utilisateur =====
-- 1. Supabase > Authentication > Users > Add user (e-mail + mot de passe)
-- 2. Puis :
-- insert into public.profiles (id, username, email, full_name, role)
-- values ('<uuid-de-l-utilisateur>', 'a.oussetti', 'email@exemple.com', 'Afaf OUSSETTI', 'admin');
