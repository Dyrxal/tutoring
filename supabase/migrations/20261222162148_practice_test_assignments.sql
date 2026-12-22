begin;

create table public.practice_test_assignments (
  test_id uuid not null references public.practice_tests(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key (test_id, student_id)
);
create index practice_test_assignments_student on public.practice_test_assignments (student_id, test_id);

alter table public.practice_test_assignments enable row level security;
revoke all on public.practice_test_assignments from public, anon, authenticated;
grant select on public.practice_test_assignments to authenticated;

create policy read_practice_test_assignments on public.practice_test_assignments
  for select to authenticated
  using (student_id = (select auth.uid()) or (select public.is_tutor()));

create function test_private.assign_paper(p_test uuid, p_student uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.is_tutor() is not true then raise exception 'Tutor access required'; end if;
  if not exists (
    select from public.practice_tests t
    join public.enrolments e on e.course_id = t.course_id
    join public.profiles p on p.id = e.student_id and p.role = 'student'
    where t.id = p_test and e.student_id = p_student
  ) then raise exception 'Choose an enrolled student'; end if;
  insert into public.practice_test_assignments(test_id, student_id)
    values (p_test, p_student) on conflict do nothing;
end $$;

create function public.assign_practice_test(p_test uuid, p_student uuid)
returns void language sql security invoker set search_path = '' as $$
  select test_private.assign_paper(p_test, p_student);
$$;

revoke all on function test_private.assign_paper(uuid,uuid), public.assign_practice_test(uuid,uuid)
  from public, anon, authenticated;
grant execute on function test_private.assign_paper(uuid,uuid), public.assign_practice_test(uuid,uuid)
  to authenticated;

alter policy read_enrolled_tests on public.practice_tests using (
  (select public.is_tutor())
  or (
    exists (select from public.enrolments e where e.course_id = practice_tests.course_id and e.student_id = (select auth.uid()))
    and exists (select from public.practice_test_assignments a where a.test_id = practice_tests.id and a.student_id = (select auth.uid()))
  )
  or exists (select from public.practice_test_attempts a where a.test_id = practice_tests.id and a.student_id = (select auth.uid()))
);

create or replace function test_private.submit_paper(p_id uuid, p_test uuid, p_answers text[])
returns public.practice_test_attempts language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  paper jsonb;
  keys text[];
  grading integer[] := '{}';
  response text;
  correct boolean;
  saved public.practice_test_attempts;
begin
  select t.questions,k.answers into paper,keys from public.practice_tests t
    join public.practice_test_keys k on k.test_id = t.id
    join public.enrolments e on e.course_id = t.course_id and e.student_id = actor
    join public.profiles p on p.id = actor and p.role = 'student'
    join public.practice_test_assignments a on a.test_id = t.id and a.student_id = actor
    where t.id = p_test;
  if not found then raise exception 'An assigned test is required'; end if;
  if cardinality(p_answers) is distinct from jsonb_array_length(paper)
    or array_ndims(p_answers) <> 1 or array_lower(p_answers,1) <> 1
    or exists (select 1 from unnest(p_answers) a where a is null or length(a) > 1000)
    or not exists (select 1 from unnest(p_answers) a where btrim(a) <> '')
    then raise exception 'Invalid answer sheet'; end if;
  for i in 1..cardinality(keys) loop
    if keys[i] = '' then
      grading := array_append(grading, null::integer);
    else
      response := replace(btrim(p_answers[i]), '−', '-');
      select exists (
        select 1 from unnest(string_to_array(keys[i], '|')) raw
        cross join lateral (select replace(btrim(raw), '−', '-') as expected) key
        where response = expected or case
          when response ~ '^[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)$'
           and expected ~ '^[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)$'
          then response::numeric = expected::numeric else false end
      ) into correct;
      grading := array_append(grading, case when correct then (paper->(i-1)->>'marks')::integer else 0 end);
    end if;
  end loop;
  insert into public.practice_test_attempts(id,test_id,student_id,answers,marks)
    values (p_id,p_test,actor,p_answers,grading) on conflict (id) do nothing returning * into saved;
  if not found then
    select * into strict saved from public.practice_test_attempts
      where id = p_id and student_id = actor and test_id = p_test and answers = p_answers;
  end if;
  return saved;
end $$;

notify pgrst, 'reload schema';
commit;
