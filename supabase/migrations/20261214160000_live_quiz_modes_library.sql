-- Live quiz game modes and a shared template library. Safe to run more than once.

-- Game mode of a session (copied from the launch choice) and of a template (its default).
alter table public.live_quizzes
  add column if not exists game_mode text not null default 'classic',
  add column if not exists team_count smallint not null default 2,
  -- Template library: a teacher can share a template so other teachers can copy it.
  add column if not exists is_public boolean not null default false,
  add column if not exists description text,
  add column if not exists subject text,
  add column if not exists grade_level text,
  add column if not exists published_at timestamptz,
  add column if not exists use_count integer not null default 0,
  add column if not exists source_quiz_id uuid references public.live_quizzes(id) on delete set null;

alter table public.live_quizzes drop constraint if exists live_quizzes_game_mode_check;
alter table public.live_quizzes add constraint live_quizzes_game_mode_check
  check (game_mode in ('classic', 'teams', 'confidence', 'climb'));
alter table public.live_quizzes drop constraint if exists live_quizzes_team_count_check;
alter table public.live_quizzes add constraint live_quizzes_team_count_check check (team_count between 2 and 4);
alter table public.live_quizzes drop constraint if exists live_quizzes_library_text_check;
alter table public.live_quizzes add constraint live_quizzes_library_text_check check (
  coalesce(char_length(description), 0) <= 500 and coalesce(char_length(subject), 0) <= 60 and coalesce(char_length(grade_level), 0) <= 40
);

create index if not exists live_quizzes_library_idx
  on public.live_quizzes (published_at desc) where is_public and is_template;

-- Optional explanation shown after each question, so students learn why.
alter table public.live_quiz_questions add column if not exists explanation text;
alter table public.live_quiz_questions drop constraint if exists live_quiz_questions_explanation_check;
alter table public.live_quiz_questions add constraint live_quiz_questions_explanation_check
  check (explanation is null or char_length(explanation) <= 500);

-- Team Clash: the player's team (0-3). Summit Climb: current correct streak.
alter table public.live_quiz_players
  add column if not exists team smallint,
  add column if not exists streak integer not null default 0;

-- Confidence Bet: how much the player wagered (1-3).
alter table public.live_quiz_answers add column if not exists wager smallint;
alter table public.live_quiz_answers drop constraint if exists live_quiz_answers_wager_check;
alter table public.live_quiz_answers add constraint live_quiz_answers_wager_check check (wager is null or wager between 1 and 3);
