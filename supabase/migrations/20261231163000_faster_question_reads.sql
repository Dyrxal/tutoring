-- Check a reader's access once per query instead of once per question row.
-- The same people see the same questions as with can_read_lesson(lesson_id).
begin;

alter policy questions_read on public.questions
using (
  (select public.is_tutor())
  or lesson_id in (
    select l.id
    from public.lessons l
    join public.modules m on m.id = l.module_id
    join public.enrolments e on e.course_id = m.course_id
    where e.student_id = (select auth.uid())
  )
);

commit;
