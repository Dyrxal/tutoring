begin;

alter table public.student_lesson_tasks
 add constraint student_lesson_tasks_supported_due_date
 check (due_date is null or due_date between date '0001-01-01' and date '9999-12-31');

create or replace function public.edit_homework_assignment(p_tutor_id uuid,p_id uuid,p_action text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 task public.student_lesson_tasks%rowtype;
 active_sibling record;
begin
 if auth.uid() is null or auth.uid() is distinct from p_tutor_id or not public.is_tutor() then
  raise exception 'Tutor permission is required.' using errcode='42501';
 end if;
 -- Serialize deadline updates and restores for the same student.
 perform 1 from public.profiles p join public.student_lesson_tasks h on h.student_id=p.id
 where h.id=p_id for update of p;
 select * into task from public.student_lesson_tasks where id=p_id for update;
 if not found then raise exception 'Assignment was not found.' using errcode='22023'; end if;
 if not exists (
  select from public.lessons l join public.modules m on m.id=l.module_id
  join public.enrolments e on e.course_id=m.course_id
  where l.id=task.lesson_id and e.student_id=task.student_id
 ) then raise exception 'The student is no longer enrolled in this course.' using errcode='22023'; end if;

 if p_action='restore' then
  if task.removed_at is not null then
   select h.due_date,h.due_next_class into active_sibling
   from public.student_lesson_tasks h
   where h.student_id=task.student_id and h.assigned_at=task.assigned_at
    and h.assigned_by is not distinct from task.assigned_by and h.removed_at is null
    and exists (
     select from public.lessons l join public.modules m on m.id=l.module_id
     join public.enrolments e on e.course_id=m.course_id
     where l.id=h.lesson_id and e.student_id=h.student_id
    )
   order by h.sort_order,h.id limit 1;
   if found then
    task.due_date:=active_sibling.due_date;
    task.due_next_class:=active_sibling.due_next_class;
   end if;
   begin
    update public.student_lesson_tasks set removed_at=null,removed_by=null,manually_cleared=false,
     due_date=task.due_date,due_next_class=task.due_next_class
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
