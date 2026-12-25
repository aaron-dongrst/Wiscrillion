import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, expect } from "vitest";
import { migratedSupabase } from "./supabase-emulator";

type Row = Record<string, unknown>;

/** One migrated database per test file. Each test's data is rolled back. */
export function testDatabase() {
  let db: PGlite;
  let day = 0;

  beforeAll(async () => {
    db = await migratedSupabase({ autoGrant: false });
  }, 60_000);
  afterAll(() => db?.close());
  beforeEach(async () => {
    await db.exec("begin");
  });
  afterEach(async () => {
    await db.exec("rollback");
  });

  async function add(table: string, row: Row): Promise<Row> {
    const columns = Object.keys(row);
    const places = columns.map((_, i) => `$${i + 1}`);
    const { rows } = await db.query<Row>(
      `insert into ${table} (${columns.join(", ")}) values (${places.join(", ")}) returning *`,
      Object.values(row),
    );
    return rows[0];
  }

  async function change(table: string, saved: Row, row: Row): Promise<Row> {
    const columns = Object.keys(row).map((column, i) => `${column} = $${i + 2}`);
    const { rows } = await db.query<Row>(
      `update ${table} set ${columns.join(", ")} where id = $1 returning *`,
      [saved.id, ...Object.values(row)],
    );
    return rows[0];
  }

  /** Expects the database to refuse, naming the rule (constraint or index) that was broken. */
  async function refused(rule: string, attempt: () => Promise<unknown>) {
    await db.exec("savepoint attempt");
    const outcome = await attempt().then(
      () => "saved",
      (error) =>
        error.code === "23502" ? `${error.column} is required` : (error.constraint ?? error.message),
    );
    await db.exec("rollback to savepoint attempt");
    expect(outcome).toBe(rule);
  }

  /** An approved question. Each one gets its own date unless told otherwise. */
  const question = (row: Row = {}) =>
    add("questions", {
      prompt: "Name a dining hall",
      run_date: new Date(Date.UTC(2027, 0, ++day)),
      position: 1,
      status: "approved",
      ...row,
    });

  const answer = (q: Row, row: Row = {}) =>
    add("accepted_answers", {
      question_id: q.id,
      name: "Gordon Avenue Market",
      rating: 4,
      rated_by: "aaron",
      ...row,
    });

  const play = (q: Row, row: Row = {}) =>
    add("plays", { anonymous_id: "player-1", play_date: q.run_date, ...row });

  const submission = (p: Row, q: Row, row: Row = {}) =>
    add("submissions", {
      play_id: p.id,
      question_id: q.id,
      play_date: p.play_date,
      typed_text: "gordon",
      status: "rejected",
      ...row,
    });

  return { add, change, refused, question, answer, play, submission };
}
