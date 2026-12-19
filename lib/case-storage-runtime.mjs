// Async storage boundary for mutable architecture case records.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { load, set, RUNTIME_DIR } from "./store.mjs";

const driver = () => String(process.env.ARCHCORE_STORAGE_DRIVER || "json").trim().toLowerCase();
const STORES = Object.freeze({ custom: "custom_cases", auto: "auto_cases" });
let pgRepository;
async function repository() {
  if (!pgRepository) {
    const { createArchitectureCasesRepository } = await import("./repositories/architecture-cases-postgres.mjs");
    pgRepository = createArchitectureCasesRepository();
  }
  return pgRepository;
}

export async function readManagedCases(kind) {
  const store = STORES[kind];
  if (!store) throw new TypeError("Invalid managed case kind.");
  if (driver() === "json") {
    const fallback = kind === "custom" ? { items: [] } : { added: [], lastRunAt: null };
    return load(store, fallback);
  }
  if (driver() !== "postgres") throw new Error(`Unsupported ARCHCORE_STORAGE_DRIVER: ${driver()}`);
  const entries = await (await repository()).listManaged(kind);
  if (kind === "custom") return { items: entries };
  return { added: entries, lastRunAt: entries.reduce((latest, item) => item.addedAt > (latest || "") ? item.addedAt : latest, null) };
}

export async function saveManagedCase(kind, entry, record = null) {
  const store = STORES[kind];
  if (!store) throw new TypeError("Invalid managed case kind.");
  if (driver() === "json") {
    const state = load(store, kind === "custom" ? { items: [] } : { added: [], lastRunAt: null });
    if (kind === "custom") set(store, { ...state, items: [...(Array.isArray(state.items) ? state.items : []), entry] });
    else set(store, { ...state, added: [...(Array.isArray(state.added) ? state.added : []), entry], lastRunAt: entry.addedAt });
    return entry;
  }
  if (driver() !== "postgres") throw new Error(`Unsupported ARCHCORE_STORAGE_DRIVER: ${driver()}`);
  return (await repository()).saveManaged(kind, entry, record);
}

export async function deleteManagedCase(kind, id, entry = null) {
  const store = STORES[kind];
  if (!store) throw new TypeError("Invalid managed case kind.");
  if (driver() === "json") {
    const state = load(store, kind === "custom" ? { items: [] } : { added: [], lastRunAt: null });
    if (kind === "custom") set(store, { ...state, items: (state.items || []).filter((item) => item !== entry && item?.record?.id !== id) });
    else set(store, { ...state, added: (state.added || []).filter((item) => item.id !== id) });
    return true;
  }
  if (driver() !== "postgres") throw new Error(`Unsupported ARCHCORE_STORAGE_DRIVER: ${driver()}`);
  return (await repository()).deleteManaged(kind, id);
}

export async function assertPostgresManagedCasesReady() {
  if (driver() !== "postgres") return { ok: true, driver: driver() };
  const repo = await repository();
  const checked = [];
  for (const [kind, store] of Object.entries(STORES)) {
    const file = path.join(RUNTIME_DIR, `${store}.json`);
    if (!fs.existsSync(file)) { checked.push({ store, legacyFile: false, imported: null }); continue; }
    const raw = fs.readFileSync(file);
    const sha = crypto.createHash("sha256").update(raw).digest("hex");
    const status = await repo.importStatus(store);
    if (!status) throw new Error(`[storage] PostgreSQL mode requires guarded import of ${store} because ${file} exists.`);
    if (status.sourceSha256 !== sha) throw new Error(`[storage] ${store}.json changed after import; re-run reconciliation before PostgreSQL startup.`);
    checked.push({ store, legacyFile: true, imported: true, importedRows: status.importedRows });
  }
  return { ok: true, driver: "postgres", checked };
}
