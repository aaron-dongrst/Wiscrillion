import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const MIGRATIONS = fileURLToPath(new URL("../../supabase/migrations/", import.meta.url));

/**
 * Copies the parts of a hosted Supabase project that decide who can touch a table.
 * As on Supabase, "postgres" is an ordinary role that owns the tables, not a superuser.
 */
const SUPABASE_ROLES = `
  create role supabase_admin superuser login;
  set session authorization supabase_admin;
  alter role postgres rename to bootstrap_superuser;
  create role postgres login createdb createrole bypassrls;
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;
  grant anon, authenticated, service_role to postgres;
  grant all on schema public to postgres;
  grant usage on schema public to anon, authenticated, service_role;
`;

/** Supabase's older default: every new table is opened to all three API roles. */
const OLD_DEFAULT_GRANTS = `
  alter default privileges for role postgres in schema public
    grant all on tables to anon, authenticated, service_role;
  alter default privileges for role postgres in schema public
    grant all on sequences to anon, authenticated, service_role;
  alter default privileges for role postgres in schema public
    grant all on functions to anon, authenticated, service_role;
`;

/** An empty Supabase-like database, connected as "postgres" like the dashboard's SQL editor. */
export async function emptySupabase({ autoGrant }: { autoGrant: boolean }) {
  const db = await PGlite.create();
  await db.exec(SUPABASE_ROLES);
  if (autoGrant) await db.exec(OLD_DEFAULT_GRANTS);
  await db.exec("set session authorization postgres");
  return db;
}

/** The same database with the real migration files applied, in order. */
export async function migratedSupabase(options: { autoGrant: boolean }) {
  const db = await emptySupabase(options);
  const files = readdirSync(MIGRATIONS).filter((name) => name.endsWith(".sql"));
  for (const file of files.sort()) {
    await db.exec(readFileSync(MIGRATIONS + file, "utf8"));
  }
  return db;
}
