begin;
create function public.edit_homework_assignment(p_tutor_id uuid,p_id uuid,p_action text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare task public.student_lesson_tasks%rowtype;
begin
 if auth.uid() is null or auth.uid() is distinct from p_tutor_id or not public.is_tutor() then
  raise exception 'Tutor permission is required.' using errcode='42501';
 end if;
 select * into task from public.student_lesson_tasks where id=p_id for update;
 if not found then raise exception 'Assignment was not found.' using errcode='22023'; end if;
 if not exists (
  select from public.lessons l join public.modules m on m.id=l.module_id
  join public.enrolments e on e.course_id=m.course_id
  where l.id=task.lesson_id and e.student_id=task.student_id
 ) then raise exception 'The student is no longer enrolled in this course.' using errcode='22023'; end if;

 if p_action='restore' then
  if task.removed_at is not null then
   begin
    update public.student_lesson_tasks set removed_at=null,removed_by=null,manually_cleared=false
    where id=p_id returning * into task;
   exception when unique_violation then
    raise exception 'This topic already has an active assignment. Unassign it before restoring this one.' using errcode='22023';
   end;
  end if;
 elsif p_action='add_optional' then
  if task.removed_at is not null then
   raise exception 'Restore this assignment before adding optional questions.' using errcode='22023';
  end if;
  if not exists (select from public.questions where lesson_id=task.lesson_id offset 8) then
   raise exception 'This topic has no optional questions.' using errcode='22023';
  end if;
  update public.student_lesson_tasks set question_scope='all' where id=p_id returning * into task;
 else
  raise exception 'Unknown assignment action.' using errcode='22023';
 end if;
 return to_jsonb(task);
end $$;
revoke all on function public.edit_homework_assignment(uuid,uuid,text) from public,anon;
grant execute on function public.edit_homework_assignment(uuid,uuid,text) to authenticated;
notify pgrst,'reload schema';
commit;
