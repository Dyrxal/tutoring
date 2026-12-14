begin;

create schema test_private;
revoke all on schema test_private from public, anon, authenticated;
grant usage on schema test_private to authenticated;

-- Published papers and the question order are immutable. Only the publisher's
-- designated address for working is shared with enrolled students.
create table public.practice_tests (
  id uuid primary key,
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 140),
  pdf_path text not null unique,
  working_email text not null check (length(working_email) <= 254 and working_email ~ '^[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+[.][a-zA-Z]{2,}$'),
  questions jsonb not null check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 1 and 150),
  published_at timestamptz not null default now()
);
create index practice_tests_course on public.practice_tests(course_id);

create table public.practice_test_keys (
  test_id uuid primary key references public.practice_tests(id) on delete cascade,
  answers text[] not null
);

create table public.practice_test_attempts (
  id uuid primary key,
  test_id uuid not null references public.practice_tests(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  submitted_at timestamptz not null default now(),
  answers text[] not null,
  marks integer[] not null,
  score integer,
  topics jsonb not null,
  reviewed_at timestamptz
);
create index practice_test_attempts_paper on public.practice_test_attempts(test_id, submitted_at desc);
create index practice_test_attempts_student on public.practice_test_attempts(student_id, submitted_at desc);

alter table public.practice_tests enable row level security;
alter table public.practice_test_keys enable row level security;
alter table public.practice_test_attempts enable row level security;
revoke all on public.practice_tests, public.practice_test_keys, public.practice_test_attempts from public, anon, authenticated;
grant select on public.practice_tests, public.practice_test_keys, public.practice_test_attempts to authenticated;

create policy read_enrolled_tests on public.practice_tests for select to authenticated
using ((select public.is_tutor()) or course_id in
  (select e.course_id from public.enrolments e where e.student_id = (select auth.uid())));
create policy tutors_read_keys on public.practice_test_keys for select to authenticated
using ((select public.is_tutor()));
create policy read_test_attempts on public.practice_test_attempts for select to authenticated
using ((select public.is_tutor()) or student_id = (select auth.uid()));

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('practice-tests', 'practice-tests', false, 10485760, array['application/pdf']);

create policy upload_test_pdf on storage.objects for insert to authenticated
with check (bucket_id = 'practice-tests' and (select public.is_tutor())
  and name like (select auth.uid())::text || '/%.pdf');
create policy read_test_pdf on storage.objects for select to authenticated
using (bucket_id = 'practice-tests' and ((select public.is_tutor()) or
  exists (select 1 from public.practice_tests t where t.pdf_path = name)));

create function test_private.publish_paper(
  p_id uuid, p_course uuid, p_title text, p_email text, p_questions jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  file_path text := auth.uid()::text || '/' || p_id::text || '.pdf';
  questions jsonb := '[]';
  keys text[] := '{}';
  item jsonb;
  label text;
  topic text;
  answer text;
  points integer;
begin
  if not public.is_tutor() or not exists (
    select 1 from storage.objects where bucket_id = 'practice-tests' and name = file_path
  ) then raise exception 'A tutor and uploaded test paper are required'; end if;
  if jsonb_typeof(p_questions) is distinct from 'array' or jsonb_array_length(p_questions) not between 1 and 150
    then raise exception 'Invalid test length'; end if;

  for item in select value from jsonb_array_elements(p_questions) loop
    label := btrim(item->>'label');
    topic := btrim(item->>'topic');
    answer := btrim(item->>'answer');
    points := (item->>'marks')::integer;
    if coalesce(length(label),0) not between 1 and 16 or coalesce(length(topic),0) not between 1 and 80
      or coalesce(points,0) not between 1 and 100 or answer is null or length(answer) > 500
      or (answer <> '' and exists (select 1 from unnest(string_to_array(answer, '|')) a where btrim(a) = ''))
      or exists (select 1 from jsonb_array_elements(questions) q where lower(q->>'label') = lower(label))
      then raise exception 'Invalid question or repeated question label'; end if;
    questions := questions || jsonb_build_object('label',label,'topic',topic,'marks',points,'manual',answer = '');
    keys := array_append(keys,answer);
  end loop;
  insert into public.practice_tests(id, course_id, title, pdf_path, working_email, questions)
  values (p_id, p_course, btrim(p_title), file_path, btrim(p_email), questions);
  insert into public.practice_test_keys values (p_id, keys);
  return p_id;
end $$;

-- Recompute both summaries together, including after a tutor awards partial credit.
-- An unmarked question leaves the final score pending.
create function test_private.summarise() returns trigger
language plpgsql set search_path = '' as $$
declare
  paper jsonb;
begin
  select questions into strict paper from public.practice_tests where id = new.test_id;
  if cardinality(new.marks) <> jsonb_array_length(paper)
    or array_ndims(new.marks) <> 1 or array_lower(new.marks,1) <> 1
    or exists (select 1 from jsonb_array_elements(paper) with ordinality q(item,i)
      where new.marks[i] < 0 or new.marks[i] > (item->>'marks')::integer)
    then raise exception 'Invalid marks'; end if;
  select case when count(*) = count(new.marks[i]) then sum(new.marks[i]) end
    into new.score from generate_subscripts(new.marks,1) i;
  select jsonb_agg(jsonb_build_object('topic',topic,'score',score,'total',total,'pending',pending) order by first_index)
    into new.topics from (
      select item->>'topic' as topic, min(i) as first_index, sum((item->>'marks')::integer) as total,
        coalesce(sum(new.marks[i]),0) as score, count(*) - count(new.marks[i]) as pending
      from jsonb_array_elements(paper) with ordinality q(item,i) group by item->>'topic'
    ) breakdown;
  return new;
end $$;
create trigger summarise_test_attempt before insert or update of marks on public.practice_test_attempts
for each row execute function test_private.summarise();

create function test_private.submit_paper(p_id uuid, p_test uuid, p_answers text[])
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
    where t.id = p_test;
  if not found then raise exception 'Enrolment required'; end if;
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

create function test_private.mark_paper(p_id uuid, p_marks integer[], p_version timestamptz)
returns public.practice_test_attempts language plpgsql security definer set search_path = '' as $$
declare
  saved public.practice_test_attempts;
begin
  if not public.is_tutor() or p_marks is null or array_position(p_marks,null) is not null
    then raise exception 'Tutor and complete marks required'; end if;
  update public.practice_test_attempts set marks = p_marks, reviewed_at = clock_timestamp()
    where id = p_id and reviewed_at is not distinct from p_version returning * into saved;
  if not found then raise exception 'Refresh this submission before marking'; end if;
  return saved;
end $$;

create function public.publish_practice_test(p_id uuid, p_course uuid, p_title text, p_email text, p_questions jsonb)
returns uuid language sql security invoker set search_path = '' as $$
  select test_private.publish_paper(p_id,p_course,p_title,p_email,p_questions);
$$;
create function public.submit_practice_test(p_id uuid, p_test uuid, p_answers text[])
returns public.practice_test_attempts language sql security invoker set search_path = '' as $$
  select test_private.submit_paper(p_id,p_test,p_answers);
$$;
create function public.mark_practice_test(p_id uuid, p_marks integer[], p_version timestamptz)
returns public.practice_test_attempts language sql security invoker set search_path = '' as $$
  select test_private.mark_paper(p_id,p_marks,p_version);
$$;

revoke all on all functions in schema test_private from public, anon, authenticated;
grant execute on function test_private.publish_paper(uuid,uuid,text,text,jsonb),
  test_private.submit_paper(uuid,uuid,text[]), test_private.mark_paper(uuid,integer[],timestamptz) to authenticated;
revoke all on function public.publish_practice_test(uuid,uuid,text,text,jsonb),
  public.submit_practice_test(uuid,uuid,text[]), public.mark_practice_test(uuid,integer[],timestamptz) from public, anon;
grant execute on function public.publish_practice_test(uuid,uuid,text,text,jsonb),
  public.submit_practice_test(uuid,uuid,text[]), public.mark_practice_test(uuid,integer[],timestamptz) to authenticated;

notify pgrst, 'reload schema';
commit;
