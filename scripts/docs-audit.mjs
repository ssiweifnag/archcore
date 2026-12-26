// README ↔ code consistency audit.
// Automated version of the manual documentation cross-check: counts, tables,
// route lists and catalogues claimed in README.md are compared against the
// code. Fails (exit 1) on mismatch; warns (non-failing) on dated snapshots.
//
// Usage: node scripts/docs-audit.mjs [--json]

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KIB = 1024;
const args = process.argv.slice(2);
const asJson = args.includes("--json");

const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8").replace(/\r\n/g, "\n");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

const results = [];
const log = (...a) => { if (!asJson) console.log(...a); };
const record = (id, ok, detail = "", warn = false) => {
  results.push({ id, ok: warn ? true : ok, detail, warn });
  const tag = warn ? "WARN" : ok ? "PASS" : "FAIL";
  log(`  ${tag}  ${id.padEnd(20)} ${detail}`);
};

function sliceBetween(startMarker, endMarker) {
  const a = readme.indexOf(startMarker);
  const b = readme.indexOf(endMarker, a);
  if (a < 0 || b < 0 || b <= a) throw new Error(`section bounds not found: ${startMarker}`);
  return readme.slice(a, b);
}

const stripParams = (p) => p.replace(/:[A-Za-z0-9_]+/g, ":x").split("?")[0].replace(/\/$/, "");
const stripAlias = (p) => p.replace(/^\/api\/(legacy|rag)\//, "/api/");
const num = (s) => Number(String(s).replace(/[,\s]/g, ""));

log("ArchCore docs audit — README claims vs code\n");

// ── 1 · every documented /api path is registered ───────────────────
{
  const routeRe = /router\.(?:get|post|patch|put|delete)\("([^"]+)"/g;
  const registered = new Set(["/healthz", "/readyz", "/metrics"]);
  const scanTargets = [
    "server.mjs",
    ...fs.readdirSync(path.join(ROOT, "lib", "routes")).map((f) => `lib/routes/${f}`),
    ...fs.readdirSync(path.join(ROOT, "lib", "admin-modules")).filter((f) => f.endsWith(".mjs")).map((f) => `lib/admin-modules/${f}`)
  ];
  for (const rel of scanTargets) {
    const text = read(rel);
    for (const m of text.matchAll(routeRe)) registered.add(stripParams(m[1]));
  }
  // Fenced code blocks (how-to examples) are illustrative, not claims.
  // Wildcard / namespace-prefix mentions (`/api/legacy/*`, `/api/admin/…`, bare
  // `/api/legacy`) describe naming conventions rather than concrete endpoints.
  const documentedSource = readme.replace(/^```[\s\S]*?^```/gm, "");
  const documented = [...documentedSource.matchAll(/\/api\/[a-z0-9\/:_.-]+/g)]
    .filter((m) => {
      const next = readme[m.index + m[0].length];
      return next !== "…" && next !== "*" && !/\/$/.test(m[0]) && !/^\/api\/(legacy|rag|admin)$/.test(m[0]);
    })
    .map((m) => stripAlias(stripParams(m[0])))
    .filter((p) => p.length > "/api/".length);
  const registeredNorm = new Set([...registered].map(stripAlias));
  const missing = [...new Set(documented)].filter((p) => !registeredNorm.has(p));
  record("api-paths", missing.length === 0,
    missing.length ? `documented but not registered: ${missing.slice(0, 3).join(", ")}` : `${documented.length} documented paths all registered`);
}

// ── 2 · lazyRoute count ────────────────────────────────────────────
{
  const app = read("public/js/app.js");
  const claimed = /其餘 (\d+) 個路由/.exec(readme);
  const actual = (app.match(/lazyRoute\(/g) || []).length;
  const n = claimed ? Number(claimed[1]) : null;
  record("lazyroute-count", n === actual,
    `README says ${n ?? "—"}, app.js has ${actual} lazyRoute calls`);
}

// ── 3 · i18n key parity counts ─────────────────────────────────────
{
  const claimed = [...readme.matchAll(/各 ([\d,]+) 鍵/g)].map((m) => num(m[1]));
  const r = spawnSync(process.execPath, [path.join(ROOT, "tests", "smoke-i18n.mjs")], { cwd: ROOT, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  const m = /zh\/en key parity \((\d+) zh, (\d+) en\)/.exec(r.stdout || "");
  const actual = m ? Number(m[1]) : null;
  const ok = actual !== null && claimed.length > 0 && claimed.every((c) => c === actual);
  record("i18n-keys", ok, ok ? `${actual} keys per language` : `README claims ${claimed.join(", ")}, smoke-i18n reports ${actual ?? "unknown"}`);
}

// ── 4 · data counts ────────────────────────────────────────────────
{
  const { CASE_POOL } = await import(pathToFileURL(path.join(ROOT, "data", "case-pool.mjs")).href);
  const { BUILDINGS } = await import(pathToFileURL(path.join(ROOT, "data", "buildings.mjs")).href);
  const poolClaim = /(\d+) 筆精選擴充池/.exec(readme);
  const buildingsClaim = /(\d+) 筆基礎案例/.exec(readme);
  const poolOk = poolClaim && Number(poolClaim[1]) === CASE_POOL.length;
  const buildingsOk = buildingsClaim && Number(buildingsClaim[1]) === BUILDINGS.length;
  record("data-counts", Boolean(poolOk && buildingsOk),
    `README pool ${poolClaim ? poolClaim[1] : "—"} vs ${CASE_POOL.length}; README buildings ${buildingsClaim ? buildingsClaim[1] : "—"} vs ${BUILDINGS.length}`);
}

// ── 5 · credit default costs table ────────────────────────────────
{
  const { CREDIT_COSTS } = await import(pathToFileURL(path.join(ROOT, "lib", "credits.mjs")).href);
  const section = sliceBetween("## 積分制度", "## 網路搜尋");
  const rows = [...section.matchAll(/^\s*\| `([a-z_]+)` \| (\d+)/gm)];
  const problems = [];
  for (const [, key, cost] of rows) {
    if (!(key in CREDIT_COSTS)) problems.push(`unknown key ${key}`);
    else if (CREDIT_COSTS[key] !== Number(cost)) problems.push(`${key}: README ${cost} vs code ${CREDIT_COSTS[key]}`);
  }
  for (const key of Object.keys(CREDIT_COSTS)) {
    if (!rows.some(([, k]) => k === key)) problems.push(`code cost ${key} missing from README`);
  }
  record("credit-costs", problems.length === 0,
    problems.length ? problems.slice(0, 3).join(" | ") : `${rows.length} rows match CREDIT_COSTS`);
}

// ── 6 · MCP limits ─────────────────────────────────────────────────
{
  const skills = read("lib/mcp-skills.mjs");
  const maxCustom = /const MAX_CUSTOM = (\d+)/.exec(skills);
  const maxTools = /const MAX_TOOLS = (\d+)/.exec(skills);
  const claimedCustom = /(\d+) 個\*\*外掛\*\*技能/.exec(readme);
  const claimedTools = /每個技能 (\d+) 個工具/.exec(readme);
  const ok = maxCustom && maxTools && claimedCustom && claimedTools &&
    Number(claimedCustom[1]) === Number(maxCustom[1]) && Number(claimedTools[1]) === Number(maxTools[1]);
  record("mcp-limits", Boolean(ok),
    ok ? `${maxCustom[1]} custom skills · ${maxTools[1]} tools` : `README ${claimedCustom ? claimedCustom[1] : "?"} skills / ${claimedTools ? claimedTools[1] : "?"} tools vs code ${maxCustom ? maxCustom[1] : "?"} / ${maxTools ? maxTools[1] : "?"}`);
}

// ── 7 · web search providers ───────────────────────────────────────
{
  const { SEARCH_PROVIDERS } = await import(pathToFileURL(path.join(ROOT, "lib", "websearch.mjs")).href);
  const section = sliceBetween("## 網路搜尋", "## MCP 技能");
  const documented = new Set([...section.matchAll(/`((?:duckduckgo|wikipedia|tavily|brave|serper|bing))`/g)].map((m) => m[1]));
  const actual = new Set(Object.keys(SEARCH_PROVIDERS));
  const missing = [...actual].filter((k) => !documented.has(k));
  const extra = [...documented].filter((k) => !actual.has(k));
  record("search-providers", missing.length === 0 && extra.length === 0,
    missing.length || extra.length ? `missing ${missing.join(",")}; unknown ${extra.join(",")}` : `${actual.size} providers documented`);
}

// ── 8 · admin modules registered ↔ README tab table & tree ────────
{
  const indexMod = await import(pathToFileURL(path.join(ROOT, "lib", "admin-modules", "index.mjs")).href);
  const mods = indexMod.listAdminModules();
  const ids = mods.map((m) => m.id);
  const titles = mods.map((m) => m.title.zh);

  const treeLine = /^.*admin-modules\/\s*# 後台模組註冊表與內建模組（([^）]+)）/m.exec(readme);
  const treeIds = treeLine ? treeLine[1].split(" · ").map((s) => s.trim()) : [];
  const treeMissing = ids.filter((id) => !treeIds.includes(id));
  const treeExtra = treeIds.filter((id) => !ids.includes(id));

  const adminSection = sliceBetween("## 營運後台", "## 介面設計");
  const tabNames = [...adminSection.matchAll(/^\| \*\*(.+?)\*\* \|/gm)].map((m) => m[1]);
  const titleMissing = titles.filter((t) => !tabNames.includes(t));
  record("admin-modules", treeMissing.length === 0 && treeExtra.length === 0 && titleMissing.length === 0,
    [treeMissing.length ? `tree missing ${treeMissing.join(",")}` : "", treeExtra.length ? `tree unknown ${treeExtra.join(",")}` : "", titleMissing.length ? `tab table missing ${titleMissing.join(",")}` : ""].filter(Boolean).join(" | ") || `${ids.length} modules documented`);
}

// ── 9 · routes & views tree lines ──────────────────────────────────
{
  const problems = [];
  const routesLine = /^.*├── routes\/\s*# (.+)$/m.exec(readme);
  const routeFiles = fs.readdirSync(path.join(ROOT, "lib", "routes")).map((f) => f.replace(/\.mjs$/, ""));
  if (routesLine) {
    const listed = routesLine[1].split("·").map((s) => s.trim());
    for (const f of routeFiles) if (!listed.includes(f)) problems.push(`routes tree missing ${f}`);
    for (const f of listed) if (!routeFiles.includes(f)) problems.push(`routes tree unknown ${f}`);
  } else problems.push("routes tree line not found");

  const panelsLine = /views\/.*面板.*$([\s\S]*?)$/m;
  const panelsText = /＋([A-Za-z0-9\u4e00-\u9fa5／-]+) 面板/.exec(readme);
  if (panelsText) {
    const tokens = panelsText[1].split("／").map((s) => {
      const t = s.trim();
      return t.startsWith("admin-") ? t : `admin-${t}`;
    });
    for (const t of tokens) {
      if (t === "admin-ui") continue; // helper module, not a panel
      if (!fs.existsSync(path.join(ROOT, "public", "js", "views", `${t}.js`))) problems.push(`panel file missing: views/${t}.js`);
    }
  } else problems.push("admin panel list not found in README");

  const viewFiles = fs.readdirSync(path.join(ROOT, "public", "js", "views")).map((f) => f.replace(/\.js$/, ""));
  const perfMentioned = readme.includes("`#/perf`") || readme.includes("/perf");
  if (!perfMentioned) problems.push("README does not mention the /perf dashboard");

  record("views-tree", problems.length === 0,
    problems.length ? problems.slice(0, 3).join(" | ") : `${viewFiles.length} view files consistent`);
}

// ── 10 · performance snapshot in README (WARN only) ────────────────
{
  const { computePerfBudget } = await import(pathToFileURL(path.join(ROOT, "lib", "perf-budget.mjs")).href);
  const computed = computePerfBudget();
  const pairs = [
    { re: /\| 初始 JS[^\n]*\| ([\d.]+) KiB \| ([\d.]+) KiB \|/, br: computed.totals.initialJs.br, gz: computed.totals.initialJs.gz },
    { re: /\| 公開 JS[^\n]*\| ([\d.]+) KiB \| ([\d.]+) KiB \|/, br: computed.totals.initialJs.br + computed.totals.publicLazyJs.br, gz: computed.totals.initialJs.gz + computed.totals.publicLazyJs.gz },
    { re: /\| 後台 JS[^\n]*\| ([\d.]+) KiB \| ([\d.]+) KiB \|/, br: computed.totals.adminJs.br, gz: computed.totals.adminJs.gz },
    { re: /\| CSS bundle[^\n]*\| ([\d.]+) KiB \| ([\d.]+) KiB \|/, br: computed.budgets.find((b) => b.id === "css-br").actual, gz: computed.budgets.find((b) => b.id === "css-gz").actual }
  ];
  const stale = [];
  for (const p of pairs) {
    const perfSection = sliceBetween("### 效能實測", "### 手動走查");
    const m = p.re.exec(perfSection);
    if (!m) { stale.push(`row not found: ${p.re.source.slice(2, 12)}`); continue; }
    if (Math.abs(Number(m[1]) - p.br / KIB) > 0.15 || Math.abs(Number(m[2]) - p.gz / KIB) > 0.15) {
      stale.push(`row ${m[1].slice(0, 8)}… README ${m[1]}/${m[2]} vs live ${kib(p.br)}/${kib(p.gz)}`);
    }
  }
  record("perf-snapshot", stale.length === 0,
    stale.length ? `stale numbers: ${stale.slice(0, 3).join(" | ")}` : "README bundle table matches the live build", stale.length > 0);
}

// ── 11 · smoke test file count ─────────────────────────────────────
{
  const claimed = /\*\*(\d+) 檔／(\d+) 項測試全過\*\*/.exec(readme);
  const files = fs.readdirSync(path.join(ROOT, "tests")).filter((f) => f.startsWith("smoke-") && f.endsWith(".mjs")).length;
  record("test-count", Boolean(claimed) && Number(claimed[1]) === files,
    claimed ? `README ${claimed[1]} files vs ${files} on disk` : "test count line missing from README");
}

// ── summary ────────────────────────────────────────────────────────
const failed = results.filter((r) => !r.ok);
log(`\nDocs audit: ${failed.length ? `FAIL (${failed.map((f) => f.id).join(", ")})` : "PASS"}\n`);

const report = { ok: failed.length === 0, checks: results };
if (asJson) console.log(JSON.stringify(report, null, 2));
process.exit(failed.length ? 1 : 0);

function kib(n) {
  return (n / 1024).toFixed(1);
}
