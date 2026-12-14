-- Audit fixes (WYIE readiness). Safe to run more than once.

-- 1. Views are read-only for the public API. student_visible_tests was
--    auto-updatable and runs with its owner's rights, so anon could
--    insert/update/delete tests through it.
revoke insert, update, delete, truncate, references, trigger
  on public.student_visible_tests, public.student_visible_test_questions,
     public.live_quiz_finished_players, public.live_quiz_public_questions
  from anon, authenticated;

-- 2. Community chat is only for signed-in users. The app now reads it
--    through /api/community/messages (server key), so no public reads.
drop policy if exists "Community messages are publicly readable" on public.community_messages;
revoke all on table public.community_messages from anon, authenticated;
do $$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'community_messages') then
    alter publication supabase_realtime drop table public.community_messages;
  end if;
end $$;

-- 3. Trigger/helper functions are not part of the public API.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.validate_live_quiz_player() from public, anon, authenticated;

-- 4. Fixed search_path for functions flagged by the linter.
alter function public.update_live_quiz_template_updated_at() set search_path = public;
alter function public.update_test_attempt_last_seen() set search_path = public;
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('recalculate_live_quiz_player_stats', 'get_live_quiz_leaderboard', 'cleanup_stale_test_attempts')
  loop
    execute format('alter function %s set search_path = public', f.sig);
  end loop;
end $$;

-- 5. Duplicate index.
drop index if exists public.idx_live_quiz_answers_player;

-- 6. RLS policies: evaluate auth.uid() once per query instead of per row,
--    and drop policies that are exact duplicates of another one.
do $$
declare
  p record;
  q text;
  c text;
  stmt text;
begin
  for p in
    select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (coalesce(qual, '') ~ 'auth\.uid\(\)' or coalesce(with_check, '') ~ 'auth\.uid\(\)')
      and coalesce(qual, '') || coalesce(with_check, '') !~* '\(\s*select\s+auth\.uid\(\)'
  loop
    q := regexp_replace(p.qual, 'auth\.uid\(\)', '(select auth.uid())', 'g');
    c := regexp_replace(p.with_check, 'auth\.uid\(\)', '(select auth.uid())', 'g');
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
    stmt := format('create policy %I on %I.%I as %s for %s to %s', p.policyname, p.schemaname, p.tablename,
      p.permissive, p.cmd, array_to_string(array(select quote_ident(r) from unnest(p.roles) r), ', '));
    if q is not null then stmt := stmt || format(' using (%s)', q); end if;
    if c is not null then stmt := stmt || format(' with check (%s)', c); end if;
    execute stmt;
  end loop;

  for p in
    select tablename, policyname
    from (
      select tablename, policyname,
             row_number() over (partition by tablename, cmd, permissive, roles, coalesce(qual, ''), coalesce(with_check, '') order by policyname) as n
      from pg_policies where schemaname = 'public'
    ) d
    where n > 1
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- 7. The app reads tests and live quizzes only through server routes, so the
--    views run with the caller's rights and are not exposed to the public API.
alter view public.student_visible_tests set (security_invoker = true);
alter view public.student_visible_test_questions set (security_invoker = true);
alter view public.live_quiz_finished_players set (security_invoker = true);
alter view public.live_quiz_public_questions set (security_invoker = true);
revoke all on public.student_visible_tests, public.student_visible_test_questions,
  public.live_quiz_finished_players, public.live_quiz_public_questions from anon, authenticated;
