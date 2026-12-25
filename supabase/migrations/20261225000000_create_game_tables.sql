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
  constraint one_question_per_date_and_position unique (run_date, position),
  -- Lets plays and submissions check that a question is from their dive.
  unique (id, run_date)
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

create table public.plays (
  id bigint generated always as identity primary key,
  anonymous_id text not null
    constraint anonymous_id_is_not_blank check (btrim(anonymous_id) <> ''),
  -- The Madison date of the dive. No default, because the database's clock runs on UTC.
  play_date date not null,
  -- Empty once the dive is finished.
  current_question_id bigint,
  question_started_at timestamptz,
  score smallint not null default 0
    constraint score_is_0_to_700 check (score between 0 and 700),
  constraint one_play_per_player_per_date unique (anonymous_id, play_date),
  constraint current_question_has_a_start_time
    check (current_question_id is null or question_started_at is not null),
  constraint current_question_is_from_this_dive
    foreign key (current_question_id, play_date)
    references public.questions (id, run_date),
  -- Lets submissions check that they share a date with their play.
  unique (id, play_date)
);

create table public.submissions (
  id bigint generated always as identity primary key,
  play_id bigint not null,
  question_id bigint not null,
  -- Repeated from the play, so a question from another day's dive can't be linked.
  play_date date not null,
  typed_text text not null,
  accepted_answer_id bigint,
  -- The points when the answer was accepted. Later corrections don't change them.
  points smallint not null default 0,
  -- pending: still to be judged. ignored: another answer was accepted first.
  status text not null
    constraint status_is_known
    check (status in ('accepted', 'rejected', 'pending', 'ignored')),
  constraint accepted_means_matched check (
    case status
      when 'accepted' then accepted_answer_id is not null
      when 'rejected' then accepted_answer_id is null
      when 'pending' then accepted_answer_id is null
      else true
    end
  ),
  constraint points_match_a_tier check (
    case status when 'accepted' then points in (10, 30, 60, 85, 100) else points = 0 end
  ),
  constraint submission_and_play_share_a_date
    foreign key (play_id, play_date) references public.plays (id, play_date),
  constraint submission_and_question_share_a_date
    foreign key (question_id, play_date) references public.questions (id, run_date),
  constraint submission_and_answer_share_a_question
    foreign key (accepted_answer_id, question_id)
    references public.accepted_answers (id, question_id)
);
create unique index only_one_accepted_answer_per_question
  on public.submissions (play_id, question_id) where status = 'accepted';
create index submissions_by_play on public.submissions (play_id, question_id);

-- Only the server can use these tables. Two locks keep the browser out.

-- Lock 1: the browser's roles hold no permissions, and the server's role holds
-- what it needs. Both are spelled out because Supabase's defaults vary by project.
revoke all on table
  public.questions, public.accepted_answers, public.aliases,
  public.plays, public.submissions, public.verdicts
  from public, anon, authenticated;
revoke all on sequence
  public.questions_id_seq, public.accepted_answers_id_seq, public.aliases_id_seq,
  public.plays_id_seq, public.submissions_id_seq, public.verdicts_id_seq
  from public, anon, authenticated;
grant select, insert, update, delete on table
  public.questions, public.accepted_answers, public.aliases,
  public.plays, public.submissions, public.verdicts
  to service_role;

-- Lock 2: row level security with no policies shows those roles nothing, even if
-- someone grants them access by mistake. The server's role is exempt from it.
alter table public.questions enable row level security;
alter table public.accepted_answers enable row level security;
alter table public.aliases enable row level security;
alter table public.plays enable row level security;
alter table public.submissions enable row level security;
alter table public.verdicts enable row level security;
