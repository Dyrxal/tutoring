begin;

create table public.tutor_students (
  tutor_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  primary key (tutor_id, student_id)
);

create index tutor_students_student_id_idx on public.tutor_students (student_id);

alter table public.tutor_students enable row level security;
revoke all on public.tutor_students from public, anon, authenticated;
grant select, insert, delete on public.tutor_students to authenticated;

create policy tutors_read_their_students on public.tutor_students
  for select to authenticated
  using (tutor_id = (select auth.uid()) and (select public.is_tutor()));

create policy tutors_add_their_students on public.tutor_students
  for insert to authenticated
  with check (
    tutor_id = (select auth.uid())
    and (select public.is_tutor())
    and exists (
      select 1 from public.profiles
      where id = tutor_students.student_id and role = 'student'
    )
  );

create policy tutors_remove_their_students on public.tutor_students
  for delete to authenticated
  using (tutor_id = (select auth.uid()) and (select public.is_tutor()));

notify pgrst, 'reload schema';
commit;
