begin;

-- Each paper has one source. Existing uploaded papers keep their storage path.
alter table public.practice_tests
  alter column pdf_path drop not null,
  add column drive_url text,
  add constraint practice_test_source check (num_nonnulls(pdf_path, drive_url) = 1),
  add constraint student_drive_link check (
    drive_url ~ '^https://drive[.]google[.]com/(file/d/[A-Za-z0-9_-]{10,200}/view|drive/folders/[A-Za-z0-9_-]{10,200})([?]resourcekey=[A-Za-z0-9_-]{1,200})?$'
  );

-- The shared folder is never joined to the student catalogue.
create table public.practice_test_tutor_folder (
  singleton boolean primary key default true check (singleton),
  folder_url text check (
    folder_url ~ '^https://drive[.]google[.]com/drive/folders/[A-Za-z0-9_-]{10,200}([?]resourcekey=[A-Za-z0-9_-]{1,200})?$'
  )
);
insert into public.practice_test_tutor_folder default values;
alter table public.practice_test_tutor_folder enable row level security;
revoke all on public.practice_test_tutor_folder from public, anon, authenticated;
grant select, update(folder_url) on public.practice_test_tutor_folder to authenticated;
create policy tutors_read_test_folder on public.practice_test_tutor_folder
  for select to authenticated using ((select public.is_tutor()));
create policy tutors_set_test_folder on public.practice_test_tutor_folder
  for update to authenticated using ((select public.is_tutor())) with check ((select public.is_tutor()));

-- Compare the resource itself, even if links differ by sharing parameters.
create function test_private.check_tutor_folder() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.folder_url is not null and exists (
    select 1 from public.practice_tests
    where split_part(split_part(drive_url, '?', 1), '/', 6) =
          split_part(split_part(new.folder_url, '?', 1), '/', 6)
  ) then raise exception 'This folder is already shared with students'; end if;
  return new;
end $$;
revoke all on function test_private.check_tutor_folder() from public, anon, authenticated;
create trigger check_tutor_folder before update on public.practice_test_tutor_folder
for each row execute function test_private.check_tutor_folder();

create function test_private.publish_paper(
  p_id uuid, p_course uuid, p_title text, p_email text, p_questions jsonb, p_drive_url text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  file_path text;
  tutor_url text;
  questions jsonb := '[]';
  keys text[] := '{}';
  item jsonb;
  label text;
  topic text;
  answer text;
  points integer;
begin
  if public.is_tutor() is not true then raise exception 'Tutor access required'; end if;
  if p_drive_url is null then
    file_path := auth.uid()::text || '/' || p_id::text || '.pdf';
    if not exists (select 1 from storage.objects where bucket_id = 'practice-tests' and name = file_path)
      then raise exception 'Upload the paper first'; end if;
  else
    -- Serialise publication against changes to the shared folder.
    select folder_url into strict tutor_url from public.practice_test_tutor_folder for update;
    if split_part(split_part(tutor_url, '?', 1), '/', 6) =
       split_part(split_part(p_drive_url, '?', 1), '/', 6)
      then raise exception 'The tutor folder cannot be used as a student paper'; end if;
  end if;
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
  insert into public.practice_tests(id, course_id, title, pdf_path, drive_url, working_email, questions)
  values (p_id, p_course, btrim(p_title), file_path, p_drive_url, btrim(p_email), questions);
  insert into public.practice_test_keys values (p_id, keys);
  return p_id;
end $$;

-- Keep the existing five-argument call for uploaded PDFs.
create or replace function test_private.publish_paper(
  p_id uuid, p_course uuid, p_title text, p_email text, p_questions jsonb
) returns uuid language sql security invoker set search_path = '' as $$
  select test_private.publish_paper(p_id,p_course,p_title,p_email,p_questions,null);
$$;
create function public.publish_practice_test(
  p_id uuid, p_course uuid, p_title text, p_email text, p_questions jsonb, p_drive_url text
) returns uuid language sql security invoker set search_path = '' as $$
  select test_private.publish_paper(p_id,p_course,p_title,p_email,p_questions,p_drive_url);
$$;
revoke all on function test_private.publish_paper(uuid,uuid,text,text,jsonb,text),
  public.publish_practice_test(uuid,uuid,text,text,jsonb,text) from public, anon, authenticated;
grant execute on function test_private.publish_paper(uuid,uuid,text,text,jsonb,text),
  public.publish_practice_test(uuid,uuid,text,text,jsonb,text) to authenticated;

notify pgrst, 'reload schema';
commit;
