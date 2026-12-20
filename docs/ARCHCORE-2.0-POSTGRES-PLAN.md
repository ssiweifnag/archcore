# ArchCore 2.0 PostgreSQL Upgrade Plan

> Status: planning baseline, 2026-12-18  
> Target branch: `upgrade/archcore-2.0-postgres-2026-12-18`  
> Base: `main` at `7a09cb7ace4eb30c720f818d5896a98c24fea105`  
> Scope: full 2.0; modular-monolith Node.js architecture; PostgreSQL-first persistence; no production deployment in this plan.

## 1. Safety and change policy

- All implementation commits must target this upgrade branch. Never commit to or force-update `main`.
- Do not connect migrations or test suites to production credentials or production data.
- Do not change Render's production service, environment variables, persistent disk, custom domain, or deploy hook from this branch.
- Use a dedicated development/staging PostgreSQL database and isolated test data.
- Take a verified, encrypted backup before any real-data migration. Keep the original JSON snapshot read-only until reconciliation and rollback windows expire.
- No PR merge, production migration, or production deployment without a separate explicit approval after review.
- Never commit API keys, database URLs, passwords, access tokens, backup archives, or real user data.

## 2. Baseline architecture confirmed

- Node.js >=20, ES Modules, native HTTP server and custom router.
- Native JavaScript SPA with hash routing and lazy-loaded views.
- No runtime dependencies declared in `package.json`; no PostgreSQL driver or migration framework is currently configured.
- JSON-file persistence and in-memory cache in `lib/store.mjs`.
- Authentication and credit logic in `lib/auth.mjs`; bearer tokens are held in browser `localStorage` by `public/js/api.js`.
- NVIDIA NIM integration in `lib/nvidia.mjs`; MCP HTTP JSON-RPC integration in `lib/mcp-skills.mjs`.
- Existing test scripts cover smoke/API, planning, NVIDIA, admin, observability, i18n, credits/MCP and auto-cases. No GitHub Actions workflow was found at `.github/workflows` in the inspected tree.
- Static architecture/curriculum knowledge data is currently shipped in source modules; runtime-edited data is persisted separately.

## 3. Work packages

### P0 — Security and operational reliability

1. **Bootstrap credentials**
   - In production mode, fail closed if the initial owner password is absent or equals the known built-in default.
   - Preserve existing owner accounts; add an explicit, audited password-rotation path.
   - Add startup checks that distinguish a new empty data store from an existing installation.

2. **MCP and AI-provider egress security**
   - Resolve and validate all A/AAAA records before connecting; reject loopback, private, link-local, multicast, reserved and cloud metadata ranges, including IPv4-mapped IPv6.
   - Prevent DNS rebinding by pinning/validating the resolved destination at connection time.
   - Disable redirects by default; if redirects are required, revalidate every hop and destination.
   - Apply equivalent URL/egress controls to configurable NVIDIA and search-provider endpoints.
   - Keep explicit, narrowly scoped opt-in for private endpoints in trusted development environments only.

3. **Session security**
   - Move browser authentication from persistent localStorage bearer tokens to Secure, HttpOnly, SameSite cookies.
   - Add CSRF protection for state-changing requests, session rotation/revocation, logout and bounded session lifetimes.
   - Provide a compatibility transition for existing bearer clients and invalidate legacy tokens only at a planned cutover.

4. **Rate limits and resource budgets**
   - Centralize limits for login/register, public text/image search, AI generation, uploads and MCP invocation.
   - Add user/IP quotas, concurrency caps, request-body limits and AI token budgets.
   - Use a shared backend (PostgreSQL initially; Redis only if measured load justifies it) so limits survive restarts and multiple instances.

5. **Reliable persistence**
   - Make write failures observable to callers; never report a successful mutation after a failed commit.
   - Add structured error handling, atomicity and idempotency for credit operations and other mutations.
   - Add readiness checks for required dependencies and graceful shutdown.

### P1 — PostgreSQL foundation and data migration

1. Add a small persistence adapter boundary so route/domain modules no longer depend directly on JSON file operations.
2. Introduce PostgreSQL connection pooling, TLS configuration, health checks, parameterized queries and transaction helpers.
3. Add versioned SQL migrations and a schema migration ledger. Migrations must be repeatable, ordered and tested against an empty database and an upgraded database.
4. Migrate runtime domains in controlled slices:
   - users, password hashes, account state and sessions;
   - credit accounts, immutable credit ledger and grant/reversal records;
   - planning history and search history;
   - custom and auto-generated cases;
   - curriculum overrides and important-course relations;
   - external links, MCP skill configuration, feedback and metrics.
5. Keep secrets out of ordinary backup/export flows. Move provider keys to environment-managed secrets or authenticated encryption with a documented key-rotation procedure.
6. Build an idempotent JSON-to-PostgreSQL importer with dry-run, source checksums, per-store counts, validation reports and transaction-safe batches.
7. Keep JSON export/restore tooling as a recovery and migration aid during the transition. Do not dual-write indefinitely; use a documented cutover and reconciliation checkpoint.

### P2 — Search, RAG and AI platform

1. Preserve current deterministic keyword/image search as a fallback and regression baseline.
2. Add PostgreSQL full-text search plus pgvector embeddings for hybrid retrieval.
3. Add document ingestion pipeline for supported PDF/DOCX inputs, extraction/OCR where needed, chunking, metadata, versioning and access control.
4. Add reranking and source-level citations; do not present generated answers as authoritative without traceable source references.
5. Introduce a provider adapter for NVIDIA and future OpenAI-compatible/local providers with shared timeout, retry, cancellation, usage accounting and error normalization.
6. Add retrieval and answer-quality evaluation datasets for Traditional Chinese and English.

### P3 — Product expansion toward ArchCore 2.0

Build these as modules inside the existing modular monolith, not as an immediate microservice rewrite:

- ArchVista: architecture case library, image and document retrieval.
- ChronoArch: architecture history and comparative knowledge graph.
- ArchWeave: course/curriculum graph and learning workspace.
- ArchLaw: Taiwan building-code reference, versioned clauses and traceable compliance checklists.
- ArchEngineer: engineering calculations and drawing interpretation, with explicit assumptions, units and professional review warnings.
- ArchProject: enterprise project workspace, roles, document revisions, audit trail, tasks and project knowledge base.

For regulated/code and engineering workflows, distinguish educational guidance from professional sign-off. Use verified source editions, effective dates, jurisdiction and citations.

## 4. Proposed PostgreSQL domain model

Initial normalized core (names are provisional):

- `users`, `sessions`, `password_reset_events`
- `credit_accounts`, `credit_ledger_entries`, `credit_grants`
- `planning_records`, `search_history`
- `cases`, `case_media`, `case_embeddings`
- `courses`, `course_prerequisites`, `course_overrides`
- `external_links`, `mcp_skills`, `feedback`
- `documents`, `document_versions`, `document_chunks`, `embeddings`
- `projects`, `project_memberships`, `project_documents`, `audit_events`
- `schema_migrations`

Use foreign keys, unique constraints, check constraints, UTC timestamps, indexes for common filters, JSONB only for genuinely flexible metadata, and pgvector for embedding columns. Credit balance changes must update the account and append a ledger row in one database transaction. Do not duplicate the full credit balance as the sole source of truth.

Static source-controlled catalog data should not be blindly copied into mutable tables. Decide per domain whether the authoritative source is code, curated database rows, or a versioned import.

## 5. Migration sequence and release gates

1. Freeze a baseline commit and document current API contracts.
2. Add automated CI and a disposable test database.
3. Add the adapter and PostgreSQL schema without changing production configuration.
4. Migrate one low-risk domain first; verify counts and behavior.
5. Migrate accounts and credits only after transaction, concurrency and recovery tests pass.
6. Run JSON import in dry-run, then in staging; reconcile counts, ownership, balances and timestamps.
7. Run old and new API contract tests against staging; verify backup and rollback procedure.
8. Open a draft PR for review. Keep it unmerged until explicit approval.
9. Production cutover requires a separate maintenance window, verified backup, tested restore, connection-string/secrets plan, data reconciliation and rollback decision point.
10. Enable new modules only after their own acceptance tests and professional-content review.

## 6. Test and acceptance plan

### Existing regression suites
Run all existing scripts in an isolated environment:
- `npm test`
- `npm run test:api`
- `npm run test:planning`
- `npm run test:nvidia`
- `npm run test:admin`
- `npm run test:observability`
- `npm run test:i18n`
- `npm run test:credits-mcp`

Also run syntax/import checks and the performance budget. Lighthouse remains a separate browser/performance job and must not be pointed at production during development.

### New database tests
- Empty schema install, sequential upgrades, failed migration rollback and migration ledger integrity.
- JSON import dry-run, idempotent re-run, malformed input rejection, checksum/count reconciliation.
- CRUD, pagination, sorting, filtering and user-data ownership isolation for every migrated domain.
- Connection loss, pool exhaustion, transaction rollback, restart and graceful shutdown.
- Backup/export and restore into a clean disposable database.

### Security tests
- Owner bootstrap missing/default password rejection in production mode.
- Session cookie flags, CSRF rejection, expiry, rotation and revocation.
- MCP DNS answers containing public+private records, IPv4-mapped IPv6, redirects to private/metadata targets, rebinding and timeout cases.
- NVIDIA/search custom URL validation and redirect handling.
- Rate-limit behavior across server restarts and multiple app instances.
- Authorization boundaries for user, owner, project and document resources.

### Credit/concurrency tests
- Parallel spend requests cannot overspend.
- Grant/reversal and balance/ledger updates are atomic.
- Retry/idempotency keys do not duplicate charges or grants.
- AI failure/refund behavior is deterministic and auditable.

### RAG and product tests
- Retrieval relevance and citation correctness on curated zh-Hant/en datasets.
- No citation hallucination; unknown or unsupported facts are explicitly surfaced.
- Document access control, version isolation and deletion propagation.
- Architectural code references include jurisdiction, edition/effective date and clause citations.
- Engineering outputs include units, assumptions, validation ranges and review requirements.

### Acceptance gates
- All existing tests pass or any baseline failures are documented and triaged.
- New database/security/concurrency tests pass.
- No secrets or production data appear in commits, logs or fixtures.
- Migration report reconciles every source store and credit balance.
- Staging backup restore is demonstrated.
- No production deployment or merge occurs without separate approval.

## 7. Current review limitations

This is a first-pass static review of core files and repository structure. No tests have been executed in an isolated runtime, no production environment or database has been accessed, and this plan does not claim a complete line-by-line audit. Implementation should begin with a second-pass inventory of every store key, mutation path, API contract and test fixture before schema finalization.
