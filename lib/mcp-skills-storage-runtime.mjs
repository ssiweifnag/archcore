import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { load, set, RUNTIME_DIR } from "./store.mjs";

const driver = () => String(process.env.ARCHCORE_STORAGE_DRIVER || "json").trim().toLowerCase();
let pg;
async function repository() {
  if (!pg) {
    const { createMcpSkillsRepository } = await import("./repositories/mcp-skills-postgres.mjs");
    pg = createMcpSkillsRepository();
  }
  return pg;
}

export async function readMcpSkillsState() {
  if (driver() === "json") {
    const value = load("mcp_skills", []);
    return Array.isArray(value) ? value : [];
  }
  if (driver() !== "postgres") throw new Error(`Unsupported ARCHCORE_STORAGE_DRIVER: ${driver()}`);
  return (await (await repository()).list());
}

export async function saveMcpSkillsState(items) {
  if (driver() === "json") { set("mcp_skills", items); return { saved: true, count: items.length }; }
  if (driver() !== "postgres") throw new Error(`Unsupported ARCHCORE_STORAGE_DRIVER: ${driver()}`);
  return (await repository()).replace(items);
}

export async function assertPostgresMcpSkillsReady() {
  if (driver() !== "postgres") return { ok: true, driver: driver() };
  const file = path.join(RUNTIME_DIR, "mcp_skills.json");
  const exists = fs.existsSync(file);
  const raw = exists ? fs.readFileSync(file) : Buffer.from("[]");
  const sha = crypto.createHash("sha256").update(raw).digest("hex");
  const status = await (await repository()).importStatus();
  if (exists && !status) throw new Error("[storage] PostgreSQL mode requires the guarded import of mcp_skills.json before startup.");
  if (status && status.sourceSha256 !== sha) throw new Error("[storage] mcp_skills.json changed after import; re-run MCP skills reconciliation before PostgreSQL startup.");
  return { ok: true, driver: "postgres", legacyFile: exists, imported: Boolean(status), importedRows: status?.importedRows ?? 0 };
}

export function exportMcpSkillsState(items) {
  return Array.isArray(items) ? items : [];
}
