// ArchCore QA gate — one command that verifies release readiness:
//   1 syntax      every tracked server/client module parses
//   2 secrets     no API keys or private keys in tracked files
//   3 licensing   every served case carries an allowlisted licence + source,
//                 the curated pool validates, and the author credit is present
//   4 i18n        zh/en dictionaries in sync (tests/smoke-i18n.mjs)
//   5 a11y        landmarks, skip link, viewport, img alt text, icon aria
//   6 mobile      responsive breakpoints and safe viewport settings
//   7 perf        bundle budgets + zero-dependency/offline check
//   8 docs        README claims vs code (counts, routes, tables)
//   9 lighthouse  Lighthouse CI on / and /#/atlas (opt-in: npx + Chrome)
//   10 tests       full smoke suite against a throwaway server (skippable)
//
// Usage: node scripts/qa-gate.mjs [--static] [--lighthouse] [--port 4392]
//   --static      skip check 10 (no throwaway server, no smoke suite)
//   --lighthouse  enable check 9 (npx @lhci/cli + local Chrome, ~2–3 min)

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const STATIC_ONLY = args.includes("--static");
const LIGHTHOUSE = args.includes("--lighthouse") || process.env.ARCHCORE_LH === "1";
const portIdx = args.indexOf("--port");
const PORT = Number((portIdx >= 0 ? args[portIdx + 1] : "") || process.env.ARCHCORE_QA_PORT || 4392);
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
function record(name, ok, detail = "", skipped = false) {
  results.push({ name, ok, detail, skipped });
  const tag = skipped ? "SKIP" : ok ? "PASS" : "FAIL";
  console.log(`  ${tag}  ${name.padEnd(11)} ${detail}`);
  return ok;
}

// ── tracked file inventory ─────────────────────────────────────────
function trackedFiles() {
  const r = spawnSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "buffer", maxBuffer: 64 * 1024 * 1024 });
  if (r.status === 0 && r.stdout) {
    return r.stdout.toString("utf8").split("\0").filter(Boolean).map((p) => p.split("/").join(path.sep));
  }
  // Fallback (not a git checkout): walk, skipping heavy/irrelevant dirs.
  const out = [];
  const skip = new Set(["node_modules", ".git", "data/runtime", "models"]);
  (function walk(rel) {
    for (const entry of fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true })) {
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      if (skip.has(relPath)) continue;
      if (entry.isDirectory()) walk(relPath);
      else out.push(relPath);
    }
  })("");
  return out;
}

const files = trackedFiles();
const TEXT_EXT = new Set([".mjs", ".js", ".json", ".html", ".css", ".md", ".yml", ".yaml", ".toml", ".txt", ".svg"]);
const textFiles = files.filter((f) => TEXT_EXT.has(path.extname(f).toLowerCase()));
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

console.log(`\nArchCore QA gate — ${files.length} tracked files${STATIC_ONLY ? " (static checks only)" : ""}\n`);

// ── 1 · syntax ─────────────────────────────────────────────────────
{
  const targets = files.filter((f) => /\.(mjs|js)$/.test(f) && !f.startsWith("models"));
  const bad = [];
  for (const rel of targets) {
    const r = spawnSync(process.execPath, ["--check", path.join(ROOT, rel)], { encoding: "utf8" });
    if (r.status !== 0) bad.push(`${rel}: ${(r.stderr || "").split("\n").slice(0, 2).join(" ")}`);
  }
  record("syntax", bad.length === 0, bad.length ? bad.slice(0, 3).join(" | ") : `${targets.length} modules parse`);
}

// ── 2 · secrets ────────────────────────────────────────────────────
{
  const PATTERNS = [
    ["nvidia key", /nvapi-[A-Za-z0-9_-]{20,}/g],
    ["OpenAI key", /sk-[A-Za-z0-9]{24,}/g],
    ["AWS key", /AKIA[0-9A-Z]{16}/g],
    ["GitHub token", /ghp_[A-Za-z0-9]{36}/g],
    ["Google key", /AIza[0-9A-Za-z_-]{35}/g],
    ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/g]
  ];
  const hits = [];
  for (const rel of textFiles) {
    let text;
    try { text = readText(rel); } catch { continue; }
    for (const [label, re] of PATTERNS) {
      re.lastIndex = 0;
      if (re.test(text)) hits.push(`${rel} (${label})`);
    }
  }
  record("secrets", hits.length === 0, hits.length ? hits.slice(0, 3).join(" | ") : `${textFiles.length} text files clean`);
}

// ── 3 · licensing ──────────────────────────────────────────────────
{
  const { LIBRARY, withProvenanceDefaults, validateCase } = await import(pathToFileURL(path.join(ROOT, "lib", "library.mjs")).href);
  const { LICENSES } = await import(pathToFileURL(path.join(ROOT, "data", "chapters.mjs")).href);
  const { CASE_POOL } = await import(pathToFileURL(path.join(ROOT, "data", "case-pool.mjs")).href);
  const problems = [];
  const noLicence = LIBRARY.filter((it) => !LICENSES.includes(it.license) || !it.source);
  if (noLicence.length) problems.push(`${noLicence.length} served cases lack an allowlisted licence/source`);
  const badPool = CASE_POOL.filter((r) => validateCase(withProvenanceDefaults(r)) !== null);
  if (badPool.length) problems.push(`${badPool.length} pool records fail validation (${badPool.slice(0, 3).map((r) => r.id).join(",")})`);
  const authorSignal = ["public/index.html", "public/js/views/about.js", "public/js/i18n.js"]
    .some((rel) => fs.existsSync(path.join(ROOT, rel)) && readText(rel).includes("方思惟"));
  if (!authorSignal) problems.push("author credit (方思惟) missing from index/about/i18n");
  record("licensing", problems.length === 0, problems.length ? problems.join(" | ") : `${LIBRARY.length} cases · ${CASE_POOL.length} pool records · credit present`);
}

// ── 4 · i18n dictionaries ──────────────────────────────────────────
{
  const r = spawnSync(process.execPath, [path.join(ROOT, "tests", "smoke-i18n.mjs")], { cwd: ROOT, encoding: "utf8" });
  const tail = ((r.stdout || "") + (r.stderr || "")).trim().split("\n").slice(-2).join(" ");
  record("i18n", r.status === 0, r.status === 0 ? "zh/en dictionaries in sync" : tail);
}

// ── 5 · static accessibility ───────────────────────────────────────
{
  const problems = [];
  const index = readText("public/index.html");
  if (!/<html[^>]*\blang=/.test(index)) problems.push("index.html lacks <html lang>");
  if (!/class="skip-link"/.test(index)) problems.push("index.html lacks a skip link");
  if (!/<main\b/.test(index)) problems.push("index.html lacks a <main> landmark");
  if (!/aria-live=/.test(index)) problems.push("index.html lacks an aria-live region");
  if (!/width=device-width/.test(index)) problems.push("index.html viewport misses width=device-width");
  if (/user-scalable=no|maximum-scale=1/.test(index)) problems.push("viewport blocks zoom (accessibility)");
  let imgCount = 0;
  const uiFiles = files.filter((f) => f.startsWith(`public${path.sep}js`) && f.endsWith(".js"));
  for (const rel of uiFiles) {
    const text = readText(rel);
    for (const m of text.matchAll(/<img\b[^>]*>/g)) {
      imgCount += 1;
      if (!/\balt=/.test(m[0])) problems.push(`${rel}: <img> without alt`);
    }
    for (const m of text.matchAll(/h\(\s*"img"/g)) {
      imgCount += 1;
      const window = text.slice(m.index, m.index + 400);
      if (!/\balt\s*:/.test(window)) problems.push(`${rel}: h("img") without alt`);
    }
  }
  const ui = readText("public/js/ui.js");
  if (!/aria-hidden",\s*"true"/.test(ui)) problems.push("svgIcon lacks aria-hidden");
  const app = readText("public/js/app.js");
  if (!/aria-expanded/.test(app) || !/aria-label/.test(app)) problems.push("nav toggle lacks aria-expanded/aria-label");
  record("a11y", problems.length === 0, problems.length ? problems.slice(0, 3).join(" | ") : `${imgCount} images labelled · landmarks, skip link, icons ok`);
}

// ── 6 · mobile basics ──────────────────────────────────────────────
{
  const problems = [];
  const index = readText("public/index.html");
  if (!/width=device-width/.test(index)) problems.push("viewport misses width=device-width");
  if (/user-scalable=no|maximum-scale=1/.test(index)) problems.push("zoom disabled");
  const cssFiles = files.filter((f) => f.startsWith(`public${path.sep}css`) && f.endsWith(".css"));
  const breakpoints = new Set();
  for (const rel of cssFiles) {
    for (const m of readText(rel).matchAll(/(min|max)-width:\s*(\d+)px/g)) breakpoints.add(m[2]);
  }
  const layoutCss = cssFiles.find((f) => f.endsWith("layout.css"));
  if (layoutCss && !/@media/.test(readText(layoutCss))) problems.push("layout.css has no responsive media query");
  if (breakpoints.size < 8) problems.push(`only ${breakpoints.size} CSS width breakpoints`);
  record("mobile", problems.length === 0, problems.length ? problems.join(" | ") : `${breakpoints.size} breakpoints · viewport safe`);
}

// ── 7 · performance budget ─────────────────────────────────────────
{
  const r = spawnSync(process.execPath, [path.join(ROOT, "scripts", "perf-budget.mjs"), "--json"], { cwd: ROOT, encoding: "utf8" });
  let data = null;
  try { data = JSON.parse((r.stdout || "").trim()); } catch { /* handled below */ }
  if (!data) {
    record("perf", false, "perf-budget output was not valid JSON");
  } else {
    const budgets = data.budgets || [];
    const worst = budgets.slice().sort((a, b) => b.usedPct - a.usedPct)[0];
    const ok = data.ok === true && budgets.every((b) => b.ok);
    record("perf", ok, ok
      ? `${budgets.length} budgets · tightest ${worst.label.split(" · ")[0]} ${worst.usedPct}%`
      : (data.violations || []).concat(budgets.filter((b) => !b.ok).map((b) => `${b.label} ${b.usedPct}%`)).slice(0, 3).join(" | "));
  }
}

// ── 8 · Lighthouse (opt-in) ───────────────────────────────────────
// Runs the pinned LHCI config (desktop preset, / and /#/atlas, 3 runs each)
// against its own server on a temp data dir. LHCI treats its category
// assertions as warnings, so the gate also enforces score floors itself.
if (!LIGHTHOUSE) {
  record("lighthouse", true, "skipped (--lighthouse to enable)", true);
} else {
  const FLOORS = { performance: 0.9, accessibility: 0.9, "best-practices": 0.9, seo: 0.8 };
  const lhData = fs.mkdtempSync(path.join(os.tmpdir(), "archcore-lh-"));
  const outDir = path.join(ROOT, ".lighthouseci");
  try { fs.rmSync(outDir, { recursive: true, force: true }); } catch { /* stale reports only */ }
  // Windows: .cmd shims need a shell — pass one command string (no args) to
  // avoid Node's shell+args deprecation; elsewhere spawn npx directly.
  const lhArgs = ["--yes", "@lhci/cli@0.17.0", "autorun", "--config=./lighthouserc.json"];
  const child = process.platform === "win32"
    ? spawn(`npx.cmd ${lhArgs.join(" ")}`, {
        cwd: ROOT,
        env: {
          ...process.env,
          ARCHCORE_DATA_DIR: lhData,
          ARCHCORE_AUTO_CASES: "off",
          ARCHCORE_AI_ENABLED: "off",
          NVIDIA_API_KEY: "", TAVILY_API_KEY: "", BRAVE_API_KEY: "", SERPER_API_KEY: ""
        },
        stdio: ["ignore", "pipe", "pipe"],
        shell: true
      })
    : spawn("npx", lhArgs, {
        cwd: ROOT,
        env: {
          ...process.env,
          ARCHCORE_DATA_DIR: lhData,
          ARCHCORE_AUTO_CASES: "off",
          ARCHCORE_AI_ENABLED: "off",
          NVIDIA_API_KEY: "", TAVILY_API_KEY: "", BRAVE_API_KEY: "", SERPER_API_KEY: ""
        },
        stdio: ["ignore", "pipe", "pipe"]
      });
  let out = "";
  child.stdout.on("data", (d) => { out += d.toString(); });
  child.stderr.on("data", (d) => { out += d.toString(); });
  const code = await new Promise((resolve) => {
    const cap = setTimeout(() => { try { child.kill("SIGKILL"); } catch { /* already gone */ } resolve(-1); }, 6 * 60 * 1000);
    child.on("exit", (c) => { clearTimeout(cap); resolve(c === null ? 1 : c); });
  });
  let ok = code === 0;
  let detail = ok ? "assertions met" : (code === -1 ? "timed out after 6 min" : `LHCI exited ${code}`);
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(outDir, "manifest.json"), "utf8"));
    const reps = manifest.filter((m) => m.isRepresentativeRun && m.summary);
    if (reps.length) {
      const minScore = (k) => Math.min(...reps.map((m) => Number(m.summary[k]) || 0));
      detail = `perf ${minScore("performance").toFixed(2)} · a11y ${minScore("accessibility").toFixed(2)} · bp ${minScore("best-practices").toFixed(2)} · seo ${minScore("seo").toFixed(2)} (${reps.length} URLs)`;
      const below = [...new Set(reps.flatMap((m) => Object.entries(FLOORS)
        .filter(([k, v]) => (Number(m.summary[k]) || 0) < v)
        .map(([k, v]) => `${k} ${(Number(m.summary[k]) || 0).toFixed(2)} < ${v}`)))];
      if (below.length) { ok = false; detail += ` · below floor: ${below.join(", ")}`; }
    }
  } catch { /* keep the generic detail when no manifest was produced */ }
  if (!ok) {
    console.error("\n  lighthouse output tail:\n" + out.split("\n").slice(-25).join("\n"));
  }
  record("lighthouse", ok, detail);
  try { fs.rmSync(lhData, { recursive: true, force: true }); } catch { /* best effort */ }
}

// ── 8 · README ↔ code docs audit ───────────────────────────────────
{
  const r = spawnSync(process.execPath, [path.join(ROOT, "scripts", "docs-audit.mjs"), "--json"], { cwd: ROOT, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  let data = null;
  try { data = JSON.parse((r.stdout || "").trim()); } catch { /* handled below */ }
  if (!data) {
    record("docs", false, `docs-audit output was not valid JSON${(r.stderr || "").trim() ? ` — ${(r.stderr || "").trim().split("\n")[0]}` : ""}`);
  } else {
    const fails = data.checks.filter((c) => !c.ok);
    const warns = data.checks.filter((c) => c.warn);
    record("docs", fails.length === 0,
      fails.length
        ? fails.slice(0, 3).map((f) => `${f.id}: ${f.detail}`).join(" | ")
        : `${data.checks.length} claims verified${warns.length ? ` · ${warns.length} warning(s)` : ""}`);
  }
}

// ── 9 · smoke suite against a throwaway server ─────────────────────
if (STATIC_ONLY) {
  record("tests", true, "skipped (--static)", true);
} else {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "archcore-qa-"));
  const server = spawn(process.execPath, ["server.mjs"], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(PORT),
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
  server.stdout.on("data", (d) => { log += d.toString(); });
  server.stderr.on("data", (d) => { log += d.toString(); });
  let ok = false;
  let detail = "";
  try {
    let up = false;
    for (let i = 0; i < 200 && !up; i += 1) {
      if (server.exitCode !== null) throw new Error("server exited early");
      try { const r = await fetch(`${BASE}/healthz`); up = r.ok; } catch { /* not up yet */ }
      if (!up) await sleep(100);
    }
    if (!up) throw new Error("server did not start in time");
    const testFiles = files.filter((f) => f.startsWith(`tests${path.sep}smoke-`) && f.endsWith(".mjs")).map((f) => path.join(ROOT, f));
    const test = spawn(process.execPath, ["--test", ...testFiles], {
      cwd: ROOT,
      env: { ...process.env, ARCHCORE_URL: BASE, ARCHCORE_OWNER_PASSWORD: "test-owner-pass" },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let out = "";
    test.stdout.on("data", (d) => { out += d.toString(); });
    test.stderr.on("data", (d) => { out += d.toString(); });
    const code = await new Promise((resolve) => test.on("exit", (c) => resolve(c === null ? 1 : c)));
    ok = code === 0;
    const summary = out.match(/ℹ tests (\d+)[\s\S]*?ℹ pass (\d+)[\s\S]*?ℹ fail (\d+)/);
    detail = summary ? `${summary[2]}/${summary[1]} passed` : `exit ${code}`;
    if (!ok) {
      const fails = out.split("\n").filter((l) => /^\s*✖/.test(l)).slice(0, 3).join(" | ");
      if (fails) detail += ` · ${fails}`;
      console.error("\n  suite output tail:\n" + out.split("\n").slice(-20).join("\n"));
    }
  } catch (err) {
    detail = err.message;
    console.error("\n  server log tail:\n" + log.split("\n").slice(-20).join("\n"));
  } finally {
    if (server.exitCode === null) server.kill("SIGTERM");
    for (let i = 0; i < 40 && server.exitCode === null; i += 1) await sleep(100);
    if (server.exitCode === null) server.kill("SIGKILL");
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* best effort */ }
  }
  record("tests", ok, detail);
}

// ── summary ────────────────────────────────────────────────────────
const failed = results.filter((r) => !r.ok);
const skipped = results.filter((r) => r.skipped).length;
console.log(`\nQA gate: ${failed.length ? `FAIL (${failed.map((f) => f.name).join(", ")})` : `PASS${skipped ? ` (${skipped} skipped)` : ""}`}\n`);
process.exit(failed.length ? 1 : 0);
