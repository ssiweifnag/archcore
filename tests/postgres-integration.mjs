import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createUsersRepository } from "../lib/repositories/users-postgres.mjs";
import { createCreditsRepository } from "../lib/repositories/credits-postgres.mjs";
import { createMetricsRepository } from "../lib/repositories/metrics-postgres.mjs";
import { createArchitectureCasesRepository } from "../lib/repositories/architecture-cases-postgres.mjs";
import { COURSES, PROGRAM, IMPORTANT_COURSES } from "../data/courses.mjs";
import { CASE_POOL } from "../data/case-pool.mjs";
import { LIBRARY, LIBRARY_BY_ID } from "../lib/library.mjs";
import { query, closeDatabase } from "../lib/db/postgres.mjs";

const expected = process.env.ARCHCORE_DB_EXPECTED_NAME;
if (process.env.ARCHCORE_DB_TARGET !== "staging" ||
    process.env.ARCHCORE_DB_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY" ||
    !expected || !/(staging|test|dev)/i.test(expected)) {
  throw new Error("PostgreSQL integration test requires explicit staging/test database confirmation.");
}
const identity = await query("SELECT current_database() AS database");
if (identity.rows[0].database !== expected) {
  throw new Error(`Refusing integration test against "${identity.rows[0].database}"; expected "${expected}".`);
}

const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "archcore-pg-history-"));
process.env.ARCHCORE_DATA_DIR = testDataDir;
process.env.ARCHCORE_STORAGE_DRIVER = "postgres";
const authRuntime = await import("../lib/auth-runtime.mjs");
const domainStore = await import("../lib/domain-store-runtime.mjs");
const feedback = await import("../lib/feedback.mjs");
const metrics = await import("../lib/metrics.mjs");
const metricsRepo = createMetricsRepository();
const caseRepo = createArchitectureCasesRepository();
const caseRuntime = await import("../lib/case-storage-runtime.mjs");
const customCases = await import("../lib/custom-cases.mjs");
const autoCases = await import("../lib/case-autogen.mjs");
const users = createUsersRepository();
const credits = createCreditsRepository();
const ids = [];
const user = () => ({
  id: `it_user_${crypto.randomUUID().replaceAll("-", "")}`,
  username: `it_${crypto.randomUUID().replaceAll("-", "").slice(0, 18)}`,
  salt: "integration-salt",
  hash: "integration-hash",
  role: "user",
  createdAt: new Date().toISOString(),
  tokenVersion: 0
});

async function create(initialCredits) {
  const item = user();
  ids.push(item.id);
  await users.create(item, { initialCredits });
  return item;
}

async function addSession(userId) {
  const token = crypto.randomBytes(32).toString("hex");
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const id = `it_session_${crypto.randomUUID().replaceAll("-", "")}`;
  await users.createSession({
    id, userId, tokenHash: hash,
    expiresAt: new Date(Date.now() + 60000).toISOString(), userAgent: "ArchCore CI"
  });
  assert.equal((await users.findActiveSession(hash)).user.id, userId);
  return { id, hash };
}

try {
  const concurrentUser = await create(100);
  const attempts = await Promise.allSettled(Array.from({ length: 15 }, (_, index) =>
    credits.spend({
      userId: concurrentUser.id, amount: 10, reason: "integration_test",
      idempotencyKey: `concurrent:${concurrentUser.id}:${index}`
    })
  ));
  assert.equal(attempts.filter((x) => x.status === "fulfilled").length, 10);
  assert.equal(attempts.filter((x) => x.status === "rejected" && x.reason.status === 402).length, 5);
  assert.equal(await credits.balance(concurrentUser.id), 0);

  const retryUser = await create(50);
  const first = await credits.spend({ userId: retryUser.id, amount: 5, idempotencyKey: `retry:${retryUser.id}` });
  const retry = await credits.spend({ userId: retryUser.id, amount: 5, idempotencyKey: `retry:${retryUser.id}` });
  assert.equal(first.credits, 45);
  assert.equal(retry.credits, 45);
  assert.equal(retry.replayed, true);
  await assert.rejects(
    () => credits.adjust({ userId: retryUser.id, delta: -100, idempotencyKey: `overdraw:${retryUser.id}` }),
    (err) => err.code === "INSUFFICIENT_CREDITS"
  );

  const grantUser = await create(20);
  const grant = await credits.grant({ userId: grantUser.id, amount: 30, note: "integration", createdBy: "ci" });
  assert.equal(grant.credits, 50);
  const reversed = await credits.reverseGrant({ grantId: grant.id, actor: "ci" });
  assert.equal(reversed.credits, 20);
  assert.equal(reversed.reversedAmount, 30);
  await assert.rejects(
    () => credits.reverseGrant({ grantId: grant.id, actor: "ci" }),
    (err) => err.code === "GRANT_ALREADY_REVERSED"
  );

  const owner = { ...user(), role: "owner" };
  ids.push(owner.id);
  await users.create(owner, { initialCredits: 0 });

  // PostgreSQL startup must reject a stale or partially imported users.json.
  const legacyIdentity = [{ ...owner, credits: 0, ledger: [] }];
  const legacyIdentityRaw = JSON.stringify(legacyIdentity);
  const legacyIdentitySha = crypto.createHash("sha256").update(legacyIdentityRaw).digest("hex");
  fs.writeFileSync(path.join(testDataDir, "users.json"), legacyIdentityRaw);
  await assert.rejects(() => authRuntime.initializeAuthRuntime(), /users.json identity import mismatch/);
  await query(
    "UPDATE users SET legacy_metadata = $2::jsonb WHERE id = $1",
    [owner.id, JSON.stringify({ migration_source_sha256: legacyIdentitySha })]
  );

  const legacyPlanning = { legacy_user: [{ id: "legacy_plan", title: "Imported plan" }] };
  const legacySearch = { legacy_user: [{ id: "legacy_search", query: "Imported search" }] };
  const legacyFeedback = [{ id: "legacy_feedback", content: "Imported feedback", status: "待處理" }];
  const legacyMetrics = { pageviews: [{ t: Date.now(), path: "/legacy-imported", ref: "json" }], events: [{ id: "legacy_metric_event", t: Date.now(), type: "legacy", name: "imported", meta: { source: "json" } }] };
  fs.writeFileSync(path.join(testDataDir, "planning_history.json"), JSON.stringify(legacyPlanning));
  fs.writeFileSync(path.join(testDataDir, "search_history.json"), JSON.stringify(legacySearch));
  fs.writeFileSync(path.join(testDataDir, "feedback.json"), JSON.stringify(legacyFeedback));
  fs.writeFileSync(path.join(testDataDir, "metrics.json"), JSON.stringify(legacyMetrics));
  const customRecord = { ...CASE_POOL[0], id: "C998", name: "CI custom architecture case", en: "CI Custom Architecture Case" };
  const legacyCustom = { items: [{ record: customRecord, addedAt: new Date().toISOString(), addedBy: "ci" }] };
  const legacyAuto = { added: [{ id: CASE_POOL[1].id, title: CASE_POOL[1].name, titleEn: CASE_POOL[1].en, addedAt: new Date().toISOString(), by: "manual" }], lastRunAt: new Date().toISOString() };
  fs.writeFileSync(path.join(testDataDir, "custom_cases.json"), JSON.stringify(legacyCustom));
  fs.writeFileSync(path.join(testDataDir, "auto_cases.json"), JSON.stringify(legacyAuto));
  await assert.rejects(() => authRuntime.initializeAuthRuntime(), /planning_history data/);
  await query("INSERT INTO app_kv_store(store_name, payload, source_sha256, imported_at, updated_at) VALUES ($1, $2::jsonb, $3, now(), now())",
    ["planning_history", JSON.stringify(legacyPlanning), "a".repeat(64)]);
  await assert.rejects(() => authRuntime.initializeAuthRuntime(), /search_history data/);
  await query("INSERT INTO app_kv_store(store_name, payload, source_sha256, imported_at, updated_at) VALUES ($1, $2::jsonb, $3, now(), now())",
    ["search_history", JSON.stringify(legacySearch), "b".repeat(64)]);
  await assert.rejects(() => authRuntime.initializeAuthRuntime(), /feedback data/);
  await query("INSERT INTO app_kv_store(store_name, payload, source_sha256, imported_at, updated_at) VALUES ($1, $2::jsonb, $3, now(), now())",
    ["feedback", JSON.stringify(legacyFeedback), "c".repeat(64)]);
  await assert.rejects(() => authRuntime.initializeAuthRuntime(), /guarded import of legacy metrics/);
  const legacyMetricsSha = crypto.createHash("sha256").update(JSON.stringify(legacyMetrics)).digest("hex");
  await metricsRepo.importLegacySnapshot({ ...legacyMetrics, sourceSha256: legacyMetricsSha });
  await assert.rejects(() => metricsRepo.importLegacySnapshot({ ...legacyMetrics, sourceSha256: "f".repeat(64) }), /different legacy metrics snapshot/);
  fs.writeFileSync(path.join(testDataDir, "metrics.json"), JSON.stringify({ ...legacyMetrics, extra: true }));
  await assert.rejects(() => authRuntime.initializeAuthRuntime(), /metrics.json changed after import/);
  fs.writeFileSync(path.join(testDataDir, "metrics.json"), JSON.stringify(legacyMetrics));
  assert.equal((await authRuntime.initializeAuthRuntime()).driver, "postgres");
  await metrics.trackPageview("/pg-page", "/home");
  await metrics.trackEvent("course_qa", "student", { lang: "zh" });
  assert.equal(await metrics.interactionCount(), 4);
  const metricsDashboard = await metrics.dashboard(14);
  assert.equal(metricsDashboard.pageviews.allTime, 2);
  assert.equal(metricsDashboard.events.allTime, 2);
  assert.equal(metricsDashboard.topPages.some((item) => item.path === "/pg-page"), true);
  await query(`INSERT INTO product_metrics(id,kind,occurred_at,event_type,name,meta)
    SELECT 'bulk_metric_' || g, 'event', now() - (g || ' seconds')::interval, 'bulk', 'event-' || g, '{}'::jsonb
    FROM generate_series(1, 5000) AS g`);
  await metrics.trackEvent("retention_probe", "latest", {});
  const retained = await query("SELECT count(*)::int AS n FROM product_metrics WHERE kind = 'event'");
  assert.equal(retained.rows[0].n, 5000);
  assert.equal((await metrics.recentActivity(1))[0].kind, "event");
  await assert.rejects(() => caseRuntime.assertPostgresManagedCasesReady(), /guarded import of custom_cases/);
  const customRaw = fs.readFileSync(path.join(testDataDir, "custom_cases.json"));
  const autoRaw = fs.readFileSync(path.join(testDataDir, "auto_cases.json"));
  const checksums = {
    custom_cases: crypto.createHash("sha256").update(customRaw).digest("hex"),
    auto_cases: crypto.createHash("sha256").update(autoRaw).digest("hex")
  };
  const autoRecords = Object.fromEntries(CASE_POOL.map((record) => [record.id, record]));
  await caseRepo.importLegacySnapshots({ custom: legacyCustom, auto: legacyAuto, autoRecords, checksums });
  fs.writeFileSync(path.join(testDataDir, "custom_cases.json"), JSON.stringify({ ...legacyCustom, changed: true }));
  await assert.rejects(() => caseRuntime.assertPostgresManagedCasesReady(), /custom_cases.json changed after import/);
  fs.writeFileSync(path.join(testDataDir, "custom_cases.json"), customRaw);
  assert.equal((await caseRuntime.assertPostgresManagedCasesReady()).checked.length, 2);
  assert.equal((await caseRuntime.readManagedCases("custom")).items[0].record.id, "C998");
  assert.equal((await caseRuntime.readManagedCases("auto")).added[0].id, CASE_POOL[1].id);
  assert.equal((await customCases.initCustomCases()).restored, 1);
  assert.equal((await autoCases.initAutoCases()).restored, 1);
  assert.equal(LIBRARY_BY_ID.has("C998"), true);
  assert.equal(LIBRARY_BY_ID.has(CASE_POOL[1].id), true);
  await customCases.addCustomCase({ ...CASE_POOL[2], id: "C997", name: "CI newly added case", en: "CI Newly Added Case" }, { by: "ci" });
  assert.equal(LIBRARY_BY_ID.has("C997"), true);
  assert.equal((await customCases.customCaseStatus()).count, 2);
  await customCases.removeCustomCase("C997", { by: "ci" });
  assert.equal(LIBRARY_BY_ID.has("C997"), false);
  const concurrentCustom = await Promise.all(CASE_POOL.slice(3, 8).map(({ id, ...record }, index) =>
    customCases.addCustomCase({ ...record, name: `Concurrent custom ${index}`, en: `Concurrent Custom ${index}` }, { by: "ci" })
  ));
  assert.equal(new Set(concurrentCustom.map((item) => item.id)).size, 5);
  assert.equal(concurrentCustom.every((item) => LIBRARY_BY_ID.has(item.id)), true);
  await Promise.all(concurrentCustom.map((item) => customCases.removeCustomCase(item.id, { by: "ci" })));
  const concurrentAuto = await Promise.all([
    autoCases.autoAddNext({ by: "ci" }),
    autoCases.autoAddNext({ by: "ci" })
  ]);
  assert.equal(new Set(concurrentAuto.map((item) => item.entry.id)).size, 2);
  assert.equal((await autoCases.autoCaseStatus()).addedCount, 3);
  assert.equal(LIBRARY.length >= 69, true);
  assert.equal((await domainStore.readDomainStore("planning_history")).legacy_user[0].id, "legacy_plan");
  assert.equal((await domainStore.readDomainStore("search_history")).legacy_user[0].id, "legacy_search");
  assert.equal((await feedback.listFeedback()).items[0].id, "legacy_feedback");
  const createdFeedback = await feedback.createFeedback({ type: "功能建議", content: "PostgreSQL feedback integration" });
  assert.equal(createdFeedback.status, "待處理");
  const changedFeedback = await feedback.updateFeedback(createdFeedback.id, { status: "已處理", note: "CI verified" });
  assert.equal(changedFeedback.status, "已處理");
  assert.equal((await feedback.feedbackSummary()).pending, 1);
  const concurrentFeedback = await Promise.all(Array.from({ length: 12 }, (_, i) =>
    feedback.createFeedback({ type: "其他", content: `Concurrent feedback ${i}` })
  ));
  assert.equal(new Set(concurrentFeedback.map((x) => x.id)).size, 12);
  assert.equal((await feedback.listFeedback()).total, 14);

  await domainStore.updateDomainStore("planning_history", (store) => {
    store.user_alpha = [{ id: "plan_alpha", title: "Alpha plan" }];
    store.user_beta = [{ id: "plan_beta", title: "Beta plan" }];
    return store;
  });
  assert.equal((await domainStore.readDomainStore("planning_history")).user_alpha[0].id, "plan_alpha");
  assert.equal((await domainStore.readDomainStore("planning_history")).user_beta[0].id, "plan_beta");
  await Promise.all(Array.from({ length: 20 }, () =>
    domainStore.updateDomainStore("search_history", (store) => {
      store.__ciCounter = (store.__ciCounter || 0) + 1;
      return store;
    })
  ));
  assert.equal((await domainStore.readDomainStore("search_history")).__ciCounter, 20);
  await domainStore.updateDomainStore("search_history", (store) => {
    delete store.__ciCounter;
    return store;
  });

  const runtimeUsername = `itr_${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
  const registered = await authRuntime.registerAccount(runtimeUsername, "correct horse battery", { headers: { "user-agent": "ArchCore PostgreSQL integration" } });
  ids.push(registered.user.id);
  assert.equal(registered.user.credits, 200);
  const authenticated = await authRuntime.requireUserRuntime({
    headers: { authorization: `Bearer ${registered.token}` }
  });
  assert.equal(authenticated.id, registered.user.id);
  const loggedIn = await authRuntime.loginAccount(runtimeUsername, "correct horse battery", { headers: {} });
  assert.equal((await authRuntime.requireUserRuntime({
    headers: { authorization: `Bearer ${loggedIn.token}` }
  })).id, registered.user.id);
  const spendKey = `http-retry:${registered.user.id}`;
  assert.equal(await authRuntime.spendCreditsRuntime(registered.user, 7, "integration_auth", spendKey), 193);
  assert.equal(await authRuntime.spendCreditsRuntime(registered.user, 7, "integration_auth", spendKey), 193);
  await assert.rejects(
    () => authRuntime.spendCreditsRuntime(registered.user, 8, "integration_auth", spendKey),
    (err) => err.code === "IDEMPOTENCY_CONFLICT"
  );
  await assert.rejects(
    () => authRuntime.loginAccount(runtimeUsername, "incorrect password", { headers: {} }),
    (err) => err.code === "INVALID_CREDENTIALS"
  );

  const adminView = await authRuntime.adminListUsersRuntime({ q: runtimeUsername });
  assert.equal(adminView.items.some((item) => item.id === registered.user.id), true);
  assert.equal(adminView.stats.owners >= 1, true);
  const runtimeGrant = await authRuntime.createGrantRuntime(
    { amount: 20, note: "runtime grant integration" },
    { by: owner.username, user: registered.user }
  );
  assert.equal(runtimeGrant.balanceAfter, 213);
  const runtimeGrants = await authRuntime.listGrantsRuntime(20);
  assert.equal(runtimeGrants.items.some((item) => item.id === runtimeGrant.id), true);
  const reversedRuntimeGrant = await authRuntime.deleteGrantRuntime(runtimeGrant.id, { by: owner.username });
  assert.equal(reversedRuntimeGrant.balance, 193);
  assert.equal((await authRuntime.listGrantsRuntime(20)).items.some((item) => item.id === runtimeGrant.id), false);
  const adminDisabled = await authRuntime.adminSetDisabledRuntime(registered.user.id, true, owner);
  assert.equal(adminDisabled.disabled, true);
  await assert.rejects(
    () => authRuntime.requireUserRuntime({ headers: { authorization: `Bearer ${registered.token}` } }),
    (err) => err.code === "UNAUTHORIZED"
  );
  assert.equal(await authRuntime.adminSetDisabledRuntime(registered.user.id, false, owner).then((x) => x.disabled), false);
  const passwordReset = await authRuntime.adminSetPasswordRuntime(registered.user.id, "new secure password", owner);
  assert.equal(passwordReset.item.username, runtimeUsername);
  assert.equal(passwordReset.token, null);
  const afterReset = await authRuntime.loginAccount(runtimeUsername, "new secure password", { headers: {} });
  assert.equal((await authRuntime.requireUserRuntime({
    headers: { authorization: `Bearer ${afterReset.token}` }
  })).id, registered.user.id);

  const sessionUser = await create(0);
  const firstSession = await addSession(sessionUser.id);
  assert.equal(await users.revokeSession(firstSession.id), true);
  assert.equal(await users.findActiveSession(firstSession.hash), null);

  const disabledSession = await addSession(sessionUser.id);
  assert.equal(await users.setDisabled(sessionUser.id, true), true);
  const disabled = await users.findById(sessionUser.id);
  assert.equal(disabled.disabled, true);
  assert.equal(disabled.tokenVersion, 1);
  assert.equal(await users.findActiveSession(disabledSession.hash), null);

  assert.equal(await users.setDisabled(sessionUser.id, false), true);
  const passwordSession = await addSession(sessionUser.id);
  assert.equal(await users.setPassword(sessionUser.id, "new-salt", "new-hash"), true);
  const passwordChanged = await users.findById(sessionUser.id);
  assert.equal(passwordChanged.tokenVersion, 3);
  assert.equal(passwordChanged.salt, "new-salt");
  assert.equal(await users.findActiveSession(passwordSession.hash), null);
  // Curriculum import/startup guard and normalized PostgreSQL CRUD.
  const courseSourceSha = crypto.createHash("sha256").update(Buffer.concat([
    Buffer.from("{}"),
    Buffer.from(JSON.stringify({ programme: PROGRAM, courses: COURSES, important: IMPORTANT_COURSES }))
  ])).digest("hex");
  const initialCourseState = { base: "fcu-114", edits: {}, added: [], deleted: [], important: null, updatedAt: null, updatedBy: null };
  await query("INSERT INTO course_curriculum_state(id,programme_id,curriculum_base,important_courses,legacy_overrides) VALUES($1,$2,$3,NULL,$4::jsonb)",
    ["fcu-114-p01", PROGRAM.id, "fcu-114", JSON.stringify(initialCourseState)]);
  await query("INSERT INTO course_curriculum_imports(id,source_sha256,imported_courses) VALUES($1,$2,0)", ["fcu-114-p01", courseSourceSha]);
  const courseOverrides = await import("../lib/courses-overrides.mjs");
  const initializedCourses = await courseOverrides.initCourses();
  assert.equal(initializedCourses.total, COURSES.length);
  const addedCourse = await courseOverrides.addCourse({
    code: "CI-PG-2026", name: "CI PostgreSQL Course", en: "CI PostgreSQL Course", credits: 2, hours: 32,
    year: 1, term: "上學期", nature: "選修", majorClass: "理論課", direction: "人文類", type: "理論類",
    assessment: "考查", teacher: "CI", series: "", pre: [COURSES[0].name], core: false, abilities: [], books: [], desc: "", descEn: ""
  }, { by: "ci" });
  assert.equal(addedCourse.id, "u001");
  assert.equal((await query("SELECT count(*)::int AS n FROM courses WHERE programme_id=$1", [PROGRAM.id])).rows[0].n, COURSES.length + 1);
  assert.equal((await query("SELECT count(*)::int AS n FROM course_prerequisites WHERE course_id=$1", [addedCourse.id])).rows[0].n, 1);
  await courseOverrides.updateCourse(addedCourse.id, { teacher: "CI Updated" }, { by: "ci" });
  assert.equal(courseOverrides.getCourses().find((item) => item.id === addedCourse.id).teacher, "CI Updated");
  await courseOverrides.removeCourse(addedCourse.id, { by: "ci" });
  assert.equal((await query("SELECT count(*)::int AS n FROM courses WHERE programme_id=$1", [PROGRAM.id])).rows[0].n, COURSES.length);
  assert.equal((await query("SELECT imported_courses FROM course_curriculum_imports WHERE id=$1", ["fcu-114-p01"])).rows[0].imported_courses, COURSES.length);
  console.log("[postgres-integration] runtime auth, guarded history/feedback/metrics/case/course imports, normalized managed cases/metrics/curriculum, course CRUD/prerequisites, custom/auto case CRUD, feedback concurrency, history isolation, credits/idempotency/grant reversal/session revocation passed");
} finally {
  await query("DELETE FROM app_kv_store WHERE store_name IN ('planning_history', 'search_history', 'feedback')");
  await query("DELETE FROM architecture_cases WHERE metadata->>'managed_kind' IN ('custom','auto')");
  await query("DELETE FROM architecture_case_imports");
  await query("DELETE FROM course_prerequisites WHERE course_id IN (SELECT id FROM courses WHERE programme_id = 'p01') OR prerequisite_course_id IN (SELECT id FROM courses WHERE programme_id = 'p01')");
  await query("DELETE FROM courses WHERE programme_id = 'p01'");
  await query("DELETE FROM course_curriculum_state WHERE id = 'fcu-114-p01'");
  await query("DELETE FROM course_curriculum_imports WHERE id = 'fcu-114-p01'");
  await query("DELETE FROM product_metrics_imports WHERE store_name = 'metrics'");
  await query("DELETE FROM product_metrics");
  fs.rmSync(testDataDir, { recursive: true, force: true });
  for (const id of ids) {
    await query("DELETE FROM credit_grants WHERE user_id = $1", [id]);
    await query("DELETE FROM credit_ledger_entries WHERE user_id = $1", [id]);
    await query("DELETE FROM sessions WHERE user_id = $1", [id]);
    await query("DELETE FROM credit_accounts WHERE user_id = $1", [id]);
    await query("DELETE FROM users WHERE id = $1", [id]);
  }
  await closeDatabase();
}
