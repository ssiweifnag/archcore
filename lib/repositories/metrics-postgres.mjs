// Normalized PostgreSQL repository for bounded product telemetry.
import { randomUUID } from "node:crypto";
import { query, withTransaction } from "../db/postgres.mjs";

const RETENTION_PER_KIND = 5000;
const RETENTION_LOCK = "470832145223";

function timestamp(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError("Invalid metrics timestamp.");
  return date;
}

export function createMetricsRepository() {
  async function record(kind, payload) {
    if (kind !== "pageview" && kind !== "event") throw new TypeError("Invalid metrics kind.");
    const id = String(payload.id || `m_${randomUUID().replaceAll("-", "")}`);
    const occurredAt = timestamp(payload.t ?? Date.now());
    await withTransaction(async (client) => {
      await client.query("SELECT pg_advisory_xact_lock($1::bigint)", [RETENTION_LOCK]);
      await client.query(
        `INSERT INTO product_metrics
          (id, kind, occurred_at, path, ref, event_type, name, meta)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
        [id, kind, occurredAt,
          kind === "pageview" ? String(payload.path || "/").slice(0, 200) : null,
          kind === "pageview" ? String(payload.ref || "").slice(0, 200) : null,
          kind === "event" ? String(payload.type || "event").slice(0, 40) : null,
          kind === "event" ? String(payload.name || "").slice(0, 120) : null,
          JSON.stringify(kind === "event" && payload.meta && typeof payload.meta === "object" ? payload.meta : {})]
      );
      await client.query(
        `DELETE FROM product_metrics
         WHERE id IN (
           SELECT id FROM (
             SELECT id, row_number() OVER (ORDER BY occurred_at DESC, id DESC) AS rn
             FROM product_metrics WHERE kind = $1
           ) ranked WHERE rn > $2
         )`,
        [kind, RETENTION_PER_KIND]
      );
    });
    return id;
  }

  return {
    recordPageview(payload) { return record("pageview", payload); },
    recordEvent(payload) { return record("event", payload); },
    async snapshot() {
      const result = await query(
        `SELECT id, kind, occurred_at, path, ref, event_type, name, meta
         FROM product_metrics
         ORDER BY occurred_at DESC, id DESC
         LIMIT $1`,
        [RETENTION_PER_KIND * 2]
      );
      const pageviews = [];
      const events = [];
      for (const row of result.rows) {
        const t = new Date(row.occurred_at).getTime();
        if (row.kind === "pageview") pageviews.push({ t, path: row.path || "/", ref: row.ref || "" });
        else events.push({ id: row.id, t, type: row.event_type || "event", name: row.name || "", meta: row.meta || {} });
      }
      return { pageviews, events };
    },
    async legacyImportStatus() {
      const result = await query("SELECT source_sha256, imported_rows FROM product_metrics_imports WHERE store_name = 'metrics'");
      if (!result.rowCount) return null;
      return { sourceSha256: result.rows[0].source_sha256.trim(), importedRows: result.rows[0].imported_rows };
    },
    async importLegacySnapshot({ pageviews, events, sourceSha256 }) {
      if (!/^[a-f0-9]{64}$/i.test(sourceSha256 || "")) throw new TypeError("A valid metrics source SHA-256 is required.");
      const pvs = Array.isArray(pageviews) ? pageviews.slice(-RETENTION_PER_KIND) : [];
      const evs = Array.isArray(events) ? events.slice(-RETENTION_PER_KIND) : [];
      await withTransaction(async (client) => {
        const prior = await client.query("SELECT source_sha256 FROM product_metrics_imports WHERE store_name = 'metrics' FOR UPDATE");
        if (prior.rowCount) {
          if (prior.rows[0].source_sha256.trim() !== sourceSha256) throw new Error("A different legacy metrics snapshot was already imported; reconcile it before retrying.");
          return;
        }
        for (const item of pvs) {
          await client.query(
            `INSERT INTO product_metrics(id,kind,occurred_at,path,ref,meta)
             VALUES($1,'pageview',$2,$3,$4,'{}'::jsonb) ON CONFLICT(id) DO NOTHING`,
            [String(item.id || `legacy_pv_${randomUUID().replaceAll("-", "")}`), timestamp(item.t ?? item.t), String(item.path || "/").slice(0,200), String(item.ref || "").slice(0,200)]
          );
        }
        for (const item of evs) {
          await client.query(
            `INSERT INTO product_metrics(id,kind,occurred_at,event_type,name,meta)
             VALUES($1,'event',$2,$3,$4,$5::jsonb) ON CONFLICT(id) DO NOTHING`,
            [String(item.id || `legacy_ev_${randomUUID().replaceAll("-", "")}`), timestamp(item.t ?? item.t), String(item.type || "event").slice(0,40), String(item.name || "").slice(0,120), JSON.stringify(item.meta && typeof item.meta === "object" ? item.meta : {})]
          );
        }
        await client.query(
          "INSERT INTO product_metrics_imports(store_name,source_sha256,imported_rows) VALUES('metrics',$1,$2)",
          [sourceSha256, pvs.length + evs.length]
        );
      });
      return { imported: pvs.length + evs.length };
    }
  };
}
