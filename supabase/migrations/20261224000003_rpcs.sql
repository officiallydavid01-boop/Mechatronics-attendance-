-- Attendance System - Phase 1 RPC functions
-- Run this file third in the Supabase SQL editor.
-- All functions are security definer and check auth.uid() themselves.

-- ---------------------------------------------------------------------------
-- Organisation setup
-- ---------------------------------------------------------------------------

create or replace function public.create_organisation(p_name text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_org public.organisations;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if v_profile.id is null then
    raise exception 'profile_missing';
  end if;
  if v_profile.role = 'student' then
    raise exception 'students_cannot_create_organisations';
  end if;
  if v_profile.organisation_id is not null then
    raise exception 'already_in_organisation';
  end if;
  if p_name is null or char_length(trim(p_name)) < 2 or char_length(trim(p_name)) > 120 then
    raise exception 'invalid_name';
  end if;

  insert into public.organisations (name) values (trim(p_name)) returning * into v_org;
  update public.profiles
    set organisation_id = v_org.id, role = 'admin'
    where id = v_uid;

  return json_build_object('id', v_org.id, 'name', v_org.name, 'join_code', v_org.join_code);
end;
$$;

create or replace function public.join_organisation(p_code text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_org public.organisations;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if v_profile.id is null then
    raise exception 'profile_missing';
  end if;
  if v_profile.role = 'student' then
    raise exception 'students_join_by_class_code';
  end if;
  if v_profile.organisation_id is not null then
    raise exception 'already_in_organisation';
  end if;

  select * into v_org from public.organisations where join_code = upper(trim(p_code));
  if v_org.id is null then
    raise exception 'invalid_code';
  end if;

  update public.profiles
    set organisation_id = v_org.id, role = 'lecturer'
    where id = v_uid;

  return json_build_object('id', v_org.id, 'name', v_org.name);
end;
$$;

create or replace function public.get_org_join_code()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select o.join_code
  from public.organisations o
  where o.id = public.current_org_id()
    and public.current_app_role() = 'admin';
$$;

-- ---------------------------------------------------------------------------
-- Student signup and class joining
-- ---------------------------------------------------------------------------

create or replace function public.is_school_id_available(p_school_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_school_id is null or char_length(trim(p_school_id)) < 2 then false
    else not exists (
      select 1 from public.profiles
      where school_id is not null and lower(school_id) = lower(trim(p_school_id))
    )
  end;
$$;

create or replace function public.join_class_by_code(p_code text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_class public.classes;
  v_org_name text;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if v_profile.id is null then
    raise exception 'not_authenticated';
  end if;
  if v_profile.role <> 'student' then
    raise exception 'only_students_join_classes';
  end if;

  select * into v_class from public.classes where code = upper(trim(p_code));
  if v_class.id is null then
    raise exception 'class_not_found';
  end if;

  if v_profile.organisation_id is not null
     and v_profile.organisation_id <> v_class.organisation_id then
    raise exception 'other_organisation';
  end if;

  if v_profile.organisation_id is null then
    update public.profiles set organisation_id = v_class.organisation_id where id = v_uid;
  end if;

  insert into public.class_members (class_id, student_id)
  values (v_class.id, v_uid)
  on conflict (class_id, student_id) do nothing;

  select name into v_org_name from public.organisations where id = v_class.organisation_id;

  return json_build_object(
    'class_id', v_class.id,
    'class_name', v_class.name,
    'organisation_name', v_org_name
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Class member management (lecturer / admin)
-- ---------------------------------------------------------------------------

-- Add an already signed up student by school ID. Returns status:
-- 'added' | 'already_member' | 'not_found'. Students from another
-- organisation are reported as 'not_found' to avoid leaking they exist.
create or replace function public.add_class_member(p_class_id uuid, p_school_id text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_class public.classes;
  v_student public.profiles;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select * into v_class from public.classes where id = p_class_id;
  if v_class.id is null or not public.is_class_staff(p_class_id) then
    raise exception 'not_allowed';
  end if;

  if p_school_id is null or char_length(trim(p_school_id)) < 2 then
    return json_build_object('status', 'not_found');
  end if;

  select * into v_student
  from public.profiles
  where school_id is not null
    and lower(school_id) = lower(trim(p_school_id))
    and role = 'student';

  if v_student.id is null then
    return json_build_object('status', 'not_found');
  end if;

  if v_student.organisation_id is not null
     and v_student.organisation_id <> v_class.organisation_id then
    return json_build_object('status', 'not_found');
  end if;

  if exists (
    select 1 from public.class_members
    where class_id = p_class_id and student_id = v_student.id
  ) then
    return json_build_object(
      'status', 'already_member',
      'student_id', v_student.id,
      'full_name', v_student.full_name
    );
  end if;

  if v_student.organisation_id is null then
    update public.profiles set organisation_id = v_class.organisation_id where id = v_student.id;
  end if;

  insert into public.class_members (class_id, student_id)
  values (p_class_id, v_student.id);

  return json_build_object(
    'status', 'added',
    'student_id', v_student.id,
    'full_name', v_student.full_name
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Session lookup by code (safe columns only, no hall coordinates)
-- ---------------------------------------------------------------------------

create or replace function public.get_session_by_code(p_code text)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.sessions;
  v_class public.classes;
  v_lecturer text;
  v_checked boolean := false;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select * into v_session from public.sessions where code = upper(trim(p_code));
  if v_session.id is null then
    raise exception 'session_not_found';
  end if;

  if not (public.is_class_member(v_session.class_id) or public.is_class_staff(v_session.class_id)) then
    raise exception 'not_allowed';
  end if;

  select * into v_class from public.classes where id = v_session.class_id;
  select full_name into v_lecturer from public.profiles where id = v_class.lecturer_id;

  select exists (
    select 1 from public.attendance
    where session_id = v_session.id and student_id = v_uid
  ) into v_checked;

  return json_build_object(
    'id', v_session.id,
    'class_id', v_session.class_id,
    'class_name', v_class.name,
    'code', v_session.code,
    'start_at', v_session.start_at,
    'expires_at', v_session.expires_at,
    'radius_m', v_session.radius_m,
    'lecturer_name', v_lecturer,
    'checked_in', v_checked
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Function permissions
-- ---------------------------------------------------------------------------

revoke execute on function public.generate_short_code(int) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

revoke execute on function public.current_org_id() from public, anon;
revoke execute on function public.current_app_role() from public, anon;
revoke execute on function public.is_org_admin() from public, anon;
revoke execute on function public.is_class_staff(uuid) from public, anon;
revoke execute on function public.is_class_member(uuid) from public, anon;
grant execute on function public.current_org_id() to authenticated;
grant execute on function public.current_app_role() to authenticated;
grant execute on function public.is_org_admin() to authenticated;
grant execute on function public.is_class_staff(uuid) to authenticated;
grant execute on function public.is_class_member(uuid) to authenticated;

revoke execute on function public.create_organisation(text) from public, anon;
revoke execute on function public.join_organisation(text) from public, anon;
revoke execute on function public.get_org_join_code() from public, anon;
revoke execute on function public.is_school_id_available(text) from public, anon;
revoke execute on function public.join_class_by_code(text) from public, anon;
revoke execute on function public.add_class_member(uuid, text) from public, anon;
revoke execute on function public.get_session_by_code(text) from public, anon;
grant execute on function public.create_organisation(text) to authenticated;
grant execute on function public.join_organisation(text) to authenticated;
grant execute on function public.get_org_join_code() to authenticated;
grant execute on function public.is_school_id_available(text) to authenticated;
grant execute on function public.join_class_by_code(text) to authenticated;
grant execute on function public.add_class_member(uuid, text) to authenticated;
grant execute on function public.get_session_by_code(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime (live attendance list)
-- ---------------------------------------------------------------------------
do $$
begin
  alter publication supabase_realtime add table public.attendance;
exception
  when duplicate_object then null;
  when undefined_object then null;
end;
$$;
