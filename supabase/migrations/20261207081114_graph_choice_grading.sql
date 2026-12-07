-- Preserve ordinary multiple choice and short-answer grading while accepting graph choices.
BEGIN;

DO $guard$
BEGIN
 IF (SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc
     WHERE oid=to_regprocedure('public._mistake_review_grade(jsonb,integer,integer,text)')) IS DISTINCT FROM '56459ff5374591c7857d36f13011849e' THEN
  RAISE EXCEPTION 'Unexpected grading definition: _mistake_review_grade(jsonb,integer,integer,text)';
 END IF;
 IF (SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc
     WHERE oid=to_regprocedure('public.mistake_review_guard_attempt()')) IS DISTINCT FROM '8365ba1ff5dadb0ac41631ea3b14f1c1' THEN
  RAISE EXCEPTION 'Unexpected grading definition: mistake_review_guard_attempt()';
 END IF;
 IF (SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc
     WHERE oid=to_regprocedure('public.submit_mistake_review(uuid,uuid,uuid,integer,text,boolean,bigint,jsonb)')) IS DISTINCT FROM '276085ca94350daceb41dfa9558a2dbb' THEN
  RAISE EXCEPTION 'Unexpected grading definition: submit_mistake_review(uuid,uuid,uuid,integer,text,boolean,bigint,jsonb)';
 END IF;
END
$guard$;

CREATE FUNCTION public._mistake_review_choices(p_options jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select case
  when jsonb_typeof(p_options)='array' then p_options
  when p_options->>'kind'='graph_choice' and jsonb_typeof(p_options->'choices')='array'
   and jsonb_typeof(p_options->'graph'->'series')='array'
   then case when jsonb_array_length(p_options->'choices')=4 then p_options->'choices' end
 end
$function$;
REVOKE ALL ON FUNCTION public._mistake_review_choices(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._mistake_review_grade(p_options jsonb, p_correct_index integer, p_selected integer, p_response text)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare candidate text; actual numeric; expected numeric; choices jsonb:=public._mistake_review_choices(p_options);
begin
 if choices is not null then
  if p_selected is null or p_selected<0 or p_selected>=jsonb_array_length(choices) then
   raise exception 'Choose a valid answer.' using errcode='22023';
  end if;
  return p_selected=p_correct_index;
 end if;
 if p_options->>'kind' is distinct from 'short_answer' or jsonb_typeof(p_options->'accepted') is distinct from 'array' then
  raise exception 'This question needs a valid answer key.' using errcode='22023';
 end if;
 if public._mistake_review_normalise(p_response)='' then raise exception 'Enter an answer.' using errcode='22023'; end if;
 if length(p_response)>2000 then raise exception 'The answer is too long.' using errcode='22023'; end if;
 for candidate in select jsonb_array_elements_text(p_options->'accepted') loop
  if public._mistake_review_normalise(p_response)=public._mistake_review_normalise(candidate) then return true; end if;
  if coalesce((p_options->>'exact')::boolean,false) then continue; end if;
  actual:=public._mistake_review_numeric(p_response);expected:=public._mistake_review_numeric(candidate);
  if actual is not null and expected is not null and abs(actual-expected)<=0.000000001*greatest(1,abs(expected)) then return true; end if;
 end loop;
 return false;
end $function$;

CREATE OR REPLACE FUNCTION public.mistake_review_guard_attempt()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare question public.questions%rowtype; graded boolean;
begin
 select q.* into question from public.questions q join public.mistake_review_settings cfg on cfg.lesson_id=q.lesson_id where q.id=new.question_id for share of q;
 if not found then return new; end if;
 if auth.uid() is not null and (auth.uid() is distinct from new.student_id or not public._mistake_review_has_access(new.student_id,new.question_id)) then
  raise exception 'This question is not available to this student.' using errcode='42501';
 end if;
 perform public._mistake_review_timezone(new.student_id);
 graded:=public._mistake_review_grade(question.options,question.correct_index,new.selected_index,new.response_text);
 if new.attempt_context='lesson' and new.is_correct is distinct from graded then
  raise exception 'The answer key has changed. Reload the lesson before answering.' using errcode='40001';
 end if;
 new.is_correct:=graded;
 if public._mistake_review_choices(question.options) is null then new.selected_index:=case when new.is_correct then 0 else 1 end; end if;
 new.attempted_at:=now();
 return new;
end $function$;

CREATE OR REPLACE FUNCTION public.submit_mistake_review(p_id uuid, p_student_id uuid, p_question_id uuid, p_selected_index integer, p_response_text text, p_help_used boolean, p_revision bigint, p_question_state jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare question public.questions%rowtype; schedule public.mistake_review_schedules%rowtype; attempt public.practice_attempts%rowtype;
 today date; zone text; gaps integer[]; correct boolean; used_help boolean; kind text; chosen integer; outcome jsonb; transition jsonb;
begin
 if auth.uid() is null or auth.uid() is distinct from p_student_id or not exists(select 1 from public.profiles where id=p_student_id and role='student') then
  raise exception 'Student permission is required.' using errcode='42501';
 end if;
 if p_id is null or p_help_used is null then raise exception 'Submission details are required.' using errcode='22023'; end if;
 select q.* into question from public.questions q join public.lessons l on l.id=q.lesson_id
 join public.modules m on m.id=l.module_id join public.enrolments e on e.course_id=m.course_id
 where q.id=p_question_id and exists(select 1 from public.mistake_review_settings cfg where cfg.lesson_id=l.id) and e.student_id=p_student_id for share of q;
 if not found then raise exception 'This question is not available in your enrolled review lessons.' using errcode='42501'; end if;
 -- All attempt/enrolment/schedule writers take the same student lock first.
 zone:=public._mistake_review_timezone(p_student_id);today:=(now() at time zone zone)::date;
 select * into schedule from public.mistake_review_schedules where student_id=p_student_id and question_id=p_question_id for update;
 if not found then raise exception 'This question has no review schedule. Refresh your review list.' using errcode='PT409'; end if;
 select * into attempt from public.practice_attempts where id=p_id;
 if found then
  if attempt.student_id is distinct from p_student_id or attempt.question_id is distinct from p_question_id or attempt.attempt_context='lesson'
   or attempt.response_text is distinct from p_response_text or coalesce((attempt.review_outcome->>'reported_help_used')::boolean,attempt.review_help_used) is distinct from p_help_used
   or (public._mistake_review_choices(question.options) is not null and attempt.selected_index is distinct from p_selected_index) then
   raise exception 'This submission ID was already used.' using errcode='22023';
  end if;
  return jsonb_build_object('attempt',to_jsonb(attempt),'schedule',to_jsonb(schedule));
 end if;
 if p_revision is null or p_revision<>schedule.revision then raise exception 'This review changed in another tab. Refresh its schedule before trying again.' using errcode='PT409'; end if;
 if p_question_state is distinct from jsonb_build_object('prompt',question.prompt,'options',question.options,'correct_index',question.correct_index,'explanation',question.explanation) then
  raise exception 'This question was edited. Refresh the question and schedule before answering.' using errcode='PT409';
 end if;
 select intervals into gaps from public.mistake_review_settings where lesson_id=question.lesson_id;
 if gaps is null then raise exception 'Review settings are missing.' using errcode='22023'; end if;
 correct:=public._mistake_review_grade(question.options,question.correct_index,p_selected_index,p_response_text);
 chosen:=case when public._mistake_review_choices(question.options) is not null then p_selected_index when correct then 0 else 1 end;
 transition:=public._mistake_review_transition(schedule.stage,schedule.next_due,schedule.last_scheduled_date,schedule.help_used_on,today,correct,p_help_used,gaps);
 kind:=transition->>'context';used_help:=(transition->>'help_used')::boolean;
 schedule.stage:=(transition->>'stage')::integer;schedule.next_due:=(transition->>'next_due')::date;
 schedule.last_scheduled_date:=(transition->>'last_scheduled_date')::date;
 update public.mistake_review_schedules set stage=schedule.stage,next_due=schedule.next_due,last_scheduled_date=schedule.last_scheduled_date,
  help_used_on=case when used_help then today else help_used_on end,
  revision=revision+1,updated_at=now() where student_id=p_student_id and question_id=p_question_id returning * into schedule;
 outcome:=jsonb_build_object('stage',schedule.stage,'next_due',schedule.next_due,'revision',schedule.revision,'timezone',schedule.timezone,'reported_help_used',p_help_used);
 insert into public.practice_attempts(id,student_id,question_id,selected_index,is_correct,response_text,attempt_context,review_help_used,review_local_date,review_outcome)
 values(p_id,p_student_id,p_question_id,chosen,correct,p_response_text,kind,used_help,today,outcome) returning * into attempt;
 return jsonb_build_object('attempt',to_jsonb(attempt),'schedule',to_jsonb(schedule));
end $function$;

NOTIFY pgrst, 'reload schema';
COMMIT;
