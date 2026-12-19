import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { load, set, RUNTIME_DIR } from "./store.mjs";

const driver = () => String(process.env.ARCHCORE_STORAGE_DRIVER || "json").trim().toLowerCase();
let pg;
async function repository() {
  if (!pg) {
    const { createLinksRepository } = await import("./repositories/links-postgres.mjs");
    pg = createLinksRepository();
  }
  return pg;
}

export async function readLinksState() {
  if (driver() === "json") {
    const state = load("links", { items: [] });
    return Array.isArray(state.items) ? state.items : [];
  }
  if (driver() !== "postgres") throw new Error(`Unsupported ARCHCORE_STORAGE_DRIVER: ${driver()}`);
  return (await (await repository()).list());
}

export async function saveLinksState(items) {
  if (driver() === "json") { set("links", { items }); return { saved: true, count: items.length }; }
  if (driver() !== "postgres") throw new Error(`Unsupported ARCHCORE_STORAGE_DRIVER: ${driver()}`);
  return (await repository()).replace(items);
}

export async function assertPostgresLinksReady() {
  if (driver() !== "postgres") return { ok: true, driver: driver() };
  const file = path.join(RUNTIME_DIR, "links.json");
  const exists = fs.existsSync(file);
  const raw = exists ? fs.readFileSync(file) : Buffer.from("{}");
  const sha = crypto.createHash("sha256").update(raw).digest("hex");
  const status = await (await repository()).importStatus();
  if (exists && !status) throw new Error("[storage] PostgreSQL mode requires the guarded import of links.json before startup.");
  if (status && status.sourceSha256 !== sha) throw new Error("[storage] links.json changed after import; re-run external-links reconciliation before PostgreSQL startup.");
  return { ok: true, driver: "postgres", legacyFile: exists, imported: Boolean(status), importedRows: status?.importedRows ?? 0 };
}

export function exportLinksState(items) {
  return { items: Array.isArray(items) ? items : [] };
}
