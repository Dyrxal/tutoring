create table if not exists public.announcements (
 id uuid primary key default gen_random_uuid(),
 title text not null check (char_length(btrim(title)) between 1 and 120),
 body text not null check (char_length(btrim(body)) between 1 and 4000),
 published_at timestamptz not null default now()
);

create index if not exists announcements_published_idx
 on public.announcements (published_at desc, id desc);

alter table public.announcements enable row level security;

revoke all on public.announcements from public, anon, authenticated;
grant select on public.announcements to authenticated;
grant insert (id, title, body) on public.announcements to authenticated;

drop policy if exists announcements_members_read on public.announcements;
create policy announcements_members_read on public.announcements
 for select to authenticated
 using (exists (
  select 1 from public.profiles
  where id=(select auth.uid()) and role in ('student','tutor')
 ));

drop policy if exists announcements_tutors_publish on public.announcements;
create policy announcements_tutors_publish on public.announcements
 for insert to authenticated
 with check ((select auth.uid()) is not null and (select public.is_tutor()));
