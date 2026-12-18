-- Run after the practice-test migrations with an administrative connection.
-- All fixtures and attempts are rolled back.
begin;
insert into auth.users(id,email) values
  ('10570000-0000-4000-8000-000000000001','handwritten-tutor@example.test'),
  ('10570000-0000-4000-8000-000000000002','handwritten-student@example.test'),
  ('10570000-0000-4000-8000-000000000003','handwritten-unenrolled@example.test');
update public.profiles set role = 'tutor' where id = '10570000-0000-4000-8000-000000000001';
insert into public.courses(id,title) values ('10570000-0000-4000-8000-000000000004','Handwritten test fixture');
insert into public.enrolments(student_id,course_id) values
  ('10570000-0000-4000-8000-000000000002','10570000-0000-4000-8000-000000000004');
insert into public.practice_tests(id,course_id,title,working_email,drive_url,questions) values (
  '10570000-0000-4000-8000-000000000005','10570000-0000-4000-8000-000000000004',
  'Handwritten assessment','tutor@example.test','https://drive.google.com/file/d/studenttestexample/view',
  '[{"label":"1a","marks":2,"topic":"Topic A"},{"label":"1b","marks":1,"topic":"Topic B"}]'
);
insert into public.practice_test_keys(test_id, answers)
values ('10570000-0000-4000-8000-000000000005',array['','']);
insert into public.practice_test_solutions(test_id, drive_url)
values ('10570000-0000-4000-8000-000000000005','https://drive.google.com/file/d/privatesolutionexample/view');

set local role authenticated;
select set_config('request.jwt.claim.sub','10570000-0000-4000-8000-000000000002',true);
do $$
declare
  paper_id uuid := '10570000-0000-4000-8000-000000000005';
  attempt_id uuid := '10570000-0000-4000-8000-000000000006';
  student_id uuid := '10570000-0000-4000-8000-000000000002';
begin
  if exists (select 1 from public.practice_test_students(paper_id)) then
    raise exception 'Student could list the class';
  end if;
  if exists (select 1 from public.practice_test_solutions where test_id = paper_id) then
    raise exception 'Student could read a worked solution link';
  end if;
  begin
    perform public.record_handwritten_practice_test(attempt_id, paper_id, student_id, array[1,1]);
    raise exception 'Student could save their marks';
  exception when raise_exception then
    if sqlerrm <> 'Tutor access required' then raise; end if;
  end;
  if (public.submit_practice_test(attempt_id, paper_id, array['sample response',''])).source <> 'online' then
    raise exception 'Online results lost their default source';
  end if;
end
$$;

select set_config('request.jwt.claim.sub','10570000-0000-4000-8000-000000000001',true);
do $$
declare
  paper_id uuid := '10570000-0000-4000-8000-000000000005';
  attempt_id uuid := '10570000-0000-4000-8000-000000000007';
  student_id uuid := '10570000-0000-4000-8000-000000000002';
  saved public.practice_test_attempts;
  retried public.practice_test_attempts;
begin
  if (select count(*) from public.practice_test_students(paper_id)) <> 1 then
    raise exception 'Tutor picker did not list exactly one enrolled student';
  end if;
  if (select drive_url from public.practice_test_solutions where test_id = paper_id)
      is distinct from 'https://drive.google.com/file/d/privatesolutionexample/view' then
    raise exception 'Tutor could not read the linked solution';
  end if;
  begin
    perform public.record_handwritten_practice_test(
      attempt_id, paper_id, '10570000-0000-4000-8000-000000000003', array[1,1]);
    raise exception 'Tutor could mark an unenrolled student';
  exception when raise_exception then
    if sqlerrm <> 'Choose an enrolled student' then raise; end if;
  end;
  begin
    perform public.record_handwritten_practice_test(attempt_id, paper_id, student_id, array[3,1]);
    raise exception 'Out-of-range marks were accepted';
  exception when raise_exception then
    if sqlerrm <> 'Invalid marks' then raise; end if;
  end;
  saved := public.record_handwritten_practice_test(attempt_id, paper_id, student_id, array[1,1]);
  retried := public.record_handwritten_practice_test(attempt_id, paper_id, student_id, array[1,1]);
  if saved.source is distinct from 'handwritten' or saved.score is distinct from 2
    or saved.answers is distinct from array['','']
    or saved.topics is distinct from '[{"topic":"Topic A","score":1,"total":2,"pending":0},{"topic":"Topic B","score":1,"total":1,"pending":0}]'::jsonb
    or retried is distinct from saved then
    raise exception 'Handwritten result or retry was incorrect';
  end if;
  if (public.mark_practice_test(attempt_id, array[2,1], saved.reviewed_at)).score is distinct from 3 then
    raise exception 'Reviewer could not correct handwritten marks';
  end if;
end
$$;

select set_config('request.jwt.claim.sub','10570000-0000-4000-8000-000000000002',true);
do $$ begin
  if not exists (
    select 1 from public.practice_test_attempts
    where id = '10570000-0000-4000-8000-000000000007' and source = 'handwritten' and score = 3
  ) then raise exception 'Student could not view their reviewed result'; end if;
end $$;

select set_config('request.jwt.claim.sub','10570000-0000-4000-8000-000000000003',true);
do $$ begin
  if exists (select 1 from public.practice_test_attempts where id in (
    '10570000-0000-4000-8000-000000000006', '10570000-0000-4000-8000-000000000007'
  )) then raise exception 'Other student could view a result'; end if;
end $$;

rollback;
