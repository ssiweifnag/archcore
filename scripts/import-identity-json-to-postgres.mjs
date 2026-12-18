// Import legacy users.json into normalized PostgreSQL identity tables.
// Dry-run is the default. Apply is restricted to an explicitly named staging DB.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { RUNTIME_DIR } from "../lib/store.mjs";
import { withTransaction, closeDatabase } from "../lib/db/postgres.mjs";

const APPLY = process.argv.includes("--apply");
const EXPECTED_NAME = process.env.ARCHCORE_DB_EXPECTED_NAME || "";
const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");

function iso(value, fallback) {
  const date = value ? new Date(value) : new Date(fallback);
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid legacy timestamp: ${value}`);
  return date.toISOString();
}

async function main() {
  const raw = await fs.readFile(path.join(RUNTIME_DIR, "users.json"), "utf8");
  const users = JSON.parse(raw);
  if (!Array.isArray(users)) throw new Error("users.json must contain an array.");
  const sourceHash = hash(raw);
  const normalized = users.map((user) => {
    if (!user || typeof user.id !== "string" || typeof user.username !== "string" ||
        typeof user.salt !== "string" || typeof user.hash !== "string") {
      throw new Error("A legacy user is missing id, username, salt or hash.");
    }
    const role = user.role === "owner" ? "owner" : "user";
    const credits = Number.isFinite(user.credits) ? Math.max(0, Math.trunc(user.credits)) : 0;
    const metadata = {
      migration_source_sha256: sourceHash,
      legacy_ledger: Array.isArray(user.ledger) ? user.ledger : [],
      ...(user.disabledBy ? { disabledBy: user.disabledBy } : {}),
      ...(user.passwordResetBy ? { passwordResetBy: user.passwordResetBy } : {})
    };
    return {
      id: user.id, username: user.username, usernameNormalized: user.username.trim().toLowerCase(),
      salt: user.salt, passwordHash: user.hash, role, disabled: Boolean(user.disabled),
      tokenVersion: Math.max(0, Math.trunc(Number(user.tokenVersion) || 0)),
      createdAt: iso(user.createdAt, Date.now()), lastLoginAt: user.lastLoginAt ? iso(user.lastLoginAt) : null,
      disabledAt: user.disabledAt ? iso(user.disabledAt) : null,
      passwordResetAt: user.passwordResetAt ? iso(user.passwordResetAt) : null,
      credits, metadata
    };
  });
  const names = new Set();
  const ids = new Set();
  for (const user of normalized) {
    if (ids.has(user.id)) throw new Error(`Duplicate legacy user id: ${user.id}`);
    if (names.has(user.usernameNormalized)) throw new Error(`Duplicate normalized username: ${user.username}`);
    ids.add(user.id);
    names.add(user.usernameNormalized);
  }
  console.log(`[identity-import] mode=${APPLY ? "APPLY (staging only)" : "DRY RUN"} users=${normalized.length} source_sha256=${sourceHash}`);
  for (const user of normalized) console.log(`[identity-import] ${user.username} role=${user.role} credits=${user.credits}`);
  if (!APPLY) {
    console.log("[identity-import] no database writes performed.");
    return;
  }
  if (process.env.ARCHCORE_DB_TARGET !== "staging" ||
      process.env.ARCHCORE_DB_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY" ||
      process.env.ARCHCORE_IDENTITY_IMPORT_TARGET !== "staging" ||
      process.env.ARCHCORE_IDENTITY_IMPORT_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY" ||
      !EXPECTED_NAME) {
    throw new Error("Apply blocked: all database and identity-import staging guards plus ARCHCORE_DB_EXPECTED_NAME are required.");
  }

  await withTransaction(async (client) => {
    const identity = await client.query("SELECT current_database() AS database");
    if (identity.rows[0].database !== EXPECTED_NAME || !/(staging|test|dev)/i.test(EXPECTED_NAME)) {
      throw new Error(`Refusing identity import into "${identity.rows[0].database}". Expected exactly "${EXPECTED_NAME}" and a staging/test/dev name.`);
    }
    for (const user of normalized) {
      const existing = await client.query(
        "SELECT legacy_metadata FROM users WHERE id = $1",
        [user.id]
      );
      if (existing.rowCount) {
        const previousHash = existing.rows[0].legacy_metadata?.migration_source_sha256;
        if (previousHash !== sourceHash) {
          throw new Error(`User ${user.id} already exists but is not an identical import from this source. Reconcile manually; no rows were committed.`);
        }
        continue;
      }
      await client.query(
        `INSERT INTO users
         (id,username,username_normalized,password_salt,password_hash,role,disabled,token_version,
          created_at,last_login_at,disabled_at,password_reset_at,legacy_metadata)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb)`,
        [user.id,user.username,user.usernameNormalized,user.salt,user.passwordHash,user.role,
          user.disabled,user.tokenVersion,user.createdAt,user.lastLoginAt,user.disabledAt,
          user.passwordResetAt,JSON.stringify(user.metadata)]
      );
      await client.query(
        "INSERT INTO credit_accounts(user_id,balance) VALUES ($1,$2)",
        [user.id,user.credits]
      );
      if (user.credits > 0) {
        await client.query(
          `INSERT INTO credit_ledger_entries
           (id,user_id,delta,balance_after,reason,actor,note,idempotency_key)
           VALUES ($1,$2,$3,$3,'legacy_import','migration','Opening balance imported from JSON',$4)`,
          [`legacy_opening_${user.id}`,user.id,user.credits,`legacy_opening:${user.id}`]
        );
      }
    }
  });
  console.log("[identity-import] normalized users and opening balances imported transactionally.");
  console.log("[identity-import] legacy ledger history preserved in users.legacy_metadata.legacy_ledger; historical balances are not fabricated.");
}

main().catch((err) => {
  console.error("[identity-import] failed:", err.message);
  process.exitCode = 1;
}).finally(async () => {
  if (APPLY) await closeDatabase();
});
