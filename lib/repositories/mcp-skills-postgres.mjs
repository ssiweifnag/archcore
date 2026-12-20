import { query, withTransaction } from "../db/postgres.mjs";

function mapRow(row) {
  return {
    id: row.id, name: row.name, nameEn: row.name_en,
    description: row.description, descriptionEn: row.description_en,
    endpoint: row.endpoint, tools: Array.isArray(row.tools) ? row.tools : [],
    enabled: row.enabled,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString(),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : new Date(row.updated_at).toISOString(),
    by: row.created_by
  };
}

export function createMcpSkillsRepository() {
  return Object.freeze({
    async list() {
      const result = await query("SELECT * FROM mcp_skill_endpoints ORDER BY created_at,id");
      return result.rows.map(mapRow);
    },
    async importStatus() {
      const result = await query("SELECT source_sha256, imported_rows FROM admin_config_imports WHERE store_name='mcp_skills'");
      return result.rowCount ? { sourceSha256: result.rows[0].source_sha256.trim(), importedRows: result.rows[0].imported_rows } : null;
    },
    async importLegacy(items, sha256) {
      return withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["archcore:admin-config:mcp-skills"]);
        const prior = await client.query("SELECT source_sha256 FROM admin_config_imports WHERE store_name='mcp_skills' FOR UPDATE");
        if (!prior.rowCount) {
          const existing = await client.query("SELECT count(*)::int AS count FROM mcp_skill_endpoints");
          if (existing.rows[0].count > 0) throw new Error("Custom MCP skills already exist in PostgreSQL without an import marker; refusing to overwrite.");
        }
        if (prior.rowCount) {
          if (prior.rows[0].source_sha256.trim() !== sha256) throw new Error("A different mcp_skills.json snapshot was already imported; reconcile before retrying.");
          return { imported: false, count: items.length };
        }
        await insertItems(client, items);
        await client.query("INSERT INTO admin_config_imports(store_name,source_sha256,imported_rows) VALUES('mcp_skills',$1,$2)", [sha256, items.length]);
        return { imported: true, count: items.length };
      });
    },
    async replace(items) {
      return withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["archcore:admin-config:mcp-skills"]);
        await client.query("DELETE FROM mcp_skill_endpoints");
        await insertItems(client, items);
        await client.query("UPDATE admin_config_imports SET imported_rows=$1, imported_at=now() WHERE store_name='mcp_skills'", [items.length]);
        return { saved: true, count: items.length };
      });
    }
  });
}

async function insertItems(client, items) {
  for (const item of items) {
    await client.query(
      `INSERT INTO mcp_skill_endpoints(id,name,name_en,description,description_en,endpoint,tools,enabled,created_at,updated_at,created_by)
       VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11)`,
      [item.id, item.name, item.nameEn || "", item.description || "", item.descriptionEn || "",
        item.endpoint, JSON.stringify(Array.isArray(item.tools) ? item.tools : []), item.enabled !== false,
        item.createdAt || new Date().toISOString(), item.updatedAt || item.createdAt || new Date().toISOString(),
        item.by || "owner"]
    );
  }
}
