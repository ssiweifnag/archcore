// Normalized persistence for owner-managed and automatically added architecture cases.
import { query, withTransaction } from "../db/postgres.mjs";

const KINDS = new Set(["custom", "auto"]);
const STORES = Object.freeze({ custom: "custom_cases", auto: "auto_cases" });

function kindOf(value) {
  if (!KINDS.has(value)) throw new TypeError("Invalid managed architecture case kind.");
  return value;
}

function columns(kind, record, entry) {
  const k = kindOf(kind);
  const raw = record || {};
  return [
    String(raw.id || entry.id),
    String(raw.name || entry.title || ""),
    String(raw.en || entry.titleEn || ""),
    String(raw.arch || ""),
    String(raw.country || ""),
    String(raw.place || ""),
    Number.isInteger(raw.y0) ? raw.y0 : null,
    Number.isInteger(raw.y1) ? raw.y1 : null,
    String(raw.type || ""),
    JSON.stringify({ managed_kind: k, entry, ...(record ? { record } : {}) }),
    `archcore-${k}-v1`
  ];
}

export function createArchitectureCasesRepository() {
  return {
    async listManaged(kind) {
      const k = kindOf(kind);
      const result = await query(
        "SELECT id, metadata FROM architecture_cases WHERE metadata->>'managed_kind' = $1 ORDER BY created_at, id",
        [k]
      );
      return result.rows.map((row) => row.metadata?.entry).filter(Boolean);
    },
    async saveManaged(kind, entry, record = null) {
      const values = columns(kind, record, entry);
      await query(
        `INSERT INTO architecture_cases
          (id,title,title_en,architect,country,city,year_start,year_end,category,metadata,source_version,created_at,updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,now(),now())
         ON CONFLICT (id) DO UPDATE SET
          title=EXCLUDED.title,title_en=EXCLUDED.title_en,architect=EXCLUDED.architect,
          country=EXCLUDED.country,city=EXCLUDED.city,year_start=EXCLUDED.year_start,
          year_end=EXCLUDED.year_end,category=EXCLUDED.category,metadata=EXCLUDED.metadata,
          source_version=EXCLUDED.source_version,updated_at=now()
         WHERE architecture_cases.metadata->>'managed_kind' = EXCLUDED.metadata->>'managed_kind'`,
        values
      );
      const check = await query("SELECT metadata->>'managed_kind' AS kind FROM architecture_cases WHERE id = $1", [values[0]]);
      if (!check.rowCount || check.rows[0].kind !== kind) {
        const err = new Error(`Architecture case id already belongs to another source: ${values[0]}`);
        err.code = "CASE_ID_CONFLICT";
        throw err;
      }
      return entry;
    },
    async deleteManaged(kind, id) {
      const result = await query(
        "DELETE FROM architecture_cases WHERE id = $1 AND metadata->>'managed_kind' = $2",
        [String(id), kindOf(kind)]
      );
      return result.rowCount > 0;
    },
    async importLegacySnapshots(snapshots) {
      return withTransaction(async (client) => {
        let imported = 0;
        for (const kind of ["custom", "auto"]) {
          const storeName = STORES[kind];
          const snapshot = snapshots[kind];
          const sha = snapshots.checksums?.[storeName];
          if (!/^[a-f0-9]{64}$/i.test(sha || "")) throw new TypeError(`Missing SHA-256 for ${storeName}.`);
          await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`architecture-case-import:${storeName}`]);
          const prior = await client.query("SELECT source_sha256 FROM architecture_case_imports WHERE store_name=$1 FOR UPDATE", [storeName]);
          if (prior.rowCount) {
            if (prior.rows[0].source_sha256.trim() !== sha) throw new Error(`A different ${storeName} snapshot was already imported; reconcile before retrying.`);
            continue;
          }
          const entries = kind === "custom" ? (Array.isArray(snapshot?.items) ? snapshot.items : []) : (Array.isArray(snapshot?.added) ? snapshot.added : []);
          for (const entry of entries) {
            if (!entry || typeof entry !== "object") continue;
            const record = kind === "custom" ? entry.record : (snapshots.autoRecords?.[entry.id] || null);
            const id = String(record?.id || entry.id || "");
            if (!id) continue;
            const vals = columns(kind, record, entry);
            await client.query(
              `INSERT INTO architecture_cases
                (id,title,title_en,architect,country,city,year_start,year_end,category,metadata,source_version,created_at,updated_at)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,now(),now())
               ON CONFLICT (id) DO NOTHING`,
              vals
            );
            const existing = await client.query("SELECT metadata->>'managed_kind' AS kind FROM architecture_cases WHERE id=$1", [id]);
            if (!existing.rowCount || existing.rows[0].kind !== kind) {
              throw new Error(`Cannot import managed case ${id}: the id already belongs to a different case source.`);
            }
            imported += 1;
          }
          await client.query(
            "INSERT INTO architecture_case_imports(store_name,source_sha256,imported_rows) VALUES($1,$2,$3)",
            [storeName, sha, entries.length]
          );
        }
        return { imported };
      });
    },
    async importStatus(storeName) {
      if (!Object.values(STORES).includes(storeName)) throw new TypeError("Invalid architecture case store.");
      const result = await query("SELECT source_sha256, imported_rows FROM architecture_case_imports WHERE store_name=$1", [storeName]);
      if (!result.rowCount) return null;
      return { sourceSha256: result.rows[0].source_sha256.trim(), importedRows: result.rows[0].imported_rows };
    },
    async clearManagedForTests() {
      await query("DELETE FROM architecture_cases WHERE metadata->>'managed_kind' IN ('custom','auto')");
      await query("DELETE FROM architecture_case_imports");
    }
  };
}
