-- Fix: students saw "Lecturer: Unknown" on their home page. The embedded
-- profiles join returned no row because RLS only let staff read other
-- profiles. Students may now read the profile of the lecturer of a class
-- they are a member of. Nothing else is exposed.

create or replace function public.is_my_class_lecturer(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.classes c
    join public.class_members m on m.class_id = c.id
    where c.lecturer_id = p_profile_id
      and m.student_id = auth.uid()
  );
$$;

revoke execute on function public.is_my_class_lecturer(uuid) from public, anon;
grant execute on function public.is_my_class_lecturer(uuid) to authenticated;

create policy profiles_select_class_lecturer
  on public.profiles for select to authenticated
  using (public.is_my_class_lecturer(id));
