// Guarded one-time import of metrics.json into normalized PostgreSQL telemetry.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { createMetricsRepository } from "../lib/repositories/metrics-postgres.mjs";
import { closeDatabase, query } from "../lib/db/postgres.mjs";
import { RUNTIME_DIR } from "../lib/store.mjs";

async function main() {
  const apply = process.argv.includes("--apply");
  if (apply && (process.env.ARCHCORE_DB_TARGET !== "staging" ||
      process.env.ARCHCORE_DB_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY" ||
      !process.env.ARCHCORE_DB_EXPECTED_NAME)) {
    throw new Error("Import blocked: explicit staging confirmation and expected database name are required.");
  }
  const identity = await query("SELECT current_database() AS database");
  if (apply && (identity.rows[0].database !== process.env.ARCHCORE_DB_EXPECTED_NAME ||
      !/(staging|test|dev)/i.test(identity.rows[0].database))) {
    throw new Error("Refusing metrics import: target database name does not match the confirmed staging/test/dev database.");
  }
  const file = path.join(RUNTIME_DIR, "metrics.json");
  let raw;
  try { raw = await fs.readFile(file); }
  catch (err) { if (err.code === "ENOENT") throw new Error(`Legacy metrics file not found: ${file}`); throw err; }
  const payload = JSON.parse(raw.toString("utf8"));
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.pageviews) || !Array.isArray(payload.events)) {
    throw new Error("metrics.json must contain pageviews[] and events[] arrays.");
  }
  const sha = crypto.createHash("sha256").update(raw).digest("hex");
  const summary = { database: identity.rows[0].database, sha256: sha, pageviews: payload.pageviews.length, events: payload.events.length, mode: apply ? "apply" : "dry-run" };
  console.log(JSON.stringify(summary, null, 2));
  if (apply) {
    const result = await createMetricsRepository().importLegacySnapshot({ ...payload, sourceSha256: sha });
    console.log(`Imported ${result.imported} bounded telemetry records.`);
  }
}

main().catch((err) => { console.error("[metrics-import] failed:", err.message); process.exitCode = 1; })
  .finally(() => closeDatabase().catch(() => {}));
