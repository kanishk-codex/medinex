-- Initial Medinex schema. Each authenticated user owns a private workspace.
-- Apply with `supabase db push` after linking the intended Supabase project.

create table if not exists public.patients (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 2 and 100),
  age integer not null check (age between 0 and 130),
  gender text not null check (gender in ('Male', 'Female', 'Other', 'Not specified')),
  created_at timestamptz not null default now(),
  unique (id, created_by)
);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  patient_id uuid not null,
  appointment_at timestamptz not null,
  reason text not null check (char_length(trim(reason)) between 2 and 500),
  status text not null default 'Scheduled' check (status in ('Scheduled', 'Checked In', 'In Progress', 'Completed', 'Cancelled', 'No Show')),
  created_at timestamptz not null default now(),
  foreign key (patient_id, created_by) references public.patients(id, created_by) on delete cascade
);

create table if not exists public.clinical_notes (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  patient_id uuid not null,
  title text not null check (char_length(trim(title)) between 2 and 150),
  subjective text not null default '' check (char_length(subjective) <= 10000),
  objective text not null default '' check (char_length(objective) <= 10000),
  assessment text not null default '' check (char_length(assessment) <= 10000),
  plan text not null default '' check (char_length(plan) <= 10000),
  source text not null default 'Manual' check (source in ('Manual', 'AI Assisted')),
  status text not null default 'Draft' check (status in ('Draft', 'Finalized')),
  created_at timestamptz not null default now(),
  foreign key (patient_id, created_by) references public.patients(id, created_by) on delete cascade,
  check (length(subjective) + length(objective) + length(assessment) + length(plan) > 0)
);

create index if not exists patients_created_by_created_at_idx on public.patients(created_by, created_at desc);
create index if not exists appointments_created_by_appointment_at_idx on public.appointments(created_by, appointment_at);
create index if not exists appointments_patient_id_idx on public.appointments(patient_id);
create index if not exists clinical_notes_created_by_created_at_idx on public.clinical_notes(created_by, created_at desc);
create index if not exists clinical_notes_patient_id_idx on public.clinical_notes(patient_id);

alter table public.patients enable row level security;
alter table public.appointments enable row level security;
alter table public.clinical_notes enable row level security;

create policy "Users can read their own patients" on public.patients for select to authenticated using ((select auth.uid()) = created_by);
create policy "Users can create their own patients" on public.patients for insert to authenticated with check ((select auth.uid()) = created_by);
create policy "Users can update their own patients" on public.patients for update to authenticated using ((select auth.uid()) = created_by) with check ((select auth.uid()) = created_by);
create policy "Users can delete their own patients" on public.patients for delete to authenticated using ((select auth.uid()) = created_by);

create policy "Users can read their own appointments" on public.appointments for select to authenticated using ((select auth.uid()) = created_by);
create policy "Users can create their own appointments" on public.appointments for insert to authenticated with check ((select auth.uid()) = created_by);
create policy "Users can update their own appointments" on public.appointments for update to authenticated using ((select auth.uid()) = created_by) with check ((select auth.uid()) = created_by);
create policy "Users can delete their own appointments" on public.appointments for delete to authenticated using ((select auth.uid()) = created_by);

create policy "Users can read their own clinical notes" on public.clinical_notes for select to authenticated using ((select auth.uid()) = created_by);
create policy "Users can create their own clinical notes" on public.clinical_notes for insert to authenticated with check ((select auth.uid()) = created_by);
create policy "Users can update their own clinical notes" on public.clinical_notes for update to authenticated using ((select auth.uid()) = created_by) with check ((select auth.uid()) = created_by);
create policy "Users can delete their own clinical notes" on public.clinical_notes for delete to authenticated using ((select auth.uid()) = created_by);

grant select, insert, update, delete on public.patients, public.appointments, public.clinical_notes to authenticated;

-- Health is operational status only; no patient data belongs in this table.
create table if not exists public.system_health (
  id integer primary key check (id = 1),
  message text not null default 'Database connection successful',
  updated_at timestamptz not null default now()
);
insert into public.system_health (id) values (1) on conflict (id) do nothing;
alter table public.system_health enable row level security;
create policy "Anyone can read non-sensitive health status" on public.system_health for select to anon, authenticated using (true);
grant select on public.system_health to anon, authenticated;
