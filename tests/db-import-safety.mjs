// Fast, dependency-free checks for the importer's safety gates and exclusions.
// Full PostgreSQL migration/import integration tests run against a disposable DB.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const importer = fs.readFileSync(path.join(ROOT, "scripts/import-json-to-postgres.mjs"), "utf8");
const identityImporter = fs.readFileSync(path.join(ROOT, "scripts/import-identity-json-to-postgres.mjs"), "utf8");
const usersRepository = fs.readFileSync(path.join(ROOT, "lib/repositories/users-postgres.mjs"), "utf8");
const creditsRepository = fs.readFileSync(path.join(ROOT, "lib/repositories/credits-postgres.mjs"), "utf8");
const migrations = fs.readdirSync(path.join(ROOT, "db", "migrations")).sort();
const identitySchema = fs.readFileSync(path.join(ROOT, "db/migrations/0002_identity_and_credits.sql"), "utf8");
const contentSchema = fs.readFileSync(path.join(ROOT, "db/migrations/0003_content_projects.sql"), "utf8");
const legacySchema = fs.readFileSync(path.join(ROOT, "db/migrations/0001_legacy_store.sql"), "utf8");
const dbModule = fs.readFileSync(path.join(ROOT, "lib/db/postgres.mjs"), "utf8");
const migrationRunner = fs.readFileSync(path.join(ROOT, "scripts/db-migrate.mjs"), "utf8");
const importerHasStagingGuard = /ARCHCORE_IMPORT_TARGET !== "staging"/.test(importer);
const migrationHasDbGuard = /ARCHCORE_DB_TARGET !== "staging"/.test(migrationRunner);

assert.match(importer, /const APPLY = process\.argv\.includes\("--apply"\)/);
assert.match(importer, /ARCHCORE_IMPORT_TARGET !== "staging"/);
assert.equal(importerHasStagingGuard, true);
assert.match(importer, /ARCHCORE_DB_EXPECTED_NAME/);
assert.match(importer, /current_database\\(\\)/);
assert.equal(migrationHasDbGuard, true);
assert.match(importer, /current_database\(\)/);
assert.match(migrationRunner, /current_database\(\)/);
assert.match(importer, /ARCHCORE_IMPORT_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY"/);
assert.match(importer, /new Set\(\["settings"\]\)/);
assert.match(importer, /ON CONFLICT \(store_name\) DO UPDATE/);
assert.match(importer, /source_sha256/);
assert.match(identityImporter, /ARCHCORE_IDENTITY_IMPORT_TARGET !== "staging"/);
assert.match(identityImporter, /ARCHCORE_IDENTITY_IMPORT_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY"/);
assert.match(identityImporter, /current_database\(\)/);
assert.match(identityImporter, /legacy_ledger/);
assert.match(identityImporter, /legacy_opening/);
assert.match(identityImporter, /withTransaction/);
assert.match(usersRepository, /createSession/);
assert.match(usersRepository, /findActiveSession/);
assert.match(usersRepository, /revokeAllSessions/);
assert.match(usersRepository, /token_version = token_version \+ 1/);
assert.match(creditsRepository, /withTransaction/);
assert.match(creditsRepository, /FOR UPDATE/);
assert.match(creditsRepository, /idempotency_key/);
assert.match(creditsRepository, /INSUFFICIENT_CREDITS/);
assert.match(creditsRepository, /CREDIT_BALANCE_LIMIT/);
assert.match(creditsRepository, /GRANT_ALREADY_REVERSED/);
assert.deepEqual(migrations, ["0001_legacy_store.sql", "0002_identity_and_credits.sql", "0003_content_projects.sql"]);

assert.match(legacySchema, /payload jsonb NOT NULL/);
assert.match(identitySchema, /username_normalized text NOT NULL UNIQUE/);
assert.match(identitySchema, /credit_ledger_entries/);
assert.match(identitySchema, /idempotency_key text UNIQUE/);
assert.match(identitySchema, /FOREIGN KEY|REFERENCES users/);
assert.match(contentSchema, /architecture_cases/);
assert.match(contentSchema, /document_versions/);
assert.match(contentSchema, /document_chunks/);
assert.match(contentSchema, /project_memberships/);
assert.match(contentSchema, /access_scope/);
assert.match(dbModule, /BEGIN/);
assert.match(dbModule, /ROLLBACK/);
assert.match(migrationRunner, /pg_advisory_lock/);
assert.match(migrationRunner, /checksum/);
assert.match(migrationRunner, /Applied migration was modified/);

console.log("[db-import-safety] staging guard, secret exclusion, checksums, schema constraints and migration locking verified");
