-- Cloud, lot 3 : dates, favoris et corbeille datée.
-- À exécuter une fois dans Supabase (SQL Editor > New query > Run).
-- Le script peut être relancé sans risque : il ne refait que ce qui manque.

-- 1. Date d'ajout des fichiers, reprise de la date d'envoi réelle dans le stockage
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'files' and column_name = 'created_at'
  ) then
    alter table public.files add column created_at timestamptz not null default now();
    update public.files f
      set created_at = o.created_at
      from storage.objects o
      where o.bucket_id = 'pdf-uploads' and o.name = f.storage_path and o.created_at is not null;
  end if;
end $$;

-- 2. Date de dernière modification (renommage ou déplacement), au départ égale à la date d'ajout
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'files' and column_name = 'updated_at'
  ) then
    alter table public.files add column updated_at timestamptz not null default now();
    update public.files set updated_at = coalesce(created_at, now());
  end if;
end $$;

-- 3. Favoris et date de mise à la corbeille
alter table public.files add column if not exists is_favorite boolean not null default false;
alter table public.folders add column if not exists is_favorite boolean not null default false;
alter table public.files add column if not exists trashed_at timestamptz;
alter table public.folders add column if not exists trashed_at timestamptz;

-- Ce qui est déjà dans la corbeille démarre son délai de 30 jours aujourd'hui
update public.files set trashed_at = now() where is_trashed and trashed_at is null;
update public.folders set trashed_at = now() where is_trashed and trashed_at is null;

-- 4. Mises à jour automatiques des dates
create or replace function public.cloud_files_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_trashed and not coalesce(old.is_trashed, false) then
    new.trashed_at := now();
  elsif not new.is_trashed then
    new.trashed_at := null;
  end if;
  if new.name is distinct from old.name or new.folder_id is distinct from old.folder_id then
    new.updated_at := now();
  end if;
  return new;
end $$;

create or replace function public.cloud_folders_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_trashed and not coalesce(old.is_trashed, false) then
    new.trashed_at := now();
  elsif not new.is_trashed then
    new.trashed_at := null;
  end if;
  return new;
end $$;

drop trigger if exists cloud_files_touch on public.files;
create trigger cloud_files_touch before update on public.files
  for each row execute function public.cloud_files_touch();

drop trigger if exists cloud_folders_touch on public.folders;
create trigger cloud_folders_touch before update on public.folders
  for each row execute function public.cloud_folders_touch();

-- 5. Index pour Récents, Favoris et le nettoyage de la corbeille
create index if not exists files_user_updated_idx on public.files (user_id, updated_at desc);
create index if not exists files_user_favorite_idx on public.files (user_id) where is_favorite;
create index if not exists folders_user_favorite_idx on public.folders (user_id) where is_favorite;
create index if not exists files_user_trashed_idx on public.files (user_id, trashed_at) where is_trashed;
