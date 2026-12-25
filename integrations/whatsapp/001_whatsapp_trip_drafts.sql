-- WHATSAPP / NEXIS : table de brouillons isolée de l'application courante
-- À exécuter uniquement après validation et test hors production.
create table if not exists public.whatsapp_trip_drafts (
  sid text primary key,
  code text not null unique,
  sender text not null,
  recipient text not null,
  original_text text,
  transcript text,
  truck text,
  client text,
  loading_zone text,
  unloading_zone text,
  trip_date date,
  revenue numeric(15,2),
  trip_token uuid not null default gen_random_uuid() unique,
  status text not null default 'pending'
    check (status in ('pending','ready','processing','confirmed','cancelled','error')),
  trip_id uuid references public.trips(id) on delete set null,
  error_detail text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  confirmed_at timestamptz
);
create index if not exists whatsapp_trip_drafts_sender_status_idx
  on public.whatsapp_trip_drafts(sender,status,created_at desc);
alter table public.whatsapp_trip_drafts enable row level security;
-- Aucun accès aux utilisateurs anonymes ou authentifiés : lecture/écriture via backend uniquement.
revoke all on public.whatsapp_trip_drafts from public, anon, authenticated;
grant select, insert, update, delete on public.whatsapp_trip_drafts to service_role;
