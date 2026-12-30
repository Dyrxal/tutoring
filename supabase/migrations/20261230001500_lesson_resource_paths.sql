-- Keep lesson-resource checks predictable for legacy or malformed object names.
-- The CASE guard ensures only a valid lesson prefix is cast to UUID.
begin;

alter policy lesson_resource_read on storage.objects
using (
  case when bucket_id = 'lesson-resources'
    and pg_input_is_valid(split_part(name, '/', 1), 'uuid')
  then public.can_read_lesson(split_part(name, '/', 1)::uuid)
  else false end
);

alter policy lesson_resource_upload on storage.objects
with check (
  case when bucket_id = 'lesson-resources'
    and pg_input_is_valid(split_part(name, '/', 1), 'uuid')
  then public.is_tutor() and public.can_read_lesson(split_part(name, '/', 1)::uuid)
  else false end
);

commit;
