-- Preview project only. The public announcements and practice records are independent.
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.courses WHERE id='a1111111-1111-4111-8111-111111111111' AND title='MM Preview Mathematics') THEN
  RAISE EXCEPTION 'Expected the synthetic demo project';
 END IF;
END
$guard$;

CREATE TABLE public.demo_leaderboard_events (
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
CREATE INDEX demo_leaderboard_student_idx ON public.demo_leaderboard_events (student_id);
ALTER TABLE public.demo_leaderboard_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.demo_leaderboard_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT (kind,student_id,points,message) ON public.demo_leaderboard_events TO authenticated;
CREATE POLICY demo_leaderboard_read ON public.demo_leaderboard_events FOR SELECT TO authenticated
 USING (kind IN ('announcement','reset') OR student_id=(SELECT auth.uid()) OR (SELECT public.is_tutor()));
CREATE POLICY demo_leaderboard_write ON public.demo_leaderboard_events FOR INSERT TO authenticated
 WITH CHECK ((SELECT public.is_tutor()) AND (student_id IS NULL OR EXISTS
  (SELECT 1 FROM public.profiles p WHERE p.id=student_id AND p.role='student')));

CREATE TABLE public.demo_shop_rewards (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 template text NOT NULL CHECK (template IN ('pi-pilot','orbit-explorer','pocket-calculator','homework-hero','problem-solver','pattern-spotter','golden-spark','mini-crown','lightning-stamp','graph-paper','midnight-orbit','notebook-rule')),
 name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 48),
 description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 140),
 points integer NOT NULL CHECK (points BETWEEN 0 AND 1000),
 expires_on date,
 hidden boolean NOT NULL DEFAULT false
);
ALTER TABLE public.demo_shop_rewards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.demo_shop_rewards FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT (template,name,description,points,expires_on,hidden), UPDATE (template,name,description,points,expires_on,hidden)
 ON public.demo_shop_rewards TO authenticated;
CREATE POLICY demo_shop_read ON public.demo_shop_rewards FOR SELECT TO authenticated
 USING ((SELECT public.is_tutor()) OR (NOT hidden AND (expires_on IS NULL OR expires_on >= (now() AT TIME ZONE 'Australia/Sydney')::date)));
CREATE POLICY demo_shop_insert ON public.demo_shop_rewards FOR INSERT TO authenticated
 WITH CHECK ((SELECT public.is_tutor()));
CREATE POLICY demo_shop_update ON public.demo_shop_rewards FOR UPDATE TO authenticated
 USING ((SELECT public.is_tutor())) WITH CHECK ((SELECT public.is_tutor()));

INSERT INTO public.demo_shop_rewards (template,name,description,points) VALUES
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
