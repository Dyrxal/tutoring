begin;

alter table public.practice_test_attempts
  add column source text not null default 'online' check (source in ('online', 'handwritten'));

-- Store worked solution shortcuts independently of the student catalogue.
create table public.practice_test_solutions (
  test_id uuid primary key references public.practice_tests(id) on delete cascade,
  drive_url text not null check (
    drive_url ~ '^https://drive[.]google[.]com/file/d/[A-Za-z0-9_-]{10,200}/view([?]resourcekey=[A-Za-z0-9_-]{1,200})?$'
  )
);
alter table public.practice_test_solutions enable row level security;
revoke all on public.practice_test_solutions from public, anon, authenticated;
grant select on public.practice_test_solutions to authenticated;
create policy tutors_read_test_solutions on public.practice_test_solutions
  for select to authenticated using ((select public.is_tutor()));

-- Use the regular tutor read policies for the enrolment picker.
create function public.practice_test_students(p_test uuid)
returns table (id uuid, full_name text)
language sql stable security invoker set search_path = '' as $$
  select p.id, p.full_name
  from public.practice_tests t
  join public.enrolments e on e.course_id = t.course_id
  join public.profiles p on p.id = e.student_id
  where t.id = p_test and p.role = 'student' and (select public.is_tutor())
  order by p.full_name, p.id;
$$;

-- Tutors can record marks without creating synthetic answers or attaching work.
-- Use the same mark bounds and computed totals as online submissions.
create function test_private.record_handwritten_paper(p_id uuid, p_test uuid, p_student uuid, p_marks integer[])
returns public.practice_test_attempts
language plpgsql security definer set search_path = '' as $$
declare
  points_count integer;
  saved public.practice_test_attempts;
begin
  if not (select public.is_tutor()) then
    raise exception 'Tutor access required';
  end if;

  select jsonb_array_length(t.questions) into points_count
  from public.practice_tests t
  join public.enrolments e on e.course_id = t.course_id and e.student_id = p_student
  join public.profiles p on p.id = e.student_id and p.role = 'student'
  where t.id = p_test;

  if not found then raise exception 'Choose an enrolled student'; end if;
  if cardinality(p_marks) is distinct from points_count
    or array_ndims(p_marks) <> 1 or array_lower(p_marks, 1) <> 1
    or exists (select 1 from unnest(p_marks) as m(value) where value is null) then
    raise exception 'Enter marks for every part';
  end if;

  insert into public.practice_test_attempts(id, test_id, student_id, answers, marks, reviewed_at, source)
  values (p_id, p_test, p_student, array_fill(''::text, array[points_count]), p_marks, clock_timestamp(), 'handwritten')
  on conflict (id) do nothing
  returning * into saved;

  if not found then
    select * into saved from public.practice_test_attempts
    where id = p_id and test_id = p_test and student_id = p_student
      and source = 'handwritten' and marks = p_marks;
    if not found then raise exception 'Refresh this submission before marking'; end if;
  end if;
  return saved;
end;
$$;

create function public.record_handwritten_practice_test(p_id uuid, p_test uuid, p_student uuid, p_marks integer[])
returns public.practice_test_attempts
language sql security invoker set search_path = '' as $$
  select test_private.record_handwritten_paper(p_id, p_test, p_student, p_marks);
$$;

revoke all on function public.practice_test_students(uuid),
  test_private.record_handwritten_paper(uuid,uuid,uuid,integer[]),
  public.record_handwritten_practice_test(uuid,uuid,uuid,integer[]) from public, anon, authenticated;
grant execute on function public.practice_test_students(uuid),
  test_private.record_handwritten_paper(uuid,uuid,uuid,integer[]),
  public.record_handwritten_practice_test(uuid,uuid,uuid,integer[]) to authenticated;

notify pgrst, 'reload schema';
commit;
