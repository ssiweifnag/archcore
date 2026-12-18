import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createUsersRepository } from "../lib/repositories/users-postgres.mjs";
import { createCreditsRepository } from "../lib/repositories/credits-postgres.mjs";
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

const users = createUsersRepository();
const credits = createCreditsRepository();
const ids = [];
const user = (credits) => ({
  id: `it_user_${crypto.randomUUID().replaceAll("-", "")}`,
  username: `it_${crypto.randomUUID().replaceAll("-", "").slice(0, 18)}`,
  salt: "integration-salt",
  hash: "integration-hash",
  role: "user",
  createdAt: new Date().toISOString(),
  tokenVersion: 0
});

async function create(initialCredits) {
  const item = user(initialCredits);
  ids.push(item.id);
  await users.create(item, { initialCredits });
  return item;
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

  const sessionUser = await create(0);
  const sessionToken = crypto.randomBytes(32).toString("hex");
  const sessionHash = crypto.createHash("sha256").update(sessionToken).digest("hex");
  const sessionId = `it_session_${crypto.randomUUID().replaceAll("-", "")}`;
  await users.createSession({
    id: sessionId, userId: sessionUser.id, tokenHash: sessionHash,
    expiresAt: new Date(Date.now() + 60000).toISOString(), userAgent: "ArchCore CI"
  });
  assert.equal((await users.findActiveSession(sessionHash)).user.id, sessionUser.id);
  assert.equal(await users.revokeSession(sessionId), true);
  assert.equal(await users.findActiveSession(sessionHash), null);

  const before = await users.findById(sessionUser.id);
  assert.equal(before.tokenVersion, 0);
  await users.setDisabled(sessionUser.id, true);
  const disabled = await users.findById(sessionUser.id);
  assert.equal(disabled.disabled, true);
  assert.equal(disabled.tokenVersion, 1);
  console.log("[postgres-integration] concurrent credits, idempotency, grant reversal, sessions and revocation passed");
} finally {
  for (const id of ids) {
    await query("DELETE FROM credit_grants WHERE user_id = $1", [id]);
    await query("DELETE FROM credit_ledger_entries WHERE user_id = $1", [id]);
    await query("DELETE FROM sessions WHERE user_id = $1", [id]);
    await query("DELETE FROM credit_accounts WHERE user_id = $1", [id]);
    await query("DELETE FROM users WHERE id = $1", [id]);
  }
  await closeDatabase();
}
