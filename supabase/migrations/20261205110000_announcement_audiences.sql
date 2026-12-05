begin;

create schema announcement_private;
revoke all on schema announcement_private from public, anon, authenticated;
grant usage on schema announcement_private to authenticated;

alter table public.announcements
 add column audience_all boolean not null default true,
 add column published_by uuid references public.profiles(id) on delete set null,
 add column audience_selection jsonb;

create table announcement_private.recipients (
 announcement_id uuid not null references public.announcements(id) on delete cascade,
 student_id uuid not null references public.profiles(id) on delete cascade,
 primary key (student_id, announcement_id)
);
create index on announcement_private.recipients (announcement_id);

alter table announcement_private.recipients enable row level security;
revoke all on announcement_private.recipients from public, anon, authenticated;

create function announcement_private.is_recipient(p_announcement_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
 select exists (
  select 1 from announcement_private.recipients
  where student_id = (select auth.uid()) and announcement_id = p_announcement_id
 );
$$;
revoke all on function announcement_private.is_recipient(uuid) from public, anon, authenticated;
grant execute on function announcement_private.is_recipient(uuid) to authenticated;

revoke select on public.announcements from authenticated;
grant select (id, title, body, published_at, audience_all) on public.announcements to authenticated;

drop policy announcements_members_read on public.announcements;
drop policy announcements_tutors_publish on public.announcements;
create policy announcements_members_read on public.announcements
 for select to authenticated
 using (
  (select public.is_tutor())
  or (
   (select exists (
    select 1 from public.profiles where id = (select auth.uid()) and role = 'student'
   ))
   and (audience_all or announcement_private.is_recipient(id))
  )
 );

-- Keep older clients able to publish broadcasts during the frontend rollout.
create policy announcements_tutors_publish on public.announcements
 for insert to authenticated
 with check (audience_all and (select public.is_tutor()));

create function announcement_private.publish(
 p_id uuid, p_title text, p_body text, p_all_students boolean,
 p_year_levels text[], p_student_ids uuid[]
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
 actor_id uuid := auth.uid();
 year_levels text[] := coalesce(p_year_levels, '{}'::text[]);
 student_ids uuid[] := coalesce(p_student_ids, '{}'::uuid[]);
 selection jsonb;
begin
 if actor_id is null or not public.is_tutor() then
  raise exception 'Tutor permission is required.' using errcode = '42501';
 end if;

 if p_all_students is null
    or (p_all_students and cardinality(year_levels) + cardinality(student_ids) > 0)
    or (not p_all_students and cardinality(year_levels) + cardinality(student_ids) = 0)
    or exists (
     select 1 from unnest(year_levels) as year_level
     where year_level is null or year_level not in ('Year 7','Year 8','Year 9','Year 10','Year 11','Year 12')
    )
    or char_length(coalesce(p_title, '')) not between 1 and 120
    or char_length(coalesce(p_body, '')) not between 1 and 4000 then
  raise exception 'Choose a valid audience, title and message.' using errcode = '22023';
 end if;

 selection := jsonb_build_array(
  array(select distinct year_level from unnest(year_levels) as year_level order by year_level),
  array(select distinct student_id from unnest(student_ids) as student_id order by student_id)
 );

 insert into public.announcements (id, title, body, audience_all, published_by, audience_selection)
 values (p_id, btrim(p_title), btrim(p_body), p_all_students, actor_id, selection)
 on conflict (id) do nothing;

 if not found then
  if exists (
   select 1 from public.announcements
   where id = p_id and published_by = actor_id and title = btrim(p_title) and body = btrim(p_body)
     and audience_all = p_all_students and audience_selection = selection
  ) then
   return;
  end if;
  raise exception 'Announcement already exists.' using errcode = '23505';
 end if;

 if not p_all_students then
  insert into announcement_private.recipients (announcement_id, student_id)
  select p_id, id from public.profiles
  where role = 'student' and (year_level = any(year_levels) or id = any(student_ids));

  if not found or exists (
   select 1 from unnest(student_ids) as requested(id)
   where not exists (
    select 1 from announcement_private.recipients
    where announcement_id = p_id and student_id = requested.id
   )
  ) then
   raise exception 'No matching recipients or a selected student is unavailable.' using errcode = '22023';
  end if;
 end if;
end;
$$;

revoke all on function announcement_private.publish(uuid, text, text, boolean, text[], uuid[]) from public, anon, authenticated;
grant execute on function announcement_private.publish(uuid, text, text, boolean, text[], uuid[]) to authenticated;

create function public.publish_announcement(
 p_id uuid, p_title text, p_body text, p_all_students boolean,
 p_year_levels text[], p_student_ids uuid[]
)
returns void language sql security invoker set search_path = ''
as $$
 select announcement_private.publish(p_id, p_title, p_body, p_all_students, p_year_levels, p_student_ids);
$$;
revoke all on function public.publish_announcement(uuid, text, text, boolean, text[], uuid[]) from public, anon, authenticated;
grant execute on function public.publish_announcement(uuid, text, text, boolean, text[], uuid[]) to authenticated;

commit;
