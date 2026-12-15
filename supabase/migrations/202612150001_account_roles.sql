-- Roles, hospitals, and patient-account links.
-- Additive and safe to run more than once. Existing clinical policies stay in place.
-- Existing auth users are backfilled as doctors.
--
-- Owner accounts cannot be chosen on the public sign-up form.
-- In the Supabase SQL editor, grant one with:
--   select public.grant_platform_owner('you@example.com');
-- If that person has not signed up yet, the function allowlists the email.
-- Their next sign-up becomes the owner, whichever public form they use.

do $$ begin
  create type public.account_role as enum ('owner', 'hospital', 'doctor', 'patient');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.account_status as enum ('active', 'pending');
exception
  when duplicate_object then null;
end $$;

create table if not exists public.owner_allowlist (
  email text primary key check (position('@' in email) > 1),
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.account_role not null,
  status public.account_status not null default 'active',
  full_name text not null check (char_length(trim(full_name)) between 1 and 100),
  email text not null check (position('@' in email) > 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.hospitals (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 120),
  city text check (city is null or char_length(trim(city)) between 1 and 80),
  status public.account_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.hospital_memberships (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null references public.hospitals(id) on delete cascade,
  doctor_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'active', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (hospital_id, doctor_id)
);

alter table public.patients add column if not exists account_id uuid;
alter table public.patients add column if not exists linked_email text;

do $$ begin
  alter table public.patients
    add constraint patients_account_id_fkey
    foreign key (account_id) references public.profiles(id) on delete set null;
exception
  when duplicate_object then null;
end $$;

do $$ begin
  alter table public.patients
    add constraint patients_linked_email_check
    check (
      linked_email is null
      or (char_length(linked_email) between 3 and 320 and position('@' in linked_email) > 1)
    );
exception
  when duplicate_object then null;
end $$;

create unique index if not exists profiles_email_key on public.profiles (lower(email));
create index if not exists profiles_role_created_idx on public.profiles (role, created_at desc);
create index if not exists hospitals_status_idx on public.hospitals (status, created_at desc);
create index if not exists hospital_memberships_doctor_idx on public.hospital_memberships (doctor_id, status);
create index if not exists patients_account_id_idx on public.patients (account_id) where account_id is not null;

create or replace function public.current_account_role()
returns public.account_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.current_account_status()
returns public.account_status
language sql
stable
security definer
set search_path = public
as $$
  select status from public.profiles where id = auth.uid()
$$;

create or replace function public.guard_profile()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.role = 'owner'
      and current_setting('medinex.profile_admin', true) is distinct from '1'
      and not exists (
        select 1 from public.owner_allowlist allow
        where allow.email = lower(new.email)
      )
    then
      raise exception 'Owner accounts cannot be created through sign-up' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id then
    raise exception 'Account id cannot be changed' using errcode = '42501';
  end if;

  if new.role is distinct from old.role
    or new.status is distinct from old.status
    or lower(new.email) is distinct from lower(old.email)
  then
    if current_setting('medinex.profile_admin', true) is distinct from '1'
      and auth.uid() is not null
    then
      raise exception 'Account role cannot be changed here' using errcode = '42501';
    end if;
  end if;

  if char_length(trim(new.full_name)) < 1 then
    raise exception 'Name is required' using errcode = '23514';
  end if;

  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.guard_hospital()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id or new.owner_id is distinct from old.owner_id then
      raise exception 'Hospital identity cannot be changed' using errcode = '42501';
    end if;

    if new.status is distinct from old.status
      and current_setting('medinex.hospital_review', true) is distinct from '1'
      and auth.uid() is not null
    then
      raise exception 'Hospital status cannot be changed here' using errcode = '42501';
    end if;
  end if;

  if char_length(trim(new.name)) < 2 or char_length(trim(new.name)) > 120 then
    raise exception 'Hospital name must be between 2 and 120 characters' using errcode = '23514';
  end if;

  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.guard_patient_link()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if (new.account_id is not null or new.linked_email is not null)
      and current_setting('medinex.link_patient', true) is distinct from '1'
      and auth.uid() is not null
    then
      raise exception 'Patient account links are set from the chart' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.account_id is distinct from old.account_id
    or new.linked_email is distinct from old.linked_email
  then
    if current_setting('medinex.link_patient', true) is distinct from '1'
      and auth.uid() is not null
    then
      raise exception 'Patient account links are set from the chart' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested text := lower(trim(coalesce(new.raw_user_meta_data->>'role', '')));
  chosen public.account_role;
  display_name text;
  hospital_name text;
  hospital_city text;
  normalized_email text := lower(trim(coalesce(new.email, '')));
begin
  if normalized_email = '' or position('@' in normalized_email) < 2 then
    raise exception 'An email address is required' using errcode = '23514';
  end if;

  if exists (select 1 from public.owner_allowlist allow where allow.email = normalized_email) then
    chosen := 'owner';
  elsif requested = 'owner' then
    raise exception 'Owner accounts are issued separately' using errcode = '42501';
  elsif requested in ('doctor', 'hospital', 'patient') then
    chosen := requested::public.account_role;
  else
    chosen := 'doctor';
  end if;

  display_name := nullif(trim(coalesce(new.raw_user_meta_data->>'full_name', '')), '');
  if display_name is null then
    display_name := split_part(normalized_email, '@', 1);
  end if;
  display_name := left(display_name, 100);
  if char_length(trim(display_name)) < 1 then
    display_name := 'Account';
  end if;

  insert into public.profiles (id, role, status, full_name, email)
  values (
    new.id,
    chosen,
    case when chosen = 'hospital' then 'pending'::public.account_status else 'active'::public.account_status end,
    display_name,
    normalized_email
  )
  on conflict (id) do nothing;

  if chosen = 'hospital' and not exists (select 1 from public.hospitals where owner_id = new.id) then
    hospital_name := nullif(trim(coalesce(new.raw_user_meta_data->>'hospital_name', '')), '');
    if hospital_name is null or char_length(hospital_name) < 2 then
      hospital_name := left(display_name || ' hospital', 120);
    end if;
    hospital_name := left(hospital_name, 120);
    hospital_city := nullif(left(trim(coalesce(new.raw_user_meta_data->>'hospital_city', '')), 80), '');

    insert into public.hospitals (owner_id, name, city, status)
    values (new.id, hospital_name, hospital_city, 'pending');
  end if;

  return new;
end;
$$;

create or replace function public.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is distinct from old.email and new.email is not null then
    perform set_config('medinex.profile_admin', '1', true);
    update public.profiles
    set email = lower(trim(new.email))
    where id = new.id;
  end if;
  return new;
end;
$$;

create or replace function public.grant_platform_owner(target_email text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized text := lower(trim(coalesce(target_email, '')));
  uid uuid;
  label text;
begin
  if position('@' in normalized) < 2 or char_length(normalized) > 320 then
    raise exception 'A valid email is required' using errcode = '23514';
  end if;

  insert into public.owner_allowlist (email)
  values (normalized)
  on conflict (email) do nothing;

  select id into uid from auth.users where lower(email) = normalized;

  if uid is null then
    return 'allowlisted';
  end if;

  label := left(split_part(normalized, '@', 1), 100);
  if char_length(label) < 1 then
    label := 'Owner';
  end if;

  perform set_config('medinex.profile_admin', '1', true);

  insert into public.profiles (id, role, status, full_name, email)
  values (uid, 'owner', 'active', label, normalized)
  on conflict (id) do update
    set role = 'owner',
        status = 'active',
        email = excluded.email;

  return 'granted';
end;
$$;

create or replace function public.link_patient_account(target_patient uuid, target_email text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized text := lower(trim(coalesce(target_email, '')));
  profile_id uuid;
begin
  if auth.uid() is null
    or public.current_account_role() is distinct from 'doctor'
    or public.current_account_status() is distinct from 'active'
  then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  if position('@' in normalized) < 2 then
    raise exception 'Enter the patient account email' using errcode = '23514';
  end if;

  select id into profile_id
  from public.profiles
  where lower(email) = normalized
    and role = 'patient'
    and status = 'active';

  if profile_id is null then
    raise exception 'No patient account uses that email' using errcode = '23514';
  end if;

  if not exists (
    select 1 from public.patients
    where id = target_patient and created_by = auth.uid()
  ) then
    raise exception 'Patient not found' using errcode = '42501';
  end if;

  perform set_config('medinex.link_patient', '1', true);

  update public.patients
  set account_id = profile_id,
      linked_email = normalized
  where id = target_patient
    and created_by = auth.uid();

  return normalized;
end;
$$;

create or replace function public.unlink_patient_account(target_patient uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.current_account_role() is distinct from 'doctor' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.patients
    where id = target_patient and created_by = auth.uid()
  ) then
    raise exception 'Patient not found' using errcode = '42501';
  end if;

  perform set_config('medinex.link_patient', '1', true);

  update public.patients
  set account_id = null,
      linked_email = null
  where id = target_patient
    and created_by = auth.uid();

  return 'unlinked';
end;
$$;

create or replace function public.request_hospital_membership(target_hospital uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  next_status text;
begin
  if auth.uid() is null
    or public.current_account_role() is distinct from 'doctor'
    or public.current_account_status() is distinct from 'active'
  then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  if not exists (select 1 from public.hospitals where id = target_hospital) then
    raise exception 'No hospital uses that code' using errcode = '23514';
  end if;

  insert into public.hospital_memberships (hospital_id, doctor_id, status)
  values (target_hospital, auth.uid(), 'pending')
  on conflict (hospital_id, doctor_id) do update
    set status = case
      when public.hospital_memberships.status = 'active' then public.hospital_memberships.status
      else 'pending'
    end,
    updated_at = now()
  returning status into next_status;

  return next_status;
end;
$$;

create or replace function public.review_membership(target_membership uuid, decision text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  next_status text;
begin
  if decision not in ('active', 'declined') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  if auth.uid() is null or public.current_account_role() is distinct from 'hospital' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  update public.hospital_memberships membership
  set status = decision,
      updated_at = now()
  from public.hospitals hospital
  where membership.id = target_membership
    and membership.hospital_id = hospital.id
    and hospital.owner_id = auth.uid()
    and hospital.status = 'active'
  returning membership.status into next_status;

  if next_status is null then
    if exists (
      select 1 from public.hospitals
      where owner_id = auth.uid() and status = 'pending'
    ) then
      raise exception 'Clinic is still under review' using errcode = '42501';
    end if;
    raise exception 'That membership is not in this hospital' using errcode = '42501';
  end if;

  return next_status;
end;
$$;

create or replace function public.review_hospital(target_hospital uuid, decision text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  next_status public.account_status;
  hospital_owner uuid;
begin
  if decision not in ('active', 'pending') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  if auth.uid() is null or public.current_account_role() is distinct from 'owner' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  perform set_config('medinex.hospital_review', '1', true);
  perform set_config('medinex.profile_admin', '1', true);

  update public.hospitals
  set status = decision::public.account_status
  where id = target_hospital
  returning status, owner_id into next_status, hospital_owner;

  if hospital_owner is null then
    raise exception 'Hospital not found' using errcode = '42501';
  end if;

  update public.profiles
  set status = next_status
  where id = hospital_owner
    and role = 'hospital';

  return next_status::text;
end;
$$;

create or replace function public.platform_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.current_account_role() is distinct from 'owner' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'owners', (select count(*) from public.profiles where role = 'owner'),
    'hospitals', (select count(*) from public.profiles where role = 'hospital'),
    'doctors', (select count(*) from public.profiles where role = 'doctor'),
    'patients', (select count(*) from public.profiles where role = 'patient'),
    'pending_hospitals', (select count(*) from public.hospitals where status = 'pending'),
    'active_hospitals', (select count(*) from public.hospitals where status = 'active'),
    'charts', (select count(*) from public.patients),
    'appointments', (select count(*) from public.appointments),
    'notes', (select count(*) from public.clinical_notes),
    'finalized_notes', (select count(*) from public.clinical_notes where status = 'Finalized')
  );
end;
$$;

create or replace function public.hospital_workspace()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  org public.hospitals;
begin
  if actor is null or public.current_account_role() is distinct from 'hospital' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select * into org from public.hospitals where owner_id = actor;

  if not found then
    raise exception 'Hospital profile is missing' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'hospital', jsonb_build_object(
      'id', org.id,
      'name', org.name,
      'city', org.city,
      'status', org.status
    ),
    'doctors', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'membership_id', membership.id,
          'doctor_id', membership.doctor_id,
          'full_name', profile.full_name,
          'email', profile.email,
          'status', membership.status
        )
        order by profile.full_name
      )
      from public.hospital_memberships membership
      join public.profiles profile on profile.id = membership.doctor_id
      where membership.hospital_id = org.id
    ), '[]'::jsonb),
    'upcoming', case
      when org.status is distinct from 'active' then '[]'::jsonb
      else coalesce((
        select jsonb_agg(row_data order by appointment_at)
        from (
          select
            appointment.appointment_at,
            jsonb_build_object(
              'id', appointment.id,
              'appointment_at', appointment.appointment_at,
              'reason', appointment.reason,
              'status', appointment.status,
              'patient_name', patient.full_name,
              'doctor_name', doctor.full_name
            ) as row_data
          from public.appointments appointment
          join public.patients patient
            on patient.id = appointment.patient_id
           and patient.created_by = appointment.created_by
          join public.profiles doctor on doctor.id = appointment.created_by
          where appointment.created_by in (
            select membership.doctor_id
            from public.hospital_memberships membership
            where membership.hospital_id = org.id
              and membership.status = 'active'
          )
            and appointment.status in ('Scheduled', 'Checked In', 'In Progress')
            and appointment.appointment_at >= now() - interval '12 hours'
          order by appointment.appointment_at
          limit 20
        ) rows
      ), '[]'::jsonb)
    end,
    'counts', jsonb_build_object(
      'doctors', (
        select count(*) from public.hospital_memberships membership
        where membership.hospital_id = org.id and membership.status = 'active'
      ),
      'pending_doctors', (
        select count(*) from public.hospital_memberships membership
        where membership.hospital_id = org.id and membership.status = 'pending'
      ),
      'open_appointments', case
        when org.status is distinct from 'active' then 0
        else (
          select count(*)
          from public.appointments appointment
          where appointment.created_by in (
            select membership.doctor_id
            from public.hospital_memberships membership
            where membership.hospital_id = org.id
              and membership.status = 'active'
          )
            and appointment.status in ('Scheduled', 'Checked In', 'In Progress')
        )
      end
    )
  );
end;
$$;

create or replace function public.patient_portal()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.current_account_role() is distinct from 'patient' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'charts', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', patient.id,
          'full_name', patient.full_name,
          'age', patient.age,
          'gender', patient.gender
        )
        order by patient.full_name
      )
      from public.patients patient
      where patient.account_id = auth.uid()
    ), '[]'::jsonb),
    'appointments', coalesce((
      select jsonb_agg(row_data order by appointment_at)
      from (
        select
          appointment.appointment_at,
          jsonb_build_object(
            'id', appointment.id,
            'appointment_at', appointment.appointment_at,
            'reason', appointment.reason,
            'status', appointment.status,
            'chart_name', patient.full_name
          ) as row_data
        from public.appointments appointment
        join public.patients patient
          on patient.id = appointment.patient_id
         and patient.created_by = appointment.created_by
        where patient.account_id = auth.uid()
        order by appointment.appointment_at desc
        limit 100
      ) rows
    ), '[]'::jsonb),
    'notes', coalesce((
      select jsonb_agg(row_data order by sort_at desc)
      from (
        select
          coalesce(note.finalized_at, note.created_at) as sort_at,
          jsonb_build_object(
            'id', note.id,
            'title', note.title,
            'subjective', note.subjective,
            'objective', note.objective,
            'assessment', note.assessment,
            'plan', note.plan,
            'finalized_at', note.finalized_at,
            'created_at', note.created_at,
            'chart_name', patient.full_name
          ) as row_data
        from public.clinical_notes note
        join public.patients patient
          on patient.id = note.patient_id
         and patient.created_by = note.created_by
        where patient.account_id = auth.uid()
          and note.status = 'Finalized'
        order by coalesce(note.finalized_at, note.created_at) desc
        limit 100
      ) rows
    ), '[]'::jsonb)
  );
end;
$$;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard
  before insert or update on public.profiles
  for each row execute function public.guard_profile();

drop trigger if exists hospitals_guard on public.hospitals;
create trigger hospitals_guard
  before insert or update on public.hospitals
  for each row execute function public.guard_hospital();

drop trigger if exists patients_guard_link on public.patients;
create trigger patients_guard_link
  before insert or update on public.patients
  for each row execute function public.guard_patient_link();

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

drop trigger if exists on_auth_user_email_updated on auth.users;
create trigger on_auth_user_email_updated
  after update of email on auth.users
  for each row execute function public.sync_profile_email();

insert into public.profiles (id, role, status, full_name, email)
select
  users.id,
  'doctor'::public.account_role,
  'active'::public.account_status,
  left(
    coalesce(
      nullif(trim(users.raw_user_meta_data->>'full_name'), ''),
      nullif(split_part(coalesce(users.email, ''), '@', 1), ''),
      'Doctor'
    ),
    100
  ),
  lower(coalesce(nullif(trim(users.email), ''), users.id::text || '@users.medinex.local'))
from auth.users users
where not exists (select 1 from public.profiles profile where profile.id = users.id)
  and coalesce(nullif(trim(users.email), ''), users.id::text || '@users.medinex.local') like '%@%';

alter table public.profiles enable row level security;
alter table public.hospitals enable row level security;
alter table public.hospital_memberships enable row level security;
alter table public.owner_allowlist enable row level security;
alter table public.profiles force row level security;
alter table public.hospitals force row level security;
alter table public.hospital_memberships force row level security;
alter table public.owner_allowlist force row level security;

drop policy if exists "Read own profile" on public.profiles;
create policy "Read own profile"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists "Owners read every profile" on public.profiles;
create policy "Owners read every profile"
  on public.profiles for select to authenticated
  using (public.current_account_role() = 'owner');

drop policy if exists "Hospitals read member doctors" on public.profiles;
create policy "Hospitals read member doctors"
  on public.profiles for select to authenticated
  using (
    public.current_account_role() = 'hospital'
    and exists (
      select 1
      from public.hospital_memberships membership
      join public.hospitals hospital on hospital.id = membership.hospital_id
      where hospital.owner_id = (select auth.uid())
        and membership.doctor_id = profiles.id
    )
  );

drop policy if exists "Update own profile name" on public.profiles;
create policy "Update own profile name"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

drop policy if exists "Read own hospital" on public.hospitals;
create policy "Read own hospital"
  on public.hospitals for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "Owners read hospitals" on public.hospitals;
create policy "Owners read hospitals"
  on public.hospitals for select to authenticated
  using (public.current_account_role() = 'owner');

drop policy if exists "Doctors read joined hospitals" on public.hospitals;
create policy "Doctors read joined hospitals"
  on public.hospitals for select to authenticated
  using (
    public.current_account_role() = 'doctor'
    and exists (
      select 1 from public.hospital_memberships membership
      where membership.hospital_id = hospitals.id
        and membership.doctor_id = (select auth.uid())
    )
  );

drop policy if exists "Hospital updates its own record" on public.hospitals;
create policy "Hospital updates its own record"
  on public.hospitals for update to authenticated
  using (owner_id = (select auth.uid()) and public.current_account_role() = 'hospital')
  with check (owner_id = (select auth.uid()) and public.current_account_role() = 'hospital');

drop policy if exists "Doctors read own memberships" on public.hospital_memberships;
create policy "Doctors read own memberships"
  on public.hospital_memberships for select to authenticated
  using (doctor_id = (select auth.uid()));

drop policy if exists "Hospitals read their memberships" on public.hospital_memberships;
create policy "Hospitals read their memberships"
  on public.hospital_memberships for select to authenticated
  using (
    exists (
      select 1 from public.hospitals hospital
      where hospital.id = hospital_memberships.hospital_id
        and hospital.owner_id = (select auth.uid())
    )
  );

drop policy if exists "Owners read memberships" on public.hospital_memberships;
create policy "Owners read memberships"
  on public.hospital_memberships for select to authenticated
  using (public.current_account_role() = 'owner');

drop policy if exists "Patients read their linked charts" on public.patients;
create policy "Patients read their linked charts"
  on public.patients for select to authenticated
  using (
    account_id = (select auth.uid())
    and public.current_account_role() = 'patient'
  );

drop policy if exists "Patients read their appointments" on public.appointments;
create policy "Patients read their appointments"
  on public.appointments for select to authenticated
  using (
    public.current_account_role() = 'patient'
    and exists (
      select 1 from public.patients patient
      where patient.id = appointments.patient_id
        and patient.account_id = (select auth.uid())
    )
  );

drop policy if exists "Patients read their finalized notes" on public.clinical_notes;
create policy "Patients read their finalized notes"
  on public.clinical_notes for select to authenticated
  using (
    status = 'Finalized'
    and public.current_account_role() = 'patient'
    and exists (
      select 1 from public.patients patient
      where patient.id = clinical_notes.patient_id
        and patient.account_id = (select auth.uid())
    )
  );

drop policy if exists "Hospitals read member schedules" on public.appointments;
create policy "Hospitals read member schedules"
  on public.appointments for select to authenticated
  using (
    public.current_account_role() = 'hospital'
    and public.current_account_status() = 'active'
    and exists (
      select 1
      from public.hospital_memberships membership
      join public.hospitals hospital on hospital.id = membership.hospital_id
      where hospital.owner_id = (select auth.uid())
        and hospital.status = 'active'
        and membership.doctor_id = appointments.created_by
        and membership.status = 'active'
    )
  );

drop policy if exists "Only doctors insert patients" on public.patients;
create policy "Only doctors insert patients"
  on public.patients as restrictive for insert to authenticated
  with check (public.current_account_role() = 'doctor');

drop policy if exists "Only doctors update patients" on public.patients;
create policy "Only doctors update patients"
  on public.patients as restrictive for update to authenticated
  using (public.current_account_role() = 'doctor')
  with check (public.current_account_role() = 'doctor');

drop policy if exists "Only doctors delete patients" on public.patients;
create policy "Only doctors delete patients"
  on public.patients as restrictive for delete to authenticated
  using (public.current_account_role() = 'doctor');

drop policy if exists "Only doctors insert appointments" on public.appointments;
create policy "Only doctors insert appointments"
  on public.appointments as restrictive for insert to authenticated
  with check (public.current_account_role() = 'doctor');

drop policy if exists "Only doctors update appointments" on public.appointments;
create policy "Only doctors update appointments"
  on public.appointments as restrictive for update to authenticated
  using (public.current_account_role() = 'doctor')
  with check (public.current_account_role() = 'doctor');

drop policy if exists "Only doctors delete appointments" on public.appointments;
create policy "Only doctors delete appointments"
  on public.appointments as restrictive for delete to authenticated
  using (public.current_account_role() = 'doctor');

drop policy if exists "Only doctors insert notes" on public.clinical_notes;
create policy "Only doctors insert notes"
  on public.clinical_notes as restrictive for insert to authenticated
  with check (public.current_account_role() = 'doctor');

drop policy if exists "Only doctors update notes" on public.clinical_notes;
create policy "Only doctors update notes"
  on public.clinical_notes as restrictive for update to authenticated
  using (public.current_account_role() = 'doctor')
  with check (public.current_account_role() = 'doctor');

drop policy if exists "Only doctors delete notes" on public.clinical_notes;
create policy "Only doctors delete notes"
  on public.clinical_notes as restrictive for delete to authenticated
  using (public.current_account_role() = 'doctor');

revoke all on table public.owner_allowlist from public, anon, authenticated;
revoke insert, delete on table public.profiles from public, anon, authenticated;
revoke insert, delete on table public.hospitals from public, anon, authenticated;
revoke insert, update, delete on table public.hospital_memberships from public, anon, authenticated;

grant select, update on table public.profiles to authenticated;
grant select, update on table public.hospitals to authenticated;
grant select on table public.hospital_memberships to authenticated;

revoke all on function public.grant_platform_owner(text) from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.sync_profile_email() from public, anon, authenticated;
revoke all on function public.guard_profile() from public, anon, authenticated;
revoke all on function public.guard_hospital() from public, anon, authenticated;
revoke all on function public.guard_patient_link() from public, anon, authenticated;

revoke all on function public.current_account_role() from public, anon;
revoke all on function public.current_account_status() from public, anon;
grant execute on function public.current_account_role() to authenticated;
grant execute on function public.current_account_status() to authenticated;

revoke all on function public.link_patient_account(uuid, text) from public, anon;
revoke all on function public.unlink_patient_account(uuid) from public, anon;
revoke all on function public.request_hospital_membership(uuid) from public, anon;
revoke all on function public.review_membership(uuid, text) from public, anon;
revoke all on function public.review_hospital(uuid, text) from public, anon;
revoke all on function public.platform_summary() from public, anon;
revoke all on function public.hospital_workspace() from public, anon;
revoke all on function public.patient_portal() from public, anon;

grant execute on function public.link_patient_account(uuid, text) to authenticated;
grant execute on function public.unlink_patient_account(uuid) to authenticated;
grant execute on function public.request_hospital_membership(uuid) to authenticated;
grant execute on function public.review_membership(uuid, text) to authenticated;
grant execute on function public.review_hospital(uuid, text) to authenticated;
grant execute on function public.platform_summary() to authenticated;
grant execute on function public.hospital_workspace() to authenticated;
grant execute on function public.patient_portal() to authenticated;
