-- Attendance System - Phase 1 schema
-- Tables: organisations, profiles, classes, class_members, sessions, attendance
-- Run this file first in the Supabase SQL editor.

create extension if not exists pgcrypto;

-- Short human-friendly code (6 characters by default, no 0/O/1/I ambiguity).
create or replace function public.generate_short_code(p_len int default 6)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := '';
  i int;
begin
  for i in 1..p_len loop
    result := result || substr(chars, (floor(random() * length(chars))::int) + 1, 1);
  end loop;
  return result;
end;
$$;

-- 1. Organisations (schools / universities)
create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  join_code text not null unique default public.generate_short_code(6),
  created_at timestamptz not null default now()
);

-- 2. Profiles (one row per auth user)
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  organisation_id uuid references public.organisations (id) on delete set null,
  role text not null check (role in ('admin', 'lecturer', 'student')),
  full_name text not null check (char_length(trim(full_name)) between 2 and 120),
  -- Students only. Staff accounts use email in auth.users and leave this null.
  school_id text,
  created_at timestamptz not null default now()
);

create unique index profiles_school_id_key
  on public.profiles (lower(school_id))
  where school_id is not null;

-- 3. Classes
create table public.classes (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 120),
  code text not null unique default public.generate_short_code(6),
  lecturer_id uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now()
);

create index classes_organisation_id_idx on public.classes (organisation_id);
create index classes_lecturer_id_idx on public.classes (lecturer_id);

-- 4. Class members (students in a class)
create table public.class_members (
  class_id uuid not null references public.classes (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (class_id, student_id)
);

create index class_members_student_id_idx on public.class_members (student_id);

-- 5. Sessions (one attendance window for a class)
-- hall_lat / hall_lon are never readable by clients (see column grants in 0002).
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  code text not null unique default public.generate_short_code(6),
  start_at timestamptz not null default now(),
  expires_at timestamptz not null,
  radius_m int not null default 80 check (radius_m between 10 and 500),
  hall_lat double precision not null check (hall_lat between -90 and 90),
  hall_lon double precision not null check (hall_lon between -180 and 180),
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  check (expires_at > start_at)
);

create index sessions_class_id_idx on public.sessions (class_id);
create index sessions_expires_at_idx on public.sessions (expires_at);

-- 6. Attendance records
create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'present' check (status in ('present', 'absent')),
  marked_by text not null default 'self' check (marked_by in ('self', 'lecturer')),
  distance_m double precision,
  accuracy_m double precision,
  created_at timestamptz not null default now(),
  unique (session_id, student_id)
);

create index attendance_class_id_idx on public.attendance (class_id);
create index attendance_student_id_idx on public.attendance (student_id);

-- ---------------------------------------------------------------------------
-- Helper functions (security definer so RLS policies can read profiles safely)
-- ---------------------------------------------------------------------------

create or replace function public.current_org_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select organisation_id from public.profiles where id = auth.uid();
$$;

create or replace function public.current_app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_org_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and organisation_id is not null
  );
$$;

-- True for the organisation admin and for the lecturer who owns the class.
create or replace function public.is_class_staff(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.classes c
    join public.profiles p on p.id = auth.uid()
    where c.id = p_class_id
      and p.organisation_id = c.organisation_id
      and (p.role = 'admin' or (p.role = 'lecturer' and c.lecturer_id = p.id))
  );
$$;

create or replace function public.is_class_member(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.class_members
    where class_id = p_class_id and student_id = auth.uid()
  );
$$;

-- Create a profile row for every new auth user from signup metadata.
-- Role and organisation can only be changed through the RPCs in 0003.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := coalesce(nullif(trim(new.raw_user_meta_data ->> 'role'), ''), 'student');
  v_name text := coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), 'User');
  v_school_id text := nullif(trim(new.raw_user_meta_data ->> 'school_id'), '');
begin
  if v_role not in ('admin', 'lecturer', 'student') then
    v_role := 'student';
  end if;
  if v_role <> 'student' then
    v_school_id := null; -- staff never use a school ID
  end if;

  insert into public.profiles (id, role, full_name, school_id)
  values (new.id, v_role, left(v_name, 120), v_school_id);

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
