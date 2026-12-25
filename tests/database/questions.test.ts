import { expect, test } from "vitest";
import { testDatabase } from "./helpers";

const { add, change, refused, question } = testDatabase();

test("a question saves with its date and position, as a draft until approved", async () => {
  const draft = await add("questions", {
    prompt: "Name a lake",
    run_date: "2027-01-01",
    position: 7,
  });
  expect(draft).toMatchObject({ prompt: "Name a lake", position: 7, status: "draft" });

  expect(await change("questions", draft, { status: "approved" })).toMatchObject({
    status: "approved",
  });
});

test("a question can wait without a date or position", async () => {
  await add("questions", { prompt: "Name a lake" });
  await add("questions", { prompt: "Name a building" });
});

test("only one question can hold a date and position", async () => {
  const first = await question({ position: 1 });
  await refused("one_question_per_date_and_position", () =>
    question({ run_date: first.run_date, position: 1 }),
  );
  await question({ run_date: first.run_date, position: 2 });
  await question({ position: 1 });
});

test("positions run from 1 to 7", async () => {
  await refused("position_is_1_to_7", () => question({ position: 0 }));
  await refused("position_is_1_to_7", () => question({ position: 8 }));
});

test("a question is either draft or approved", async () => {
  await refused("status_is_draft_or_approved", () => question({ status: "live" }));
  await refused("status is required", () => question({ status: null }));
});

test("a question needs a prompt", async () => {
  await refused("prompt is required", () => question({ prompt: null }));
  await refused("prompt_is_not_blank", () => question({ prompt: "  " }));
});
