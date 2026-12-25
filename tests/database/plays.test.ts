import { describe, expect, test } from "vitest";
import { testDatabase } from "./helpers";

const { add, change, refused, question, answer, play, submission } = testDatabase();

describe("plays", () => {
  test("a play saves the player, the date and when the current question started", async () => {
    const q = await question();
    const started = new Date("2027-01-01T18:00:00Z");
    const saved = await play(q, { current_question_id: q.id, question_started_at: started });
    expect(saved).toMatchObject({
      anonymous_id: "player-1",
      current_question_id: q.id,
      question_started_at: started,
      score: 0,
    });
  });

  test("it can move to the next question, then finish with a score", async () => {
    const q = await question({ position: 1 });
    const next = await question({ run_date: q.run_date, position: 2 });
    const p = await play(q, { current_question_id: q.id, question_started_at: new Date() });
    await change("plays", p, { current_question_id: next.id, question_started_at: new Date() });
    await change("plays", p, { current_question_id: null, score: 700 });
  });

  test("a player gets one play per date", async () => {
    const q = await question();
    await play(q);
    await refused("one_play_per_player_per_date", () => play(q));
    await play(q, { anonymous_id: "player-2" });
    await play(await question());
  });

  test("a score stays between 0 and 700", async () => {
    const q = await question();
    await refused("score_is_0_to_700", () => play(q, { score: -1 }));
    await refused("score_is_0_to_700", () => play(q, { score: 701 }));
    await refused("score is required", () => play(q, { score: null }));
  });

  test("a play needs a player and a date", async () => {
    const q = await question();
    await refused("anonymous_id is required", () => play(q, { anonymous_id: null }));
    await refused("anonymous_id_is_not_blank", () => play(q, { anonymous_id: "" }));
    await refused("play_date is required", () => play(q, { play_date: null }));
  });

  test("a current question must have a start time", async () => {
    const q = await question();
    await refused("current_question_has_a_start_time", () =>
      play(q, { current_question_id: q.id }),
    );
  });

  test("the current question must be from that day's dive", async () => {
    const q = await question();
    const otherDay = await question();
    await refused("current_question_is_from_this_dive", () =>
      play(q, { current_question_id: otherDay.id, question_started_at: new Date() }),
    );
  });
});

describe("submissions", () => {
  test("players can retry, but only the first accepted answer is locked in", async () => {
    const q = await question({ position: 1 });
    const a = await answer(q, { name: "A", rating: 1 });
    const b = await answer(q, { name: "B", rating: 4 });
    const p = await play(q);
    await submission(p, q);
    await submission(p, q);
    await submission(p, q, { status: "accepted", accepted_answer_id: a.id, points: 10 });
    await refused("only_one_accepted_answer_per_question", () =>
      submission(p, q, { status: "accepted", accepted_answer_id: b.id, points: 85 }),
    );

    // The same player's next question, and another player, are separate.
    const next = await question({ run_date: q.run_date, position: 2 });
    const c = await answer(next);
    await submission(p, next, { status: "accepted", accepted_answer_id: c.id, points: 85 });
    const other = await play(q, { anonymous_id: "player-2" });
    await submission(other, q, { status: "accepted", accepted_answer_id: a.id, points: 10 });
  });

  test("a pending answer can be judged later", async () => {
    const q = await question();
    const a = await answer(q);
    const p = await play(q);
    const first = await submission(p, q, { status: "pending" });
    const second = await submission(p, q, { status: "pending" });
    expect(first).toMatchObject({ status: "pending", accepted_answer_id: null, points: 0 });

    const accepted = { status: "accepted", accepted_answer_id: a.id, points: 85 };
    await change("submissions", first, accepted);
    await refused("only_one_accepted_answer_per_question", () =>
      change("submissions", second, accepted),
    );
    // Anything still being judged after that is ignored.
    await change("submissions", second, { status: "ignored" });
    await submission(p, q, { status: "ignored", accepted_answer_id: a.id });
  });

  test("a status is accepted, rejected, pending or ignored", async () => {
    const q = await question();
    const p = await play(q);
    await refused("status_is_known", () => submission(p, q, { status: "wrong" }));
    await refused("status is required", () => submission(p, q, { status: null }));
  });

  test("an accepted answer has a match and one of the five tiers' points", async () => {
    const q = await question();
    const a = await answer(q);
    const p = await play(q);
    const accepted = { status: "accepted", accepted_answer_id: a.id };
    await refused("accepted_means_matched", () =>
      submission(p, q, { status: "accepted", points: 10 }),
    );
    for (const points of [0, 11, 700]) {
      await refused("points_match_a_tier", () => submission(p, q, { ...accepted, points }));
    }
    const saved = await submission(p, q, { ...accepted, points: 10 });
    for (const points of [30, 60, 85, 100]) await change("submissions", saved, { points });
  });

  test("anything not accepted scores 0, and has no match while rejected or pending", async () => {
    const q = await question();
    const a = await answer(q);
    const p = await play(q);
    for (const status of ["rejected", "pending", "ignored"]) {
      await refused("points_match_a_tier", () => submission(p, q, { status, points: 10 }));
    }
    for (const status of ["rejected", "pending"]) {
      await refused("accepted_means_matched", () =>
        submission(p, q, { status, accepted_answer_id: a.id }),
      );
    }
  });

  test("the match must belong to the same question", async () => {
    const q = await question({ position: 1 });
    const next = await question({ run_date: q.run_date, position: 2 });
    const elsewhere = await answer(next);
    const p = await play(q);
    await refused("submission_and_answer_share_a_question", () =>
      submission(p, q, { status: "accepted", accepted_answer_id: elsewhere.id, points: 85 }),
    );
  });

  test("the play and the question must be from the same day's dive", async () => {
    const q = await question();
    const otherDay = await question();
    const p = await play(q);
    await refused("submission_and_question_share_a_date", () => submission(p, otherDay));
    await refused("submission_and_play_share_a_date", () =>
      submission(p, otherDay, { play_date: otherDay.run_date }),
    );
  });

  test("a submission needs its play, question, date, text and points", async () => {
    const q = await question();
    const p = await play(q);
    for (const column of ["play_id", "question_id", "play_date", "typed_text", "points"]) {
      await refused(`${column} is required`, () => submission(p, q, { [column]: null }));
    }
  });

  test("correcting a rating does not disturb points already saved", async () => {
    const q = await question();
    const a = await answer(q, { rating: 4 });
    const p = await play(q);
    const saved = await submission(p, q, {
      status: "accepted",
      accepted_answer_id: a.id,
      points: 85,
    });
    await change("accepted_answers", a, { rating: 2 });
    expect(await change("submissions", saved, { typed_text: "Gordon" })).toMatchObject({
      points: 85,
    });
  });
});

test("a question that has been played cannot be moved to another date", async () => {
  const q = await question();
  await submission(await play(q), q);
  await refused("submission_and_question_share_a_date", () =>
    change("questions", q, { run_date: "2030-01-01" }),
  );
  await change("questions", q, { prompt: "Name a dining hall on campus" });
  await add("questions", { prompt: "Unplayed", run_date: "2030-01-01", position: 1 });
});
