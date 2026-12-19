// Guarded importer for runtime settings. NVIDIA API keys are encrypted before INSERT.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { RUNTIME_DIR } from "../lib/store.mjs";
import { encryptSettingsForPostgres } from "../lib/runtime-settings.mjs";
import { getPool, closeDatabase } from "../lib/db/postgres.mjs";

const FILE = path.join(RUNTIME_DIR, "settings.json");

async function readLegacy() {
  try {
    const raw = await fs.readFile(FILE);
    const value = JSON.parse(raw.toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("settings.json must contain an object.");
    return { raw, value, exists: true };
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
    return { raw: Buffer.from("{}"), value: {}, exists: false };
  }
}

async function main() {
  const apply = process.argv.includes("--apply");
  if (apply && (process.env.ARCHCORE_DB_TARGET !== "staging" ||
      process.env.ARCHCORE_DB_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY" ||
      process.env.ARCHCORE_SETTINGS_IMPORT_TARGET !== "staging" ||
      process.env.ARCHCORE_SETTINGS_IMPORT_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY" ||
      !process.env.ARCHCORE_DB_EXPECTED_NAME)) {
    throw new Error("Import blocked: explicit staging database and runtime-settings import confirmations are required.");
  }
  const legacy = await readLegacy();
  const checksum = crypto.createHash("sha256").update(legacy.raw).digest("hex");
  const apiKey = legacy.value.nvidia && typeof legacy.value.nvidia.apiKey === "string" ? legacy.value.nvidia.apiKey : "";
  const encrypted = encryptSettingsForPostgres(legacy.value);
  const pool = getPool();
  const client = await pool.connect();
  try {
    const identity = await client.query("SELECT current_database() AS database");
    const database = identity.rows[0].database;
    if (apply && (database !== process.env.ARCHCORE_DB_EXPECTED_NAME || !/(staging|test|dev)/i.test(database))) {
      throw new Error("Refusing runtime-settings import: database name does not match the confirmed staging/test/dev target.");
    }
    const prior = await client.query("SELECT source_sha256 FROM runtime_settings_imports WHERE id='owner'");
    if (prior.rowCount && prior.rows[0].source_sha256.trim() !== checksum) {
      throw new Error("A different settings.json snapshot was already imported; reconcile before retrying.");
    }
    console.log(JSON.stringify({
      database, mode: apply ? "apply" : "dry-run", source: FILE, sourceExists: legacy.exists,
      sourceSha256: checksum, sections: Object.keys(legacy.value), nvidiaApiKeyPresent: Boolean(apiKey),
      encryption: apiKey ? "AES-256-GCM" : "not-required", alreadyImported: Boolean(prior.rowCount)
    }, null, 2));
    if (!apply || prior.rowCount) return;
    await client.query("BEGIN");
    try {
      const existing = await client.query("SELECT count(*)::int AS count FROM runtime_settings");
      if (existing.rows[0].count > 0) throw new Error("Runtime settings already exist in PostgreSQL without an import marker; refusing to overwrite.");
      await client.query("INSERT INTO runtime_settings(id,payload,updated_at) VALUES('owner',$1::jsonb,now())", [JSON.stringify(encrypted)]);
      await client.query("INSERT INTO runtime_settings_imports(id,source_sha256) VALUES('owner',$1)", [checksum]);
      await client.query("COMMIT");
      console.log("Imported runtime settings into staging PostgreSQL; any NVIDIA API key was encrypted before persistence.");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }
  } finally { client.release(); }
}

main().catch((err) => { console.error("[settings-import] failed:", err.message); process.exitCode = 1; })
  .finally(() => closeDatabase().catch(() => {}));
