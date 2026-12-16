-- Stop hospital and membership policies from calling each other.
-- Safe to run more than once.
--
-- "Doctors read joined hospitals" read hospital_memberships, and
-- "Hospitals read their memberships" read hospitals. Postgres evaluates
-- every permissive policy, so the cycle raised
-- "infinite recursion detected in policy" for any select on those tables.
-- The same cycle ran from profile and appointment policies that joined both.
-- Owner home, doctor schedules, and hospital membership lists all failed.
--
-- Helpers live in private so they are not Data API endpoints. They are
-- security definer and plpgsql so the lookup does not re-enter row level
-- security. Each one returns a boolean about the signed-in user only.

create schema if not exists private;

revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.doctor_joined_hospital(target_hospital uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return exists (
    select 1
    from public.hospital_memberships membership
    where membership.hospital_id = target_hospital
      and membership.doctor_id = auth.uid()
  );
end;
$$;

create or replace function private.caller_owns_hospital(target_hospital uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return exists (
    select 1
    from public.hospitals hospital
    where hospital.id = target_hospital
      and hospital.owner_id = auth.uid()
  );
end;
$$;

create or replace function private.hospital_lists_doctor(target_doctor uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return exists (
    select 1
    from public.hospital_memberships membership
    join public.hospitals hospital on hospital.id = membership.hospital_id
    where hospital.owner_id = auth.uid()
      and membership.doctor_id = target_doctor
  );
end;
$$;

create or replace function private.hospital_sees_schedule(target_doctor uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return exists (
    select 1
    from public.hospital_memberships membership
    join public.hospitals hospital on hospital.id = membership.hospital_id
    where hospital.owner_id = auth.uid()
      and hospital.status = 'active'
      and membership.doctor_id = target_doctor
      and membership.status = 'active'
  );
end;
$$;

revoke all on function private.doctor_joined_hospital(uuid) from public, anon;
revoke all on function private.caller_owns_hospital(uuid) from public, anon;
revoke all on function private.hospital_lists_doctor(uuid) from public, anon;
revoke all on function private.hospital_sees_schedule(uuid) from public, anon;

grant execute on function private.doctor_joined_hospital(uuid) to authenticated;
grant execute on function private.caller_owns_hospital(uuid) to authenticated;
grant execute on function private.hospital_lists_doctor(uuid) to authenticated;
grant execute on function private.hospital_sees_schedule(uuid) to authenticated;

drop policy if exists "Doctors read joined hospitals" on public.hospitals;
create policy "Doctors read joined hospitals"
  on public.hospitals for select to authenticated
  using (
    (select public.current_account_role()) = 'doctor'
    and (select private.doctor_joined_hospital(hospitals.id))
  );

drop policy if exists "Hospitals read their memberships" on public.hospital_memberships;
create policy "Hospitals read their memberships"
  on public.hospital_memberships for select to authenticated
  using ((select private.caller_owns_hospital(hospital_memberships.hospital_id)));

drop policy if exists "Hospitals read member doctors" on public.profiles;
create policy "Hospitals read member doctors"
  on public.profiles for select to authenticated
  using (
    (select public.current_account_role()) = 'hospital'
    and (select private.hospital_lists_doctor(profiles.id))
  );

drop policy if exists "Hospitals read member schedules" on public.appointments;
create policy "Hospitals read member schedules"
  on public.appointments for select to authenticated
  using (
    (select public.current_account_role()) = 'hospital'
    and (select public.current_account_status()) = 'active'
    and (select private.hospital_sees_schedule(appointments.created_by))
  );
