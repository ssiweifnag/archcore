// Guarded import of owner-added and automatically added case records.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { RUNTIME_DIR } from "../lib/store.mjs";
import { CASE_POOL } from "../data/case-pool.mjs";
import { createArchitectureCasesRepository } from "../lib/repositories/architecture-cases-postgres.mjs";
import { query, closeDatabase } from "../lib/db/postgres.mjs";

const stores = [
  { kind: "custom", name: "custom_cases", fallback: { items: [] } },
  { kind: "auto", name: "auto_cases", fallback: { added: [], lastRunAt: null } }
];

async function readSnapshot(store) {
  const file = path.join(RUNTIME_DIR, `${store.name}.json`);
  try {
    const raw = await fs.readFile(file);
    const payload = JSON.parse(raw.toString("utf8"));
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error(`${store.name}.json must contain a JSON object.`);
    return { file, raw, payload, exists: true };
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
    const raw = Buffer.from(JSON.stringify(store.fallback));
    return { file, raw, payload: store.fallback, exists: false };
  }
}

async function main() {
  const apply = process.argv.includes("--apply");
  if (apply && (process.env.ARCHCORE_DB_TARGET !== "staging" ||
      process.env.ARCHCORE_DB_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY" ||
      process.env.ARCHCORE_CASE_IMPORT_TARGET !== "staging" ||
      process.env.ARCHCORE_CASE_IMPORT_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY" ||
      !process.env.ARCHCORE_DB_EXPECTED_NAME)) {
    throw new Error("Import blocked: explicit staging database and managed-case import confirmations are required.");
  }
  const identity = await query("SELECT current_database() AS database");
  if (apply && (identity.rows[0].database !== process.env.ARCHCORE_DB_EXPECTED_NAME ||
      !/(staging|test|dev)/i.test(identity.rows[0].database))) {
    throw new Error("Refusing managed-case import: database name does not match the confirmed staging/test/dev target.");
  }
  const snapshots = {};
  const checksums = {};
  for (const store of stores) {
    const item = await readSnapshot(store);
    snapshots[store.kind] = item.payload;
    checksums[store.name] = crypto.createHash("sha256").update(item.raw).digest("hex");
    console.log(JSON.stringify({
      store: store.name, file: item.file, exists: item.exists, sha256: checksums[store.name],
      rows: store.kind === "custom" ? (item.payload.items || []).length : (item.payload.added || []).length
    }));
  }
  const autoRecords = Object.fromEntries(CASE_POOL.map((record) => [record.id, record]));
  const summary = {
    database: identity.rows[0].database,
    mode: apply ? "apply" : "dry-run",
    customCases: snapshots.custom.items.length,
    autoCases: snapshots.auto.added.length
  };
  console.log(JSON.stringify(summary, null, 2));
  if (apply) {
    const result = await createArchitectureCasesRepository().importLegacySnapshots({ ...snapshots, autoRecords, checksums });
    console.log(`Imported ${result.imported} managed architecture case records.`);
  }
}

main().catch((err) => { console.error("[cases-import] failed:", err.message); process.exitCode = 1; })
  .finally(() => closeDatabase().catch(() => {}));
