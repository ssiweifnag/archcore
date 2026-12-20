import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { load, set, RUNTIME_DIR } from "./store.mjs";

const driver = () => String(process.env.ARCHCORE_STORAGE_DRIVER || "json").trim().toLowerCase();
let pg;
async function repository() {
  if (!pg) {
    const { createRuntimeSettingsRepository } = await import("./repositories/runtime-settings-postgres.mjs");
    pg = createRuntimeSettingsRepository();
  }
  return pg;
}

export async function readSettingsState() {
  if (driver() === "json") {
    const value = load("settings", {});
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  }
  if (driver() !== "postgres") throw new Error(`Unsupported ARCHCORE_STORAGE_DRIVER: ${driver()}`);
  return (await (await repository()).read()) || {};
}

export async function saveSettingsState(payload) {
  if (driver() === "json") { set("settings", payload); return { saved: true }; }
  if (driver() !== "postgres") throw new Error(`Unsupported ARCHCORE_STORAGE_DRIVER: ${driver()}`);
  return (await repository()).save(payload);
}

export async function importSettingsState(payload, sha256) {
  if (driver() !== "postgres") throw new Error("Runtime settings import is only available in PostgreSQL mode.");
  return (await repository()).importLegacy(payload, sha256);
}

export async function assertPostgresSettingsReady() {
  if (driver() !== "postgres") return { ok: true, driver: driver() };
  const file = path.join(RUNTIME_DIR, "settings.json");
  const exists = fs.existsSync(file);
  const raw = exists ? fs.readFileSync(file) : Buffer.from("{}");
  const sha = crypto.createHash("sha256").update(raw).digest("hex");
  const status = await (await repository()).importStatus();
  if (exists && !status) throw new Error("[storage] PostgreSQL mode requires the guarded import of settings.json before startup.");
  if (status && status !== sha) throw new Error("[storage] settings.json changed after import; re-run encrypted runtime-settings reconciliation before PostgreSQL startup.");
  return { ok: true, driver: "postgres", legacyFile: exists, imported: Boolean(status) };
}
