-- Run with an administrative connection after the interactive publication migration.
-- Assertion fixtures roll back.
begin;

insert into auth.users(id,email) values
  ('316a0000-0000-4000-8000-000000000001','publication-tutor@example.test'),
  ('316a0000-0000-4000-8000-000000000002','publication-student@example.test');
update public.profiles set role = 'tutor' where id = '316a0000-0000-4000-8000-000000000001';
insert into public.courses(id,title) values ('316a0000-0000-4000-8000-000000000003','Publication fixture');
insert into public.enrolments(student_id,course_id)
values ('316a0000-0000-4000-8000-000000000002','316a0000-0000-4000-8000-000000000003');
insert into storage.objects(bucket_id,name)
values ('practice-tests','316a0000-0000-4000-8000-000000000001/316a0000-0000-4000-8000-000000000004.pdf');

set local role authenticated;
select set_config('request.jwt.claim.sub','316a0000-0000-4000-8000-000000000001',true);

do $$
declare
  course_id constant uuid := '316a0000-0000-4000-8000-000000000003';
  pdf_id constant uuid := '316a0000-0000-4000-8000-000000000004';
  drive_id constant uuid := '316a0000-0000-4000-8000-000000000005';
  interactive_id constant uuid := '316a0000-0000-4000-8000-000000000006';
  rejected_id constant uuid := '316a0000-0000-4000-8000-000000000007';
  student_pdf constant text := 'https://drive.google.com/file/d/studentfixture123/view';
  tutor_email constant text := 'publication-tutor@example.test';
  plain_questions constant jsonb := '[{"label":"1","topic":"Algebra","marks":1,"answer":""}]';
  interactive_questions constant jsonb := '[{"label":"1a","topic":"Algebra","marks":1,"answer":""},
    {"label":"1b","topic":"Algebra","marks":1,"answer":""},{"label":"2","topic":"Graphs","marks":2,"answer":""},
    {"label":"3","topic":"Tables","marks":2,"answer":""}]';
  display constant jsonb := '[
    {"subchapter":"3A","display":{"prompt":"Enter a value","stem":"Use the diagram","calculator":false,"instructions":["Answer every part."],"readingMinutes":5,"writingMinutes":10,
      "groupAssets":[{"src":"/practice-test-assets/fixture.png","alt":"A blank number line"}]}},
    {"display":{"prompt":"Choose the unit","response":"single","options":[{"id":"A","text":"Metre"},{"id":"B","text":"Second"}]}},
    {"display":{"prompt":"Draw the line","stem":"","response":"plot","plot":{"curve":"line","xRange":[-5,5],"yRange":[-5,5],"yStep":1,"points":["First point","Second point"]}}},
    {"display":{"prompt":"Fill the second column","stem":"","response":"table","entryTable":[["x","y"],["1",null],["2",null]]}}
  ]';
  bad_part jsonb;
  bad_display jsonb;
begin
  if public.publish_practice_test(pdf_id,course_id,'Legacy upload',tutor_email,plain_questions) is distinct from pdf_id
    or public.publish_practice_test(drive_id,course_id,'Legacy Drive link',tutor_email,plain_questions,student_pdf) is distinct from drive_id
    or public.publish_practice_test(interactive_id,course_id,'Interactive Drive paper',tutor_email,interactive_questions,student_pdf,display)
        is distinct from interactive_id then
    raise exception 'Publication mode mismatch';
  end if;
  if not exists (select 1 from public.practice_tests where id = pdf_id and pdf_path is not null and drive_url is null)
    or not exists (select 1 from public.practice_tests where id = drive_id and drive_url = student_pdf and not questions->0 ? 'display')
    or not exists (select 1 from public.practice_tests where id = interactive_id and questions->0->>'subchapter' = '3A'
      and questions->1->'display' = display->1->'display' and questions->2->'display' = display->2->'display'
      and questions->3->'display' = display->3->'display')
    or not exists(select 1 from public.practice_test_keys where test_id = interactive_id and answers = array['','','','']) then
    raise exception 'Published rows did not preserve metadata or manual marks';
  end if;
  for bad_part in select value from jsonb_array_elements('[
    {"display":{"prompt":"A choice","stem":"","response":"single","options":[{"id":"A","text":"One"},{"id":"A","text":"Two"}]}},
    {"display":{"prompt":"A graph","stem":"","response":"plot","plot":{"curve":"line","xRange":[2,1],"yRange":[-2,2],"yStep":1,"points":["A","B"]}}},
    {"display":{"prompt":"A table","stem":"","response":"table","entryTable":[["x"],["1"]]}},
    {"display":{"prompt":"Draw a diagram","stem":"","assets":[{"src":"/practice-test-assets/fixture.png","alt":""}]}},
    {"display":{"prompt":"Choose a number","stem":"","key":"fixture"}},
    {"subchapter":15,"display":{"prompt":"A prompt","stem":""}}
  ]'::jsonb) loop
    begin
      perform public.publish_practice_test(rejected_id,course_id,'Invalid test',tutor_email,plain_questions,student_pdf,jsonb_build_array(bad_part));
      raise exception 'Unsupported metadata was accepted';
    exception when raise_exception then
      if sqlerrm <> 'Invalid question display' then raise; end if;
    end;
  end loop;
  bad_display := jsonb_set(display,'{1,display,writingMinutes}','10'::jsonb);
  begin
    perform public.publish_practice_test(rejected_id,course_id,'Invalid test',tutor_email,interactive_questions,student_pdf,bad_display);
    raise exception 'Later part stored assessment-wide timings';
  exception when raise_exception then
    if sqlerrm <> 'Invalid question display' then raise; end if;
  end;
  begin
    perform public.publish_practice_test(rejected_id,course_id,'Invalid test',tutor_email,
      jsonb_set(plain_questions,'{0,answer}','"fixture"'::jsonb),student_pdf,jsonb_build_array(display->0));
    raise exception 'Interactive paper was queued for automatic marking';
  exception when raise_exception then
    if sqlerrm <> 'Interactive assessments require tutor marking' then raise; end if;
  end;
  if exists(select 1 from public.practice_tests where id = rejected_id) then raise exception 'Failed publication left a paper'; end if;
end $$;

select set_config('request.jwt.claim.sub','316a0000-0000-4000-8000-000000000002',true);
do $$
declare
  interactive_id uuid := '316a0000-0000-4000-8000-000000000006';
  result public.practice_test_attempts;
begin
  if not exists(select 1 from public.practice_test_catalogue where id=interactive_id and total_marks=6 and part_count=4)
    or not exists(select 1 from public.practice_tests where id=interactive_id and questions->0->'display'->>'prompt'='Enter a value')
    or exists(select 1 from public.practice_test_keys where test_id=interactive_id) then
    raise exception 'Student-visible data did not match the published interactive paper';
  end if;
  result := public.submit_practice_test('316a0000-0000-4000-8000-000000000008',interactive_id,array['2','B','','']);
  if result.score is not null or result.marks is distinct from array[null::integer,null,null,null] then
    raise exception 'Interactive submission should await marking';
  end if;
end $$;

rollback;
