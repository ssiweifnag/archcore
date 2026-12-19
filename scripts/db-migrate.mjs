// Apply ordered SQL migrations to the explicitly configured DATABASE_URL.
// Never point this command at production until a separately approved cutover.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { getPool, closeDatabase } from "../lib/db/postgres.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATIONS_DIR = path.join(ROOT, "db", "migrations");
const NAME_RE = /^\d{4}_[a-z0-9_]+\.sql$/;
const LOCK_KEY = BigInt("0x41524348434f5245"); // stable ArchCore advisory lock key

async function main() {
  if (process.env.ARCHCORE_DB_TARGET !== "staging" ||
      process.env.ARCHCORE_DB_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY" ||
      !process.env.ARCHCORE_DB_EXPECTED_NAME) {
    throw new Error("Migration blocked. Set ARCHCORE_DB_TARGET=staging, ARCHCORE_DB_CONFIRM=I_UNDERSTAND_STAGING_ONLY and ARCHCORE_DB_EXPECTED_NAME explicitly.");
  }
  const client = await getPool().connect();
  let locked = false;
  try {
    const identity = await client.query("SELECT current_database() AS database");
    if (identity.rows[0].database !== process.env.ARCHCORE_DB_EXPECTED_NAME || !/(staging|test|dev)/i.test(identity.rows[0].database)) {
      throw new Error(`Refusing to migrate database "${identity.rows[0].database}": its name must identify a staging, test or dev database.`);
    }
    await client.query("SELECT pg_advisory_lock($1::bigint)", [LOCK_KEY.toString()]);
    locked = true;
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version text PRIMARY KEY,
      checksum char(64) NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const names = (await fs.readdir(MIGRATIONS_DIR)).filter((name) => NAME_RE.test(name)).sort();
    if (!names.length) throw new Error("No SQL migration files found.");
    const applied = await client.query("SELECT version, checksum FROM schema_migrations");
    const known = new Map(applied.rows.map((row) => [row.version, row.checksum.trim()]));
    for (const name of names) {
      const sql = await fs.readFile(path.join(MIGRATIONS_DIR, name), "utf8");
      const checksum = crypto.createHash("sha256").update(sql).digest("hex");
      if (known.has(name)) {
        if (known.get(name) !== checksum) throw new Error(`Applied migration was modified: ${name}. Add a new migration instead.`);
        console.log(`[db:migrate] already applied ${name}`);
        continue;
      }
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations(version, checksum) VALUES ($1, $2)", [name, checksum]);
        await client.query("COMMIT");
        console.log(`[db:migrate] applied ${name}`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${name} failed: ${err.message}`, { cause: err });
      }
    }
    console.log("[db:migrate] schema is up to date");
  } finally {
    if (locked) {
      try { await client.query("SELECT pg_advisory_unlock($1::bigint)", [LOCK_KEY.toString()]); } catch { /* connection cleanup */ }
    }
    client.release();
    await closeDatabase();
  }
}

main().catch((err) => {
  console.error("[db:migrate] failed:", err.message);
  process.exitCode = 1;
});
