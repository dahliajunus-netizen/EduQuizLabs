-- WYIE feature batch:
--   * complex multiple choice questions (multiple_select)
--   * optional CBT mode for tests (tab-switch warnings, auto-submit)
--   * parent role with student-shared link codes
--   * feedback and suggestions for teachers and the platform team
--   * extra indexes for faster dashboards and community chat moderation
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- 1. Complex multiple choice
-- ---------------------------------------------------------------------------
-- multiple_select stores the correct letters, comma separated and sorted,
-- in correct_answer (for example 'A,C'). Scoring is all-or-nothing.
alter table public.test_questions
  drop constraint if exists test_questions_question_type_check;

alter table public.test_questions
  add constraint test_questions_question_type_check
  check (question_type in ('multiple_choice', 'multiple_select', 'true_false', 'fill_blank', 'matching'));

-- ---------------------------------------------------------------------------
-- 2. CBT mode
-- ---------------------------------------------------------------------------
alter table public.tests
  add column if not exists cbt_enabled boolean not null default false;

alter table public.test_attempts
  add column if not exists cbt_violations integer not null default 0,
  add column if not exists cbt_last_violation_at timestamptz;

-- ---------------------------------------------------------------------------
-- 3. Parent role
-- ---------------------------------------------------------------------------
-- Allow 'parent' as a role. NOT VALID keeps existing rows untouched.
alter table public.users drop constraint if exists users_role_check;
alter table public.users
  add constraint users_role_check
  check (role is null or role in ('student', 'teacher', 'parent', 'admin')) not valid;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.users (
    id,
    full_name,
    email,
    age,
    birthday,
    country,
    role
  )
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.email,
    nullif(new.raw_user_meta_data ->> 'age', '')::smallint,
    nullif(new.raw_user_meta_data ->> 'birthday', '')::date,
    coalesce(new.raw_user_meta_data ->> 'country', ''),
    case lower(coalesce(new.raw_user_meta_data ->> 'role', 'student'))
      when 'teacher' then 'teacher'
      when 'parent' then 'parent'
      else 'student'
    end
  )
  on conflict (id) do update set
    full_name = excluded.full_name,
    email = excluded.email,
    age = excluded.age,
    birthday = excluded.birthday,
    country = excluded.country,
    role = excluded.role;

  return new;
end;
$$;

-- One shareable code per student. A parent enters it to link accounts.
create table if not exists public.parent_link_codes (
  student_id uuid primary key references public.users(id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z0-9]{8}$'),
  created_at timestamptz not null default now()
);

create table if not exists public.parent_students (
  parent_id uuid not null references public.users(id) on delete cascade,
  student_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (parent_id, student_id)
);

create index if not exists parent_students_student_idx on public.parent_students (student_id);

-- ---------------------------------------------------------------------------
-- 4. Feedback and suggestions
-- ---------------------------------------------------------------------------
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete set null,
  sender_name text not null default '',
  sender_role text not null,
  recipient text not null check (recipient in ('platform', 'teacher')),
  teacher_id uuid references public.users(id) on delete cascade,
  class_code text,
  category text not null default 'suggestion' check (category in ('suggestion', 'bug', 'praise', 'other')),
  rating smallint check (rating is null or rating between 1 and 5),
  message text not null check (char_length(message) between 3 and 2000),
  status text not null default 'new' check (status in ('new', 'read')),
  created_at timestamptz not null default now(),
  check (recipient = 'platform' or teacher_id is not null)
);

create index if not exists feedback_teacher_created_idx on public.feedback (teacher_id, created_at desc);
create index if not exists feedback_recipient_created_idx on public.feedback (recipient, created_at desc);
create index if not exists feedback_user_created_idx on public.feedback (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Lock new tables: only the server (service_role) may read or write them.
-- ---------------------------------------------------------------------------
alter table public.parent_link_codes enable row level security;
alter table public.parent_students enable row level security;
alter table public.feedback enable row level security;

revoke all on table public.parent_link_codes from anon, authenticated;
revoke all on table public.parent_students from anon, authenticated;
revoke all on table public.feedback from anon, authenticated;

grant select, insert, update, delete on table public.parent_link_codes to service_role;
grant select, insert, update, delete on table public.parent_students to service_role;
grant select, insert, update, delete on table public.feedback to service_role;

-- ---------------------------------------------------------------------------
-- 5. Performance
-- ---------------------------------------------------------------------------
create index if not exists community_messages_user_created_idx
  on public.community_messages (user_id, created_at desc);
create index if not exists student_classes_student_code_idx
  on public.student_classes (student_id, code);
create index if not exists teacher_classes_teacher_code_idx
  on public.teacher_classes (teacher_id, code);
create index if not exists tests_class_code_idx
  on public.tests (class_code);
create index if not exists test_submissions_student_idx
  on public.test_submissions (student_id);
