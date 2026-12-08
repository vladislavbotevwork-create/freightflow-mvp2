import { Client } from "pg";
import fs from "node:fs";
import path from "node:path";

const ADMIN_URL = process.env.TEST_PG_ADMIN_URL ?? "postgres://postgres:postgres@localhost:5432/postgres";
const DB = "ff_rls_test";

export async function freshDatabase(): Promise<Client> {
  const admin = new Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`drop database if exists ${DB} with (force)`);
  await admin.query(`create database ${DB}`);
  await admin.end();
  const url = ADMIN_URL.replace(/\/[^/]*$/, `/${DB}`);
  const db = new Client({ connectionString: url });
  await db.connect();
  const root = path.resolve(__dirname, "..");
  await db.query(fs.readFileSync(path.join(root, "tests/supabase_shim.sql"), "utf8"));
  for (const f of fs.readdirSync(path.join(root, "migrations")).sort()) {
    await db.query(fs.readFileSync(path.join(root, "migrations", f), "utf8"));
  }
  return db;
}

/** Run fn as an authenticated user (or anon when userId is null), inside a savepointed transaction. */
export async function as<T>(db: Client, userId: string | null, fn: () => Promise<T>): Promise<T> {
  await db.query("begin");
  try {
    await db.query(`set local role ${userId ? "authenticated" : "anon"}`);
    await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? ""]);
    const r = await fn();
    await db.query("commit");
    return r;
  } catch (e) {
    await db.query("rollback");
    throw e;
  }
}

export async function createUser(db: Client, email: string): Promise<string> {
  const r = await db.query(`insert into auth.users(email) values ($1) returning id`, [email]);
  return r.rows[0].id;
}
