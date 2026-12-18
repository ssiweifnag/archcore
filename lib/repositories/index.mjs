// Central async repository factory. Existing synchronous store.mjs remains
// active until each caller is migrated and regression-tested.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJsonRepository } from "./json.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const runtimeDir = process.env.ARCHCORE_DATA_DIR
  ? path.resolve(process.env.ARCHCORE_DATA_DIR)
  : path.join(ROOT, "data", "runtime");

let repository;

export async function getRepository() {
  if (repository) return repository;
  const driver = String(process.env.ARCHCORE_STORAGE_DRIVER || "json").toLowerCase();
  if (driver === "json") {
    repository = createJsonRepository({ directory: runtimeDir });
    return repository;
  }
  if (driver === "postgres") {
    // Dynamic import prevents the legacy JSON-only runtime from requiring a
    // live DATABASE_URL before the PostgreSQL cutover is explicitly enabled.
    const { createPostgresRepository } = await import("./postgres.mjs");
    repository = createPostgresRepository();
    return repository;
  }
  throw new Error(`Unsupported ARCHCORE_STORAGE_DRIVER: ${driver}`);
}

export function resetRepositoryForTests() {
  repository = undefined;
}
