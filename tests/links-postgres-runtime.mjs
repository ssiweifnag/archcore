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
  throw new Error("External links PostgreSQL test requires explicit staging/test database confirmation.");
}
const identity = await query("SELECT current_database() AS database");
if (identity.rows[0].database !== expected) throw new Error("Unexpected database target.");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "archcore-links-pg-"));
process.env.ARCHCORE_DATA_DIR = dir;
process.env.ARCHCORE_STORAGE_DRIVER = "postgres";
const initial = {
  items: [{
    id: "legacy-link-1", titleZh: "舊連結", titleEn: "Legacy link",
    descZh: "舊描述", descEn: "Legacy description", url: "https://example.org/legacy",
    enabled: true, order: 10, createdAt: "2026-01-01T00:00:00.000Z", createdBy: "owner"
  }]
};
const raw = Buffer.from(JSON.stringify(initial));
try {
  fs.writeFileSync(path.join(dir, "links.json"), raw);
  const storage = await import("../lib/links-storage-runtime.mjs");
  await assert.rejects(() => storage.assertPostgresLinksReady(), /guarded import of links\.json/);
  const sha = crypto.createHash("sha256").update(raw).digest("hex");
  await query(
    "INSERT INTO external_links(id,title_zh,title_en,description_zh,description_en,url,enabled,display_order,created_at,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
    ["legacy-link-1", "舊連結", "Legacy link", "舊描述", "Legacy description", "https://example.org/legacy", true, 10, "2026-01-01T00:00:00.000Z", "owner"]
  );
  await query("INSERT INTO admin_config_imports(store_name,source_sha256,imported_rows) VALUES('links',$1,1)", [sha]);
  assert.equal((await storage.assertPostgresLinksReady()).imported, true);

  const links = await import("../lib/links.mjs");
  await links.initLinks();
  assert.equal(links.listLinks().length, 1);
  assert.equal(links.publicLinks()[0].id, "legacy-link-1");

  const created = await links.createLink({ titleZh: "新增資源", titleEn: "New resource", url: "https://example.org/new" }, { by: "ci" });
  assert.ok((await query("SELECT id FROM external_links WHERE id=$1", [created.id])).rowCount === 1);
  await links.updateLink(created.id, { enabled: false, order: 5 }, { by: "ci" });
  assert.equal(links.publicLinks().some((item) => item.id === created.id), false);

  const concurrent = await Promise.all([0, 1, 2, 3].map((i) => links.createLink({
    titleEn: "Concurrent " + i, url: "https://example.org/" + i, order: 20 + i
  }, { by: "ci" })));
  assert.equal(new Set(concurrent.map((item) => item.id)).size, 4);
  for (const item of concurrent) await links.deleteLink(item.id);
  await links.deleteLink(created.id);

  const snapshot = links.exportLinksSnapshot();
  assert.equal(snapshot.items.length, 1);
  await links.restoreLinksSnapshot({ items: [...snapshot.items, {
    id: "restored-link", titleEn: "Restored", url: "https://example.org/restored",
    enabled: true, order: 20, createdAt: new Date().toISOString(), createdBy: "ci"
  }] });
  assert.equal(links.listLinks().some((item) => item.id === "restored-link"), true);

  fs.writeFileSync(path.join(dir, "links.json"), Buffer.from(JSON.stringify({ items: [], changed: true })));
  await assert.rejects(() => storage.assertPostgresLinksReady(), /links.json changed after import/);
  console.log("[links-postgres-runtime] guarded import, normalized CRUD, concurrent writes and backup snapshot restore passed");
} finally {
  await query("DELETE FROM external_links");
  await query("DELETE FROM admin_config_imports WHERE store_name='links'");
  fs.rmSync(dir, { recursive: true, force: true });
  await closeDatabase();
}
