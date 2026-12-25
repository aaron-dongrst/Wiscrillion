-- The six game tables and their rules, from the Database section of docs/spec.md.
-- Each rule has a plain name, which is what Supabase shows when it refuses a change.

create table public.questions (
  id bigint generated always as identity primary key,
  prompt text not null
    constraint prompt_is_not_blank check (btrim(prompt) <> ''),
  -- Can be left empty until the question is scheduled.
  run_date date,
  position smallint
    constraint position_is_1_to_7 check (position between 1 and 7),
  status text not null default 'draft'
    constraint status_is_draft_or_approved check (status in ('draft', 'approved')),
  constraint one_question_per_date_and_position unique (run_date, position)
);
