import { query, withTransaction } from "../db/postgres.mjs";

function mapRow(row) {
  return {
    id: row.id, titleZh: row.title_zh, titleEn: row.title_en,
    descZh: row.description_zh, descEn: row.description_en, url: row.url,
    enabled: row.enabled, order: row.display_order,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString(),
    createdBy: row.created_by,
    ...(row.updated_at ? { updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : new Date(row.updated_at).toISOString() } : {}),
    ...(row.updated_by ? { updatedBy: row.updated_by } : {})
  };
}

export function createLinksRepository() {
  return Object.freeze({
    async list() {
      const result = await query("SELECT * FROM external_links ORDER BY display_order, created_at, id");
      return result.rows.map(mapRow);
    },
    async importStatus() {
      const result = await query("SELECT source_sha256, imported_rows FROM admin_config_imports WHERE store_name='links'");
      return result.rowCount ? { sourceSha256: result.rows[0].source_sha256.trim(), importedRows: result.rows[0].imported_rows } : null;
    },
    async importLegacy(items, sha256) {
      return withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["archcore:admin-config:links"]);
        const prior = await client.query("SELECT source_sha256 FROM admin_config_imports WHERE store_name='links' FOR UPDATE");
        if (!prior.rowCount) {
          const existing = await client.query("SELECT count(*)::int AS count FROM external_links");
          if (existing.rows[0].count > 0) throw new Error("External links already exist in PostgreSQL without an import marker; refusing to overwrite.");
        }
        if (prior.rowCount) {
          if (prior.rows[0].source_sha256.trim() !== sha256) throw new Error("A different links.json snapshot was already imported; reconcile before retrying.");
          return { imported: false, count: items.length };
        }
        await insertItems(client, items);
        await client.query("INSERT INTO admin_config_imports(store_name,source_sha256,imported_rows) VALUES('links',$1,$2)", [sha256, items.length]);
        return { imported: true, count: items.length };
      });
    },
    async replace(items) {
      return withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["archcore:admin-config:links"]);
        await client.query("DELETE FROM external_links");
        await insertItems(client, items);
        await client.query("UPDATE admin_config_imports SET imported_rows=$1, imported_at=now() WHERE store_name='links'", [items.length]);
        return { saved: true, count: items.length };
      });
    }
  });
}

async function insertItems(client, items) {
  for (const item of items) {
    await client.query(
      `INSERT INTO external_links(id,title_zh,title_en,description_zh,description_en,url,enabled,display_order,created_at,created_by,updated_at,updated_by)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [item.id, item.titleZh || "", item.titleEn || "", item.descZh || "", item.descEn || "",
        item.url, item.enabled !== false, Number.isInteger(item.order) ? item.order : 100,
        item.createdAt || new Date().toISOString(), item.createdBy || "owner",
        item.updatedAt || null, item.updatedBy || null]
    );
  }
}
