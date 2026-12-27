-- The API authenticates the account or verifies the signed guest cookie.
-- Only service_role may pass those verified identities to this function.
begin;

create or replace function public.submit_live_answer_v1(
  p_quiz uuid, p_question uuid, p_player uuid, p_user uuid, p_guest uuid,
  p_answer text, p_wager integer, p_ridge boolean, p_tap_ms bigint, p_reveal_ms integer
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  room public.live_quizzes%rowtype;
  player public.live_quiz_players%rowtype;
  question public.live_quiz_questions%rowtype;
  pick public.live_quiz_answers%rowtype;
  start_ms bigint;
  limit_ms integer;
  elapsed integer;
  right_pick boolean;
  next_streak integer;
  bet integer;
  fast boolean;
  delta integer;
  saved boolean := false;
begin
  -- Concurrent students can share the room lock. A transition waits for
  -- accepted answers to commit before it can count misses or reveal results.
  select * into room from public.live_quizzes where id = p_quiz for share;
  if not found then
    return jsonb_build_object('status',404,'error','Live quiz not found.');
  end if;

  -- Serialize retries for this player only. Check ownership before returning
  -- any stored pick, even on a retry after the teacher closed the round.
  select * into player from public.live_quiz_players
    where id = p_player and quiz_id = p_quiz for update;
  if not found then
    return jsonb_build_object('status',404,'error','Player session not found.');
  end if;
  if (player.student_id is not null and player.student_id is distinct from p_user)
     or (player.student_id is null and player.id is distinct from p_guest) then
    return jsonb_build_object('status',403,'error','Player session does not belong to you. Rejoin the game to answer.');
  end if;

  select * into pick from public.live_quiz_answers
    where quiz_id = p_quiz and question_id = p_question and player_id = p_player;
  if not found then
    if p_answer is null or p_answer not in ('A','B','C','D') or p_tap_ms is null then
      return jsonb_build_object('status',400,'error','A valid answer and tap time are required.');
    end if;
    start_ms := floor(extract(epoch from room.question_started_at) * 1000)::bigint
      + case when room.status = 'question_reveal' then p_reveal_ms else 0 end;
    if start_ms is null or room.status not in ('answering','question_reveal') or p_tap_ms < start_ms - 300 then
      return jsonb_build_object('status',409,'error','Answers are closed.');
    end if;
    select * into question from public.live_quiz_questions
      where id = p_question and quiz_id = p_quiz and question_order = room.current_question;
    if not found then
      return jsonb_build_object('status',409,'error','This question is no longer active.');
    end if;

    limit_ms := greatest(1,coalesce(nullif(question.time_limit_seconds,0),30)) * 1000;
    if p_tap_ms > start_ms + limit_ms + 1500 then
      return jsonb_build_object('status',409,'error','Time is up for this question.');
    end if;
    elapsed := least(limit_ms,greatest(0,p_tap_ms - start_ms));
    right_pick := p_answer = upper(btrim(coalesce(question.correct_answer,'')));
    next_streak := case when right_pick then greatest(0,player.streak) + 1 else 0 end;

    -- Keep in sync with scoreAnswer in lib/quiz/live-modes.ts. The SQL
    -- integration tests compare saved scores with the client previews.
    case room.game_mode
      when 'teams' then
        delta := case when right_pick then 100 + floor(0.5 + (1 - elapsed::float8 / limit_ms) * 50)::int else 0 end;
      when 'confidence' then
        bet := case when p_wager in (2,3) then p_wager else 1 end;
        delta := case when right_pick then 100 * bet when player.streak >= 2 then 0 else -50 * (bet - 1) end;
      when 'climb' then
        fast := elapsed <= limit_ms * 0.4;
        delta := case
          when not right_pick then case when p_ridge then -2 else -1 end
          when p_ridge then case when fast then 4 else 1 end
          when fast then 3 else 2 end;
        if next_streak >= 3 then delta := delta + 1; end if;
      else
        delta := case when right_pick then 1 else 0 end;
    end case;
    delta := greatest(-coalesce(player.score,0),delta);

    insert into public.live_quiz_answers
      (quiz_id,question_id,player_id,answer,correct,response_time_ms,points_earned,wager)
      values (p_quiz,p_question,p_player,p_answer,right_pick,elapsed,delta,bet)
      returning * into strict pick;
    update public.live_quiz_players set
      score = coalesce(player.score,0) + delta,
      correct_answers = coalesce(player.correct_answers,0) + right_pick::int,
      total_response_time_ms = coalesce(player.total_response_time_ms,0) + elapsed,
      streak = next_streak
      where id = p_player and quiz_id = p_quiz
      returning * into strict player;
    saved := true;
  end if;

  return jsonb_build_object(
    'saved',saved,
    'answer',jsonb_build_object('answer',pick.answer,'correct',pick.correct,'response_time_ms',pick.response_time_ms,
      'points_earned',pick.points_earned,'wager',pick.wager),
    'player',jsonb_build_object('id',player.id,'nickname',player.nickname,'score',player.score,
      'correct_answers',player.correct_answers,'total_response_time_ms',player.total_response_time_ms,
      'streak',player.streak,'team',player.team)
  );
end;
$$;

revoke all on function public.submit_live_answer_v1(uuid,uuid,uuid,uuid,uuid,text,integer,boolean,bigint,integer)
  from public, anon, authenticated;
grant execute on function public.submit_live_answer_v1(uuid,uuid,uuid,uuid,uuid,text,integer,boolean,bigint,integer)
  to service_role;
notify pgrst, 'reload schema';
commit;
