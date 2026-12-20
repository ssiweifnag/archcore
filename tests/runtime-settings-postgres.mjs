import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { query, closeDatabase } from "../lib/db/postgres.mjs";

const expected = process.env.ARCHCORE_DB_EXPECTED_NAME;
if (process.env.ARCHCORE_DB_TARGET !== "staging" ||
    process.env.ARCHCORE_DB_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY" ||
    !expected || !/(staging|test|dev)/i.test(expected)) {
  throw new Error("Runtime settings PostgreSQL test requires explicit staging/test database confirmation.");
}
const identity = await query("SELECT current_database() AS database");
if (identity.rows[0].database !== expected) throw new Error("Unexpected database target.");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "archcore-settings-pg-"));
process.env.ARCHCORE_DATA_DIR = dir;
process.env.ARCHCORE_STORAGE_DRIVER = "postgres";
process.env.ARCHCORE_SETTINGS_ENCRYPTION_KEY = crypto.randomBytes(32).toString("hex");
const secret = "nvapi-runtime-secret-0001";
const initial = {
  nvidia: { apiKey: secret, model: "meta/llama-3.3-70b-instruct", baseUrl: "https://integrate.api.nvidia.com/v1", updatedAt: "2026-01-01T00:00:00.000Z", updatedBy: "owner" },
  credits: { costs: { summarize: 7 }, updatedAt: "2026-01-01T00:00:00.000Z", updatedBy: "owner" }
};
const raw = Buffer.from(JSON.stringify(initial));
try {
  fs.writeFileSync(path.join(dir, "settings.json"), raw);
  const settings = await import("../lib/runtime-settings.mjs");
  const storage = await import("../lib/settings-storage-runtime.mjs");
  await assert.rejects(() => storage.assertPostgresSettingsReady(), /guarded import of settings\.json/);
  const sha = crypto.createHash("sha256").update(raw).digest("hex");
  const encrypted = settings.encryptSettingsForPostgres(initial);
  assert.notEqual(encrypted.nvidia.apiKey, secret);
  assert.equal(encrypted.nvidia.apiKey.__encrypted, "aes-256-gcm-v1");
  await query("INSERT INTO runtime_settings(id,payload,updated_at) VALUES('owner',$1::jsonb,now())", [JSON.stringify(encrypted)]);
  await query("INSERT INTO runtime_settings_imports(id,source_sha256) VALUES('owner',$1)", [sha]);
  assert.equal((await storage.assertPostgresSettingsReady()).imported, true);

  await settings.initRuntimeSettings();
  assert.equal(settings.nvidiaOverrides().apiKey, secret);
  assert.equal(settings.readSection("credits").costs.summarize, 7);

  await settings.updateNvidiaSettings({ model: "mock/ci-model" }, "ci");
  await settings.writeSection("credits", { costs: { summarize: 8 }, updatedAt: new Date().toISOString(), updatedBy: "ci" });
  let row = await query("SELECT payload FROM runtime_settings WHERE id='owner'");
  assert.equal(JSON.stringify(row.rows[0].payload).includes(secret), false);
  assert.equal(row.rows[0].payload.nvidia.apiKey.__encrypted, "aes-256-gcm-v1");
  assert.equal(settings.nvidiaOverrides().apiKey, secret);
  assert.equal(settings.readSection("credits").costs.summarize, 8);

  const snapshot = settings.exportSettingsSnapshot();
  assert.equal(snapshot.nvidia.apiKey.__encrypted, "aes-256-gcm-v1");
  await settings.restoreSettingsSnapshot(snapshot);
  await settings.updateNvidiaSettings({ clearApiKey: true }, "ci");
  assert.equal(settings.nvidiaOverrides().apiKey, "");
  row = await query("SELECT payload FROM runtime_settings WHERE id='owner'");
  assert.equal(row.rows[0].payload.nvidia.apiKey, "");

  fs.writeFileSync(path.join(dir, "settings.json"), Buffer.from(JSON.stringify({ ...initial, changed: true })));
  await assert.rejects(() => storage.assertPostgresSettingsReady(), /settings.json changed after import/);
  console.log("[settings-postgres-runtime] guarded import, AES-256-GCM key encryption, section updates and backup snapshot restore passed");
} finally {
  await query("DELETE FROM runtime_settings_imports WHERE id='owner'");
  await query("DELETE FROM runtime_settings WHERE id='owner'");
  fs.rmSync(dir, { recursive: true, force: true });
  await closeDatabase();
}
