begin;

create schema if not exists homework_private;
revoke all on schema homework_private from public, anon, authenticated;
grant usage on schema homework_private to authenticated;

create function homework_private.update_homework_deadline(
 p_student_id uuid,p_assignment_id uuid,p_due_date date,p_due_next_class boolean
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 batch public.student_lesson_tasks%rowtype;
 saved jsonb;
begin
 if auth.uid() is null or public.is_tutor() is distinct from true then
  raise exception 'Tutor permission is required.' using errcode='42501';
 end if;
 if p_due_next_class is null or (p_due_next_class and p_due_date is not null) then
  raise exception 'Choose one deadline.' using errcode='22023';
 end if;

 -- Use the same student lock as the assignment save RPC.
 perform 1 from public.profiles where id=p_student_id and role='student' for update;
 if not found then
  raise exception 'Student profile was not found.' using errcode='42501';
 end if;
 select * into batch from public.student_lesson_tasks
 where id=p_assignment_id and student_id=p_student_id and removed_at is null;
 if not found then
  raise exception 'Active homework was not found. Reload homework and try again.' using errcode='22023';
 end if;

 with updated as (
  update public.student_lesson_tasks h
  set due_date=p_due_date,due_next_class=p_due_next_class
  where h.student_id=p_student_id and h.assigned_at=batch.assigned_at
   and h.assigned_by is not distinct from batch.assigned_by and h.removed_at is null
   and exists (
    select from public.lessons l join public.modules m on m.id=l.module_id
    join public.enrolments e on e.course_id=m.course_id
    where l.id=h.lesson_id and e.student_id=h.student_id
   )
  returning h.*
 )
 select jsonb_agg(to_jsonb(u) order by u.sort_order,u.id) into saved from updated u;
 if saved is null or not (saved @> jsonb_build_array(jsonb_build_object('id',p_assignment_id))) then
  raise exception 'Active homework was not found. Reload homework and try again.' using errcode='22023';
 end if;
 return saved;
end;
$$;
revoke all on function homework_private.update_homework_deadline(uuid,uuid,date,boolean) from public, anon, authenticated;
grant execute on function homework_private.update_homework_deadline(uuid,uuid,date,boolean) to authenticated;

create function public.update_homework_deadline(
 p_student_id uuid,p_assignment_id uuid,p_due_date date,p_due_next_class boolean
)
returns jsonb language sql security invoker set search_path='' as $$
 select homework_private.update_homework_deadline(p_student_id,p_assignment_id,p_due_date,p_due_next_class);
$$;
revoke all on function public.update_homework_deadline(uuid,uuid,date,boolean) from public, anon, authenticated;
grant execute on function public.update_homework_deadline(uuid,uuid,date,boolean) to authenticated;
notify pgrst,'reload schema';

commit;
