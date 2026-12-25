import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import { afterEach, describe, expect, test } from "vitest";
import { emptySupabase, migratedSupabase } from "./supabase-emulator";

const SCRIPT = readFileSync(
  fileURLToPath(new URL("../../supabase/check-database.sql", import.meta.url)),
  "utf8",
);

type Result = { result: string; check: string; details: string };

let db: PGlite;
afterEach(() => db.close());

/** Runs the script the way the SQL editor does: all at once, showing the last result. */
async function check() {
  const results = await db.exec(SCRIPT);
  return results.at(-1)!.rows as Result[];
}

const failures = (rows: Result[]) => rows.slice(1).filter((row) => row.result === "FAIL");

describe("the check Aaron runs in Supabase", { timeout: 60_000 }, () => {
  test.each([true, false])("passes on a good database (autoGrant: %s)", async (autoGrant) => {
    db = await migratedSupabase({ autoGrant });
    const rows = await check();
    expect(rows[0]).toMatchObject({ result: "PASS", check: "ALL CHECKS" });
    expect(failures(rows)).toEqual([]);
    expect(rows.filter((row) => row.check.includes("browser"))).toHaveLength(12);
  });

  test("leaves saved data and the connection's role as they were, and can run again", async () => {
    db = await migratedSupabase({ autoGrant: true });
    await db.exec("insert into questions (prompt) values ('Real question')");
    await check();
    const rows = await check();
    expect(rows[0].result).toBe("PASS");

    const { rows: counts } = await db.query(`
      select (select count(*)::int from questions) as questions,
        (select count(*)::int from accepted_answers) + (select count(*)::int from aliases)
        + (select count(*)::int from plays) + (select count(*)::int from submissions)
        + (select count(*)::int from verdicts) as others,
        current_user::text as role`);
    expect(counts).toEqual([{ questions: 1, others: 0, role: "postgres" }]);
  });

  test("says to apply the migration when the tables are missing", async () => {
    db = await emptySupabase({ autoGrant: true });
    const rows = await check();
    expect(rows[0].result).toBe("FAIL");
    expect(rows[1].details).toContain("Run the migration first");
  });

  test.each([
    ["grant select on aliases to anon", "The browser (anon) is refused: aliases"],
    ["grant update on plays to authenticated", "The browser (authenticated) is refused: plays"],
    ["alter table verdicts disable row level security", "Row level security is on for all six tables"],
    ["revoke insert on plays from service_role", "The server can use all six tables", "Test data saves"],
    ["revoke update on plays from service_role", "The server can use all six tables"],
    ["revoke delete on verdicts from service_role", "The server can use all six tables"],
    ["drop index only_one_in_a_krillion_per_question", "At most one One in a Krillion per question"],
    [
      "alter table plays drop constraint one_play_per_player_per_date",
      "One play per ID per date",
    ],
  ])("catches: %s", async (damage, ...expected) => {
    db = await migratedSupabase({ autoGrant: false });
    await db.exec(damage);
    const rows = await check();
    expect(rows[0].result).toBe("FAIL");
    expect(failures(rows).map((row) => row.check)).toEqual(expected);
  });
});
