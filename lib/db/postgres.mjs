// PostgreSQL connection boundary for the staged JSON -> PostgreSQL migration.
// PostgreSQL repositories are consumed by async runtime adapters and request handlers.
// Legacy synchronous JSON modules remain available only for the explicit JSON driver.

import pg from "pg";

let pool;

function databaseUrl() {
  const value = String(process.env.DATABASE_URL || "").trim();
  if (!value) throw new Error("DATABASE_URL is required for PostgreSQL operations.");
  return value;
}

export function getPool() {
  if (pool) return pool;
  const sslMode = String(process.env.PGSSLMODE || "").toLowerCase();
  const ssl = sslMode === "require"
    ? { rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED !== "false" }
    : undefined;
  pool = new pg.Pool({
    connectionString: databaseUrl(),
    max: Math.max(1, Math.min(20, Number.parseInt(process.env.PGPOOL_MAX || "5", 10) || 5)),
    connectionTimeoutMillis: Math.max(1000, Number.parseInt(process.env.PGCONNECT_TIMEOUT_MS || "5000", 10) || 5000),
    idleTimeoutMillis: Math.max(1000, Number.parseInt(process.env.PGIDLE_TIMEOUT_MS || "30000", 10) || 30000),
    application_name: "archcore",
    ...(ssl ? { ssl } : {})
  });
  pool.on("error", (err) => {
    console.error("[postgres] idle client error:", err.message);
  });
  return pool;
}

export async function query(text, values = []) {
  return getPool().query(text, values);
}

export async function withTransaction(work) {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch (rollbackError) {
      console.error("[postgres] rollback failed:", rollbackError.message);
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function checkDatabase() {
  const result = await query("SELECT current_database() AS database, now() AS server_time");
  return result.rows[0];
}

export async function closeDatabase() {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.end();
}
