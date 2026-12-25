// Bundle-size budget check for the zero-dependency SPA in public/.
// Measures raw / gzip / brotli sizes, splits JS into the initial static import
// closure of app.js versus lazily imported chunks, and checks offline guarantees
// (no CDN or bare-module imports). Exits non-zero when a budget is exceeded.
//
// Usage: node scripts/perf-budget.mjs [--json] [--top N]

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const KIB = 1024;
const args = process.argv.slice(2);
const asJson = args.includes("--json");
const topIdx = args.indexOf("--top");
const topN = topIdx >= 0 ? Math.max(1, Number.parseInt(args[topIdx + 1], 10) || 10) : 10;

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out.sort();
}

const sizes = (buf) => ({
  raw: buf.length,
  gz: zlib.gzipSync(buf, { level: 9 }).length,
  br: zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length } }).length
});

const files = walk(PUBLIC_DIR).map((full) => {
  const rel = path.relative(PUBLIC_DIR, full).split(path.sep).join("/");
  const ext = path.extname(full).toLowerCase();
  const buf = fs.readFileSync(full);
  return { full, rel, ext, ...sizes(buf), text: [".js", ".mjs", ".html"].includes(ext) ? buf.toString("utf8") : null };
});

const byFull = new Map(files.map((f) => [f.full, f]));

// Static imports/exports only (`import x from "./a.js"`, `import "./a.js"`, `export … from`).
// `[^;]*?` keeps the optional `… from` clause inside one statement, so a bare side-effect
// import (`import "./a.js";`) is not swallowed up to the next statement's `from "…"`.
const STATIC_IMPORT_RE = /(?:^|[;\n])\s*(?:import|export)\s+(?:[^;]*?\sfrom\s+)?["']([^"']+)["']/g;
const DYNAMIC_IMPORT_RE = /import\(\s*["']([^"']+)["']\s*\)/g;

function staticSpecifiers(file) {
  const specs = [];
  if (!file.text) return specs;
  for (const m of file.text.matchAll(STATIC_IMPORT_RE)) specs.push(m[1]);
  return specs;
}

function dynamicSpecifiers(file) {
  const specs = [];
  if (!file.text) return specs;
  for (const m of file.text.matchAll(DYNAMIC_IMPORT_RE)) specs.push(m[1]);
  return specs;
}

const violations = [];

function resolveSpec(fromFile, spec) {
  if (!spec.startsWith("./") && !spec.startsWith("../") && !spec.startsWith("/")) {
    violations.push(`${fromFile.rel} imports non-relative module "${spec}" (vendored/CDN code breaks the zero-dependency, CSP-safe build)`);
    return null;
  }
  const base = spec.startsWith("/") ? path.join(PUBLIC_DIR, spec.slice(1)) : path.resolve(path.dirname(fromFile.full), spec);
  if (!base.startsWith(PUBLIC_DIR)) { violations.push(`${fromFile.rel} imports outside public/: "${spec}"`); return null; }
  return byFull.get(base) || null;
}

// Initial closure: static imports reachable from public/js/app.js.
const entry = byFull.get(path.join(PUBLIC_DIR, "js", "app.js"));
const initial = new Set();
(function visit(file) {
  if (!file || initial.has(file.full)) return;
  initial.add(file.full);
  for (const spec of staticSpecifiers(file)) visit(resolveSpec(file, spec));
})(entry);

// Deferred closure: every dynamic import() target plus its static imports.
const deferred = new Set();
const lazyRefs = new Map(); // file.full -> [importer rel]
function visitDeferred(file, importer) {
  if (!file) return;
  if (importer && !lazyRefs.has(file.full)) lazyRefs.set(file.full, []);
  if (importer) lazyRefs.get(file.full).push(importer.rel);
  if (deferred.has(file.full) || initial.has(file.full)) return;
  deferred.add(file.full);
  for (const spec of staticSpecifiers(file)) visitDeferred(resolveSpec(file, spec), null);
}
for (const f of files) {
  for (const spec of staticSpecifiers(f)) resolveSpec(f, spec);
  for (const spec of dynamicSpecifiers(f)) {
    const target = resolveSpec(f, spec);
    if (target && !initial.has(target.full)) visitDeferred(target, f);
  }
}

// JS modules that are neither in the initial bundle nor reachable via import() are dead or unlinked.
for (const f of files.filter((x) => x.ext === ".js")) {
  if (!initial.has(f.full) && !deferred.has(f.full)) {
    violations.push(`${f.rel} is not reachable from app.js (dead or unlinked module)`);
  }
}

for (const f of files.filter((x) => x.ext === ".html")) {
  for (const m of f.text.matchAll(/(?:src|href)\s*=\s*["'](https?:)?\/\//gi)) {
    violations.push(`${f.rel} references an external URL (${m[0].trim()}); the app must work offline with no CDN`);
  }
}

const sum = (list, key) => list.reduce((acc, f) => acc + f[key], 0);
const pick = (list) => ({ raw: sum(list, "raw"), gz: sum(list, "gz"), br: sum(list, "br"), files: list.length });

const js = files.filter((f) => f.ext === ".js");
const css = files.filter((f) => f.ext === ".css");
const html = files.filter((f) => f.ext === ".html");
const initialJs = js.filter((f) => initial.has(f.full));
const lazyJs = js.filter((f) => !initial.has(f.full));
const other = files.filter((f) => ![".js", ".css", ".html"].includes(f.ext));

// Owner-console chunks are behind auth: only the owner ever downloads them.
// They get their own budget instead of squeezing the payload every visitor
// can actually fetch (initial bundle + public lazy chunks).
const isAdminChunk = (f) => /(^|\/)admin[^/]*\.js$/.test(f.rel) || /admin-[^/]*\.js$/.test(f.rel);
const adminJs = js.filter(isAdminChunk);
const publicJs = js.filter((f) => !isAdminChunk(f));
const publicLazyJs = publicJs.filter((f) => !initial.has(f.full));

const totals = {
  initialJs: pick(initialJs),
  lazyJs: pick(lazyJs),
  publicJs: pick(publicJs),
  publicLazyJs: pick(publicLazyJs),
  adminJs: pick(adminJs),
  css: pick(css),
  html: pick(html),
  other: pick(other),
  all: pick(files)
};

// The browser loads one concatenated stylesheet (/css/app.css, built in
// lib/static.mjs), so the CSS budget measures that bundle rather than the
// per-file sum — one request, one brotli payload.
const CSS_BUNDLE_SOURCES = ["tokens.css", "layout.css", "components.css", "pages.css", "landing.css", "zhizhu.css"];
const cssBundleFiles = CSS_BUNDLE_SOURCES.map((name) => css.find((f) => f.rel === `css/${name}`)).filter(Boolean);
if (cssBundleFiles.length !== CSS_BUNDLE_SOURCES.length) {
  violations.push(`CSS bundle sources missing: expected ${CSS_BUNDLE_SOURCES.length} files, found ${cssBundleFiles.length}`);
}
const cssBundle = sizes(Buffer.concat(cssBundleFiles.map((f) => fs.readFileSync(f.full))));

// Budgets. Text assets are served brotli-encoded when the browser supports it
// (gzip otherwise), so brotli is the primary transfer budget.
//
// The visitor-facing payload is budgeted separately from the owner console:
// public JS = initial bundle + every public lazy chunk a visitor can open;
// admin JS = owner-only chunks, which no visitor ever downloads.
const BUDGETS = [
  { id: "initial-js-br", label: "Initial JS (static closure of app.js) · brotli", actual: totals.initialJs.br, limit: 48 * KIB },
  { id: "initial-js-gz", label: "Initial JS (static closure of app.js) · gzip", actual: totals.initialJs.gz, limit: 150 * KIB },
  { id: "public-js-br", label: "Public JS (initial + all public lazy chunks) · brotli", actual: totals.initialJs.br + totals.publicLazyJs.br, limit: 170 * KIB },
  { id: "public-js-gz", label: "Public JS (initial + all public lazy chunks) · gzip", actual: totals.initialJs.gz + totals.publicLazyJs.gz, limit: 250 * KIB },
  { id: "admin-js-br", label: "Owner-console JS (admin only) · brotli", actual: totals.adminJs.br, limit: 80 * KIB },
  { id: "admin-js-gz", label: "Owner-console JS (admin only) · gzip", actual: totals.adminJs.gz, limit: 120 * KIB },
  { id: "lazy-chunk-br", label: "Largest deferred (lazy) chunk · brotli", actual: Math.max(0, ...lazyJs.map((f) => f.br)), limit: 40 * KIB },
  // The CSS bundle is one concatenated request (≈46 KiB gzip); the cap exists
  // to catch runaway growth, so it carries headroom rather than pinning the
  // bundle at its current size.
  { id: "css-br", label: "CSS bundle /css/app.css · brotli", actual: cssBundle.br, limit: 28 * KIB },
  { id: "css-gz", label: "CSS bundle /css/app.css · gzip", actual: cssBundle.gz, limit: 32 * KIB },
  { id: "html-br", label: "index.html · brotli", actual: totals.html.br, limit: 2 * KIB },
  { id: "single-js-br", label: "Largest single JS module · brotli", actual: Math.max(0, ...js.map((f) => f.br)), limit: 32 * KIB }
];

const budgetResults = BUDGETS.map((b) => ({ ...b, ok: b.actual <= b.limit, usedPct: b.limit > 0 ? Math.round((b.actual / b.limit) * 100) : 0 }));
const ok = budgetResults.every((b) => b.ok) && violations.length === 0;

if (asJson) {
  console.log(JSON.stringify({
    ok,
    generatedAt: new Date().toISOString(),
    totals,
    budgets: budgetResults,
    violations,
    files: files.map((f) => ({ path: f.rel, kind: initial.has(f.full) ? "initial" : (deferred.has(f.full) ? "lazy" : "asset"), raw: f.raw, gz: f.gz, br: f.br }))
  }, null, 2));
} else {
  const kib = (n) => `${(n / KIB).toFixed(1)} KiB`.padStart(10);
  console.log("\nArchCore bundle budget (" + files.length + " files in public/)\n");
  console.log("  " + "file".padEnd(44) + "kind".padEnd(9) + "raw".padStart(11) + "gzip".padStart(11) + "brotli".padStart(11));
  const ranked = [...js, ...css, ...html].sort((a, b) => b.br - a.br).slice(0, topN);
  for (const f of ranked) {
    const kind = f.ext === ".js" ? (initial.has(f.full) ? "initial" : "lazy") : f.ext.slice(1);
    console.log("  " + f.rel.padEnd(44) + kind.padEnd(9) + kib(f.raw) + kib(f.gz) + kib(f.br));
  }
  console.log("\n  Totals");
  console.log(`    initial JS : ${initialJs.length} files · raw ${kib(totals.initialJs.raw).trim()} · gzip ${kib(totals.initialJs.gz).trim()} · brotli ${kib(totals.initialJs.br).trim()}`);
  console.log(`    public JS  : ${totals.publicJs.files} files (initial + ${totals.publicLazyJs.files} lazy) · brotli ${kib(totals.initialJs.br + totals.publicLazyJs.br).trim()} · gzip ${kib(totals.initialJs.gz + totals.publicLazyJs.gz).trim()}`);
  console.log(`    admin JS   : ${totals.adminJs.files} files (owner-only) · brotli ${kib(totals.adminJs.br).trim()} · gzip ${kib(totals.adminJs.gz).trim()}`);
  console.log(`    lazy JS    : ${lazyJs.length} files · raw ${kib(totals.lazyJs.raw).trim()} · gzip ${kib(totals.lazyJs.gz).trim()} · brotli ${kib(totals.lazyJs.br).trim()}`);
  console.log(`    CSS        : ${css.length} files · raw ${kib(totals.css.raw).trim()} · gzip ${kib(totals.css.gz).trim()} · brotli ${kib(totals.css.br).trim()}`);
  console.log(`    HTML       : ${html.length} files · raw ${kib(totals.html.raw).trim()} · gzip ${kib(totals.html.gz).trim()} · brotli ${kib(totals.html.br).trim()}`);
  console.log(`    all files  : ${files.length} files · raw ${kib(totals.all.raw).trim()} · gzip ${kib(totals.all.gz).trim()} · brotli ${kib(totals.all.br).trim()}`);
  console.log("\n  Budgets");
  for (const b of budgetResults) {
    console.log(`    ${b.ok ? "PASS" : "FAIL"}  ${b.label.padEnd(46)} ${kib(b.actual).trim().padStart(9)} / ${kib(b.limit).trim().padStart(9)}  (${b.usedPct}%)`);
  }
  if (violations.length) {
    console.log("\n  Violations");
    for (const v of violations) console.log("    - " + v);
  } else {
    console.log("\n  Offline/zero-dependency check: PASS (all imports are relative files; no CDN or bare specifiers)");
  }
  console.log("\n" + (ok ? "Bundle budget: PASS" : "Bundle budget: FAIL") + "\n");
}

process.exit(ok ? 0 : 1);
