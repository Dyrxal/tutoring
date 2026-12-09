-- Notation Education live leaderboard and shop. Apply only to the production project.
DO $guard$
BEGIN
 IF EXISTS (SELECT 1 FROM public.courses WHERE title='MM Preview Mathematics')
    OR to_regprocedure('public.verify_lesson_completion()') IS NULL THEN
  RAISE EXCEPTION 'Expected the live course database with verified practice and completion';
 END IF;
END
$guard$;

CREATE TABLE public.leaderboard_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 kind text NOT NULL CHECK (kind IN ('reset','bonus','announcement')),
 student_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
 points integer,
 message text NOT NULL DEFAULT '' CHECK (char_length(message)<=500),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (
  (kind='bonus' AND student_id IS NOT NULL AND points IS NOT NULL AND points BETWEEN 1 AND 1000)
  OR (kind='announcement' AND student_id IS NULL AND points IS NULL AND char_length(btrim(message))>0)
  OR (kind='reset' AND student_id IS NULL AND points IS NULL AND message='')
 )
);
CREATE INDEX leaderboard_student_idx ON public.leaderboard_events (student_id);
ALTER TABLE public.leaderboard_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.leaderboard_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT (kind,student_id,points,message) ON public.leaderboard_events TO authenticated;
CREATE POLICY leaderboard_read ON public.leaderboard_events FOR SELECT TO authenticated
 USING (kind IN ('announcement','reset') OR student_id=(SELECT auth.uid()) OR (SELECT public.is_tutor()));
CREATE POLICY leaderboard_write ON public.leaderboard_events FOR INSERT TO authenticated
 WITH CHECK ((SELECT public.is_tutor()) AND (student_id IS NULL OR EXISTS
  (SELECT 1 FROM public.profiles p WHERE p.id=student_id AND p.role='student')));

CREATE TABLE public.shop_rewards (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 template text NOT NULL CHECK (template IN ('pi-pilot','orbit-explorer','pocket-calculator','homework-hero','problem-solver','pattern-spotter','golden-spark','mini-crown','lightning-stamp','graph-paper','midnight-orbit','notebook-rule')),
 name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 48),
 description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 140),
 points integer NOT NULL CHECK (points BETWEEN 0 AND 1000),
 expires_on date,
 hidden boolean NOT NULL DEFAULT false
);
ALTER TABLE public.shop_rewards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shop_rewards FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT (template,name,description,points,expires_on,hidden), UPDATE (template,name,description,points,expires_on,hidden)
 ON public.shop_rewards TO authenticated;
CREATE POLICY shop_read ON public.shop_rewards FOR SELECT TO authenticated
 USING ((SELECT public.is_tutor()) OR (NOT hidden AND (expires_on IS NULL OR expires_on >= (now() AT TIME ZONE 'Australia/Sydney')::date)));
CREATE POLICY shop_insert ON public.shop_rewards FOR INSERT TO authenticated
 WITH CHECK ((SELECT public.is_tutor()));
CREATE POLICY shop_update ON public.shop_rewards FOR UPDATE TO authenticated
 USING ((SELECT public.is_tutor())) WITH CHECK ((SELECT public.is_tutor()));

INSERT INTO public.shop_rewards (template,name,description,points) VALUES
 ('pi-pilot','Pi Pilot','A maths symbol avatar for your profile.',40),
 ('orbit-explorer','Orbit Explorer','A space-themed avatar for your profile.',55),
 ('pocket-calculator','Pocket Calculator','A calculator avatar for your profile.',30),
 ('homework-hero','Homework Hero','A title beside your leaderboard name.',50),
 ('problem-solver','Problem Solver','A title for students who love a challenge.',45),
 ('pattern-spotter','Pattern Spotter','A title for spotting the next step.',35),
 ('golden-spark','Golden Spark','A sparkle beside your name.',25),
 ('mini-crown','Mini Crown','A crown beside your name.',60),
 ('lightning-stamp','Lightning Stamp','A lightning bolt beside your name.',35),
 ('graph-paper','Graph Paper','A coordinate grid for your leaderboard row.',45),
 ('midnight-orbit','Midnight Orbit','A midnight-blue frame for your leaderboard row.',65),
 ('notebook-rule','Notebook Rule','A lined-paper style for your leaderboard row.',40);

CREATE SCHEMA notation_leaderboard_private;
REVOKE ALL ON SCHEMA notation_leaderboard_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA notation_leaderboard_private TO authenticated;

-- Derive scores from saved work. Only numeric ranks and scores leave this function.
CREATE FUNCTION notation_leaderboard_private.weekly_leaderboard(p_student_id uuid)
RETURNS TABLE(rank bigint, score bigint, is_self boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $function$
DECLARE
 actor uuid:=auth.uid();
 student uuid:=coalesce(p_student_id,actor);
BEGIN
 IF actor IS NULL OR (student IS DISTINCT FROM actor AND NOT public.is_tutor()) THEN
  RAISE EXCEPTION 'This leaderboard is unavailable' USING ERRCODE='42501';
 END IF;
 IF NOT EXISTS (SELECT FROM public.profiles p WHERE p.id=student AND p.role='student') THEN RETURN; END IF;

 RETURN QUERY
 WITH time_window AS (
  SELECT greatest(
   date_trunc('week', now() AT TIME ZONE 'Australia/Sydney') AT TIME ZONE 'Australia/Sydney',
   (SELECT max(e.created_at) FROM public.leaderboard_events e WHERE e.kind='reset')
  ) AS starts_at
 ),
 cohort AS (
  SELECT student AS student_id
  UNION
  SELECT peer.student_id FROM public.enrolments own
  JOIN public.enrolments peer USING (course_id)
  JOIN public.profiles p ON p.id=peer.student_id AND p.role='student'
  WHERE own.student_id=student
 ),
 enrolled_lessons AS (
  SELECT c.student_id,l.id lesson_id FROM cohort c
  JOIN public.enrolments e USING (student_id)
  JOIN public.modules m ON m.course_id=e.course_id
  JOIN public.lessons l ON l.module_id=m.id
 ),
 questions AS (
  SELECT q.id,q.lesson_id,row_number() OVER (PARTITION BY q.lesson_id ORDER BY q.position,q.id) AS slot
  FROM public.questions q
  WHERE EXISTS (SELECT FROM enrolled_lessons l WHERE l.lesson_id=q.lesson_id)
 ),
 first_answers AS (
  SELECT a.student_id,a.question_id,min(a.attempted_at) AS first_at
  FROM public.practice_attempts a JOIN questions q ON q.id=a.question_id
  JOIN enrolled_lessons l USING (student_id,lesson_id)
  WHERE coalesce(a.attempt_context,'lesson')='lesson' AND a.attempted_at<=now()
  GROUP BY a.student_id,a.question_id
 ),
 awarded_homework AS (
  SELECT h.student_id,h.lesson_id,min(done.completed_at) AS first_at
  FROM public.student_lesson_tasks h JOIN enrolled_lessons l USING (student_id,lesson_id)
  LEFT JOIN public.lesson_progress p USING (student_id,lesson_id)
  CROSS JOIN LATERAL (
   SELECT CASE
    WHEN coalesce(h.question_scope,'lesson')='lesson' THEN p.completed_at
    WHEN count(q.id)>0 AND count(q.id)=count(a.first_at) THEN max(a.first_at)
   END AS completed_at
   FROM questions q
   LEFT JOIN first_answers a ON a.student_id=h.student_id AND a.question_id=q.id
   WHERE q.lesson_id=h.lesson_id AND (h.question_scope='all' OR q.slot<=8)
  ) done
  WHERE done.completed_at BETWEEN h.assigned_at AND coalesce(h.removed_at,now())
    AND done.completed_at<=now()
    AND EXISTS (SELECT FROM questions q WHERE q.lesson_id=h.lesson_id)
  GROUP BY h.student_id,h.lesson_id
 ),
 points AS (
  SELECT a.student_id,5 AS value FROM first_answers a,time_window w WHERE a.first_at>=w.starts_at
  UNION ALL
  SELECT h.student_id,25 FROM awarded_homework h,time_window w WHERE h.first_at>=w.starts_at
  UNION ALL
  SELECT e.student_id,e.points FROM public.leaderboard_events e JOIN cohort c USING (student_id),time_window w
  WHERE e.kind='bonus' AND e.created_at BETWEEN w.starts_at AND now()
 ),
 scores AS (
  SELECT c.student_id,coalesce(sum(p.value),0) AS total
  FROM cohort c LEFT JOIN points p USING (student_id) GROUP BY c.student_id
 ),
 ranked AS (
  SELECT rank() OVER (ORDER BY s.total DESC) AS place,s.total,s.student_id
  FROM scores s WHERE s.total>0 OR s.student_id=student
 )
 SELECT r.place,r.total,r.student_id=student
 FROM (
  (SELECT * FROM ranked WHERE student_id<>student AND place<=10 ORDER BY place,student_id LIMIT 10)
  UNION ALL
  SELECT * FROM ranked WHERE student_id=student
 ) r ORDER BY r.place,r.student_id<>student,r.student_id;
END
$function$;
REVOKE ALL ON FUNCTION notation_leaderboard_private.weekly_leaderboard(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION notation_leaderboard_private.weekly_leaderboard(uuid) TO authenticated;

CREATE FUNCTION public.weekly_leaderboard(p_student_id uuid DEFAULT NULL)
RETURNS TABLE(rank bigint, score bigint, is_self boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $function$
 SELECT * FROM notation_leaderboard_private.weekly_leaderboard(p_student_id)
$function$;
REVOKE ALL ON FUNCTION public.weekly_leaderboard(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.weekly_leaderboard(uuid) TO authenticated;
