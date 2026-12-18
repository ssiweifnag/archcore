// Fast, dependency-free checks for the importer's safety gates and exclusions.
// Full PostgreSQL migration/import integration tests run against a disposable DB.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const importer = fs.readFileSync(path.join(ROOT, "scripts/import-json-to-postgres.mjs"), "utf8");
const migrations = fs.readdirSync(path.join(ROOT, "db", "migrations")).sort();

assert.match(importer, /const APPLY = process\.argv\.includes\("--apply"\)/);
assert.match(importer, /ARCHCORE_IMPORT_TARGET !== "staging"/);
assert.match(importer, /ARCHCORE_IMPORT_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY"/);
assert.match(importer, /new Set\(\["settings"\]\)/);
assert.match(importer, /ON CONFLICT \(store_name\) DO UPDATE/);
assert.match(importer, /source_sha256/);
assert.deepEqual(migrations, ["0001_legacy_store.sql", "0002_identity_and_credits.sql"]);

console.log("[db-import-safety] staging guard, secret exclusion, checksums and migrations verified");
