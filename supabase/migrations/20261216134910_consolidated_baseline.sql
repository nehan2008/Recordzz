-- =============================================================================
-- Recordzz (Wordkind) — Consolidated Baseline Migration
-- Version anchor: 20261216134910
--
-- IMPORTANT PROVENANCE NOTE:
-- This file is a CONSOLIDATED BASELINE snapshot representing the exact schema,
-- security model, privileged functions, storage configuration, Realtime
-- publication, and reference category data present immediately prior to the
-- first repository-tracked migration (`20261216151233_fix_booking_counterpart_profile_read_policy.sql`).
--
-- It is NOT a claim of verbatim historical SQL for the five pre-Git migrations:
--   1. 20261216131544_phase_1_profiles_and_writer_profiles
--   2. 20261216134311_phase_2_marketplace_tables_and_storage
--   3. 20261216134615_phase_3_least_privilege_and_booking_workflow
--   4. 20261216134848_phase_3_1_secure_booking_creation_and_profile_reads
--   5. 20261216134910_phase_3_2_indexes_and_policy_cleanup
--
-- During initial setup of project `fjgxbmdldrhiktqrmsuh`, an out-of-band SQL
-- refactoring between `20261216134615` and `20261216134848` created the
-- `private` schema, moved the six Phase 3 `SECURITY DEFINER` workflow functions
-- into `private.*`, and replaced `public.*` with `SECURITY INVOKER` wrappers.
-- Because that intermediate DDL was not recorded in `schema_migrations`, the
-- five historical entries cannot be replayed standalone on a clean database.
-- Anchoring the consolidated baseline at `20261216134910` (equivalent to
-- `supabase migration squash --version 20261216134910`) preserves the genuine
-- checked-in `20261216151233` migration untouched while making clean database
-- initialization 100% reproducible.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Extensions & Schemas
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'extensions') then
    create extension if not exists pgcrypto with schema extensions;
    create extension if not exists "uuid-ossp" with schema extensions;
  else
    create extension if not exists pgcrypto;
    create extension if not exists "uuid-ossp";
  end if;
end
$$;

create schema if not exists private;

revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

grant usage on schema public to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Tables & Constraints (15 public tables)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  email text,
  role text not null default 'user'
    check (role in ('user', 'admin')),
  constraint profiles_full_name_length
    check (full_name is null or char_length(full_name) <= 120)
);

comment on table public.profiles is
  'Private account profile data; readable and editable only by its owner.';

create table public.writer_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  display_name text not null,
  headline text,
  bio text,
  location text,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  photo_url text,
  college text not null default '',
  department text not null default '',
  subjects text[] not null default '{}',
  turnaround text not null default '3–5 days',
  available boolean not null default true,
  rating_average numeric(3,2) not null default 0
    check (rating_average between 0 and 5),
  review_count integer not null default 0
    check (review_count >= 0),
  completed_count integer not null default 0
    check (completed_count >= 0),
  constraint writer_profiles_display_name_length
    check (char_length(display_name) between 1 and 80),
  constraint writer_profiles_headline_length
    check (headline is null or char_length(headline) <= 120),
  constraint writer_profiles_bio_length
    check (bio is null or char_length(bio) <= 2000),
  constraint writer_profiles_location_length
    check (location is null or char_length(location) <= 120)
);

comment on table public.writer_profiles is
  'Public-facing writer profile. A user may have one writer profile; publication is opt-in.';

create table public.service_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.writer_services (
  id uuid primary key default gen_random_uuid(),
  writer_id uuid not null references public.writer_profiles(user_id) on delete cascade,
  category_id uuid references public.service_categories(id) on delete set null,
  title text not null,
  description text not null default '',
  pricing_model text not null
    check (pricing_model in ('per_page', 'per_experiment', 'per_record', 'custom_quote')),
  listed_price_paise integer not null
    check (listed_price_paise > 0 and listed_price_paise <= 100000000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.portfolio_samples (
  id uuid primary key default gen_random_uuid(),
  writer_id uuid not null references public.writer_profiles(user_id) on delete cascade,
  storage_path text not null unique,
  caption text not null default '',
  sort_order integer not null default 0,
  is_published boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.favorites (
  customer_id uuid not null references public.profiles(id) on delete cascade,
  writer_id uuid not null references public.writer_profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (customer_id, writer_id),
  check (customer_id <> writer_id)
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete restrict,
  writer_id uuid not null references public.writer_profiles(user_id) on delete restrict,
  service_id uuid references public.writer_services(id) on delete set null,
  service_title_snapshot text not null,
  category_label text not null default '',
  subject text not null default '',
  quantity integer not null default 1 check (quantity > 0),
  deadline date,
  instructions text not null default '',
  requirements_text text not null default '',
  requirements_version integer not null default 1 check (requirements_version > 0),
  customer_accepted_scope_version integer,
  writer_accepted_scope_version integer,
  listed_price_snapshot_paise integer not null check (listed_price_snapshot_paise > 0),
  agreed_price_paise integer check (agreed_price_paise is null or agreed_price_paise > 0),
  status text not null default 'negotiating'
    check (status in ('negotiating', 'confirmed', 'in_progress', 'submitted', 'revision_requested', 'completed', 'cancelled')),
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (customer_id <> writer_id),
  check (customer_accepted_scope_version is null or customer_accepted_scope_version <= requirements_version),
  check (writer_accepted_scope_version is null or writer_accepted_scope_version <= requirements_version),
  check (status <> 'confirmed' or (
    agreed_price_paise is not null
    and customer_accepted_scope_version = requirements_version
    and writer_accepted_scope_version = requirements_version
    and confirmed_at is not null
  ))
);

create table public.booking_offers (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  proposed_by uuid not null references public.profiles(id) on delete restrict,
  amount_paise integer not null check (amount_paise > 0),
  requirements_version integer not null check (requirements_version > 0),
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected', 'withdrawn', 'superseded')),
  accepted_by uuid references public.profiles(id) on delete restrict,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'accepted' and accepted_by is not null and accepted_at is not null) or status <> 'accepted')
);

create table public.booking_messages (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete restrict,
  message_type text not null default 'text'
    check (message_type in ('text', 'system', 'offer', 'attachment')),
  body text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  check (char_length(body) <= 4000)
);

create table public.booking_attachments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  uploader_id uuid not null references public.profiles(id) on delete restrict,
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null,
  file_size_bytes bigint not null check (file_size_bytes > 0 and file_size_bytes <= 15728640),
  created_at timestamptz not null default now()
);

create table public.booking_events (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id) on delete restrict,
  writer_id uuid not null references public.writer_profiles(user_id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  body text not null default '',
  created_at timestamptz not null default now(),
  unique (booking_id, reviewer_id),
  check (char_length(body) <= 1000)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  notification_type text not null,
  title text not null,
  body text not null default '',
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete restrict,
  target_user_id uuid references public.profiles(id) on delete set null,
  booking_id uuid references public.bookings(id) on delete set null,
  reason text not null,
  details text not null default '',
  status text not null default 'open'
    check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at timestamptz not null default now()
);

create table public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.profiles(id) on delete restrict,
  action text not null,
  target_table text not null,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 3. Indexes
-- -----------------------------------------------------------------------------
create index writer_profiles_published_updated_idx
  on public.writer_profiles (updated_at desc)
  where is_published = true;

create index writer_profiles_public_discovery_idx
  on public.writer_profiles (available, updated_at desc)
  where is_published = true;

create index writer_services_writer_idx
  on public.writer_services (writer_id, is_active);

create index writer_services_category_idx
  on public.writer_services (category_id);

create index portfolio_samples_writer_idx
  on public.portfolio_samples (writer_id, sort_order);

create index favorites_writer_idx
  on public.favorites (writer_id);

create index bookings_customer_idx
  on public.bookings (customer_id, created_at desc);

create index bookings_writer_idx
  on public.bookings (writer_id, created_at desc);

create index bookings_service_idx
  on public.bookings (service_id);

create unique index booking_offers_one_pending_per_booking
  on public.booking_offers (booking_id)
  where status = 'pending';

create index booking_offers_booking_idx
  on public.booking_offers (booking_id, created_at desc);

create index booking_offers_proposed_by_idx
  on public.booking_offers (proposed_by);

create index booking_offers_accepted_by_idx
  on public.booking_offers (accepted_by);

create index booking_messages_booking_idx
  on public.booking_messages (booking_id, created_at);

create index booking_messages_sender_idx
  on public.booking_messages (sender_id);

create index booking_attachments_booking_idx
  on public.booking_attachments (booking_id);

create index booking_attachments_uploader_idx
  on public.booking_attachments (uploader_id);

create index booking_events_booking_idx
  on public.booking_events (booking_id);

create index booking_events_actor_idx
  on public.booking_events (actor_id);

create index reviews_writer_idx
  on public.reviews (writer_id, created_at desc);

create index reviews_reviewer_idx
  on public.reviews (reviewer_id);

create index notifications_recipient_idx
  on public.notifications (recipient_id, created_at desc);

create index reports_reporter_idx
  on public.reports (reporter_id);

create index reports_target_user_idx
  on public.reports (target_user_id);

create index reports_booking_idx
  on public.reports (booking_id);

create index admin_audit_log_admin_idx
  on public.admin_audit_log (admin_id);

-- -----------------------------------------------------------------------------
-- 4. Reference Data: Physical Transcription Service Categories
--    (`Assignments` is intentionally excluded per product & academic rules.)
-- -----------------------------------------------------------------------------
insert into public.service_categories (name, slug, sort_order) values
  ('Physics practical records', 'physics-practical-records', 10),
  ('Chemistry practical records', 'chemistry-practical-records', 20),
  ('Electrical & electronics', 'electrical-electronics', 30),
  ('Mechanical records', 'mechanical-records', 40),
  ('Computer science records', 'computer-science-records', 50),
  ('Notes & fair copy', 'notes-fair-copy', 60),
  ('Diagrams & drawings', 'diagrams-drawings', 70),
  ('Project documentation', 'project-documentation', 80),
  ('Other handwriting', 'other-handwriting', 90)
on conflict (slug) do nothing;

-- -----------------------------------------------------------------------------
-- 5. Row Level Security (RLS) & Policies on `public.*`
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.writer_profiles enable row level security;
alter table public.service_categories enable row level security;
alter table public.writer_services enable row level security;
alter table public.portfolio_samples enable row level security;
alter table public.favorites enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_offers enable row level security;
alter table public.booking_messages enable row level security;
alter table public.booking_attachments enable row level security;
alter table public.booking_events enable row level security;
alter table public.reviews enable row level security;
alter table public.notifications enable row level security;
alter table public.reports enable row level security;
alter table public.admin_audit_log enable row level security;

-- profiles (Note: `Participants read counterpart basic profile` is refined in
-- migration 20261216151233_fix_booking_counterpart_profile_read_policy.sql)
create policy "Participants read counterpart basic profile"
  on public.profiles for select
  to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1 from public.bookings b
      where (b.customer_id = id or b.writer_id = id)
        and (select auth.uid()) in (b.customer_id, b.writer_id)
    )
  );

create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- writer_profiles
create policy "Published writer profiles are publicly visible"
  on public.writer_profiles for select
  to anon, authenticated
  using (is_published = true or (select auth.uid()) = user_id);

create policy "Users can create their own writer profile"
  on public.writer_profiles for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own writer profile"
  on public.writer_profiles for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own writer profile"
  on public.writer_profiles for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- service_categories
create policy "Active categories are public"
  on public.service_categories for select
  to anon, authenticated
  using (is_active = true);

-- writer_services
create policy "Services on published writers are public"
  on public.writer_services for select
  to anon, authenticated
  using (
    is_active and exists (
      select 1 from public.writer_profiles wp
      where wp.user_id = writer_id
        and (wp.is_published or wp.user_id = (select auth.uid()))
    )
  );

create policy "Writers add their own services"
  on public.writer_services for insert
  to authenticated
  with check (writer_id = (select auth.uid()));

create policy "Writers update their own services"
  on public.writer_services for update
  to authenticated
  using (writer_id = (select auth.uid()))
  with check (writer_id = (select auth.uid()));

create policy "Writers delete their own services"
  on public.writer_services for delete
  to authenticated
  using (writer_id = (select auth.uid()));

-- portfolio_samples
create policy "Published portfolio samples are public"
  on public.portfolio_samples for select
  to anon, authenticated
  using (
    (is_published and exists (
      select 1 from public.writer_profiles wp
      where wp.user_id = writer_id and wp.is_published
    ))
    or writer_id = (select auth.uid())
  );

create policy "Writers add their own samples"
  on public.portfolio_samples for insert
  to authenticated
  with check (writer_id = (select auth.uid()));

create policy "Writers update their own samples"
  on public.portfolio_samples for update
  to authenticated
  using (writer_id = (select auth.uid()))
  with check (writer_id = (select auth.uid()));

create policy "Writers delete their own samples"
  on public.portfolio_samples for delete
  to authenticated
  using (writer_id = (select auth.uid()));

-- favorites
create policy "Users manage their own favorites"
  on public.favorites for all
  to authenticated
  using (customer_id = (select auth.uid()))
  with check (customer_id = (select auth.uid()));

-- bookings (direct client INSERT/UPDATE revoked; mutations go through RPCs)
create policy "Booking participants read bookings"
  on public.bookings for select
  to authenticated
  using ((select auth.uid()) in (customer_id, writer_id));

-- booking_offers (direct client INSERT/UPDATE revoked; mutations go through RPCs)
create policy "Booking participants read offers"
  on public.booking_offers for select
  to authenticated
  using (exists (
    select 1 from public.bookings b
    where b.id = booking_id and (select auth.uid()) in (b.customer_id, b.writer_id)
  ));

create policy "Participants propose offers"
  on public.booking_offers for insert
  to authenticated
  with check (
    proposed_by = (select auth.uid()) and status = 'pending'
    and exists (
      select 1 from public.bookings b
      where b.id = booking_id
        and (select auth.uid()) in (b.customer_id, b.writer_id)
        and b.status = 'negotiating'
        and b.requirements_version = requirements_version
    )
  );

-- booking_messages
create policy "Booking participants read messages"
  on public.booking_messages for select
  to authenticated
  using (exists (
    select 1 from public.bookings b
    where b.id = booking_id and (select auth.uid()) in (b.customer_id, b.writer_id)
  ));

create policy "Participants send text messages"
  on public.booking_messages for insert
  to authenticated
  with check (
    sender_id = (select auth.uid())
    and message_type = 'text'
    and exists (
      select 1 from public.bookings b
      where b.id = booking_id and (select auth.uid()) in (b.customer_id, b.writer_id)
    )
  );

-- booking_attachments
create policy "Booking participants read attachment metadata"
  on public.booking_attachments for select
  to authenticated
  using (exists (
    select 1 from public.bookings b
    where b.id = booking_id and (select auth.uid()) in (b.customer_id, b.writer_id)
  ));

create policy "Participants register own attachments"
  on public.booking_attachments for insert
  to authenticated
  with check (
    uploader_id = (select auth.uid())
    and storage_path like booking_id::text || '/' || (select auth.uid())::text || '/%'
    and exists (
      select 1 from public.bookings b
      where b.id = booking_id and (select auth.uid()) in (b.customer_id, b.writer_id)
    )
  );

-- booking_events
create policy "Booking participants read events"
  on public.booking_events for select
  to authenticated
  using (exists (
    select 1 from public.bookings b
    where b.id = booking_id and (select auth.uid()) in (b.customer_id, b.writer_id)
  ));

-- reviews (direct client INSERT revoked; creation goes through create_booking_review RPC)
create policy "Reviews are public"
  on public.reviews for select
  to anon, authenticated
  using (true);

create policy "Customers review completed bookings"
  on public.reviews for insert
  to authenticated
  with check (
    reviewer_id = (select auth.uid())
    and exists (
      select 1 from public.bookings b
      where b.id = booking_id
        and b.customer_id = (select auth.uid())
        and b.writer_id = writer_id
        and b.status = 'completed'
    )
  );

-- notifications
create policy "Users read own notifications"
  on public.notifications for select
  to authenticated
  using (recipient_id = (select auth.uid()));

create policy "Users mark own notifications read"
  on public.notifications for update
  to authenticated
  using (recipient_id = (select auth.uid()))
  with check (recipient_id = (select auth.uid()));

-- reports
create policy "Users create reports"
  on public.reports for insert
  to authenticated
  with check (reporter_id = (select auth.uid()));

create policy "Users read own reports"
  on public.reports for select
  to authenticated
  using (reporter_id = (select auth.uid()));

-- admin_audit_log: service_role only (no client policies or grants).

-- -----------------------------------------------------------------------------
-- 6. Least-Privilege Table & Column Grants
-- -----------------------------------------------------------------------------
revoke all privileges on all tables in schema public from public, anon, authenticated;
revoke all privileges on all sequences in schema public from public, anon, authenticated;
grant all privileges on all tables in schema public to service_role;

grant select on
  public.writer_profiles,
  public.writer_services,
  public.portfolio_samples,
  public.service_categories,
  public.reviews
to anon, authenticated;

-- `profiles.email` and `profiles.role` have zero client grants: prevents
-- email enumeration and blocks any self-promotion to `admin`.
grant select (id, full_name, avatar_url) on public.profiles to authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;

-- `writer_profiles` rating/review/completed aggregates are server-managed only.
grant insert (
  user_id,
  display_name,
  headline,
  bio,
  location,
  is_published,
  photo_url,
  college,
  department,
  subjects,
  turnaround,
  available
) on public.writer_profiles to authenticated;

grant update (
  display_name,
  headline,
  bio,
  location,
  is_published,
  photo_url,
  college,
  department,
  subjects,
  turnaround,
  available
) on public.writer_profiles to authenticated;

grant insert, update, delete on public.writer_services, public.portfolio_samples to authenticated;
grant select, insert, delete on public.favorites to authenticated;
grant select on public.bookings, public.booking_offers, public.booking_events, public.notifications to authenticated;
grant select, insert on public.booking_messages, public.booking_attachments, public.reports to authenticated;
grant update (read_at) on public.notifications to authenticated;

revoke all on public.admin_audit_log from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 7. Trigger Functions & Triggers
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function public.set_updated_at() from public, anon, authenticated;
grant execute on function public.set_updated_at() to service_role;

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create trigger writer_profiles_set_updated_at
before update on public.writer_profiles
for each row execute function public.set_updated_at();

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
grant execute on function public.handle_new_auth_user() to service_role;

drop trigger if exists on_auth_user_created_create_profile on auth.users;
create trigger on_auth_user_created_create_profile
after insert on auth.users
for each row execute function public.handle_new_auth_user();

-- -----------------------------------------------------------------------------
-- 8. Privileged Workflow Functions (`private.*` SECURITY DEFINER) &
--    Public RPC Wrappers (`public.*` SECURITY INVOKER)
-- -----------------------------------------------------------------------------
create or replace function private.create_booking_inquiry(
  p_writer_id uuid,
  p_service_id uuid,
  p_subject text default '',
  p_quantity integer default 1,
  p_deadline date default null,
  p_instructions text default '',
  p_requirements_text text default ''
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_service public.writer_services%rowtype;
  v_writer public.writer_profiles%rowtype;
  v_total bigint;
  v_booking public.bookings%rowtype;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if p_writer_id = v_uid then raise exception 'You cannot book your own writer profile'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 10000 then raise exception 'Quantity is invalid'; end if;
  if length(coalesce(p_subject,'')) > 200 or length(coalesce(p_instructions,'')) > 4000
    or length(coalesce(p_requirements_text,'')) > 8000 then raise exception 'Booking details are too long'; end if;

  select * into v_writer from public.writer_profiles
    where user_id = p_writer_id and is_published = true and available = true;
  if not found then raise exception 'Writer is not available'; end if;

  select * into v_service from public.writer_services
    where id = p_service_id and writer_id = p_writer_id and is_active = true;
  if not found then raise exception 'Service is not available'; end if;

  v_total := case when v_service.pricing_model in ('per_page','per_experiment')
    then v_service.listed_price_paise::bigint * p_quantity
    else v_service.listed_price_paise::bigint end;
  if v_total <= 0 or v_total > 100000000 then raise exception 'Calculated price is outside the supported range'; end if;

  insert into public.bookings(
    customer_id, writer_id, service_id, service_title_snapshot, category_label,
    subject, quantity, deadline, instructions, requirements_text,
    listed_price_snapshot_paise, status,
    customer_accepted_scope_version, writer_accepted_scope_version
  ) values (
    v_uid, p_writer_id, p_service_id, v_service.title,
    coalesce((select sc.name from public.service_categories sc where sc.id = v_service.category_id), v_service.title),
    coalesce(p_subject,''), p_quantity, p_deadline, coalesce(p_instructions,''),
    coalesce(nullif(p_requirements_text,''),p_instructions,''),
    v_total::integer, 'negotiating', null, null
  ) returning * into v_booking;

  insert into public.booking_events(booking_id, actor_id, event_type, payload)
    values (v_booking.id, v_uid, 'booking_inquiry_created',
      jsonb_build_object('listed_price_snapshot_paise',v_booking.listed_price_snapshot_paise,'service_id',p_service_id));
  insert into public.booking_messages(booking_id,sender_id,message_type,body)
    values (v_booking.id,v_uid,'system','Booking inquiry started. Agree on the final price and requirements before confirmation.');
  return v_booking;
end;
$$;

create or replace function private.create_booking_offer(p_booking_id uuid, p_amount_paise integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.bookings%rowtype;
  v_offer_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if p_amount_paise is null or p_amount_paise <= 0 or p_amount_paise > 100000000 then
    raise exception 'Offer amount is invalid';
  end if;
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found or v_uid not in (v_booking.customer_id, v_booking.writer_id) then
    raise exception 'Booking not found';
  end if;
  if v_booking.status <> 'negotiating' then raise exception 'This booking is no longer negotiable'; end if;
  update public.booking_offers set status = 'superseded'
    where booking_id = p_booking_id and status = 'pending';
  insert into public.booking_offers(booking_id, proposed_by, amount_paise, requirements_version)
    values (p_booking_id, v_uid, p_amount_paise, v_booking.requirements_version)
    returning id into v_offer_id;
  insert into public.booking_events(booking_id, actor_id, event_type, payload)
    values (p_booking_id, v_uid, 'price_proposed', jsonb_build_object('offer_id', v_offer_id, 'amount_paise', p_amount_paise));
  insert into public.booking_messages(booking_id, sender_id, message_type, body, metadata)
    values (p_booking_id, v_uid, 'offer', 'Price proposal sent', jsonb_build_object('offer_id', v_offer_id, 'amount_paise', p_amount_paise));
  return v_offer_id;
end;
$$;

create or replace function private.accept_booking_offer(p_offer_id uuid)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_offer public.booking_offers%rowtype;
  v_booking public.bookings%rowtype;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  select * into v_offer from public.booking_offers where id = p_offer_id for update;
  if not found or v_offer.status <> 'pending' then raise exception 'Offer is no longer available'; end if;
  select * into v_booking from public.bookings where id = v_offer.booking_id for update;
  if v_booking.status <> 'negotiating'
    or v_offer.requirements_version <> v_booking.requirements_version
    or v_uid not in (v_booking.customer_id, v_booking.writer_id)
    or v_uid = v_offer.proposed_by then
    raise exception 'You cannot accept this offer';
  end if;
  update public.booking_offers
    set status = 'accepted', accepted_by = v_uid, accepted_at = now()
    where id = p_offer_id;
  update public.bookings
    set agreed_price_paise = v_offer.amount_paise,
        status = case
          when customer_accepted_scope_version = requirements_version
           and writer_accepted_scope_version = requirements_version then 'confirmed'
          else 'negotiating'
        end,
        confirmed_at = case
          when customer_accepted_scope_version = requirements_version
           and writer_accepted_scope_version = requirements_version then now()
          else null
        end,
        updated_at = now()
    where id = v_booking.id
    returning * into v_booking;
  insert into public.booking_events(booking_id, actor_id, event_type, payload)
    values (v_booking.id, v_uid, 'price_accepted', jsonb_build_object('offer_id', p_offer_id, 'amount_paise', v_offer.amount_paise));
  insert into public.booking_messages(booking_id, sender_id, message_type, body, metadata)
    values (v_booking.id, v_uid, 'system', 'Price agreed', jsonb_build_object('amount_paise', v_offer.amount_paise));
  return v_booking;
end;
$$;

create or replace function private.accept_booking_scope(p_booking_id uuid)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.bookings%rowtype;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found or v_uid not in (v_booking.customer_id, v_booking.writer_id) then
    raise exception 'Booking not found';
  end if;
  if v_booking.status <> 'negotiating' then raise exception 'Booking is not awaiting confirmation'; end if;
  if v_uid = v_booking.customer_id then
    update public.bookings set customer_accepted_scope_version = requirements_version where id = p_booking_id;
  else
    update public.bookings set writer_accepted_scope_version = requirements_version where id = p_booking_id;
  end if;
  update public.bookings
    set status = case when agreed_price_paise is not null
      and customer_accepted_scope_version = requirements_version
      and writer_accepted_scope_version = requirements_version then 'confirmed' else 'negotiating' end,
      confirmed_at = case when agreed_price_paise is not null
      and customer_accepted_scope_version = requirements_version
      and writer_accepted_scope_version = requirements_version then now() else null end,
      updated_at = now()
    where id = p_booking_id
    returning * into v_booking;
  insert into public.booking_events(booking_id, actor_id, event_type, payload)
    values (p_booking_id, v_uid, 'scope_accepted', jsonb_build_object('requirements_version', v_booking.requirements_version));
  if v_booking.status = 'confirmed' then
    insert into public.booking_events(booking_id, actor_id, event_type, payload)
      values (p_booking_id, v_uid, 'booking_confirmed', jsonb_build_object('agreed_price_paise', v_booking.agreed_price_paise));
    insert into public.booking_messages(booking_id, sender_id, message_type, body, metadata)
      values (p_booking_id, v_uid, 'system', 'Booking confirmed: price and requirements accepted by both parties',
        jsonb_build_object('agreed_price_paise', v_booking.agreed_price_paise, 'requirements_version', v_booking.requirements_version));
  end if;
  return v_booking;
end;
$$;

create or replace function private.update_booking_requirements(
  p_booking_id uuid,
  p_requirements_text text,
  p_instructions text default '',
  p_deadline date default null
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.bookings%rowtype;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if length(coalesce(p_requirements_text,'')) > 8000 or length(coalesce(p_instructions,'')) > 4000 then
    raise exception 'Requirements are too long';
  end if;
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found or v_uid not in (v_booking.customer_id, v_booking.writer_id) then raise exception 'Booking not found'; end if;
  if v_booking.status <> 'negotiating' then raise exception 'Requirements can only change during negotiation'; end if;
  update public.bookings
    set requirements_text = coalesce(p_requirements_text,''),
        instructions = coalesce(p_instructions,''),
        deadline = p_deadline,
        requirements_version = requirements_version + 1,
        customer_accepted_scope_version = null,
        writer_accepted_scope_version = null,
        agreed_price_paise = null,
        updated_at = now()
    where id = p_booking_id returning * into v_booking;
  update public.booking_offers set status = 'superseded'
    where booking_id = p_booking_id and status = 'pending';
  insert into public.booking_events(booking_id, actor_id, event_type, payload)
    values (p_booking_id, v_uid, 'requirements_updated', jsonb_build_object('requirements_version', v_booking.requirements_version));
  return v_booking;
end;
$$;

create or replace function private.transition_booking_status(p_booking_id uuid, p_next_status text)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.bookings%rowtype;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found or v_uid not in (v_booking.customer_id, v_booking.writer_id) then raise exception 'Booking not found'; end if;
  if p_next_status = 'cancelled' and v_booking.status in ('negotiating','confirmed') then
    null;
  elsif p_next_status = 'in_progress' and v_uid = v_booking.writer_id and v_booking.status in ('confirmed','revision_requested') then
    null;
  elsif p_next_status = 'submitted' and v_uid = v_booking.writer_id and v_booking.status = 'in_progress' then
    null;
  elsif p_next_status = 'completed' and v_uid = v_booking.customer_id and v_booking.status = 'submitted' then
    null;
  elsif p_next_status = 'revision_requested' and v_uid = v_booking.customer_id and v_booking.status = 'submitted' then
    null;
  else
    raise exception 'This status transition is not allowed';
  end if;
  update public.bookings set status = p_next_status, updated_at = now() where id = p_booking_id returning * into v_booking;
  insert into public.booking_events(booking_id, actor_id, event_type, payload)
    values (p_booking_id, v_uid, 'status_changed', jsonb_build_object('status', p_next_status));
  if p_next_status = 'completed' then
    update public.writer_profiles set completed_count = completed_count + 1 where user_id = v_booking.writer_id;
  end if;
  return v_booking;
end;
$$;

create or replace function private.create_booking_review(p_booking_id uuid, p_rating integer, p_body text default '')
returns public.reviews
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.bookings%rowtype;
  v_review public.reviews%rowtype;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if p_rating < 1 or p_rating > 5 or length(coalesce(p_body,'')) > 1000 then raise exception 'Review is invalid'; end if;
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found or v_booking.customer_id <> v_uid or v_booking.status <> 'completed' then
    raise exception 'Only the customer of a completed booking can review';
  end if;
  insert into public.reviews(booking_id, reviewer_id, writer_id, rating, body)
    values (p_booking_id, v_uid, v_booking.writer_id, p_rating, coalesce(p_body,''))
    returning * into v_review;
  update public.writer_profiles wp
    set rating_average = (select round(avg(r.rating)::numeric,2) from public.reviews r where r.writer_id = wp.user_id),
        review_count = (select count(*)::integer from public.reviews r where r.writer_id = wp.user_id)
    where wp.user_id = v_booking.writer_id;
  return v_review;
end;
$$;

-- Public SECURITY INVOKER RPC wrappers
create or replace function public.create_booking_inquiry(
  p_writer_id uuid,
  p_service_id uuid,
  p_subject text default '',
  p_quantity integer default 1,
  p_deadline date default null,
  p_instructions text default '',
  p_requirements_text text default ''
)
returns public.bookings
language sql
security invoker
set search_path = ''
as $$
  select private.create_booking_inquiry(
    p_writer_id,p_service_id,p_subject,p_quantity,p_deadline,p_instructions,p_requirements_text
  );
$$;

create or replace function public.create_booking_offer(p_booking_id uuid, p_amount_paise integer)
returns uuid
language sql
security invoker
set search_path = ''
as $$ select private.create_booking_offer(p_booking_id,p_amount_paise); $$;

create or replace function public.accept_booking_offer(p_offer_id uuid)
returns public.bookings
language sql
security invoker
set search_path = ''
as $$ select private.accept_booking_offer(p_offer_id); $$;

create or replace function public.accept_booking_scope(p_booking_id uuid)
returns public.bookings
language sql
security invoker
set search_path = ''
as $$ select private.accept_booking_scope(p_booking_id); $$;

create or replace function public.update_booking_requirements(
  p_booking_id uuid,
  p_requirements_text text,
  p_instructions text default '',
  p_deadline date default null
)
returns public.bookings
language sql
security invoker
set search_path = ''
as $$ select private.update_booking_requirements(p_booking_id,p_requirements_text,p_instructions,p_deadline); $$;

create or replace function public.transition_booking_status(p_booking_id uuid, p_next_status text)
returns public.bookings
language sql
security invoker
set search_path = ''
as $$ select private.transition_booking_status(p_booking_id,p_next_status); $$;

create or replace function public.create_booking_review(p_booking_id uuid, p_rating integer, p_body text default '')
returns public.reviews
language sql
security invoker
set search_path = ''
as $$ select private.create_booking_review(p_booking_id,p_rating,p_body); $$;

-- Function execution grants
revoke all on function private.create_booking_inquiry(uuid, uuid, text, integer, date, text, text) from public, anon, service_role;
grant execute on function private.create_booking_inquiry(uuid, uuid, text, integer, date, text, text) to authenticated;

revoke all on function private.create_booking_offer(uuid, integer) from public, anon;
revoke all on function private.accept_booking_offer(uuid) from public, anon;
revoke all on function private.accept_booking_scope(uuid) from public, anon;
revoke all on function private.update_booking_requirements(uuid, text, text, date) from public, anon;
revoke all on function private.transition_booking_status(uuid, text) from public, anon;
revoke all on function private.create_booking_review(uuid, integer, text) from public, anon;

grant execute on function private.create_booking_offer(uuid, integer) to authenticated, service_role;
grant execute on function private.accept_booking_offer(uuid) to authenticated, service_role;
grant execute on function private.accept_booking_scope(uuid) to authenticated, service_role;
grant execute on function private.update_booking_requirements(uuid, text, text, date) to authenticated, service_role;
grant execute on function private.transition_booking_status(uuid, text) to authenticated, service_role;
grant execute on function private.create_booking_review(uuid, integer, text) to authenticated, service_role;

revoke all on function public.create_booking_inquiry(uuid, uuid, text, integer, date, text, text) from public, anon;
revoke all on function public.create_booking_offer(uuid, integer) from public, anon;
revoke all on function public.accept_booking_offer(uuid) from public, anon;
revoke all on function public.accept_booking_scope(uuid) from public, anon;
revoke all on function public.update_booking_requirements(uuid, text, text, date) from public, anon;
revoke all on function public.transition_booking_status(uuid, text) from public, anon;
revoke all on function public.create_booking_review(uuid, integer, text) from public, anon;

grant execute on function public.create_booking_inquiry(uuid, uuid, text, integer, date, text, text) to authenticated, service_role;
grant execute on function public.create_booking_offer(uuid, integer) to authenticated, service_role;
grant execute on function public.accept_booking_offer(uuid) to authenticated, service_role;
grant execute on function public.accept_booking_scope(uuid) to authenticated, service_role;
grant execute on function public.update_booking_requirements(uuid, text, text, date) to authenticated, service_role;
grant execute on function public.transition_booking_status(uuid, text) to authenticated, service_role;
grant execute on function public.create_booking_review(uuid, integer, text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 9. Storage Buckets & Storage RLS Policies
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'portfolio-samples',
    'portfolio-samples',
    true,
    10485760,
    array['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'booking-files',
    'booking-files',
    false,
    15728640,
    array[
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/pdf',
      'text/plain',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    ]
  )
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Portfolio images public read" on storage.objects;
create policy "Portfolio images public read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'portfolio-samples');

drop policy if exists "Writers upload portfolio images to own folder" on storage.objects;
create policy "Writers upload portfolio images to own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'portfolio-samples'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Writers delete own portfolio images" on storage.objects;
create policy "Writers delete own portfolio images"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'portfolio-samples'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Booking files visible to participants" on storage.objects;
create policy "Booking files visible to participants"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'booking-files'
    and exists (
      select 1 from public.bookings b
      where b.id::text = (storage.foldername(name))[1]
        and (select auth.uid()) in (b.customer_id, b.writer_id)
    )
  );

drop policy if exists "Participants upload files to own booking folder" on storage.objects;
create policy "Participants upload files to own booking folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'booking-files'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and exists (
      select 1 from public.bookings b
      where b.id::text = (storage.foldername(name))[1]
        and (select auth.uid()) in (b.customer_id, b.writer_id)
    )
  );

drop policy if exists "Uploaders delete own booking files" on storage.objects;
create policy "Uploaders delete own booking files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'booking-files'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and exists (
      select 1 from public.bookings b
      where b.id::text = (storage.foldername(name))[1]
        and (select auth.uid()) in (b.customer_id, b.writer_id)
    )
  );

-- -----------------------------------------------------------------------------
-- 10. Realtime Publication (`supabase_realtime`)
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'bookings'
    ) then
      alter publication supabase_realtime add table public.bookings;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'booking_messages'
    ) then
      alter publication supabase_realtime add table public.booking_messages;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'booking_offers'
    ) then
      alter publication supabase_realtime add table public.booking_offers;
    end if;
  end if;
end
$$;
