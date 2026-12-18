// Import JSON runtime stores into app_kv_store as a reversible staging step.
// Dry-run is the default. Apply requires explicit staging-only confirmation.
// settings.json is intentionally excluded because it may contain provider keys.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { RUNTIME_DIR } from "../lib/store.mjs";
import { withTransaction, closeDatabase } from "../lib/db/postgres.mjs";

const STORE_RE = /^[a-z][a-z0-9_]{1,40}$/;
const EXCLUDED = new Set(["settings"]);
const APPLY = process.argv.includes("--apply");
const REPLACE = process.argv.includes("--replace-existing");

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

async function collect() {
  const entries = await fs.readdir(RUNTIME_DIR, { withFileTypes: true });
  const stores = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
    const name = entry.name.slice(0, -5);
    if (!STORE_RE.test(name) || EXCLUDED.has(name)) continue;
    const raw = await fs.readFile(path.join(RUNTIME_DIR, entry.name), "utf8");
    const payload = JSON.parse(raw);
    if (payload === null || typeof payload !== "object") {
      throw new Error(`Invalid JSON store (expected object or array): ${entry.name}`);
    }
    stores.push({ name, payload, checksum: sha256(raw) });
  }
  return stores.sort((a, b) => a.name.localeCompare(b.name));
}

async function main() {
  if (APPLY) {
    if (process.env.ARCHCORE_IMPORT_TARGET !== "staging" ||
        process.env.ARCHCORE_IMPORT_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY") {
      throw new Error("Apply blocked. Set ARCHCORE_IMPORT_TARGET=staging and ARCHCORE_IMPORT_CONFIRM=I_UNDERSTAND_STAGING_ONLY explicitly.");
    }
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for --apply.");
  }
  const stores = await collect();
  console.log(`[json-import] source=${RUNTIME_DIR}`);
  console.log(`[json-import] mode=${APPLY ? "APPLY (staging only)" : "DRY RUN"} stores=${stores.length}`);
  for (const item of stores) {
    console.log(`[json-import] ${item.name}: sha256=${item.checksum} bytes=${Buffer.byteLength(JSON.stringify(item.payload))}`);
  }
  if (!APPLY) {
    console.log("[json-import] no database writes performed; pass --apply with staging confirmation to import.");
    return;
  }
  await withTransaction(async (client) => {
    const identity = await client.query("SELECT current_database() AS database");
    if (!process.env.ARCHCORE_DB_EXPECTED_NAME || identity.rows[0].database !== process.env.ARCHCORE_DB_EXPECTED_NAME || !/(staging|test|dev)/i.test(identity.rows[0].database)) {
      throw new Error(`Refusing to import into database "${identity.rows[0].database}": its name must identify a staging, test or dev database.`);
    }
    const existing = await client.query(
      "SELECT store_name, source_sha256 FROM app_kv_store WHERE store_name = ANY($1::text[])",
      [stores.map((item) => item.name)]
    );
    const current = new Map(existing.rows.map((row) => [row.store_name, row.source_sha256.trim()]));
    const conflicts = stores.filter((item) => current.has(item.name) && current.get(item.name) !== item.checksum);
    if (conflicts.length && !REPLACE) {
      throw new Error(`Refusing to overwrite different staging data: ${conflicts.map((x) => x.name).join(", ")}. Review and rerun with --replace-existing if intended.`);
    }
    for (const item of stores) {
      if (current.get(item.name) === item.checksum) {
        console.log(`[json-import] unchanged ${item.name}`);
        continue;
      }
      await client.query(
        `INSERT INTO app_kv_store(store_name, payload, source_sha256, imported_at, updated_at)
         VALUES ($1, $2::jsonb, $3, now(), now())
         ON CONFLICT (store_name) DO UPDATE
           SET payload = EXCLUDED.payload, source_sha256 = EXCLUDED.source_sha256, imported_at = now(), updated_at = now()`,
        [item.name, JSON.stringify(item.payload), item.checksum]
      );
      console.log(`[json-import] imported ${item.name}`);
    }
  });
  console.log("[json-import] staging import committed. Reconcile before enabling any application reads.");
}

main().catch((err) => {
  console.error("[json-import] failed:", err.message);
  process.exitCode = 1;
}).finally(async () => {
  if (APPLY) await closeDatabase();
});
