-- Older installs used date. Preserve the existing JS interpretation of date-only
-- values as midnight UTC. Deployments already using timestamptz need no rewrite.
begin;
do $$
declare
  previous_type text;
  visible_tests text;
begin
  select data_type into strict previous_type from information_schema.columns
    where table_schema = 'public' and table_name = 'tests' and column_name = 'due_date';
  if previous_type = 'timestamp with time zone' then return; end if;
  if previous_type not in ('date','timestamp without time zone') then
    raise exception 'Unexpected tests.due_date type %', previous_type;
  end if;
  -- Temporarily remove only the view's dependency on this column. CREATE OR
  -- REPLACE preserves grants, ownership and dependent objects. Keep the legacy
  -- view's output type and the invoker/barrier settings from the previous migrations.
  if to_regclass('public.student_visible_tests') is not null then
    visible_tests := $view$
      create or replace view public.student_visible_tests
        with (security_invoker=true, security_barrier=true) as
        select t.id, t.class_code, t.course_id, t.title, t.description, t.published,
               t.created_at, %s::%s as due_date, t.time_limit_minutes, t.max_attempts, t.allow_review
          from public.tests t
          where t.published = true and exists (
            select 1 from public.student_classes sc
             where sc.student_id = auth.uid() and sc.code = t.class_code
          )
    $view$;
    execute format(visible_tests, 'null', previous_type);
  end if;
  alter table public.tests alter column due_date type timestamptz
    using due_date::timestamp at time zone 'UTC';
  if visible_tests is not null then
    execute format(visible_tests, '(t.due_date at time zone ''UTC'')', previous_type);
  end if;
end $$;
commit;
