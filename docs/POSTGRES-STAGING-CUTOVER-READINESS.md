# PostgreSQL Staging Cutover Readiness Audit

> Audit date: 2026-12-19  
> Audited ref: `upgrade/archcore-2.0-postgres-2026-12-18` at `b4a77bb06d26f7b4c54b1ff753ef3f1f68a30793`  
> Status: **NOT READY for full staging cutover**  
> Scope: static source review only. No user staging database was provisioned or accessed.

## Executive decision

Do not switch the complete application to PostgreSQL yet. The repository contains working PostgreSQL foundations and several migrated domain adapters, but the active application still contains synchronous JSON store consumers. PostgreSQL support is a staged, partial migration, not a complete persistence cutover.

The successful GitHub Actions run for the audited commit validates the disposable CI PostgreSQL database and the tests included in that workflow. It does not validate a separately provisioned staging service, real-data import, full backup/restore, or all application routes running with PostgreSQL as the only persistence backend.

## Confirmed implementation

- PostgreSQL connection pool, transaction helper and health query exist in `lib/db/postgres.mjs`.
- Ordered SQL migrations and checksum protection exist in `scripts/db-migrate.mjs`; applying migrations requires explicit staging confirmation and an expected database name.
- JSON import is dry-run by default and staging-guarded for apply; it checks the actual database name and protects different existing payloads unless replacement is explicitly requested.
- Dedicated repository/adaptor code exists for users, credits, metrics, architecture cases, courses, links, MCP skills and runtime settings.
- Async domain-store adapter supports only `planning_history`, `search_history` and `feedback`.
- Startup checks currently validate selected PostgreSQL domains (identity/history/metrics, managed cases, courses); readiness coverage must be confirmed for every migrated domain and every route that consumes it.
- The current CI workflow uses a disposable PostgreSQL service named `archcore_test`.

## Blocking gaps

### 1. Application-wide persistence cutover is incomplete

- `lib/store.mjs` explicitly describes itself as the transitional JSON persistence adapter and remains active for callers not yet migrated.
- `lib/db/postgres.mjs` explicitly states that it is not wired into request handlers yet because synchronous store consumers must be migrated domain-by-domain.
- `lib/domain-store-runtime.mjs` allows only three history domains; it explicitly says settings and content stores remain JSON.
- Therefore setting `ARCHCORE_STORAGE_DRIVER=postgres` does not by itself prove that all runtime data is PostgreSQL-backed. Every direct `load()`, `set()`, and `save()` consumer must be inventoried and migrated or explicitly classified as immutable/source-controlled data.

### 2. PostgreSQL backup/restore coverage is incomplete

In PostgreSQL mode, `lib/backup.mjs` explicitly adds normalized snapshots for courses, links, MCP skills and encrypted runtime settings. Other JSON files on disk are included by its filesystem scan, but that does not constitute an export of normalized PostgreSQL tables.

Before staging can be considered recoverable, implement and test a consistent PostgreSQL backup/restore path covering at least:
- users and sessions (with a deliberate session restore/revocation policy);
- credit accounts, immutable ledger entries and grants;
- metrics and import/checksum metadata;
- custom and auto architecture cases;
- planning/search history and feedback;
- courses, links, MCP skills and encrypted settings;
- schema version and all required import-status metadata.

A PostgreSQL-native backup (for example, a staging-only `pg_dump` artifact) may be used as the authoritative full database recovery point, with application-level exports retained for portable domain recovery. Document encryption, retention and key custody. The settings encryption key must be backed up separately and tested; encrypted values are unrecoverable without it.

### 3. Restore atomicity and recovery evidence

- Current application restore loops through stores and calls domain-specific restore functions; it is not a single transaction across all normalized domains.
- A pre-restore application snapshot is created, but a full PostgreSQL database restore and a clean-database recovery drill have not been demonstrated.
- Define the restore order, transaction boundaries, foreign-key dependencies, session invalidation, and rollback behavior for partial failures.

### 4. Staging environment has not been validated

- CI PostgreSQL is disposable and ephemeral; it is not the user's persistent staging database.
- No external staging DATABASE_URL, database identity, hosting service, persistent backup location, or staging deployment was verified in this audit.
- Do not put credentials in source control or chat. Configure them through the hosting provider's protected environment/secret store.

## Required next work, in order

1. Produce a static inventory of every runtime JSON store and every direct JSON store consumer; classify each as migrated, intentionally file-backed, static/source-controlled, or blocking.
2. Complete repository adapters and route/runtime conversion for all mutable domains. Add tests that run the actual application routes with `ARCHCORE_STORAGE_DRIVER=postgres`.
3. Add a PostgreSQL-native full backup and a documented application-level export manifest; include restore into a fresh isolated database.
4. Add parity checks: per-table counts, primary-key sets, ownership relations, account balances versus ledger-derived balances, timestamps, checksums and orphan detection.
5. Add fail-closed startup readiness checks for every required migrated domain; health/readiness endpoints must not return ready if PostgreSQL is unavailable or required imports are missing.
6. Provision a persistent isolated staging database and deployment target. Run migrations, dry-run import, reviewed staging import, parity report, application smoke tests, backup and restore drill.
7. Only after all gates pass, request explicit approval for production planning. This audit does not authorize production changes.

## Staging acceptance checklist

- [ ] Inventory covers every runtime JSON store and every direct store consumer.
- [ ] No mutable runtime domain silently falls back to JSON in PostgreSQL mode.
- [ ] All required schema migrations apply cleanly to an empty staging database.
- [ ] Import is idempotent and refuses unexpected database identity or unapproved replacement.
- [ ] Every domain's counts, IDs, ownership and critical values reconcile.
- [ ] Credit balances reconcile against ledger entries and grants.
- [ ] Application routes pass with PostgreSQL as the only mutable persistence backend.
- [ ] PostgreSQL full backup is created, integrity-checked and stored securely.
- [ ] Restore into a separate clean database succeeds and passes parity checks.
- [ ] Startup/readiness fails closed when required database or import state is missing.
- [ ] Staging deployment and operational smoke tests pass.
- [ ] Production remains untouched until separate explicit approval.

## Safety boundary

This audit makes no changes to `main`, production services, production environment variables or production data. The existing upgrade branch and draft PR remain unmerged. The preservation branch is a source-code snapshot, not a database backup.
