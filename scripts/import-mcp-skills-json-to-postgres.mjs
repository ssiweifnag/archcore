// Guarded importer for owner-managed external MCP endpoint metadata.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { RUNTIME_DIR } from "../lib/store.mjs";
import { getPool, closeDatabase } from "../lib/db/postgres.mjs";

const FILE = path.join(RUNTIME_DIR, "mcp_skills.json");
const ID_RE = /^[a-z][a-z0-9_-]{1,40}$/;
const TOOL_RE = /^[A-Za-z0-9_.-]{1,64}$/;

async function readLegacy() {
  try {
    const raw = await fs.readFile(FILE);
    const value = JSON.parse(raw.toString("utf8"));
    if (!Array.isArray(value)) throw new Error("mcp_skills.json must contain an array.");
    return { raw, value, exists: true };
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
    return { raw: Buffer.from("[]"), value: [], exists: false };
  }
}

function normalizeSkills(value) {
  if (value.length > 50) throw new Error("At most 50 custom MCP skills may be imported.");
  const ids = new Set();
  return value.map((skill) => {
    if (!skill || typeof skill !== "object" || Array.isArray(skill)) throw new Error("Every custom MCP skill must be an object.");
    const id = String(skill.id || "").trim().toLowerCase();
    if (!ID_RE.test(id) || ids.has(id)) throw new Error("Custom MCP skill ids must be unique and match the lowercase id pattern.");
    ids.add(id);
    const name = String(skill.name || "").trim();
    if (!name || name.length > 80) throw new Error("Every custom MCP skill needs a name of at most 80 characters.");
    const endpoint = new URL(String(skill.endpoint || ""));
    if (!["http:", "https:"].includes(endpoint.protocol) || endpoint.username || endpoint.password || endpoint.toString().length > 500) {
      throw new Error("Every MCP endpoint must be http(s), contain no credentials, and be at most 500 characters.");
    }
    const rawTools = Array.isArray(skill.tools) ? skill.tools : [];
    if (rawTools.length > 40) throw new Error("A custom MCP skill may declare at most 40 tools.");
    const toolNames = new Set();
    const tools = rawTools.map((tool) => {
      const entry = typeof tool === "string" ? { name: tool } : tool;
      const toolName = String(entry?.name || "").trim();
      if (!TOOL_RE.test(toolName) || toolNames.has(toolName)) throw new Error("MCP tool names must be unique and match the tool-name pattern.");
      toolNames.add(toolName);
      return { name: toolName, description: String(entry.description || "").trim().slice(0, 200) };
    });
    const createdAt = skill.createdAt && !Number.isNaN(Date.parse(skill.createdAt)) ? new Date(skill.createdAt).toISOString() : new Date(0).toISOString();
    const updatedAt = skill.updatedAt && !Number.isNaN(Date.parse(skill.updatedAt)) ? new Date(skill.updatedAt).toISOString() : createdAt;
    return {
      id, name, nameEn: String(skill.nameEn || "").trim().slice(0, 80),
      description: String(skill.description || "").trim().slice(0, 400),
      descriptionEn: String(skill.descriptionEn || "").trim().slice(0, 400),
      endpoint: endpoint.toString(), tools, enabled: skill.enabled !== false,
      createdAt, updatedAt, by: String(skill.by || "migration").slice(0, 40)
    };
  });
}

async function main() {
  const apply = process.argv.includes("--apply");
  if (apply && (process.env.ARCHCORE_DB_TARGET !== "staging" ||
      process.env.ARCHCORE_DB_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY" ||
      process.env.ARCHCORE_MCP_IMPORT_TARGET !== "staging" ||
      process.env.ARCHCORE_MCP_IMPORT_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY" ||
      !process.env.ARCHCORE_DB_EXPECTED_NAME)) {
    throw new Error("Import blocked: explicit staging database and MCP import confirmations are required.");
  }
  const legacy = await readLegacy();
  const checksum = crypto.createHash("sha256").update(legacy.raw).digest("hex");
  const skills = normalizeSkills(legacy.value);
  const pool = getPool();
  const client = await pool.connect();
  try {
    const identity = await client.query("SELECT current_database() AS database");
    const database = identity.rows[0].database;
    if (apply && (database !== process.env.ARCHCORE_DB_EXPECTED_NAME || !/(staging|test|dev)/i.test(database))) {
      throw new Error("Refusing MCP import: database name does not match the confirmed staging/test/dev target.");
    }
    const prior = await client.query("SELECT source_sha256, imported_rows FROM admin_config_imports WHERE store_name='mcp_skills'");
    if (prior.rowCount && prior.rows[0].source_sha256.trim() !== checksum) {
      throw new Error("A different mcp_skills.json snapshot was already imported; reconcile before retrying.");
    }
    console.log(JSON.stringify({
      database, mode: apply ? "apply" : "dry-run", source: FILE, sourceExists: legacy.exists,
      sourceSha256: checksum, skills: skills.length, enabled: skills.filter((item) => item.enabled).length,
      declaredTools: skills.reduce((n, item) => n + item.tools.length, 0), alreadyImported: Boolean(prior.rowCount)
    }, null, 2));
    if (!apply || prior.rowCount) return;
    await client.query("BEGIN");
    try {
      const existing = await client.query("SELECT count(*)::int AS count FROM mcp_skill_endpoints");
      if (existing.rows[0].count > 0) throw new Error("Custom MCP skills already exist in PostgreSQL without an import marker; refusing to overwrite.");
      for (const skill of skills) {
        await client.query(
          `INSERT INTO mcp_skill_endpoints(id,name,name_en,description,description_en,endpoint,tools,enabled,created_at,updated_at,created_by)
           VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11)`,
          [skill.id, skill.name, skill.nameEn, skill.description, skill.descriptionEn, skill.endpoint,
            JSON.stringify(skill.tools), skill.enabled, skill.createdAt, skill.updatedAt, skill.by]
        );
      }
      await client.query("INSERT INTO admin_config_imports(store_name,source_sha256,imported_rows) VALUES('mcp_skills',$1,$2)", [checksum, skills.length]);
      await client.query("COMMIT");
      console.log(`Imported ${skills.length} custom MCP skills into staging PostgreSQL.`);
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }
  } finally { client.release(); }
}

main().catch((err) => { console.error("[mcp-import] failed:", err.message); process.exitCode = 1; })
  .finally(() => closeDatabase().catch(() => {}));
