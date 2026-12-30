-- Extend the existing report inbox and preserve its permissions and retry behavior.
begin;

alter table public.problem_reports drop constraint if exists problem_reports_category_check;
alter table public.problem_reports add constraint problem_reports_category_check
 check(category in ('incorrect_answer','unclear_wording','formatting','other','video_start','video_relevance','video_too_complex','video_too_easy','video_unclear','video_loading'));
alter table public.problem_reports drop constraint if exists problem_reports_description_check;
alter table public.problem_reports add constraint problem_reports_description_check
 check(char_length(btrim(description)) <= 4000 and
  (category in ('video_start','video_relevance','video_too_complex','video_too_easy','video_unclear','video_loading') or char_length(btrim(description)) >= 1));

create or replace function public.submit_problem_report(
 p_id uuid,p_lesson_id uuid,p_question_id uuid,p_category text,p_description text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); existing public.problem_reports%rowtype;
 saved public.problem_reports%rowtype; ctx record; actor_label text;
 is_video boolean:=coalesce(p_category in ('video_start','video_relevance','video_too_complex','video_too_easy','video_unclear','video_loading'),false);
begin
 if actor is null or not exists(select 1 from public.profiles where id=actor and role='student') then
  raise exception 'Only signed-in students can submit reports.' using errcode='42501';
 end if;
 if p_id is null or p_category is null or p_category not in ('incorrect_answer','unclear_wording','formatting','other','video_start','video_relevance','video_too_complex','video_too_easy','video_unclear','video_loading')
  or p_description is null or char_length(btrim(p_description)) > 4000
  or (not is_video and btrim(p_description)='') or (is_video and p_question_id is not null) then
  raise exception 'Choose a category and enter a description of up to 4000 characters.' using errcode='22023';
 end if;
 select c.id as course_id,c.title as course_title,l.title as lesson_title,q.prompt as question_prompt,l.video_url
 into ctx from public.lessons l join public.modules m on m.id=l.module_id
 join public.courses c on c.id=m.course_id
 left join public.questions q on q.id=p_question_id and q.lesson_id=l.id
 where (not is_video or nullif(btrim(l.video_url),'') is not null)
 and l.id=p_lesson_id and (p_question_id is null or q.id is not null)
 and exists(select 1 from public.enrolments e where e.student_id=actor and e.course_id=c.id);
 if not found then raise exception 'This content is not available to your account.' using errcode='42501'; end if;
 select coalesce(nullif(full_name,''),email) into actor_label from public.profiles where id=actor;
 insert into public.problem_reports(id,student_id,course_id,lesson_id,question_id,category,description,context)
 values(p_id,actor,ctx.course_id,p_lesson_id,p_question_id,p_category,btrim(p_description),
  jsonb_build_object('student_name',actor_label,'course_title',ctx.course_title,'lesson_title',ctx.lesson_title,'question_prompt',ctx.question_prompt)
   || case when is_video then jsonb_build_object('video_url',ctx.video_url) else '{}'::jsonb end)
 on conflict(id) do nothing returning * into saved;
 if found then
  insert into public.problem_report_history(id,report_id,actor_id,actor_name,from_status,to_status)
   values(p_id,p_id,actor,actor_label,null,'new');
  return to_jsonb(saved);
 end if;
 select * into existing from public.problem_reports where id=p_id;
 if existing.student_id is distinct from actor or existing.lesson_id is distinct from p_lesson_id
  or existing.question_id is distinct from p_question_id or existing.category is distinct from p_category
  or existing.description is distinct from btrim(p_description) then
  raise exception 'This submission ID was already used. Retry the original report.' using errcode='22023';
 end if;
 return to_jsonb(existing);
end $$;

notify pgrst, 'reload schema';
commit;
