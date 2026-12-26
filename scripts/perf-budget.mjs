// Bundle-size budget check for the zero-dependency SPA in public/.
// Thin CLI over lib/perf-budget.mjs (the same computation the public
// /api/perf/budget endpoint and the /perf dashboard serve). Exits non-zero
// when a budget is exceeded.
//
// Usage: node scripts/perf-budget.mjs [--json] [--top N]

import path from "node:path";
import { fileURLToPath } from "node:url";
import { computePerfBudget } from "../lib/perf-budget.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const asJson = args.includes("--json");
const topIdx = args.indexOf("--top");
const topN = topIdx >= 0 ? Math.max(1, Number.parseInt(args[topIdx + 1], 10) || 10) : 10;

const report = computePerfBudget({ publicDir: path.join(ROOT, "public") });
const { ok, totals, budgets, violations, files } = report;
const kindOf = new Map(files.map((f) => [f.path, f.kind]));
const KIB = 1024;

if (asJson) {
  console.log(JSON.stringify({
    ok,
    generatedAt: new Date().toISOString(),
    totals,
    budgets,
    routes: report.routes,
    violations,
    files
  }, null, 2));
} else {
  const kib = (n) => `${(n / KIB).toFixed(1)} KiB`.padStart(10);
  console.log("\nArchCore bundle budget (" + files.length + " files in public/)\n");
  console.log("  " + "file".padEnd(44) + "kind".padEnd(9) + "raw".padStart(11) + "gzip".padStart(11) + "brotli".padStart(11));
  const ranked = files.filter((f) => /\.(js|css|html)$/.test(f.path)).sort((a, b) => b.br - a.br).slice(0, topN);
  for (const f of ranked) {
    console.log("  " + f.path.padEnd(44) + f.kind.padEnd(9) + kib(f.raw) + kib(f.gz) + kib(f.br));
  }
  console.log("\n  Totals");
  console.log(`    initial JS : ${totals.initialJs.files} files · raw ${kib(totals.initialJs.raw).trim()} · gzip ${kib(totals.initialJs.gz).trim()} · brotli ${kib(totals.initialJs.br).trim()}`);
  console.log(`    public JS  : ${totals.publicJs.files} files (initial + ${totals.publicLazyJs.files} lazy) · brotli ${kib(totals.initialJs.br + totals.publicLazyJs.br).trim()} · gzip ${kib(totals.initialJs.gz + totals.publicLazyJs.gz).trim()}`);
  console.log(`    admin JS   : ${totals.adminJs.files} files (owner-only) · brotli ${kib(totals.adminJs.br).trim()} · gzip ${kib(totals.adminJs.gz).trim()}`);
  console.log(`    lazy JS    : ${totals.lazyJs.files} files · raw ${kib(totals.lazyJs.raw).trim()} · gzip ${kib(totals.lazyJs.gz).trim()} · brotli ${kib(totals.lazyJs.br).trim()}`);
  console.log(`    CSS        : ${totals.css.files} files · raw ${kib(totals.css.raw).trim()} · gzip ${kib(totals.css.gz).trim()} · brotli ${kib(totals.css.br).trim()}`);
  console.log(`    HTML       : ${totals.html.files} files · raw ${kib(totals.html.raw).trim()} · gzip ${kib(totals.html.gz).trim()} · brotli ${kib(totals.html.br).trim()}`);
  console.log(`    all files  : ${files.length} files · raw ${kib(totals.all.raw).trim()} · gzip ${kib(totals.all.gz).trim()} · brotli ${kib(totals.all.br).trim()}`);
  console.log("\n  Budgets");
  for (const b of budgets) {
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
