// Guarded importer for owner-managed external links.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { RUNTIME_DIR } from "../lib/store.mjs";
import { getPool, closeDatabase } from "../lib/db/postgres.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FILE = path.join(RUNTIME_DIR, "links.json");

async function readLegacy() {
  try {
    const raw = await fs.readFile(FILE);
    const value = JSON.parse(raw.toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("links.json must contain an object.");
    return { raw, value, exists: true };
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
    return { raw: Buffer.from("{}"), value: { items: [] }, exists: false };
  }
}

function normalizeItems(value) {
  const items = Array.isArray(value.items) ? value.items : [];
  if (items.length > 100) throw new Error("At most 100 external links may be imported.");
  const ids = new Set();
  return items.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error("Every external link must be an object.");
    const id = String(item.id || "").trim();
    if (!id || id.length > 80 || ids.has(id)) throw new Error("External link ids must be unique, non-empty strings up to 80 characters.");
    ids.add(id);
    const titleZh = String(item.titleZh || "").trim().slice(0, 120);
    const titleEn = String(item.titleEn || "").trim().slice(0, 120);
    if (!titleZh && !titleEn) throw new Error("Every external link needs a Traditional Chinese or English title.");
    const url = new URL(String(item.url || ""));
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.toString().length > 500) {
      throw new Error("Every external link URL must be http(s), contain no credentials, and be at most 500 characters.");
    }
    const order = Number.isInteger(item.order) ? Math.max(0, Math.min(9999, item.order)) : 100;
    const createdAt = item.createdAt && !Number.isNaN(Date.parse(item.createdAt)) ? new Date(item.createdAt).toISOString() : new Date(0).toISOString();
    return {
      id, titleZh, titleEn, descZh: String(item.descZh || "").trim().slice(0, 300),
      descEn: String(item.descEn || "").trim().slice(0, 300), url: url.toString(),
      enabled: item.enabled !== false, order, createdAt,
      createdBy: String(item.createdBy || "migration").slice(0, 40),
      updatedAt: item.updatedAt && !Number.isNaN(Date.parse(item.updatedAt)) ? new Date(item.updatedAt).toISOString() : null,
      updatedBy: item.updatedBy ? String(item.updatedBy).slice(0, 40) : null
    };
  });
}

async function main() {
  const apply = process.argv.includes("--apply");
  if (apply && (process.env.ARCHCORE_DB_TARGET !== "staging" ||
      process.env.ARCHCORE_DB_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY" ||
      process.env.ARCHCORE_LINKS_IMPORT_TARGET !== "staging" ||
      process.env.ARCHCORE_LINKS_IMPORT_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY" ||
      !process.env.ARCHCORE_DB_EXPECTED_NAME)) {
    throw new Error("Import blocked: explicit staging database and external-links import confirmations are required.");
  }
  const legacy = await readLegacy();
  const checksum = crypto.createHash("sha256").update(legacy.raw).digest("hex");
  const items = normalizeItems(legacy.value);
  const pool = getPool();
  const client = await pool.connect();
  try {
    const identity = await client.query("SELECT current_database() AS database");
    const database = identity.rows[0].database;
    if (apply && (database !== process.env.ARCHCORE_DB_EXPECTED_NAME || !/(staging|test|dev)/i.test(database))) {
      throw new Error("Refusing external-links import: database name does not match the confirmed staging/test/dev target.");
    }
    const prior = await client.query("SELECT source_sha256, imported_rows FROM admin_config_imports WHERE store_name='links'");
    if (prior.rowCount && prior.rows[0].source_sha256.trim() !== checksum) {
      throw new Error("A different links.json snapshot was already imported; reconcile before retrying.");
    }
    console.log(JSON.stringify({
      database, mode: apply ? "apply" : "dry-run", source: FILE, sourceExists: legacy.exists,
      sourceSha256: checksum, links: items.length, enabled: items.filter((item) => item.enabled).length,
      alreadyImported: Boolean(prior.rowCount)
    }, null, 2));
    if (!apply || prior.rowCount) return;
    await client.query("BEGIN");
    try {
      const existing = await client.query("SELECT count(*)::int AS count FROM external_links");
      if (existing.rows[0].count > 0) throw new Error("External links already exist in PostgreSQL without an import marker; refusing to overwrite.");
      for (const item of items) {
        await client.query(
          `INSERT INTO external_links(id,title_zh,title_en,description_zh,description_en,url,enabled,display_order,created_at,created_by,updated_at,updated_by)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [item.id, item.titleZh, item.titleEn, item.descZh, item.descEn, item.url, item.enabled, item.order,
            item.createdAt, item.createdBy, item.updatedAt, item.updatedBy]
        );
      }
      await client.query("INSERT INTO admin_config_imports(store_name,source_sha256,imported_rows) VALUES('links',$1,$2)", [checksum, items.length]);
      await client.query("COMMIT");
      console.log(`Imported ${items.length} external links into staging PostgreSQL.`);
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }
  } finally { client.release(); }
}

main().catch((err) => { console.error("[links-import] failed:", err.message); process.exitCode = 1; })
  .finally(() => closeDatabase().catch(() => {}));
