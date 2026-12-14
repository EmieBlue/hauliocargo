-- HaulioCargo schema for Neon (plain Postgres, no PostgREST/Supabase runtime).
--
-- Ported from supabase/001_*.sql through 030_*.sql, collapsed to one
-- end-state file rather than replayed as incremental migrations, since this
-- targets a brand-new, empty database with no historical rows to remap.
--
-- Three deliberate differences from the Supabase originals:
--
--  1. No RLS, no policies, no auth.uid()/auth.role(). Neon has nothing in
--     front of Postgres — a browser can never reach it directly — so every
--     authorization check that used to live in a policy moves into the
--     Next.js API routes that are now the only write path (see the migration
--     plan). The two status-lock triggers that existed purely to guard
--     against a trusted-but-RLS-only client (lock_driver_application_status,
--     019; lock_profile_role, 023) are dropped for the same reason: an API
--     route either allows a status/role change or it doesn't — there's no
--     direct client session left for a DB-level lock to defend against.
--  2. profiles.id is `text`, not `uuid references auth.users(id)` — Supabase
--     Auth no longer exists; this is now a Clerk user id (e.g. "user_xxx").
--     Every column that referenced profiles(id) (customer_id, driver_id,
--     sender_id, etc.) is `text` to match.
--  3. No storage.buckets / storage.objects — Supabase Storage is being
--     replaced by Vercel Blob in a later phase. Columns that already stored
--     a file's path as plain text (avatar_path, cargo_photo_url) are kept
--     as-is; they'll just point at Blob URLs once that phase lands.
--
-- booking_status_events' logging trigger (027) IS kept — it's a genuine
-- audit log, not an RLS workaround, and stays correct regardless of what
-- sits in front of the database.
--
-- Safe to re-run: every statement either checks first or replaces cleanly.

create table if not exists public.profiles (
  id          text primary key,
  role        text not null check (role in ('customer', 'driver', 'admin')),
  first_name  text not null,
  last_name   text not null,
  phone       text not null,
  city        text,
  area        text,
  avatar_path text,
  created_at  timestamptz not null default now()
);

create table if not exists public.driver_applications (
  id                      uuid primary key default gen_random_uuid(),
  profile_id              text not null unique references public.profiles(id) on delete cascade,
  date_of_birth           date,
  license_number          text not null,
  vehicle_type            text not null,
  vehicle_make            text not null,
  vehicle_model           text not null,
  vehicle_year            int not null,
  vehicle_registration_no text not null,
  vehicle_capacity        text not null,
  vehicle_color           text,
  status                  text not null default 'pending'
                            check (status in ('pending', 'verified', 'rejected')),
  rejection_reasons       text[],
  submitted_at            timestamptz not null default now()
);

create table if not exists public.bookings (
  id                 uuid primary key default gen_random_uuid(),
  customer_id        text not null references public.profiles(id) on delete cascade,
  driver_id          text references public.profiles(id) on delete set null,
  booking_type       text not null check (booking_type in ('move', 'send', 'receive')),
  pickup_location    text not null,
  dropoff_location   text not null,
  pickup_lat         double precision,
  pickup_lng         double precision,
  dropoff_lat        double precision,
  dropoff_lng        double precision,
  scheduled_for      timestamptz,
  cargo_description  text not null,
  cargo_photo_url    text,
  cargo_weight_kg    numeric,
  cargo_volume_m3    numeric,
  vehicle_category   text not null,
  vehicle_size       text not null check (vehicle_size in ('10ft', '15ft', '20ft', '26ft')),
  loading_assistants text check (loading_assistants in ('1', '2', '3', '4+')),
  distance_km        numeric,
  estimated_price    numeric,
  final_price        numeric,
  price_change_reason text,
  status             text not null default 'pending'
                       check (status in ('pending', 'confirmed', 'heading_to_pickup', 'arrived_at_pickup', 'heading_to_dropoff', 'completed', 'cancelled')),
  customer_confirmed_departure_at timestamptz,
  created_at         timestamptz not null default now()
);

create table if not exists public.job_declines (
  id                 uuid primary key default gen_random_uuid(),
  booking_id         uuid not null references public.bookings(id) on delete cascade,
  driver_id          text not null references public.profiles(id) on delete cascade,
  reasons            text[] not null,
  pickup_location    text,
  dropoff_location   text,
  cargo_description  text,
  vehicle_size       text,
  vehicle_category   text,
  scheduled_for      timestamptz,
  created_at         timestamptz not null default now()
);

create table if not exists public.job_cancellations (
  id                 uuid primary key default gen_random_uuid(),
  booking_id         uuid not null references public.bookings(id) on delete cascade,
  driver_id          text not null references public.profiles(id) on delete cascade,
  reasons            text[] not null,
  pickup_location    text,
  dropoff_location   text,
  cargo_description  text,
  vehicle_size       text,
  vehicle_category   text,
  scheduled_for      timestamptz,
  created_at         timestamptz not null default now()
);

create table if not exists public.driver_ratings (
  id          uuid primary key default gen_random_uuid(),
  booking_id  uuid not null unique references public.bookings(id) on delete cascade,
  driver_id   text not null references public.profiles(id) on delete cascade,
  customer_id text not null references public.profiles(id) on delete cascade,
  stars       int not null check (stars between 1 and 5),
  comment     text,
  created_at  timestamptz not null default now()
);

create table if not exists public.messages (
  id         uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  sender_id  text not null references public.profiles(id) on delete cascade,
  body       text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.booking_status_events (
  id         uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  status     text not null check (status in ('pending', 'confirmed', 'in_progress', 'heading_to_pickup', 'arrived_at_pickup', 'heading_to_dropoff', 'completed', 'cancelled')),
  created_at timestamptz not null default now()
);

create or replace function public.log_booking_status_event()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.booking_status_events (booking_id, status) values (new.id, new.status);
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_log_status_event on public.bookings;
create trigger bookings_log_status_event
  after insert or update on public.bookings
  for each row execute function public.log_booking_status_event();

create table if not exists public.booking_locations (
  id          uuid primary key default gen_random_uuid(),
  booking_id  uuid not null references public.bookings(id) on delete cascade,
  lat         double precision not null,
  lng         double precision not null,
  recorded_at timestamptz not null default now()
);

create index if not exists booking_locations_booking_recorded_idx
  on public.booking_locations (booking_id, recorded_at desc);

create table if not exists public.signups (
  id         uuid primary key default gen_random_uuid(),
  email      text not null,
  intent     text not null check (intent in ('contact', 'register')),
  created_at timestamptz not null default now()
);
