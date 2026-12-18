// Runs an external smoke test (smoke-api.mjs, smoke-planning.mjs) against a throwaway
// ArchCore server: temp data dir, random-free local port, no real API keys.
// Usage: node tests/run-smoke.mjs tests/smoke-api.mjs [port]
// The real data/runtime directory is never touched.

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const testFile = path.resolve(ROOT, process.argv[2] || "tests/smoke-api.mjs");
const port = Number(process.argv[3] || process.env.ARCHCORE_TEST_PORT || 4391);
const base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "archcore-run-"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const child = spawn(process.execPath, ["server.mjs"], {
  cwd: ROOT,
  env: {
    ...process.env,
    PORT: String(port),
    HOST: "127.0.0.1",
    ARCHCORE_DATA_DIR: dataDir,
    ARCHCORE_OWNER_PASSWORD: "test-owner-pass",
    ARCHCORE_AUTO_CASES: "off",
    NVIDIA_API_KEY: "", NVIDIA_BASE_URL: "", ARCHCORE_NVIDIA_MODEL: "", ARCHCORE_AI_ENABLED: "",
    TAVILY_API_KEY: "", BRAVE_SEARCH_API_KEY: "", BRAVE_API_KEY: "", SERPER_API_KEY: "",
    BING_SEARCH_V7_SUBSCRIPTION_KEY: "", BING_API_KEY: "", ARCHCORE_SEARCH_PROVIDER: "", SEARCH_PROVIDER: "",
    ARCHCORE_SEARCH_BASE_URL: "", SEARCH_BASE_URL: "", ARCHCORE_SEARCH_TIMEOUT_MS: ""
  },
  stdio: ["ignore", "pipe", "pipe"]
});
let log = "";
child.stdout.on("data", (d) => { log += d.toString(); });
child.stderr.on("data", (d) => { log += d.toString(); });

let code = 1;
try {
  let up = false;
  for (let i = 0; i < 150 && !up; i += 1) {
    if (child.exitCode !== null) throw new Error("server exited early");
    try { const r = await fetch(`${base}/healthz`); up = r.ok; } catch { /* not up yet */ }
    if (!up) await sleep(100);
  }
  if (!up) throw new Error("server did not start in time");
  const test = spawn(process.execPath, [testFile, base], {
    cwd: ROOT,
    env: { ...process.env, ARCHCORE_OWNER_PASSWORD: "test-owner-pass" },
    stdio: "inherit"
  });
  code = await new Promise((resolve) => test.on("exit", (c) => resolve(c === null ? 1 : c)));
} catch (err) {
  console.error("[run-smoke]", err.message);
  code = 1;
} finally {
  if (child.exitCode === null) child.kill("SIGTERM");
  for (let i = 0; i < 40 && child.exitCode === null; i += 1) await sleep(100);
  if (child.exitCode === null) child.kill("SIGKILL");
  if (code !== 0) console.error("[run-smoke] server log tail:\n" + log.split("\n").slice(-25).join("\n"));
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* best effort */ }
}
process.exit(code);
