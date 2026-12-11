
-- NEXIS Fleet module, isolated from the legacy public trips/trucks and RYVO tables.
create table if not exists public.nexis_fleet_access (
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null check(role in ('admin','operator','viewer')),
 created_at timestamptz not null default now()
);
create table if not exists public.nexis_fleet_vehicles (
 id uuid primary key default gen_random_uuid(),
 plate text not null unique,
 vehicle_type text not null default 'Tracteur',
 brand text, model text, model_year integer,
 vin text, odometer_km integer check(odometer_km is null or odometer_km>=0),
 driver_name text,
 status text not null default 'Actif' check(status in ('Actif','En maintenance','Immobilisé','À vendre')),
 archived_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.nexis_fleet_maintenance (
 id uuid primary key default gen_random_uuid(),
 vehicle_id uuid not null references public.nexis_fleet_vehicles(id) on delete restrict,
 kind text not null,
 performed_on date not null,
 performed_km integer check(performed_km is null or performed_km>=0),
 next_due_on date,
 next_due_km integer check(next_due_km is null or next_due_km>=0),
 cost_fcfa numeric(15,2) not null default 0 check(cost_fcfa>=0),
 garage text, notes text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.nexis_fleet_documents (
 id uuid primary key default gen_random_uuid(),
 vehicle_id uuid references public.nexis_fleet_vehicles(id) on delete restrict,
 kind text not null,
 valid_from date, expires_on date,
 payment_due_on date, amount_fcfa numeric(15,2) check(amount_fcfa is null or amount_fcfa>=0),
 paid_on date,
 file_path text, file_name text,
 notes text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
-- Import ID references protect already corrected maintenance and document records on rerun.
alter table public.nexis_fleet_maintenance add column if not exists source_ref text unique;
alter table public.nexis_fleet_documents add column if not exists source_ref text unique;
create table if not exists public.nexis_fleet_audit (
 id bigint generated always as identity primary key,
 entity text not null, record_id uuid not null,
 operation text not null check(operation in ('INSERT','UPDATE','DELETE')),
 old_data jsonb, new_data jsonb, actor_id uuid,
 changed_at timestamptz not null default now()
);
create index if not exists nfm_vehicle_date on public.nexis_fleet_maintenance(vehicle_id,performed_on desc);
create index if not exists nfd_vehicle_expiry on public.nexis_fleet_documents(vehicle_id,expires_on);
create index if not exists nfd_payment_due on public.nexis_fleet_documents(payment_due_on);
create index if not exists nfa_changed_at on public.nexis_fleet_audit(changed_at desc);
alter table public.nexis_fleet_access enable row level security;
alter table public.nexis_fleet_vehicles enable row level security;
alter table public.nexis_fleet_maintenance enable row level security;
alter table public.nexis_fleet_documents enable row level security;
alter table public.nexis_fleet_audit enable row level security;
revoke all on table public.nexis_fleet_access,public.nexis_fleet_vehicles,public.nexis_fleet_maintenance,public.nexis_fleet_documents,public.nexis_fleet_audit from anon,authenticated;
grant select on public.nexis_fleet_access to authenticated;
grant select,insert,update,delete on public.nexis_fleet_vehicles,public.nexis_fleet_maintenance,public.nexis_fleet_documents to authenticated;
grant select on public.nexis_fleet_audit to authenticated;
grant usage,select on sequence public.nexis_fleet_audit_id_seq to authenticated;
create policy nexis_fleet_access_own on public.nexis_fleet_access for select to authenticated
 using(user_id=(select auth.uid()));
create policy nexis_fleet_vehicles_read on public.nexis_fleet_vehicles for select to authenticated
 using(exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid())));
create policy nexis_fleet_vehicles_insert on public.nexis_fleet_vehicles for insert to authenticated
 with check(exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid()) and a.role in ('admin','operator')));
create policy nexis_fleet_vehicles_update on public.nexis_fleet_vehicles for update to authenticated
 using(exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid()) and a.role in ('admin','operator')))
 with check(exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid()) and a.role in ('admin','operator')));
-- Prevent deletion of fleet vehicles from the UI; retain history. Use status or archive instead.
create policy nexis_fleet_maintenance_read on public.nexis_fleet_maintenance for select to authenticated
 using(exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid())));
create policy nexis_fleet_maintenance_insert on public.nexis_fleet_maintenance for insert to authenticated
 with check(exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid()) and a.role in ('admin','operator')));
create policy nexis_fleet_maintenance_update on public.nexis_fleet_maintenance for update to authenticated
 using(exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid()) and a.role in ('admin','operator')))
 with check(exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid()) and a.role in ('admin','operator')));
create policy nexis_fleet_maintenance_delete on public.nexis_fleet_maintenance for delete to authenticated
 using(exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid()) and a.role in ('admin','operator')));
create policy nexis_fleet_documents_read on public.nexis_fleet_documents for select to authenticated
 using(exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid())));
create policy nexis_fleet_documents_insert on public.nexis_fleet_documents for insert to authenticated
 with check(exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid()) and a.role in ('admin','operator')));
create policy nexis_fleet_documents_update on public.nexis_fleet_documents for update to authenticated
 using(exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid()) and a.role in ('admin','operator')))
 with check(exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid()) and a.role in ('admin','operator')));
create policy nexis_fleet_documents_delete on public.nexis_fleet_documents for delete to authenticated
 using(exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid()) and a.role in ('admin','operator')));
create policy nexis_fleet_audit_read on public.nexis_fleet_audit for select to authenticated
 using(exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid())));
-- Auditing is performed by a trigger in a non-exposed schema. Clients cannot alter the audit table.
create schema if not exists nexis_private;
revoke all on schema nexis_private from public, anon, authenticated;
create or replace function nexis_private.fleet_audit_change() returns trigger
 language plpgsql security definer set search_path=''
 as $$
 begin
  insert into public.nexis_fleet_audit(entity,record_id,operation,old_data,new_data,actor_id)
  values (TG_TABLE_NAME, coalesce(NEW.id,OLD.id),TG_OP,
          case when TG_OP in ('UPDATE','DELETE') then to_jsonb(OLD) else null end,
          case when TG_OP in ('UPDATE','INSERT') then to_jsonb(NEW) else null end,
          auth.uid());
  if TG_OP='DELETE' then return OLD; end if;
  return NEW;
 end; $$;
revoke all on function nexis_private.fleet_audit_change() from public,anon,authenticated;
create trigger nexis_fleet_vehicle_audit after insert or update or delete on public.nexis_fleet_vehicles for each row execute function nexis_private.fleet_audit_change();
create trigger nexis_fleet_maintenance_audit after insert or update or delete on public.nexis_fleet_maintenance for each row execute function nexis_private.fleet_audit_change();
create trigger nexis_fleet_document_audit after insert or update or delete on public.nexis_fleet_documents for each row execute function nexis_private.fleet_audit_change();
-- Document attachments: secure private bucket, no anonymous access.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('nexis-fleet-private','nexis-fleet-private',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict(id) do nothing;
create policy nexis_fleet_storage_read on storage.objects for select to authenticated
 using(bucket_id='nexis-fleet-private' and exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid())));
create policy nexis_fleet_storage_insert on storage.objects for insert to authenticated
 with check(bucket_id='nexis-fleet-private' and exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid()) and a.role in ('admin','operator')));
create policy nexis_fleet_storage_update on storage.objects for update to authenticated
 using(bucket_id='nexis-fleet-private' and exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid()) and a.role in ('admin','operator')))
 with check(bucket_id='nexis-fleet-private' and exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid()) and a.role in ('admin','operator')));
create policy nexis_fleet_storage_delete on storage.objects for delete to authenticated
 using(bucket_id='nexis-fleet-private' and exists(select 1 from public.nexis_fleet_access a where a.user_id=(select auth.uid()) and a.role in ('admin','operator')));
