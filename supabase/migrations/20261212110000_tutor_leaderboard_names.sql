begin;

-- One scoring query feeds both the anonymous student rankings and the tutor view.
create function notation_leaderboard_private.weekly_standings(p_student_id uuid)
returns table(rank bigint,score bigint,is_self boolean,alias text,ranked_student_id uuid)
language plpgsql stable security invoker set search_path=''
as $$
declare
 actor uuid := auth.uid();
 student uuid := coalesce(p_student_id, actor);
 week_start timestamp := date_trunc('week', now() at time zone 'Australia/Sydney');
begin
 if actor is null or (student is distinct from actor and not public.is_tutor()) then
  raise exception 'This leaderboard is unavailable.' using errcode='42501';
 end if;
 if not exists (select 1 from public.profiles p where p.id=student and p.role='student') then return; end if;
 if not exists (select 1 from public.enrolments e where e.student_id=student) then return; end if;

 return query
 with time_window as (
  select greatest(week_start at time zone 'Australia/Sydney',
   (select max(e.created_at) from notation_leaderboard_private.scoring_events e where e.kind='reset' and e.created_at<=now())) as starts_at
 ), cohort as (
  select student as student_id
  union
  select peer.student_id from public.enrolments own
  join public.enrolments peer using (course_id)
  join public.profiles p on p.id=peer.student_id and p.role='student'
  where own.student_id=student
 ), enrolled_lessons as (
  select c.student_id,l.id as lesson_id from cohort c
  join public.enrolments e using (student_id)
  join public.modules m on m.course_id=e.course_id
  join public.lessons l on l.module_id=m.id
 ), questions as (
  select q.id,q.lesson_id,row_number() over (partition by q.lesson_id order by q.position,q.id) as slot
  from public.questions q where exists (select 1 from enrolled_lessons l where l.lesson_id=q.lesson_id)
 ), attempts as (
  select a.student_id,a.question_id,a.attempted_at,a.is_correct,
   row_number() over (partition by a.student_id,a.question_id order by a.attempted_at,a.id) as attempt_no
  from public.practice_attempts a
  join questions q on q.id=a.question_id
  join enrolled_lessons l using (student_id,lesson_id)
  where coalesce(a.attempt_context,'lesson')='lesson' and a.attempted_at<=now()
 ), question_results as (
  select a.student_id,a.question_id,min(a.attempted_at) as first_at,
   min(a.attempted_at) filter(where a.is_correct) as correct_at,
   min(a.attempt_no) filter(where a.is_correct) as correct_on
  from attempts a group by a.student_id,a.question_id
 ), verified_progress as (
  -- Keep older completion records eligible only when saved core attempts support them.
  select p.student_id,p.lesson_id,p.completed_at
  from public.lesson_progress p join enrolled_lessons l using (student_id,lesson_id)
  where p.completed_at<=now()
   and exists (select 1 from questions q where q.lesson_id=p.lesson_id)
   and not exists (
    select 1 from questions q
    left join question_results a on a.student_id=p.student_id and a.question_id=q.id
    where q.lesson_id=p.lesson_id and q.slot<=8 and (a.first_at is null or a.first_at>p.completed_at)
   )
 ), assigned_completion as (
  select h.student_id,h.lesson_id,done.completed_at,30 as value
  from public.student_lesson_tasks h join enrolled_lessons l using (student_id,lesson_id)
  left join verified_progress p using (student_id,lesson_id)
  cross join lateral (
   select case
    when coalesce(h.question_scope,'lesson')='lesson' then p.completed_at
    when count(q.id)>0 and count(q.id)=count(a.first_at) then max(a.first_at)
   end as completed_at
   from questions q left join question_results a on a.student_id=h.student_id and a.question_id=q.id
   where q.lesson_id=h.lesson_id and (h.question_scope='all' or q.slot<=8)
  ) done
  where done.completed_at between h.assigned_at and coalesce(h.removed_at,now()) and done.completed_at<=now()
   and exists (select 1 from questions q where q.lesson_id=h.lesson_id)
 ), unassigned_completion as (
  select p.student_id,p.lesson_id,p.completed_at,20 as value
  from verified_progress p
  where not exists (
    select 1 from public.student_lesson_tasks h
    where h.student_id=p.student_id and h.lesson_id=p.lesson_id
     and p.completed_at between h.assigned_at and coalesce(h.removed_at,now())
   )
 ), task_awards as (
  -- The earliest completed task gets one bonus. Prefer the assigned bonus on an exact tie.
  select distinct on (t.student_id,t.lesson_id) t.student_id,t.completed_at,t.value
  from (select * from assigned_completion union all select * from unassigned_completion) t
  order by t.student_id,t.lesson_id,t.completed_at,t.value desc
 ), points as (
  -- The first attempt adds 1. First correct adds only the difference from that 1.
  select a.student_id,1 as value from question_results a,time_window w where a.first_at>=w.starts_at
  union all
  select a.student_id,case a.correct_on when 1 then 4 when 2 then 2 else 1 end
  from question_results a,time_window w where a.correct_at>=w.starts_at
  union all
  select t.student_id,t.value from task_awards t,time_window w where t.completed_at>=w.starts_at
  union all
  select e.student_id,e.points from notation_leaderboard_private.scoring_events e
  join cohort c using (student_id),time_window w
  where e.kind='bonus' and e.created_at between w.starts_at and now()
 ), scores as (
  select c.student_id,coalesce(sum(p.value),0) as total
  from cohort c left join points p using (student_id) group by c.student_id
 ), ranked as (
  select rank() over (order by s.total desc) as place,s.total,s.student_id
  from scores s where s.total>0 or s.student_id=student
 ), visible as (
  (select * from ranked where student_id<>student and place<=10 order by place,student_id limit 10)
  union all
  select * from ranked where student_id=student
 ), named as (
  select r.*,md5(s.seed::text||week_start::text||r.student_id::text) as fingerprint
  from visible r cross join notation_leaderboard_private.alias_seed s
 )
 select n.place,n.total,n.student_id=student,
   (array['Blue','Silver','Golden','Swift','Bright','Jade','Crimson','Amber','Bold','Indigo','Calm','Emerald','Violet','Ruby','Fleet','Copper'])
    [1+get_byte(decode(n.fingerprint,'hex'),0)%16]||' '||
   (array['Dolphin','Gorilla','Gecko','Penguin','Koala','Octopus','Turtle','Panda','Owl','Otter','Eagle','Whale','Falcon','Fox','Seahorse','Wombat'])
    [1+get_byte(decode(n.fingerprint,'hex'),1)%16]||' '||upper(substr(n.fingerprint,5,4)),
  n.student_id
 from named n order by n.place,n.student_id<>student,n.fingerprint;
end;
$$;

revoke all on function notation_leaderboard_private.weekly_standings(uuid) from public, anon, authenticated;

-- Preserve the student RPC's response contract and self label.
create or replace function notation_leaderboard_private.weekly_scored_leaderboard(p_student_id uuid)
returns table(rank bigint,score bigint,is_self boolean,alias text)
language sql stable security definer set search_path=''
as $$
 select r.rank,r.score,r.is_self,case when not r.is_self then r.alias end
 from notation_leaderboard_private.weekly_standings(p_student_id) r;
$$;
revoke all on function notation_leaderboard_private.weekly_scored_leaderboard(uuid) from public, anon, authenticated;
grant execute on function notation_leaderboard_private.weekly_scored_leaderboard(uuid) to authenticated;

create function notation_leaderboard_private.tutor_weekly_leaderboard(p_student_id uuid)
returns table(rank bigint,score bigint,is_self boolean,alias text,real_name text)
language plpgsql stable security definer set search_path=''
as $$
begin
 if auth.uid() is null or not public.is_tutor() then
  raise exception 'Tutor permission is required.' using errcode='42501';
 end if;

 return query
 select r.rank,r.score,r.is_self,r.alias,nullif(btrim(p.full_name),'')
 from notation_leaderboard_private.weekly_standings(p_student_id) with ordinality r
 join public.profiles p on p.id=r.ranked_student_id
 order by r.ordinality;
end;
$$;
revoke all on function notation_leaderboard_private.tutor_weekly_leaderboard(uuid) from public, anon, authenticated;
grant execute on function notation_leaderboard_private.tutor_weekly_leaderboard(uuid) to authenticated;

create function public.tutor_weekly_leaderboard(p_student_id uuid)
returns table(rank bigint,score bigint,is_self boolean,alias text,real_name text)
language sql stable security invoker set search_path=''
as $$
 select * from notation_leaderboard_private.tutor_weekly_leaderboard(p_student_id);
$$;
revoke all on function public.tutor_weekly_leaderboard(uuid) from public, anon, authenticated;
grant execute on function public.tutor_weekly_leaderboard(uuid) to authenticated;
notify pgrst,'reload schema';

commit;
