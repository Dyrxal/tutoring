-- Tutors can see shared roster memberships. Existing insert and delete policies still require ownership.
alter policy tutors_read_their_students on public.tutor_students
  using ((select public.is_tutor()));
