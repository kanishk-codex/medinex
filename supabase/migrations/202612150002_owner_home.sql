-- Keep owner accounts on the owner role.
-- Safe to run more than once. Does not downgrade anyone.
--
-- If an existing account still opens the doctor workspace, run this in the
-- Supabase SQL editor (replace the email), then sign in on the Owner panel:
--   update public.profiles set role = 'owner', status = 'active' where lower(email) = lower('you@example.com');

create or replace function public.current_account_role()
returns public.account_role
language sql
stable
security definer
set search_path = public
as $$
  select case
    when exists (
      select 1
      from public.profiles profile
      join public.owner_allowlist allowlist on allowlist.email = lower(profile.email)
      where profile.id = auth.uid()
    ) then 'owner'::public.account_role
    else (
      select profile.role
      from public.profiles profile
      where profile.id = auth.uid()
    )
  end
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

  select users.id into uid
  from auth.users users
  where lower(users.email) = normalized
  limit 1;

  if uid is null then
    select profile.id into uid
    from public.profiles profile
    where lower(profile.email) = normalized
    limit 1;
  end if;

  if uid is null then
    begin
      select identity.user_id into uid
      from auth.identities identity
      where lower(coalesce(identity.identity_data->>'email', '')) = normalized
      limit 1;
    exception
      when undefined_table then
        uid := null;
    end;
  end if;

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
  listed boolean;
begin
  if normalized_email = '' or position('@' in normalized_email) < 2 then
    raise exception 'An email address is required' using errcode = '23514';
  end if;

  listed := exists (
    select 1 from public.owner_allowlist allowlist
    where allowlist.email = normalized_email
  );

  if listed then
    chosen := 'owner';
    perform set_config('medinex.profile_admin', '1', true);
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

  if listed then
    update public.profiles as profile
    set role = 'owner',
        status = 'active',
        email = normalized_email
    where profile.id = new.id
      and (profile.role is distinct from 'owner' or profile.status is distinct from 'active');
  end if;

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

create or replace function public.ensure_owner_profile()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  auth_email text;
  profile_email text;
  profile public.profiles%rowtype;
  has_profile boolean := false;
  listed boolean := false;
begin
  if actor is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  select lower(users.email) into auth_email
  from auth.users users
  where users.id = actor;

  select * into profile from public.profiles where id = actor;
  has_profile := found;
  if has_profile then
    profile_email := profile.email;
  end if;

  listed := exists (
    select 1 from public.owner_allowlist allowlist
    where allowlist.email = lower(coalesce(profile_email, auth_email, ''))
  );

  if listed and not has_profile then
    perform set_config('medinex.profile_admin', '1', true);

    if auth_email is null or position('@' in auth_email) < 2 then
      return jsonb_build_object('resolved', false);
    end if;

    insert into public.profiles (id, role, status, full_name, email)
    values (
      actor,
      'owner',
      'active',
      left(coalesce(nullif(split_part(auth_email, '@', 1), ''), 'Owner'), 100),
      auth_email
    )
    on conflict (id) do update
      set role = 'owner',
          status = 'active';

    select * into profile from public.profiles where id = actor;
    has_profile := found;
  elsif listed and has_profile and (profile.role is distinct from 'owner' or profile.status is distinct from 'active') then
    perform set_config('medinex.profile_admin', '1', true);

    update public.profiles as owned
    set role = 'owner',
        status = 'active'
    where owned.id = actor;

    select * into profile from public.profiles where id = actor;
    has_profile := found;
  end if;

  if not has_profile then
    return jsonb_build_object('resolved', false);
  end if;

  return jsonb_build_object(
    'resolved', true,
    'account_role', profile.role,
    'status', profile.status,
    'full_name', profile.full_name,
    'email', profile.email,
    'allowlisted', listed
  );
end;
$$;

revoke all on function public.grant_platform_owner(text) from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.current_account_role() from public, anon;
grant execute on function public.current_account_role() to authenticated;

revoke all on function public.ensure_owner_profile() from public, anon;
grant execute on function public.ensure_owner_profile() to authenticated;

-- Repair rows that were backfilled as doctor after the email was allowlisted.
select set_config('medinex.profile_admin', '1', true);

update public.profiles profile
set role = 'owner',
    status = 'active'
from public.owner_allowlist allowlist
where allowlist.email = lower(profile.email)
  and (profile.role is distinct from 'owner' or profile.status is distinct from 'active');

update public.profiles profile
set role = 'owner',
    status = 'active'
from auth.users users
join public.owner_allowlist allowlist on allowlist.email = lower(users.email)
where profile.id = users.id
  and (profile.role is distinct from 'owner' or profile.status is distinct from 'active');
