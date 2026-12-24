-- Attendance System - Phase 1 row level security and grants
-- Run this file second in the Supabase SQL editor.
--
-- Rules:
--  * Every row belongs to one organisation. People only see their own organisation.
--  * Students only see their own class memberships and their own attendance.
--  * Clients can never read session hall coordinates (column grants below).
--  * Attendance is written only by the server (Edge Function) or by lecturer RPCs.

revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to authenticated;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;

-- Clients may read profiles, and may update only their own full_name.
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;

create policy profiles_select_own
  on public.profiles for select to authenticated
  using (id = auth.uid());

create policy profiles_select_same_org_staff
  on public.profiles for select to authenticated
  using (
    organisation_id is not null
    and organisation_id = public.current_org_id()
    and public.current_app_role() in ('admin', 'lecturer')
  );

create policy profiles_update_own
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- ---------------------------------------------------------------------------
-- organisations
-- ---------------------------------------------------------------------------
alter table public.organisations enable row level security;

-- join_code is not directly selectable; admins read it through get_org_join_code().
grant select (id, name, created_at) on public.organisations to authenticated;
grant update (name) on public.organisations to authenticated;

create policy organisations_select_own
  on public.organisations for select to authenticated
  using (id = public.current_org_id());

create policy organisations_update_admin
  on public.organisations for update to authenticated
  using (id = public.current_org_id() and public.current_app_role() = 'admin')
  with check (id = public.current_org_id() and public.current_app_role() = 'admin');

-- ---------------------------------------------------------------------------
-- classes
-- ---------------------------------------------------------------------------
alter table public.classes enable row level security;

grant select, delete on public.classes to authenticated;
grant insert (organisation_id, name, lecturer_id) on public.classes to authenticated;
grant update (name) on public.classes to authenticated;

create policy classes_select
  on public.classes for select to authenticated
  using (
    organisation_id = public.current_org_id()
    and (
      public.current_app_role() = 'admin'
      or (public.current_app_role() = 'lecturer' and lecturer_id = auth.uid())
      or (public.current_app_role() = 'student' and public.is_class_member(id))
    )
  );

create policy classes_insert
  on public.classes for insert to authenticated
  with check (
    organisation_id = public.current_org_id()
    and public.current_app_role() in ('admin', 'lecturer')
    and lecturer_id = auth.uid()
  );

create policy classes_update
  on public.classes for update to authenticated
  using (public.is_class_staff(id))
  with check (public.is_class_staff(id));

create policy classes_delete
  on public.classes for delete to authenticated
  using (public.is_class_staff(id));

-- ---------------------------------------------------------------------------
-- class_members
-- ---------------------------------------------------------------------------
alter table public.class_members enable row level security;

-- Inserts happen only through add_class_member() and join_class_by_code().
grant select, delete on public.class_members to authenticated;

create policy class_members_select
  on public.class_members for select to authenticated
  using (student_id = auth.uid() or public.is_class_staff(class_id));

create policy class_members_delete
  on public.class_members for delete to authenticated
  using (public.is_class_staff(class_id));

-- ---------------------------------------------------------------------------
-- sessions
-- ---------------------------------------------------------------------------
alter table public.sessions enable row level security;

revoke all on public.sessions from anon, authenticated;

-- Safe columns only. hall_lat and hall_lon are deliberately left out.
grant select (id, class_id, code, start_at, expires_at, radius_m, created_by, created_at)
  on public.sessions to authenticated;

-- The lecturer sends the hall position when creating a session; it is stored
-- on the server and never returned to the browser.
grant insert (class_id, start_at, expires_at, radius_m, hall_lat, hall_lon, created_by)
  on public.sessions to authenticated;

grant delete on public.sessions to authenticated;

create policy sessions_select
  on public.sessions for select to authenticated
  using (public.is_class_staff(class_id) or public.is_class_member(class_id));

create policy sessions_insert
  on public.sessions for insert to authenticated
  with check (public.is_class_staff(class_id) and created_by = auth.uid());

create policy sessions_delete
  on public.sessions for delete to authenticated
  using (public.is_class_staff(class_id));

-- ---------------------------------------------------------------------------
-- attendance
-- ---------------------------------------------------------------------------
alter table public.attendance enable row level security;

-- Read only for clients. Writes come from the check-in Edge Function
-- (service role) and, later, from lecturer RPCs.
grant select on public.attendance to authenticated;

create policy attendance_select
  on public.attendance for select to authenticated
  using (public.is_class_staff(class_id) or student_id = auth.uid());
