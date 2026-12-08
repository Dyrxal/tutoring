-- Preview only. Adds a graph practice topic to the synthetic preview course.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT FROM public.courses WHERE id='a1111111-1111-4111-8111-111111111111' AND title='MM Preview Mathematics') THEN
  RAISE EXCEPTION 'Expected the synthetic MM Preview Mathematics course';
 END IF;
END
$guard$;
INSERT INTO public.modules(id,course_id,title,position)
 VALUES ('aad00000-0000-4000-8000-000000000001','a1111111-1111-4111-8111-111111111111','Graphing Demo',
  (SELECT coalesce(max(position),-1)+1 FROM public.modules WHERE course_id='a1111111-1111-4111-8111-111111111111'))
 ON CONFLICT (id) DO NOTHING;
INSERT INTO public.lessons(id,module_id,title,objective,position)
 VALUES ('aad00000-0000-4000-8000-000000000002','aad00000-0000-4000-8000-000000000001','Plotting equations from key points','Plot intercepts and turning points, then compare your graph with the equation.',0)
 ON CONFLICT (id) DO NOTHING;
INSERT INTO public.questions(id,lesson_id,prompt,options,correct_index,explanation,position) VALUES
 ('aad00000-0000-4000-8000-000000000003','aad00000-0000-4000-8000-000000000002','Graph $y=(x+2)(x-3)$.','{"kind":"short_answer","exact":true,"plot":{"coefficients":[1,-1,-6],"xRange":[-4,5],"yRange":[-8,12],"yStep":2},"accepted":["[[-2,0],[3,0],[0,-6],[0.5,-6.25]]"]}',0,'The roots are $-2$ and $3$. Their midpoint is $x=0.5$, where $y=-6.25$. At $x=0$, $y=-6$.',0),
 ('aad00000-0000-4000-8000-000000000004','aad00000-0000-4000-8000-000000000002','Graph $y=2x-4$.','{"kind":"short_answer","exact":true,"plot":{"coefficients":[0,2,-4],"xRange":[-3,5],"yRange":[-8,8],"yStep":2},"accepted":["[[2,0],[0,-4]]"]}',0,'The line crosses the y-axis at $(0,-4)$ and the x-axis at $(2,0)$.',1)
 ON CONFLICT (id) DO NOTHING;
COMMIT;
