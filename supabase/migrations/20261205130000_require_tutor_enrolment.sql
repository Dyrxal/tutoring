begin;

-- Existing enrolments stay in place. Saving a year level no longer grants access.
drop trigger if exists auto_enrol_profile_year_insert on public.profiles;
drop trigger if exists auto_enrol_profile_year_update on public.profiles;
drop trigger if exists auto_enrol_course_year_insert on public.courses;
drop trigger if exists auto_enrol_course_year_update on public.courses;

do $$
begin
 if to_regprocedure('public.auto_enrol_student_for_year(uuid,text)') is not null then
  revoke execute on function public.auto_enrol_student_for_year(uuid,text) from public, anon, authenticated;
 end if;
end;
$$;

drop policy announcements_members_read on public.announcements;
create policy announcements_members_read on public.announcements
 for select to authenticated
 using (
  (select public.is_tutor())
  or (
   unpublished_at is null
   and (select exists (
    select 1 from public.profiles where id = (select auth.uid()) and role = 'student'
   ))
   and (select exists (
    select 1 from public.enrolments where student_id = (select auth.uid())
   ))
   and (audience_all or announcement_private.is_recipient(id))
  )
 );

commit;
