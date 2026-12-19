-- Appart, lot 2 : vérification des liens des annonces.
-- À exécuter une fois dans Supabase (SQL Editor > New query > Run), après supabase/appart.sql. Peut être relancé sans risque.

alter table public.appart_listings
  add column if not exists check_state text check (check_state in ('ok', 'gone', 'blocked', 'error')),
  add column if not exists checked_at timestamptz,
  add column if not exists checked_price integer;
