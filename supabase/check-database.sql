-- Checks the database from step 2. Safe to run any time, as often as you like.
--
-- Before the first use, run the whole of
-- supabase/migrations/20261225000000_create_game_tables.sql the same way, once.
--
-- How to use it: in the Supabase dashboard, open SQL Editor, paste this whole
-- file into a new query and click Run. The first row of the result should say
-- PASS, ALL CHECKS.
--
-- It saves test data, tries to break the main rules, and tries to read and write the
-- tables as the browser would. Then it undoes all of it. The only trace is that
-- the automatic ID numbers skip ahead a little.

do $$
declare
  results jsonb := '[]';
  tables text[] := '{questions,accepted_answers,aliases,plays,submissions,verdicts}';
  missing text;
  unlocked text;
  server_lacks text;
  role_name text;
  table_name text;
  action text;
  allowed text;
  rule record;
  broken text;
begin
  select string_agg(t, ', ') into missing
  from unnest(tables) t where to_regclass('public.' || t) is null;

  if missing is not null then
    results := results || jsonb_build_array(jsonb_build_object('ok', false,
      'check', 'The six tables exist',
      'details', 'Missing: ' || missing || '. Run the migration first.'));
  else
    select string_agg(relname, ', ') into unlocked
    from pg_class
    where oid in (select to_regclass('public.' || t) from unnest(tables) t)
      and not relrowsecurity;
    results := results || jsonb_build_array(jsonb_build_object('ok', unlocked is null,
      'check', 'Row level security is on for all six tables',
      'details', coalesce('Off for: ' || unlocked, '')));

    select string_agg(privilege || ' on ' || t, ', ') into server_lacks
    from unnest(tables) t, unnest('{select,insert,update,delete}'::text[]) privilege
    where not has_table_privilege('service_role', 'public.' || t, privilege);
    results := results || jsonb_build_array(jsonb_build_object('ok', server_lacks is null,
      'check', 'The server can use all six tables',
      'details', coalesce('Not allowed: ' || server_lacks,
        'Reading, adding, changing and deleting are all allowed')));

    -- Everything in this inner block is undone when it ends in an error,
    -- which the last line makes sure it does.
    begin
      -- Save test data as the server's role, using a date no real dive has.
      set local role service_role;
      insert into public.questions (prompt, run_date, position)
        values ('Database check 1', '1900-01-01', 1), ('Database check 2', '1900-01-01', 2);
      insert into public.accepted_answers
        (question_id, name, rating, rated_by, is_one_in_a_krillion)
        select id, 'Check answer', 4, 'aaron', true
        from public.questions where run_date = '1900-01-01';
      insert into public.aliases (question_id, accepted_answer_id, alias)
        select question_id, a.id, 'Check alias'
        from public.accepted_answers a join public.questions q on q.id = question_id
        where run_date = '1900-01-01' and position = 1;
      insert into public.plays (anonymous_id, play_date) values ('database-check', '1900-01-01');
      insert into public.submissions
        (play_id, question_id, play_date, typed_text, accepted_answer_id, points, status)
        select p.id, q.id, p.play_date, 'check', a.id, 100, 'accepted'
        from public.plays p
        join public.questions q on q.run_date = p.play_date and q.position = 1
        join public.accepted_answers a on a.question_id = q.id
        where p.play_date = '1900-01-01';
      insert into public.verdicts (question_id, cleaned_text, is_valid)
        select id, 'check', false from public.questions
        where run_date = '1900-01-01' and position = 1;

      if (select count(*) from public.submissions s
          join public.plays p on p.id = s.play_id
          join public.questions q on q.id = s.question_id
          join public.accepted_answers a on a.id = s.accepted_answer_id
          join public.aliases l on l.accepted_answer_id = a.id
          join public.verdicts v on v.question_id = q.id
          where s.play_date = '1900-01-01') <> 1 then
        raise exception 'The test data did not read back correctly';
      end if;
      results := results || jsonb_build_array(jsonb_build_object('ok', true,
        'check', 'Test data saves', 'details', 'Saved and read back as the server'));

      -- Break each rule on purpose. The database must refuse, for the right reason.
      for rule in
        select * from (values
          ('One question per date and position', 'one_question_per_date_and_position',
            'insert into public.questions (prompt, run_date, position)
             values (''Repeat'', ''1900-01-01'', 1)'),
          ('At most one One in a Krillion per question', 'only_one_in_a_krillion_per_question',
            'insert into public.accepted_answers
               (question_id, name, rating, rated_by, is_one_in_a_krillion)
             select id, ''Second'', 4, ''aaron'', true
             from public.questions where run_date = ''1900-01-01'' and position = 1'),
          ('No repeated aliases within a question', 'no_repeated_aliases_within_a_question',
            'insert into public.aliases (question_id, accepted_answer_id, alias)
             select question_id, accepted_answer_id, alias
             from public.aliases where alias = ''Check alias'''),
          ('One play per ID per date', 'one_play_per_player_per_date',
            'insert into public.plays (anonymous_id, play_date)
             values (''database-check'', ''1900-01-01'')'),
          ('Only one accepted submission per question', 'only_one_accepted_answer_per_question',
            'insert into public.submissions
               (play_id, question_id, play_date, typed_text, accepted_answer_id, points, status)
             select play_id, question_id, play_date, typed_text, accepted_answer_id, points, status
             from public.submissions where play_date = ''1900-01-01'''),
          ('One verdict per text and question', 'one_verdict_per_text_and_question',
            'insert into public.verdicts (question_id, cleaned_text, is_valid)
             select id, ''check'', false
             from public.questions where run_date = ''1900-01-01'' and position = 1'),
          ('Answers cannot be linked to the wrong question',
            'submission_and_answer_share_a_question',
            'update public.submissions set accepted_answer_id =
               (select a.id from public.accepted_answers a
                join public.questions q on q.id = a.question_id
                where q.run_date = ''1900-01-01'' and q.position = 2)
             where play_date = ''1900-01-01''')
        ) as rules (name, rule_name, attempt)
      loop
        begin
          execute rule.attempt;
          raise exception 'it was allowed';
        exception when others then
          get stacked diagnostics broken = constraint_name;
          results := results || jsonb_build_array(jsonb_build_object(
            'ok', broken = rule.rule_name,
            'check', rule.name,
            'details', case when broken = rule.rule_name then 'Breaking it was refused'
              else 'Expected a refusal, but: ' || sqlerrm end));
        end;
      end loop;

      -- Try to read and write as the browser would. "where false" touches no rows,
      -- but still needs permission.
      foreach role_name in array array['anon', 'authenticated'] loop
        foreach table_name in array tables loop
          allowed := null;
          foreach action in array array[
            'select 1 from public.%I limit 1',
            'insert into public.%I default values',
            'update public.%I set %I = null where false',
            'delete from public.%I where false'
          ] loop
            begin
              perform set_config('role', role_name, true);
              execute format(action, table_name,
                case table_name when 'plays' then 'score' when 'questions' then 'prompt'
                  else 'question_id' end);
              raise exception 'it was allowed';
            exception when others then
              if sqlerrm not like 'permission denied for table %' then
                allowed := concat_ws(', ', allowed, split_part(action, ' ', 1));
              end if;
            end;
          end loop;
          results := results || jsonb_build_array(jsonb_build_object('ok', allowed is null,
            'check', format('The browser (%s) is refused: %s', role_name, table_name),
            'details', coalesce('NOT refused: ' || allowed,
              'Reading, adding, changing and deleting were all refused')));
        end loop;
      end loop;

      raise exception 'undo the test data';
    exception when others then
      if sqlerrm <> 'undo the test data' then
        results := results || jsonb_build_array(jsonb_build_object('ok', false,
          'check', 'Test data saves', 'details', sqlerrm));
      end if;
    end;
  end if;

  -- Hand the results to the query below, which is what the SQL editor shows.
  perform set_config('wiscrillion.check_results', results::text, false);
end
$$;

with results as (
  select number, (item ->> 'ok')::boolean as ok, item ->> 'check' as name, item ->> 'details' as details
  from jsonb_array_elements(current_setting('wiscrillion.check_results')::jsonb)
    with ordinality as list (item, number)
)
select result, "check", details
from (
  select 0 as number,
    case when bool_and(ok) then 'PASS' else 'FAIL' end as result,
    'ALL CHECKS' as "check",
    count(*) filter (where ok) || ' of ' || count(*) || ' passed' as details
  from results
  union all
  select number, case when ok then 'PASS' else 'FAIL' end, name, details from results
) as report
order by number;
