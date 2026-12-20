import { query, withTransaction } from "../db/postgres.mjs";

export function createRuntimeSettingsRepository() {
  return Object.freeze({
    async read() {
      const result = await query("SELECT payload FROM runtime_settings WHERE id='owner'");
      return result.rowCount ? result.rows[0].payload : {};
    },
    async importStatus() {
      const result = await query("SELECT source_sha256 FROM runtime_settings_imports WHERE id='owner'");
      return result.rowCount ? result.rows[0].source_sha256.trim() : null;
    },
    async importLegacy(payload, sha256) {
      return withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["archcore:runtime-settings"]);
        const prior = await client.query("SELECT source_sha256 FROM runtime_settings_imports WHERE id='owner' FOR UPDATE");
        if (prior.rowCount) {
          if (prior.rows[0].source_sha256.trim() !== sha256) throw new Error("A different settings.json snapshot was already imported; reconcile before retrying.");
          return { imported: false };
        }
        const existing = await client.query("SELECT count(*)::int AS count FROM runtime_settings");
        if (existing.rows[0].count > 0) throw new Error("Runtime settings already exist in PostgreSQL without an import marker; refusing to overwrite.");
        await client.query("INSERT INTO runtime_settings(id,payload,updated_at) VALUES('owner',$1::jsonb,now())", [JSON.stringify(payload)]);
        await client.query("INSERT INTO runtime_settings_imports(id,source_sha256) VALUES('owner',$1)", [sha256]);
        return { imported: true };
      });
    },
    async save(payload) {
      await query(
        `INSERT INTO runtime_settings(id,payload,updated_at) VALUES('owner',$1::jsonb,now())
         ON CONFLICT(id) DO UPDATE SET payload=EXCLUDED.payload, updated_at=now()`,
        [JSON.stringify(payload)]
      );
      return { saved: true };
    }
  });
}
