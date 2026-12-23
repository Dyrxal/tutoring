alter table public.practice_test_assignments
  add column assigned_by uuid references public.profiles(id) on delete set null;
-- Existing assignments have no recorded tutor. Only new assignments get the default.
alter table public.practice_test_assignments alter column assigned_by set default auth.uid();

alter table public.practice_test_attempts
  add column assigned_by uuid references public.profiles(id) on delete set null;

create function test_private.capture_practice_test_assigner()
returns trigger language plpgsql set search_path = '' as $$
begin
  select a.assigned_by into new.assigned_by
  from public.practice_test_assignments a
  where a.test_id = new.test_id and a.student_id = new.student_id;
  return new;
end;
$$;
revoke all on function test_private.capture_practice_test_assigner() from public, anon, authenticated;

create trigger capture_practice_test_assigner
before insert on public.practice_test_attempts
for each row when (new.source = 'online')
execute function test_private.capture_practice_test_assigner();

create function public.practice_test_working_recipient(p_test uuid, p_attempt uuid default null)
returns text language sql stable security definer set search_path = '' as $$
  select p.email
  from public.profiles p
  where p.role = 'tutor'
    and length(p.email) <= 254
    and p.email ~ '^[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+[.][a-zA-Z]{2,}$'
    and p.id = case when p_attempt is null then (
      select a.assigned_by
      from public.practice_test_assignments a
      join public.practice_tests t on t.id = a.test_id
      join public.enrolments e on e.course_id = t.course_id and e.student_id = a.student_id
      where a.test_id = p_test and a.student_id = (select auth.uid())
    ) else (
      select a.assigned_by from public.practice_test_attempts a
      where a.id = p_attempt and a.test_id = p_test and a.student_id = (select auth.uid())
        and a.source = 'online'
    ) end;
$$;
revoke all on function public.practice_test_working_recipient(uuid, uuid) from public, anon, authenticated;
grant execute on function public.practice_test_working_recipient(uuid, uuid) to authenticated;
