// PostgreSQL implementation of the async repository contract.
// Uses the compatibility table during staged domain-by-domain migration.
import { query, withTransaction, checkDatabase } from "../db/postgres.mjs";

const KEY_RE = /^[a-z][a-z0-9_]{1,40}$/;
function validateKey(key) {
  if (!KEY_RE.test(String(key))) throw new Error("Invalid repository key.");
  return String(key);
}

export function createPostgresRepository() {
  return Object.freeze({
    driver: "postgres",
    async get(key, fallback = null) {
      const result = await query("SELECT payload FROM app_kv_store WHERE store_name = $1", [validateKey(key)]);
      return result.rowCount ? result.rows[0].payload : fallback;
    },
    async put(key, value) {
      const name = validateKey(key);
      await query(
        `INSERT INTO app_kv_store(store_name, payload, source_sha256, imported_at, updated_at)
         VALUES ($1, $2::jsonb, repeat('0', 64), now(), now())
         ON CONFLICT (store_name) DO UPDATE SET payload = EXCLUDED.payload, updated_at = now()`,
        [name, JSON.stringify(value)]
      );
      return value;
    },
    async update(key, updater, fallback = null) {
      if (typeof updater !== "function") throw new TypeError("Repository updater must be a function.");
      const name = validateKey(key);
      return withTransaction(async (client) => {
        // Serialize updates even when the key does not exist yet (SELECT FOR
        // UPDATE alone cannot lock a missing row).
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [name]);
        const result = await client.query(
          "SELECT payload FROM app_kv_store WHERE store_name = $1 FOR UPDATE",
          [name]
        );
        const current = result.rowCount ? result.rows[0].payload : fallback;
        const next = await updater(current);
        await client.query(
          `INSERT INTO app_kv_store(store_name, payload, source_sha256, imported_at, updated_at)
           VALUES ($1, $2::jsonb, repeat('0', 64), now(), now())
           ON CONFLICT (store_name) DO UPDATE SET payload = EXCLUDED.payload, updated_at = now()`,
          [name, JSON.stringify(next)]
        );
        return next;
      });
    },
    async delete(key) {
      const result = await query("DELETE FROM app_kv_store WHERE store_name = $1", [validateKey(key)]);
      return result.rowCount > 0;
    },
    async health() {
      const identity = await checkDatabase();
      return { ok: true, driver: "postgres", database: identity.database, serverTime: identity.server_time };
    }
  });
}
