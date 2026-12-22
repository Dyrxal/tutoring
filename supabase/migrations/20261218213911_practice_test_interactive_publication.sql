begin;

create function test_private.valid_paper_display(p_display jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  field_name text;
  field_value jsonb;
  row_value jsonb;
  cell jsonb;
  axis jsonb;
  min_val numeric;
  max_val numeric;
  blanks integer := 0;
  width integer;
  response text := coalesce(p_display->>'response', 'short');
begin
  if jsonb_typeof(p_display) is distinct from 'object'
    or octet_length(p_display::text) > 60000
    or jsonb_typeof(p_display->'prompt') is distinct from 'string'
    or length(btrim(p_display->>'prompt')) not between 1 and 6000
    or response not in ('short','long','single','multiple','paper','plot','table')
    or (p_display ? 'plot') is distinct from (response = 'plot')
    or (p_display ? 'entryTable') is distinct from (response = 'table')
    or (p_display ? 'options') is distinct from (response in ('single', 'multiple'))
    or (p_display ?| array['calculator','extension','groupAssets','groupTable'] and not (p_display ? 'stem'))
    then return false;
  end if;

  for field_name, field_value in select * from jsonb_each(p_display) loop
    case
    when field_name in ('prompt', 'stem', 'response') then
      if jsonb_typeof(field_value) <> 'string' or length(field_value #>> '{}') > 6000 then return false; end if;
    when field_name in ('calculator','extension') then
      if jsonb_typeof(field_value) <> 'boolean' then return false; end if;
    when field_name in ('readingMinutes','writingMinutes') then
      if jsonb_typeof(field_value) <> 'number' or (field_value #>> '{}') !~ '^[0-9]{1,3}$' then return false; end if;
    when field_name in ('instructions','ratio') then
      if jsonb_typeof(field_value) <> 'array' or jsonb_array_length(field_value) not between 1 and 30 then return false; end if;
      for cell in select value from jsonb_array_elements(field_value) loop
        if jsonb_typeof(cell) <> 'string' or length(cell #>> '{}') not between 1 and 1500 then return false; end if;
      end loop;
    when field_name in ('table','groupTable','entryTable') then
      if jsonb_typeof(field_value) <> 'array' or jsonb_array_length(field_value) not between 2 and 30
        or jsonb_typeof(field_value->0) <> 'array' then return false; end if;
      width := jsonb_array_length(field_value->0);
      if width not between 1 and 20 then return false; end if;
      for row_value in select value from jsonb_array_elements(field_value) loop
        if jsonb_typeof(row_value) <> 'array' or jsonb_array_length(row_value) <> width then return false; end if;
        for cell in select value from jsonb_array_elements(row_value) loop
          if jsonb_typeof(cell) = 'null' and field_name = 'entryTable' then
            blanks := blanks + 1;
          elsif jsonb_typeof(cell) <> 'string' or length(cell #>> '{}') > 600 then return false;
          end if;
        end loop;
      end loop;
      if field_name = 'entryTable' and (blanks not between 1 and 40
        or exists (select from jsonb_array_elements(field_value->0) v where jsonb_typeof(v) = 'null')) then return false; end if;
    when field_name in ('assets','groupAssets') then
      if jsonb_typeof(field_value) <> 'array' or jsonb_array_length(field_value) not between 1 and 8 then return false; end if;
      for row_value in select value from jsonb_array_elements(field_value) loop
        if jsonb_typeof(row_value) <> 'object' or row_value - array['src','alt'] <> '{}'
          or jsonb_typeof(row_value->'src') is distinct from 'string'
          or (row_value->>'src') !~ '^/practice-test-assets/[-A-Za-z0-9_/]+[.](png|webp|svg)$'
          or length(row_value->>'src') > 250
          or jsonb_typeof(row_value->'alt') is distinct from 'string'
          or length(btrim(row_value->>'alt')) not between 1 and 1000 then return false; end if;
      end loop;
    when field_name = 'options' then
      if jsonb_typeof(field_value) <> 'array' or jsonb_array_length(field_value) not between 2 and 20 then return false; end if;
      for row_value in select value from jsonb_array_elements(field_value) loop
        if jsonb_typeof(row_value) <> 'object' or row_value - array['id','text'] <> '{}'
          or jsonb_typeof(row_value->'id') is distinct from 'string' or (row_value->>'id') !~ '^[A-Za-z0-9_-]{1,8}$'
          or jsonb_typeof(row_value->'text') is distinct from 'string'
          or length(btrim(row_value->>'text')) not between 1 and 1000 then return false; end if;
      end loop;
      if (select count(distinct value->>'id') from jsonb_array_elements(field_value)) <> jsonb_array_length(field_value)
        then return false; end if;
    when field_name = 'plot' then
      if jsonb_typeof(field_value) <> 'object'
        or field_value - array['xRange','yRange','xStep','yStep','curve','points'] <> '{}'
        or coalesce(field_value->>'curve','') not in ('line', 'quadratic')
        or jsonb_typeof(field_value->'points') is distinct from 'array'
        or jsonb_array_length(field_value->'points') not between 2 and 8
        or (field_value->>'curve' = 'quadratic' and jsonb_array_length(field_value->'points') < 3)
        then return false; end if;
      foreach axis in array array[field_value->'xRange',field_value->'yRange'] loop
        if jsonb_typeof(axis) is distinct from 'array' or jsonb_array_length(axis) <> 2
          or jsonb_typeof(axis->0) <> 'number' or jsonb_typeof(axis->1) <> 'number' then return false; end if;
        min_val := (axis->>0)::numeric;
        max_val := (axis->>1)::numeric;
        if min_val < -100000 or max_val > 100000 or max_val-min_val < 0.00001 then return false; end if;
      end loop;
      if jsonb_typeof(field_value->'yStep') is distinct from 'number'
        or (field_value->>'yStep')::numeric not between 0.00001 and 100000
        or (field_value ? 'xStep' and (jsonb_typeof(field_value->'xStep') <> 'number'
          or (field_value->>'xStep')::numeric not between 0.00001 and 100000)) then return false; end if;
      for cell in select value from jsonb_array_elements(field_value->'points') loop
        if jsonb_typeof(cell) <> 'string' or length(btrim(cell #>> '{}')) not between 1 and 80 then return false; end if;
      end loop;
    else return false;
    end case;
  end loop;
  return true;
end $$;

-- The new overload is explicit so existing five- and six-argument clients keep
-- using the same publication path. Structured display contains no marking key.
create function test_private.publish_interactive_paper(
  p_id uuid, p_course uuid, p_title text, p_email text, p_questions jsonb, p_drive_url text, p_display jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  part_number bigint;
begin
  if public.is_tutor() is not true then raise exception 'Tutor access required'; end if;
  if jsonb_typeof(p_questions) is distinct from 'array' or jsonb_typeof(p_display) is distinct from 'array'
    or jsonb_array_length(p_display) not between 1 and 150
    or jsonb_array_length(p_questions) <> jsonb_array_length(p_display)
    or octet_length(p_display::text) > 750000
    or jsonb_typeof(p_display->0->'display'->'stem') is distinct from 'string'
    then raise exception 'Invalid assessment display'; end if;
  for item, part_number in select parts.value, parts.n from jsonb_array_elements(p_display) with ordinality parts(value,n) loop
    if jsonb_typeof(item) <> 'object' or item - array['display','subchapter'] <> '{}'
      or (item ? 'subchapter' and (jsonb_typeof(item->'subchapter') <> 'string'
        or length(btrim(item->>'subchapter')) not between 1 and 120))
      or (part_number > 1 and (item->'display') ?| array['instructions','readingMinutes','writingMinutes'])
      or not test_private.valid_paper_display(item->'display') then raise exception 'Invalid question display'; end if;
  end loop;
  if exists (select from jsonb_array_elements(p_questions) q where q->>'answer' is distinct from '')
    then raise exception 'Interactive assessments require tutor marking'; end if;

  perform test_private.publish_paper(p_id,p_course,p_title,p_email,p_questions,p_drive_url);
  update public.practice_tests p
  set questions = (select jsonb_agg(q || (p_display->((n-1)::int)) order by n)
    from jsonb_array_elements(p.questions) with ordinality as parts(q,n))
  where p.id=p_id;
  return p_id;
end $$;

create function public.publish_practice_test(
  p_id uuid, p_course uuid, p_title text, p_email text, p_questions jsonb, p_drive_url text, p_display jsonb
) returns uuid language sql security invoker set search_path = '' as $$
  select test_private.publish_interactive_paper(p_id,p_course,p_title,p_email,p_questions,p_drive_url,p_display);
$$;

revoke all on function test_private.valid_paper_display(jsonb),
  test_private.publish_interactive_paper(uuid,uuid,text,text,jsonb,text,jsonb),
  public.publish_practice_test(uuid,uuid,text,text,jsonb,text,jsonb) from public, anon, authenticated;
grant execute on function test_private.publish_interactive_paper(uuid,uuid,text,text,jsonb,text,jsonb),
  public.publish_practice_test(uuid,uuid,text,text,jsonb,text,jsonb) to authenticated;
notify pgrst, 'reload schema';

commit;
