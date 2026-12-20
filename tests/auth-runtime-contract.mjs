import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "archcore-auth-runtime-"));
process.env.ARCHCORE_STORAGE_DRIVER = "json";
process.env.ARCHCORE_DATA_DIR = dir;
process.env.ARCHCORE_SECRET = "test-only-auth-runtime-secret";
process.env.NODE_ENV = "test";

try {
  const runtime = await import("../lib/auth-runtime.mjs");
  const domainStore = await import("../lib/domain-store-runtime.mjs");
  const feedback = await import("../lib/feedback.mjs");
  await runtime.initializeAuthRuntime();
  await domainStore.updateDomainStore("planning_history", (store) => {
    store.user_a = [{ id: "plan_1", title: "JSON history" }];
    return store;
  });
  assert.deepEqual(await domainStore.readDomainStore("planning_history"), {
    user_a: [{ id: "plan_1", title: "JSON history" }]
  });
  await Promise.all(Array.from({ length: 20 }, (_, i) =>
    domainStore.updateDomainStore("search_history", (store) => {
      store.user_a = [...(store.user_a || []), { id: `search_${i}` }];
      return store;
    })
  ));
  assert.equal((await domainStore.readDomainStore("search_history")).user_a.length, 20);
  const feedbackItem = await feedback.createFeedback({ type: "功能建議", content: "JSON feedback compatibility" });
  assert.equal(feedbackItem.status, "待處理");
  await feedback.updateFeedback(feedbackItem.id, { status: "已處理", note: "JSON test" });
  assert.equal((await feedback.feedbackSummary()).pending, 0);
  assert.equal((await feedback.listFeedback()).items[0].id, feedbackItem.id);
  await assert.rejects(
    () => domainStore.readDomainStore("settings"),
    /not enabled for async migration/
  );
  const username = `rt_${Date.now().toString().slice(-12)}`;
  const registered = await runtime.registerAccount(username, "correct horse battery", { headers: {} });
  assert.equal(registered.user.credits, 200);
  const request = { headers: { authorization: `Bearer ${registered.token}` } };
  const authenticated = await runtime.requireUserRuntime(request);
  assert.equal(authenticated.id, registered.user.id);
  assert.equal((await runtime.balanceRuntime(authenticated)).credits, 200);
  assert.equal(await runtime.spendCreditsRuntime(authenticated, 15, "runtime_test"), 185);
  assert.equal((await runtime.balanceRuntime(authenticated)).credits, 185);
  const loggedIn = await runtime.loginAccount(username, "correct horse battery", { headers: {} });
  assert.equal((await runtime.requireUserRuntime({
    headers: { authorization: `Bearer ${loggedIn.token}` }
  })).id, registered.user.id);
  await assert.rejects(
    () => runtime.loginAccount(username, "incorrect password", { headers: {} }),
    (err) => err.code === "INVALID_CREDENTIALS"
  );
  await assert.rejects(
    () => runtime.registerAccount(username, "another password", { headers: {} }),
    (err) => err.code === "USERNAME_TAKEN"
  );
  console.log("[auth-runtime-contract] JSON auth compatibility, history storage and feedback triage passed");
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
