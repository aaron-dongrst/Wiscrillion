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

create table public.accepted_answers (
  id bigint generated always as identity primary key,
  question_id bigint not null
    constraint answer_belongs_to_a_question references public.questions (id),
  name text not null
    constraint name_is_not_blank check (btrim(name) <> ''),
  rating smallint not null
    constraint rating_is_1_to_4 check (rating between 1 and 4),
  rated_by text not null
    constraint rated_by_is_aaron_or_ai check (rated_by in ('aaron', 'ai')),
  -- True only for new answers the AI judge adds while people play.
  added_during_play boolean not null default false,
  is_one_in_a_krillion boolean not null default false,
  source_link text,
  constraint one_in_a_krillion_is_a_deep_cut
    check (not is_one_in_a_krillion or rating = 4),
  constraint one_in_a_krillion_is_not_from_play
    check (not is_one_in_a_krillion or not added_during_play),
  -- Lets the tables below check that an answer goes with their question.
  unique (id, question_id)
);
create unique index only_one_in_a_krillion_per_question
  on public.accepted_answers (question_id) where is_one_in_a_krillion;
create unique index no_repeated_names_within_a_question
  on public.accepted_answers (question_id, lower(btrim(name)));

create table public.aliases (
  id bigint generated always as identity primary key,
  question_id bigint not null,
  accepted_answer_id bigint not null,
  alias text not null
    constraint alias_is_not_blank check (btrim(alias) <> ''),
  constraint alias_and_answer_share_a_question
    foreign key (accepted_answer_id, question_id)
    references public.accepted_answers (id, question_id)
);
create unique index no_repeated_aliases_within_a_question
  on public.aliases (question_id, lower(btrim(alias)));

create table public.verdicts (
  id bigint generated always as identity primary key,
  question_id bigint not null
    constraint verdict_belongs_to_a_question references public.questions (id),
  cleaned_text text not null,
  is_valid boolean not null,
  accepted_answer_id bigint,
  reviewed boolean not null default false,
  constraint one_verdict_per_text_and_question unique (question_id, cleaned_text),
  constraint valid_verdicts_have_an_answer
    check (is_valid = (accepted_answer_id is not null)),
  constraint verdict_and_answer_share_a_question
    foreign key (accepted_answer_id, question_id)
    references public.accepted_answers (id, question_id)
);
