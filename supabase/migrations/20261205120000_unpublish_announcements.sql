begin;

alter table public.announcements
 add column unpublished_at timestamptz,
 add column unpublished_by uuid,
 add constraint announcements_unpublish_audit_check
  check ((unpublished_at is null) = (unpublished_by is null));

grant select (unpublished_at, unpublished_by) on public.announcements to authenticated;

drop policy announcements_members_read on public.announcements;
create policy announcements_members_read on public.announcements
 for select to authenticated
 using (
  (select public.is_tutor())
  or (
   unpublished_at is null
   and (select exists (
    select 1 from public.profiles where id = (select auth.uid()) and role = 'student'
   ))
   and (audience_all or announcement_private.is_recipient(id))
  )
 );

create function announcement_private.unpublish(p_id uuid)
returns table (unpublished_at timestamptz, unpublished_by uuid)
language plpgsql security definer set search_path = ''
as $$
declare
 actor_id uuid := auth.uid();
begin
 if actor_id is null or not public.is_tutor() then
  raise exception 'Tutor permission is required.' using errcode = '42501';
 end if;

 -- Preserve the first tutor and timestamp when a request is retried.
 update public.announcements as a
 set unpublished_at = clock_timestamp(), unpublished_by = actor_id
 where a.id = p_id and a.unpublished_at is null;

 return query
 select a.unpublished_at, a.unpublished_by
 from public.announcements as a
 where a.id = p_id;

 if not found then
  raise exception 'Announcement not found.' using errcode = 'P0002';
 end if;
end;
$$;

revoke all on function announcement_private.unpublish(uuid) from public, anon, authenticated;
grant execute on function announcement_private.unpublish(uuid) to authenticated;

create function public.unpublish_announcement(p_id uuid)
returns table (unpublished_at timestamptz, unpublished_by uuid)
language sql security invoker set search_path = ''
as $$
 select * from announcement_private.unpublish(p_id);
$$;
revoke all on function public.unpublish_announcement(uuid) from public, anon, authenticated;
grant execute on function public.unpublish_announcement(uuid) to authenticated;

commit;
