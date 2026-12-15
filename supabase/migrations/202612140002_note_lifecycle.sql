-- Additive note lifecycle and access hardening.
-- Safe to run more than once. Existing rows stay in place.

alter table public.patients add column if not exists updated_at timestamptz;
alter table public.appointments add column if not exists updated_at timestamptz;
alter table public.clinical_notes add column if not exists updated_at timestamptz;
alter table public.clinical_notes add column if not exists finalized_at timestamptz;

update public.patients set updated_at = created_at where updated_at is null;
update public.appointments set updated_at = created_at where updated_at is null;
update public.clinical_notes set updated_at = created_at where updated_at is null;

alter table public.patients alter column updated_at set default now();
alter table public.appointments alter column updated_at set default now();
alter table public.clinical_notes alter column updated_at set default now();
alter table public.patients alter column updated_at set not null;
alter table public.appointments alter column updated_at set not null;
alter table public.clinical_notes alter column updated_at set not null;

create index if not exists appointments_created_by_patient_id_idx
  on public.appointments (created_by, patient_id);
create index if not exists appointments_created_by_status_time_idx
  on public.appointments (created_by, status, appointment_at);
create index if not exists clinical_notes_created_by_patient_id_idx
  on public.clinical_notes (created_by, patient_id);
create index if not exists clinical_notes_created_by_status_idx
  on public.clinical_notes (created_by, status);

alter table public.patients force row level security;
alter table public.appointments force row level security;
alter table public.clinical_notes force row level security;
alter table public.system_health force row level security;

revoke all on table public.patients from public, anon;
revoke all on table public.appointments from public, anon;
revoke all on table public.clinical_notes from public, anon;
revoke insert, update, delete, truncate on table public.system_health from public, anon, authenticated;

create or replace function public.touch_owned_row()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.id is distinct from old.id or new.created_by is distinct from old.created_by then
    raise exception 'Owner and id cannot be changed' using errcode = '42501';
  end if;

  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.mark_patient_delete()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- Transaction-local. The note guard allows finalized notes to leave with this patient.
  perform set_config('medinex.deleting_patient', old.id::text, true);
  return old;
end;
$$;

-- Direct deletes of a finalized note are rejected. Deleting the patient may remove them.
create or replace function public.guard_clinical_note()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.status is distinct from 'Draft' then
      raise exception 'New notes must start as drafts' using errcode = '42501';
    end if;

    new.finalized_at = null;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.status = 'Finalized'
      and current_setting('medinex.deleting_patient', true) is distinct from old.patient_id::text
    then
      raise exception 'Finalized notes cannot be deleted' using errcode = '42501';
    end if;

    return old;
  end if;

  if old.status = 'Finalized' then
    raise exception 'Finalized notes cannot be changed' using errcode = '42501';
  end if;

  if new.id is distinct from old.id
    or new.created_by is distinct from old.created_by
    or new.patient_id is distinct from old.patient_id
    or new.source is distinct from old.source
    or new.created_at is distinct from old.created_at
  then
    raise exception 'Note identity fields cannot be changed' using errcode = '42501';
  end if;

  if new.status is distinct from old.status
    and not (old.status = 'Draft' and new.status = 'Finalized')
  then
    raise exception 'Invalid note status change' using errcode = '42501';
  end if;

  if old.status = 'Draft' and new.status = 'Finalized' then
    new.finalized_at = now();
  else
    new.finalized_at = old.finalized_at;
  end if;

  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists patients_mark_delete on public.patients;
create trigger patients_mark_delete
  before delete on public.patients
  for each row execute function public.mark_patient_delete();

drop trigger if exists patients_touch_owned_row on public.patients;
create trigger patients_touch_owned_row
  before update on public.patients
  for each row execute function public.touch_owned_row();

drop trigger if exists appointments_touch_owned_row on public.appointments;
create trigger appointments_touch_owned_row
  before update on public.appointments
  for each row execute function public.touch_owned_row();

drop trigger if exists clinical_notes_guard_write on public.clinical_notes;
create trigger clinical_notes_guard_write
  before insert or update or delete on public.clinical_notes
  for each row execute function public.guard_clinical_note();
