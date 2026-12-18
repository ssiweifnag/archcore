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
  await runtime.initializeAuthRuntime();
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
  console.log("[auth-runtime-contract] JSON fallback registration, login, bearer auth and credit compatibility passed");
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
