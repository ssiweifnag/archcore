import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const authUrl = new URL("../lib/auth.mjs", import.meta.url).href;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "archcore-store-safety-"));
try {
  process.env.ARCHCORE_DATA_DIR = dir;
  const store = await import("../lib/store.mjs");
  store.set("sample", { value: 7 });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "sample.json"), "utf8")), { value: 7 });

  fs.mkdirSync(path.join(dir, "blocked.json"));
  assert.throws(() => store.set("blocked", { value: "must-not-stick" }), /failed to write blocked/);
  assert.deepEqual(store.load("blocked", { fallback: true }), { fallback: true });

  const bootstrap = `const { ensureOwner } = await import(${JSON.stringify(authUrl)}); try { ensureOwner(); process.exit(2); } catch (error) { if (!error.message.includes("production bootstrap blocked")) process.exit(3); process.exit(0); }`;
  const blocked = spawnSync(process.execPath, ["--input-type=module", "-e", bootstrap], {
    encoding: "utf8",
    env: { ...process.env, NODE_ENV: "production", ARCHCORE_DATA_DIR: path.join(dir, "prod-blocked"), ARCHCORE_OWNER_PASSWORD: "" }
  });
  assert.equal(blocked.status, 0, blocked.stderr || blocked.stdout);

  const allowedDir = path.join(dir, "prod-allowed");
  const allowed = spawnSync(process.execPath, ["--input-type=module", "-e", bootstrap], {
    encoding: "utf8",
    env: { ...process.env, NODE_ENV: "production", ARCHCORE_DATA_DIR: allowedDir, ARCHCORE_OWNER_PASSWORD: "a-unique-test-password-123" }
  });
  assert.equal(allowed.status, 2, allowed.stderr || allowed.stdout);
  assert.ok(fs.existsSync(path.join(allowedDir, "users.json")));
  console.log("[storage-bootstrap-safety] persistence failure and production owner bootstrap verified");
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
