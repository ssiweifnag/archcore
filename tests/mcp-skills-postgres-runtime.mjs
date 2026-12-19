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
  throw new Error("MCP PostgreSQL test requires explicit staging/test database confirmation.");
}
const identity = await query("SELECT current_database() AS database");
if (identity.rows[0].database !== expected) throw new Error("Unexpected database target.");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "archcore-mcp-pg-"));
process.env.ARCHCORE_DATA_DIR = dir;
process.env.ARCHCORE_STORAGE_DRIVER = "postgres";
const initial = [{
  id: "legacy-mcp", name: "Legacy MCP", nameEn: "Legacy MCP",
  description: "Imported endpoint", descriptionEn: "Imported endpoint",
  endpoint: "https://example.org/mcp", tools: [{ name: "echo", description: "Echo" }],
  enabled: true, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", by: "owner"
}];
const raw = Buffer.from(JSON.stringify(initial));
try {
  fs.writeFileSync(path.join(dir, "mcp_skills.json"), raw);
  const storage = await import("../lib/mcp-skills-storage-runtime.mjs");
  await assert.rejects(() => storage.assertPostgresMcpSkillsReady(), /guarded import of mcp_skills\.json/);
  const sha = crypto.createHash("sha256").update(raw).digest("hex");
  await query(
    "INSERT INTO mcp_skill_endpoints(id,name,name_en,description,description_en,endpoint,tools,enabled,created_at,updated_at,created_by) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11)",
    ["legacy-mcp", "Legacy MCP", "Legacy MCP", "Imported endpoint", "Imported endpoint", "https://example.org/mcp", JSON.stringify([{ name: "echo", description: "Echo" }]), true, "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z", "owner"]
  );
  await query("INSERT INTO admin_config_imports(store_name,source_sha256,imported_rows) VALUES('mcp_skills',$1,1)", [sha]);
  assert.equal((await storage.assertPostgresMcpSkillsReady()).imported, true);

  const mcp = await import("../lib/mcp-skills.mjs");
  const init = await mcp.initMcpSkills();
  assert.equal(init.custom, 1);
  assert.equal(mcp.adminMcpSkills().find((item) => item.id === "legacy-mcp").endpoint, "https://example.org/mcp");

  const created = await mcp.createMcpSkill({
    id: "ci-skill-one", name: "CI Skill", nameEn: "CI Skill",
    endpoint: "https://example.org/ci", tools: [{ name: "ping", description: "Ping" }]
  }, "ci");
  assert.equal(created.id, "ci-skill-one");
  assert.equal((await query("SELECT id FROM mcp_skill_endpoints WHERE id=$1", [created.id])).rowCount, 1);
  await mcp.updateMcpSkill(created.id, { description: "Updated", enabled: false }, "ci");
  assert.equal(mcp.publicMcpSkills().some((item) => item.id === created.id), false);

  const concurrent = await Promise.all([0, 1, 2, 3].map((i) => mcp.createMcpSkill({
    id: "ci-batch-" + i, name: "CI Batch " + i, endpoint: "https://example.org/" + i
  }, "ci")));
  assert.equal(new Set(concurrent.map((item) => item.id)).size, 4);
  for (const item of concurrent) await mcp.deleteMcpSkill(item.id);

  const snapshot = mcp.exportMcpSkillsSnapshot();
  await mcp.restoreMcpSkillsSnapshot([...snapshot, {
    id: "restored-mcp", name: "Restored MCP", nameEn: "", description: "", descriptionEn: "",
    endpoint: "https://example.org/restored", tools: [], enabled: true,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), by: "ci"
  }]);
  assert.equal(mcp.adminMcpSkills().some((item) => item.id === "restored-mcp"), true);

  fs.writeFileSync(path.join(dir, "mcp_skills.json"), Buffer.from(JSON.stringify([{ ...initial[0], changed: true }])));
  await assert.rejects(() => storage.assertPostgresMcpSkillsReady(), /mcp_skills.json changed after import/);
  console.log("[mcp-postgres-runtime] guarded import, normalized CRUD, concurrent writes and registry snapshot restore passed");
} finally {
  await query("DELETE FROM mcp_skill_endpoints");
  await query("DELETE FROM admin_config_imports WHERE store_name='mcp_skills'");
  fs.rmSync(dir, { recursive: true, force: true });
  await closeDatabase();
}
