// Async runtime boundary for user-owned history domains during JSON -> PostgreSQL migration.
// Only explicitly migrated domains are accepted here; settings and content stores remain JSON.
import fs from "node:fs";
import path from "node:path";
import { load, set, RUNTIME_DIR } from "./store.mjs";

const ALLOWED_DOMAINS = new Set(["planning_history", "search_history", "feedback"]);
const jsonQueues = new Map();

function storageDriver() {
  return String(process.env.ARCHCORE_STORAGE_DRIVER || "json").trim().toLowerCase();
}

function assertDomain(name) {
  if (!ALLOWED_DOMAINS.has(name)) throw new Error(`Domain store "${name}" is not enabled for async migration.`);
  return name;
}

let postgresRepository;
async function getPostgresRepository() {
  if (!postgresRepository) {
    const { createPostgresRepository } = await import("./repositories/postgres.mjs");
    postgresRepository = createPostgresRepository();
  }
  return postgresRepository;
}

export async function readDomainStore(name, fallback = {}) {
  assertDomain(name);
  if (storageDriver() === "json") return load(name, fallback);
  if (storageDriver() !== "postgres") throw new Error(`Unsupported ARCHCORE_STORAGE_DRIVER: ${storageDriver()}`);
  const repo = await getPostgresRepository();
  const value = await repo.get(name, fallback);
  return value && typeof value === "object" && !Array.isArray(value) ? value : fallback;
}

export async function updateDomainStore(name, updater, fallback = {}) {
  assertDomain(name);
  if (typeof updater !== "function") throw new TypeError("Domain store updater must be a function.");
  if (storageDriver() === "json") {
    const previous = jsonQueues.get(name) || Promise.resolve();
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const queued = previous.then(() => gate);
    jsonQueues.set(name, queued);
    await previous;
    try {
      const current = load(name, fallback);
      const draft = structuredClone(current && typeof current === "object" && !Array.isArray(current) ? current : fallback);
      const next = await updater(draft);
      const value = next === undefined ? draft : next;
      set(name, value);
      return value;
    } finally {
      release();
      if (jsonQueues.get(name) === queued) jsonQueues.delete(name);
    }
  }
  if (storageDriver() !== "postgres") throw new Error(`Unsupported ARCHCORE_STORAGE_DRIVER: ${storageDriver()}`);
  const repo = await getPostgresRepository();
  return repo.update(name, async (current) => {
    const draft = current && typeof current === "object" && !Array.isArray(current)
      ? current : structuredClone(fallback);
    const next = await updater(draft);
    return next === undefined ? draft : next;
  }, fallback);
}

/**
 * Fail closed during PostgreSQL startup if a legacy history file exists but
 * the guarded JSON compatibility import did not copy it into app_kv_store.
 * This prevents a storage-driver switch from silently presenting empty history.
 */
export async function assertPostgresHistoryStoresReady() {
  if (storageDriver() !== "postgres") return { ok: true, driver: storageDriver() };
  const repo = await getPostgresRepository();
  const checked = [];
  for (const name of ALLOWED_DOMAINS) {
    const legacyFile = path.join(RUNTIME_DIR, `${name}.json`);
    if (!fs.existsSync(legacyFile)) {
      checked.push({ name, legacyFile: false, imported: null });
      continue;
    }
    const payload = await repo.get(name, null);
    if (payload === null) {
      throw new Error(`[storage] PostgreSQL mode requires imported ${name} data because ${legacyFile} exists. Run the guarded staging JSON import and reconcile checksums before startup.`);
    }
    checked.push({ name, legacyFile: true, imported: true });
  }
  return { ok: true, driver: "postgres", checked };
}
