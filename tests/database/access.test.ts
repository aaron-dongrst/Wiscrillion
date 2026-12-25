import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, test } from "vitest";
import { migratedSupabase } from "./supabase-emulator";

const TABLES = {
  questions: "prompt",
  accepted_answers: "name",
  aliases: "alias",
  plays: "score",
  submissions: "points",
  verdicts: "reviewed",
};

const PRIVILEGES = [
  "select",
  "insert",
  "update",
  "delete",
  "truncate",
  "references",
  "trigger",
  "maintain",
];

const SAMPLE_DATA = `
  insert into questions (prompt, run_date, position) values ('Name a lake', '2027-01-01', 1);
  insert into accepted_answers (question_id, name, rating, rated_by)
    select id, 'Lake Mendota', 1, 'aaron' from questions;
  insert into aliases (question_id, accepted_answer_id, alias)
    select question_id, id, 'Mendota' from accepted_answers;
  insert into plays (anonymous_id, play_date) values ('player-1', '2027-01-01');
  insert into submissions
    (play_id, question_id, play_date, typed_text, accepted_answer_id, points, status)
    select plays.id, question_id, play_date, 'mendota', accepted_answers.id, 10, 'accepted'
    from plays, accepted_answers;
  insert into verdicts (question_id, cleaned_text, is_valid, accepted_answer_id)
    select question_id, 'mendotta', true, id from accepted_answers;
`;

// Supabase projects differ: older ones open every new table to these roles, newer ones only when asked.
describe.each([
  { project: "a project that opens new tables automatically", autoGrant: true },
  { project: "a project that does not", autoGrant: false },
])("in $project", ({ autoGrant }) => {
  let db: PGlite;

  beforeAll(async () => {
    db = await migratedSupabase({ autoGrant });
  }, 60_000);
  afterAll(() => db?.close());
  beforeEach(async () => {
    await db.exec("begin");
  });
  afterEach(async () => {
    await db.exec("rollback");
  });

  test("the test covers every table and view there is", async () => {
    const { rows } = await db.query<{ relname: string }>(
      `select relname from pg_class
       where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'v', 'm', 'f')
       order by relname collate "C"`,
    );
    expect(rows.map((row) => row.relname)).toEqual(Object.keys(TABLES).sort());
  });

  test("the server can save, read, change and delete", async () => {
    await db.exec("set local role service_role");
    await db.exec(SAMPLE_DATA);
    for (const [table, column] of Object.entries(TABLES)) {
      expect((await db.query(`select * from ${table}`)).rows).toHaveLength(1);
      expect((await db.query(`update ${table} set ${column} = ${column}`)).affectedRows).toBe(1);
    }
    for (const table of ["submissions", "verdicts", "aliases", "plays", "accepted_answers"]) {
      expect((await db.query(`delete from ${table}`)).affectedRows).toBe(1);
    }
    expect((await db.query("delete from questions")).affectedRows).toBe(1);
  });

  describe.each(["anon", "authenticated"])("the browser role %s", (role) => {
    test.each(Object.entries(TABLES))("cannot read or write %s", async (table, column) => {
      await db.exec(SAMPLE_DATA);
      for (const attempt of [
        `select * from ${table}`,
        `insert into ${table} default values`,
        `update ${table} set ${column} = ${column}`,
        `delete from ${table}`,
        `truncate ${table} cascade`,
      ]) {
        await db.exec(`savepoint attempt; set local role ${role}`);
        await expect(db.exec(attempt), attempt).rejects.toMatchObject({
          code: "42501",
          message: `permission denied for table ${table}`,
        });
        await db.exec("rollback to savepoint attempt");
      }
    });

    test("holds no permission on any table, view or ID counter", async () => {
      const { rows } = await db.query(
        `select relname, privilege from pg_class, unnest($2::text[]) as privilege
         where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'v', 'm', 'f')
           and has_table_privilege($1, oid, privilege)
         union all
         select relname, privilege from pg_class, unnest('{usage,select,update}'::text[]) as privilege
         where relnamespace = 'public'::regnamespace and relkind = 'S'
           and has_sequence_privilege($1, oid, privilege)`,
        [role, PRIVILEGES],
      );
      expect(rows).toEqual([]);
    });

    test("still sees and changes nothing if someone grants access by mistake", async () => {
      await db.exec(SAMPLE_DATA);
      await db.exec(`grant all on all tables in schema public to ${role}`);
      await db.exec(`set local role ${role}`);
      for (const [table, column] of Object.entries(TABLES)) {
        expect((await db.query(`select * from ${table}`)).rows).toEqual([]);
        const update = await db.query(`update ${table} set ${column} = ${column}`);
        expect(update.affectedRows).toBe(0);
      }
      await expect(
        db.exec("insert into questions (prompt) values ('Injected')"),
      ).rejects.toThrow("row-level security");
    });
  });
});
