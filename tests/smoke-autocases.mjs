// Self-contained test for automatic case growth + deployability env vars.
// Spawns its own server on an isolated port and temp data dir (ARCHCORE_DATA_DIR),
// so the real data/runtime directory and the base 67-case collection stay untouched.
// Usage: node tests/smoke-autocases.mjs

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CASE_POOL } from "../data/case-pool.mjs";
import { validateCase } from "../lib/library.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.ARCHCORE_TEST_PORT || 4187);
const B = `http://127.0.0.1:${PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "archcore-auto-"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = 0;
const check = (label, cond, extra = "") => {
  if (cond) console.log("  ok  ", label);
  else { failed += 1; console.log("  FAIL", label, extra); }
};

const j = async (method, urlPath, body, token) => {
  const r = await fetch(B + urlPath, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const ct = r.headers.get("content-type") || "";
  const data = ct.includes("json") ? await r.json() : await r.text();
  return { status: r.status, data };
};

function startServer(extraEnv) {
  const child = spawn(process.execPath, ["server.mjs"], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(PORT), HOST: "127.0.0.1",
      ARCHCORE_DATA_DIR: DATA_DIR, ARCHCORE_OWNER_PASSWORD: "test-owner-pass", ...extraEnv
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let log = "";
  child.stdout.on("data", (d) => { log += d.toString(); });
  child.stderr.on("data", (d) => { log += d.toString(); });
  child.archcoreLog = () => log;
  return { child, log: () => log };
}

async function waitUp(child) {
  for (let i = 0; i < 80; i += 1) {
    if (child.exitCode !== null) throw new Error(`server exited early (${child.exitCode}): ${child.archcoreLog ? child.archcoreLog() : "no captured logs"}`);
    try { const r = await fetch(`${B}/healthz`); if (r.ok) return true; } catch { /* not up yet */ }
    await sleep(100);
  }
  throw new Error("server did not start in time");
}

async function stopServer(srv) {
  if (srv.child.exitCode !== null) return;
  srv.child.kill("SIGTERM");
  for (let i = 0; i < 40 && srv.child.exitCode === null; i += 1) await sleep(100);
  if (srv.child.exitCode === null) srv.child.kill("SIGKILL");
}

console.log("Auto-case smoke test on", B, "data:", DATA_DIR);

// 1. Pool integrity (no server needed).
check("pool has 42 records", CASE_POOL.length === 42, String(CASE_POOL.length));
check("pool ids unique", new Set(CASE_POOL.map((r) => r.id)).size === CASE_POOL.length);
const badPool = CASE_POOL.map((r) => [r.id, validateCase(r)]).filter(([, e]) => e);
check("every pool record passes validateCase", badPool.length === 0, JSON.stringify(badPool));

let srv = startServer({ ARCHCORE_AUTO_CASES: "on", ARCHCORE_AUTO_CASE_INTERVAL_MIN: "0.05" });
let countBeforeRestart = 0;
let addedBeforeRestart = 0;
try {
  await waitUp(srv.child);

  let r = await j("GET", "/healthz");
  check("/healthz", r.status === 200 && r.data.status === "ok");
  r = await j("GET", "/api/legacy/stats");
  check("base collection has 67 cases", r.data.cases === 67 && r.data.hist_buildings === 67 && r.data.atlas_buildings === 67, JSON.stringify(r.data).slice(0, 160));
  const baseNodes = r.data.graph_nodes;

  // Authz.
  r = await j("GET", "/api/admin/cases/auto");
  check("auto status requires auth (401)", r.status === 401);
  r = await j("POST", "/api/legacy/auth/register", { username: "plain_" + Math.random().toString(36).slice(2, 7), password: "secret123" });
  r = await j("POST", "/api/admin/cases/auto", { count: 1 }, r.data.token);
  check("auto add rejects non-owner (403)", r.status === 403 && r.data.error === "FORBIDDEN");
  r = await j("POST", "/api/legacy/auth/login", { username: "owner", password: "test-owner-pass" });
  check("owner login", r.status === 200 && r.data.user.role === "owner");
  const ot = r.data.token;

  // Status before any add.
  r = await j("GET", "/api/admin/cases/auto", null, ot);
  let st = r.data.status;
  check("status: running, 42 remaining, 67 total", r.status === 200 && st.enabled && st.running && st.poolSize === 42 && st.remaining === 42 && st.addedCount === 0 && st.totalCases === 67, JSON.stringify(st).slice(0, 200));
  check("status exposes nextRunAt", typeof st.nextRunAt === "string" && !Number.isNaN(Date.parse(st.nextRunAt)));

  // Owner-triggered batch of 2.
  r = await j("POST", "/api/admin/cases/auto", { count: 2 }, ot);
  check("manual add 2 → A001, A002", r.status === 200 && r.data.added.length === 2 && r.data.added[0].id === "A001" && r.data.added[1].id === "A002" && r.data.status.totalCases === 69 && r.data.status.remaining === 40, JSON.stringify(r.data).slice(0, 240));
  check("added entries carry by=manual", r.data.added.every((x) => x.by === "manual" && x.titleEn));

  // New case visible everywhere.
  r = await j("GET", "/api/legacy/stats");
  check("stats reflect 69 cases", r.data.cases === 69 && r.data.images === 207 && r.data.hist_buildings === 69 && r.data.atlas_buildings === 69, JSON.stringify(r.data).slice(0, 160));
  check("graph rebuilt with new case node", r.data.graph_nodes > baseNodes);
  r = await j("GET", "/api/history/graph");
  check("history graph contains case:A001", r.data.nodes.some((n) => n.id === "case:A001"));
  r = await j("GET", "/api/atlas/cases");
  check("atlas lists 69 cases incl. A001", r.data.cases.length === 69 && r.data.cases.some((c) => c.id === "A001" && c.place === "倫敦"));
  r = await j("GET", "/api/legacy/cases/A001");
  check("case detail localised (country_en/architect_en)", r.data.case.country_en === "United Kingdom" && r.data.case.architect_en === "Royal masons" && r.data.case.location_en === "London, United Kingdom", JSON.stringify({ c: r.data.case.country_en, a: r.data.case.architect_en, l: r.data.case.location_en }));
  r = await j("GET", "/api/legacy/cases/A001/image/0");
  check("procedural image for new case (svg)", r.status === 200 && typeof r.data === "string" && r.data.includes("<svg"));
  r = await j("POST", "/api/legacy/search/text", { query: "西敏寺", topK: 5 });
  check("text search finds 西敏寺 → A001", r.status === 200 && r.data.results[0] && r.data.results[0].project_id === "A001", JSON.stringify(r.data.results && r.data.results.slice(0, 2).map((x) => x.project_id)));
  r = await j("POST", "/api/legacy/search/text", { query: "Westminster Abbey", topK: 5 });
  check("English text search finds Westminster Abbey → A001", r.status === 200 && r.data.results[0] && r.data.results[0].project_id === "A001");
  r = await j("POST", "/api/legacy/search/text", { query: "穹頂", filters: { types: ["文化建築"], materials: ["玻璃"] }, topK: 10 });
  check("filters work over new cases (羅浮宮金字塔 not added yet → no A012)", r.status === 200 && !r.data.results.some((x) => x.project_id === "A012"));
  r = await j("GET", "/api/legacy/library/overview");
  check("overview counts 69 projects", r.data.projects === 69 && r.data.images === 207);
  r = await j("GET", "/api/history/cases");
  check("history cases list includes A001", r.status === 200 && (r.data.cases || []).some((c) => c.id === "A001"));

  // Scheduler tick (3 s interval): wait for at least one automatic add.
  let autoSt = null;
  for (let i = 0; i < 90; i += 1) {
    await sleep(100);
    const s = await j("GET", "/api/admin/cases/auto", null, ot);
    autoSt = s.data.status;
    if (autoSt.addedCount >= 3) break;
  }
  check("scheduler added ≥1 case automatically", autoSt && autoSt.addedCount >= 3, JSON.stringify({ added: autoSt && autoSt.addedCount, running: autoSt && autoSt.running }));
  check("scheduled entry is A003 by scheduler", autoSt.added.some((x) => x.id === "A003" && x.by === "scheduler"));
  check("nextRunAt advanced into the future", Date.parse(autoSt.nextRunAt) > Date.now() - 1000);
  countBeforeRestart = autoSt.totalCases;
  addedBeforeRestart = autoSt.addedCount;
  const log1 = srv.log();
  check("server log mentions auto-growth", /auto-growth on/.test(log1));
  check("server log warns about default owner password check ran (env set → no warn)", !/ARCHCORE_OWNER_PASSWORD is not set/.test(log1));
} finally {
  await stopServer(srv);
}

// 2. Restart with the scheduler off: persisted auto-added cases must be restored.
srv = startServer({ ARCHCORE_AUTO_CASES: "off" });
try {
  await waitUp(srv.child);
  let r = await j("POST", "/api/legacy/auth/login", { username: "owner", password: "test-owner-pass" });
  const ot = r.data.token;
  r = await j("GET", "/api/legacy/stats");
  check("restart restores auto-added cases", r.data.cases === countBeforeRestart, `${r.data.cases} vs ${countBeforeRestart}`);
  r = await j("GET", "/api/admin/cases/auto", null, ot);
  const st = r.data.status;
  check("scheduler disabled via ARCHCORE_AUTO_CASES=off", st.enabled === false && st.running === false && st.nextRunAt === null, JSON.stringify(st).slice(0, 160));
  check("persisted added list kept", st.addedCount === addedBeforeRestart && st.added[0].id === "A001");
  await sleep(3200);
  r = await j("GET", "/api/legacy/stats");
  check("no automatic adds while disabled", r.data.cases === countBeforeRestart);
  check("server log reports restore", new RegExp(`restored ${addedBeforeRestart}`).test(srv.log()), srv.log().slice(0, 400));
} finally {
  await stopServer(srv);
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch { /* temp dir */ }
}

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll auto-case checks passed");
process.exit(failed ? 1 : 0);
