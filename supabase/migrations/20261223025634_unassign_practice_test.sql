grant delete on public.practice_test_assignments to authenticated;

create policy tutors_unassign_practice_tests on public.practice_test_assignments
  for delete to authenticated using ((select public.is_tutor()));
