begin;

create view public.practice_test_catalogue with (security_invoker = true) as
select p.id, p.course_id, p.title, p.published_at,
       jsonb_array_length(p.questions) as part_count,
       details.total_marks, details.topic_count
from public.practice_tests p
cross join lateral (
  select sum((q->>'marks')::integer)::integer as total_marks,
         count(distinct q->>'topic')::integer as topic_count
  from jsonb_array_elements(p.questions) as part(q)
) details;

revoke all on public.practice_test_catalogue from public, anon, authenticated;
grant select on public.practice_test_catalogue to authenticated;
notify pgrst, 'reload schema';

commit;
