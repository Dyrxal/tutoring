-- Verify new student results while retaining existing attempts and completion timestamps.
BEGIN;

DO $guard$
BEGIN
 IF (SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc
     WHERE oid=to_regprocedure('public.mistake_review_guard_attempt()')) IS DISTINCT FROM '326ce9cf44d74eed617a4264b9ccf722'
    OR to_regprocedure('public._mistake_review_choices(jsonb)') IS NULL THEN
  RAISE EXCEPTION 'Expected graph-choice grading before expanding practice verification.';
 END IF;
END
$guard$;

CREATE OR REPLACE FUNCTION public.mistake_review_guard_attempt()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 question public.questions%rowtype;
 actor uuid:=auth.uid();
 registered boolean;
 graded boolean;
begin
 select q.* into question from public.questions q where q.id=new.question_id for share of q;
 if not found then raise exception 'This question is unavailable.' using errcode='22023'; end if;
 select exists(select 1 from public.mistake_review_settings where lesson_id=question.lesson_id) into registered;
 -- Preserve trusted imports for lessons outside the review catalogue.
 if actor is null and not registered then return new; end if;
 if actor is not null and (actor is distinct from new.student_id or not public.can_read_lesson(question.lesson_id)
    or (registered and not public._mistake_review_has_access(new.student_id,new.question_id))) then
  raise exception 'This question is not available to this student.' using errcode='42501';
 end if;
 if registered then perform public._mistake_review_timezone(new.student_id); end if;
 graded:=public._mistake_review_grade(question.options,question.correct_index,new.selected_index,new.response_text);
 -- Older browser builds send an expected result so they can detect a stale answer key.
 if new.attempt_context='lesson' and new.is_correct is distinct from graded then
  raise exception 'The answer key has changed. Reload the lesson before answering.' using errcode='40001';
 end if;
 new.is_correct:=graded;
 if public._mistake_review_choices(question.options) is null then
  new.selected_index:=case when graded then 0 else 1 end;
 end if;
 new.attempted_at:=now();
 return new;
end
$function$;

CREATE FUNCTION public.verify_lesson_completion()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 actor uuid:=auth.uid();
 core_count integer;
 answered_count integer;
begin
 -- Trusted maintenance/restore and existing app RLS remain in place.
 if actor is null then return new; end if;
 if new.student_id is distinct from actor or not public.can_read_lesson(new.lesson_id) then
  raise exception 'This lesson is not available to this student.' using errcode='42501';
 end if;
 if tg_op='UPDATE' then
  if new.student_id is distinct from old.student_id or new.lesson_id is distinct from old.lesson_id then
   raise exception 'Progress belongs to the original lesson and student.' using errcode='22023';
  end if;
  if old.completed_at is not null then
   new.completed_at:=old.completed_at;
   return new;
  end if;
 end if;
 if new.completed_at is null then return new; end if;

 select count(*),count(*) filter (where exists(
  select 1 from public.practice_attempts a
  where a.student_id=actor and a.question_id=core.id and a.attempt_context='lesson'
 )) into core_count,answered_count
 from (select q.id from public.questions q where q.lesson_id=new.lesson_id order by q.position,q.id limit 8) core;

 if core_count=0 or answered_count<>core_count or (core_count<8 and exists(
  select 1 from public.lessons l where l.id=new.lesson_id and (
   (l.lesson_flow->'template'->'version'='1'::jsonb and l.lesson_flow->'template'->'enabled' is distinct from 'false'::jsonb)
   -- The original 1A pilot uses the structured layout when no version-one template is stored.
   or (l.id='1313fc50-2b9a-405d-a64a-7f385a1db1b8'::uuid
       and l.lesson_flow->'template'->'version' is distinct from '1'::jsonb)
  )
 )) then
  raise exception 'Answer all core practice questions before marking this lesson complete.' using errcode='22023';
 end if;
 new.completed_at:=now();
 return new;
end
$function$;
REVOKE ALL ON FUNCTION public.verify_lesson_completion() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER verify_lesson_completion
 BEFORE INSERT OR UPDATE ON public.lesson_progress
 FOR EACH ROW EXECUTE FUNCTION public.verify_lesson_completion();

NOTIFY pgrst, 'reload schema';
COMMIT;
