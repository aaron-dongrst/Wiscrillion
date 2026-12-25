import { describe, expect, test } from "vitest";
import { testDatabase } from "./helpers";

const { add, change, refused, question, answer } = testDatabase();

describe("accepted answers", () => {
  test("an answer saves with its rating, who rated it and a source", async () => {
    const saved = await add("accepted_answers", {
      question_id: (await question()).id,
      name: "Memorial Union",
      rating: 1,
      rated_by: "aaron",
      source_link: "https://union.wisc.edu",
    });
    expect(saved).toMatchObject({ name: "Memorial Union", rating: 1, rated_by: "aaron" });
    expect(saved).toMatchObject({ is_one_in_a_krillion: false, added_during_play: false });
  });

  test("a new answer rated by the AI during play saves without a source", async () => {
    await answer(await question(), { rating: 2, rated_by: "ai", added_during_play: true });
  });

  test("ratings run from 1 to 4", async () => {
    const q = await question();
    await refused("rating_is_1_to_4", () => answer(q, { rating: 0 }));
    await refused("rating_is_1_to_4", () => answer(q, { rating: 5 }));
    await refused("rating is required", () => answer(q, { rating: null }));
  });

  test("an answer is rated by Aaron or the AI", async () => {
    const q = await question();
    await refused("rated_by_is_aaron_or_ai", () => answer(q, { rated_by: "someone" }));
    await refused("rated_by is required", () => answer(q, { rated_by: null }));
  });

  test("an answer needs a name and a real question", async () => {
    const q = await question();
    await refused("name is required", () => answer(q, { name: null }));
    await refused("name_is_not_blank", () => answer(q, { name: " " }));
    await refused("question_id is required", () => answer({ id: null }));
    await refused("answer_belongs_to_a_question", () => answer({ id: 999999 }));
  });

  test("an answer is always marked as from play or not, and as the One in a Krillion or not", async () => {
    const q = await question();
    await refused("added_during_play is required", () => answer(q, { added_during_play: null }));
    await refused("is_one_in_a_krillion is required", () =>
      answer(q, { is_one_in_a_krillion: null }),
    );
  });

  test("a question lists each answer once, ignoring case", async () => {
    const q = await question();
    await answer(q, { name: "Bascom Hall" });
    await refused("no_repeated_names_within_a_question", () => answer(q, { name: "bascom hall" }));
    await answer(await question(), { name: "Bascom Hall" });
  });
});

describe("One in a Krillion", () => {
  const krillion = { rating: 4, is_one_in_a_krillion: true };

  test("each question has at most one", async () => {
    const q = await question();
    await answer(q, { name: "A", ...krillion });
    await refused("only_one_in_a_krillion_per_question", () =>
      answer(q, { name: "B", ...krillion }),
    );
    await answer(q, { name: "C", rating: 4 });
    await answer(q, { name: "D", rating: 4 });
    await answer(await question(), krillion);
  });

  test("it must be a Deep Cut", async () => {
    const q = await question();
    for (const rating of [1, 2, 3]) {
      await refused("one_in_a_krillion_is_a_deep_cut", () => answer(q, { ...krillion, rating }));
    }
  });

  test("the AI's drafted Deep Cuts can be picked, but not a new answer from play", async () => {
    const q = await question();
    await refused("one_in_a_krillion_is_not_from_play", () =>
      answer(q, { ...krillion, rated_by: "ai", added_during_play: true }),
    );
    await answer(q, { ...krillion, rated_by: "ai" });
  });

  test("Aaron can correct a rating, or move the pick to another Deep Cut", async () => {
    const q = await question();
    const first = await answer(q, { name: "A", ...krillion });
    const second = await answer(q, { name: "B", rated_by: "ai" });

    await refused("one_in_a_krillion_is_a_deep_cut", () =>
      change("accepted_answers", first, { rating: 3 }),
    );
    await change("accepted_answers", first, { rating: 3, is_one_in_a_krillion: false });
    await change("accepted_answers", second, { rated_by: "aaron", is_one_in_a_krillion: true });
  });
});

describe("aliases", () => {
  const alias = (q: Record<string, unknown>, a: Record<string, unknown>, text: string | null) =>
    add("aliases", { question_id: q.id, accepted_answer_id: a.id, alias: text });

  test("an answer can have several", async () => {
    const q = await question();
    const terrace = await answer(q, { name: "Memorial Union Terrace" });
    expect(await alias(q, terrace, "the Terrace")).toMatchObject({ alias: "the Terrace" });
    await alias(q, terrace, "Union Terrace");
  });

  test("they do not repeat within a question, ignoring case", async () => {
    const q = await question();
    const a = await answer(q, { name: "A" });
    const b = await answer(q, { name: "B" });
    await alias(q, a, "the Terrace");
    await refused("no_repeated_aliases_within_a_question", () => alias(q, a, "the Terrace"));
    await refused("no_repeated_aliases_within_a_question", () => alias(q, b, "The Terrace"));

    const other = await question();
    await alias(other, await answer(other), "the Terrace");
  });

  test("they need text", async () => {
    const q = await question();
    const a = await answer(q);
    await refused("alias is required", () => alias(q, a, null));
    await refused("alias_is_not_blank", () => alias(q, a, " "));
  });

  test("they cannot point to another question's answer, or to none", async () => {
    const q = await question();
    const elsewhere = await answer(await question());
    await refused("alias_and_answer_share_a_question", () => alias(q, elsewhere, "x"));
    await refused("accepted_answer_id is required", () => alias(q, { id: null }, "x"));
    await refused("question_id is required", () => alias({ id: null }, elsewhere, "x"));
  });
});

describe("verdicts", () => {
  const verdict = (q: Record<string, unknown>, row: Record<string, unknown> = {}) =>
    add("verdicts", { question_id: q.id, cleaned_text: "gordon", is_valid: false, ...row });

  test("valid and invalid verdicts save, not yet reviewed", async () => {
    const q = await question();
    const a = await answer(q);
    expect(await verdict(q)).toMatchObject({ is_valid: false, reviewed: false });
    const valid = await verdict(q, {
      cleaned_text: "gordons",
      is_valid: true,
      accepted_answer_id: a.id,
    });
    expect(valid).toMatchObject({ is_valid: true, accepted_answer_id: a.id });
  });

  test("there is one per text and question", async () => {
    const q = await question();
    await verdict(q);
    await refused("one_verdict_per_text_and_question", () => verdict(q));
    await verdict(q, { cleaned_text: "union" });
    await verdict(await question());
  });

  test("a valid verdict names its answer, and an invalid one has none", async () => {
    const q = await question();
    const a = await answer(q);
    await refused("valid_verdicts_have_an_answer", () => verdict(q, { is_valid: true }));
    await refused("valid_verdicts_have_an_answer", () =>
      verdict(q, { is_valid: false, accepted_answer_id: a.id }),
    );
  });

  test("the answer must belong to the same question", async () => {
    const elsewhere = await answer(await question());
    const q = await question();
    await refused("verdict_and_answer_share_a_question", () =>
      verdict(q, { is_valid: true, accepted_answer_id: elsewhere.id }),
    );
  });

  test("a verdict needs a real question, text, a ruling and a reviewed mark", async () => {
    const q = await question();
    await refused("question_id is required", () => verdict({ id: null }));
    await refused("verdict_belongs_to_a_question", () => verdict({ id: 999999 }));
    await refused("cleaned_text is required", () => verdict(q, { cleaned_text: null }));
    await refused("is_valid is required", () => verdict(q, { is_valid: null }));
    await refused("reviewed is required", () => verdict(q, { reviewed: null }));
  });

  test("Aaron can overturn a verdict either way", async () => {
    const q = await question();
    const a = await answer(q);
    const saved = await verdict(q);
    const overturned = { is_valid: true, accepted_answer_id: a.id, reviewed: true };
    expect(await change("verdicts", saved, overturned)).toMatchObject(overturned);
    await change("verdicts", saved, { is_valid: false, accepted_answer_id: null });
  });
});
