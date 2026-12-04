begin;
alter table public.student_lesson_tasks
 add column manually_cleared boolean not null default false,
 add constraint manual_homework_clearance_requires_removal
 check (not manually_cleared or removed_at is not null);

create or replace function public.clear_student_lesson_task(p_tutor_id uuid,p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare task public.student_lesson_tasks%rowtype;
begin
 if auth.uid() is null or auth.uid() is distinct from p_tutor_id or not public.is_tutor() then
  raise exception 'Tutor permission is required.' using errcode='42501';
 end if;
 select * into task from public.student_lesson_tasks where id=p_id for update;
 if not found then raise exception 'Extra task was not found.' using errcode='22023'; end if;
 if task.removed_at is null then
  update public.student_lesson_tasks set removed_at=now(),removed_by=auth.uid(),manually_cleared=true where id=p_id returning * into task;
 end if;
 return to_jsonb(task);
end $$;
revoke all on function public.clear_student_lesson_task(uuid,uuid) from public,anon;
grant execute on function public.clear_student_lesson_task(uuid,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
