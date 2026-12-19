-- Appart : recherches immobilières et annonces gardées.
-- À exécuter une fois dans Supabase (SQL Editor > New query > Run). Peut être relancé sans risque.

-- Critères de recherche (une ligne par utilisateur)
create table if not exists public.appart_criteria (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  project text not null default 'achat' check (project in ('achat', 'location')),
  price_min integer,
  price_max integer,
  surface_min integer,
  rooms_min smallint,
  rooms_max smallint,
  cities jsonb not null default '[]'::jsonb, -- [{ "name": "Puteaux", "postcode": "92800", "insee": "92062" }]
  updated_at timestamptz not null default now()
);

-- État de chaque site pour l'utilisateur : dernière ouverture, alerte créée sur le site
create table if not exists public.appart_sites (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  site text not null,
  alert_created boolean not null default false,
  last_opened_at timestamptz,
  primary key (user_id, site)
);

-- Recherches filtrées collées par l'utilisateur
create table if not exists public.appart_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  site text not null,
  label text not null,
  url text not null,
  created_at timestamptz not null default now()
);

-- Annonces gardées à partir de leur lien
create table if not exists public.appart_listings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  url text not null,
  extra_urls text[] not null default '{}', -- même bien vu sur d'autres sites
  site text,
  title text,
  image_url text,
  price integer,
  surface numeric(7, 2),
  rooms smallint,
  city text,
  postcode text,
  floor smallint,
  dpe text check (dpe in ('A', 'B', 'C', 'D', 'E', 'F', 'G')),
  status text not null default 'gardee' check (status in ('gardee', 'a_visiter', 'visite_prevue', 'offre', 'ecartee')),
  visit_at timestamptz,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists appart_listings_user_url_idx on public.appart_listings (user_id, url);
create index if not exists appart_listings_user_created_idx on public.appart_listings (user_id, created_at desc);
create index if not exists appart_searches_user_idx on public.appart_searches (user_id);

-- Chacun ne voit et ne modifie que ses propres lignes
alter table public.appart_criteria enable row level security;
alter table public.appart_sites enable row level security;
alter table public.appart_searches enable row level security;
alter table public.appart_listings enable row level security;

drop policy if exists "appart_criteria_own" on public.appart_criteria;
create policy "appart_criteria_own" on public.appart_criteria
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "appart_sites_own" on public.appart_sites;
create policy "appart_sites_own" on public.appart_sites
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "appart_searches_own" on public.appart_searches;
create policy "appart_searches_own" on public.appart_searches
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "appart_listings_own" on public.appart_listings;
create policy "appart_listings_own" on public.appart_listings
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Date de modification automatique
create or replace function public.appart_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists appart_listings_touch on public.appart_listings;
create trigger appart_listings_touch before update on public.appart_listings
  for each row execute function public.appart_touch();
