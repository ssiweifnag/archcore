// Public load dashboard computation smoke test (pure functions, no server).
// Usage: node tests/smoke-perf-budget.mjs

import { computePerfBudget } from "../lib/perf-budget.mjs";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

let failed = 0;
const check = (label, cond, extra = "") => {
  if (cond) console.log("  ok  ", label);
  else { failed += 1; console.log("  FAIL", label, extra); }
};

const report = computePerfBudget();

check("report is currently green", report.ok === true, JSON.stringify(report.violations));
check("eleven budgets reported", report.budgets.length === 11, String(report.budgets.length));
check("public and admin budgets exist",
  report.budgets.some((b) => b.id === "public-js-br") && report.budgets.some((b) => b.id === "admin-js-br"));
check("admin JS is tracked separately from public JS", report.totals.adminJs.files > 0 && report.totals.publicJs.files > report.totals.adminJs.files);
check("initial JS measured", report.totals.initialJs.br > 0);
check("every budget has a used percentage in 0..100",
  report.budgets.every((b) => Number.isInteger(b.usedPct) && b.usedPct >= 0 && b.usedPct <= 100));
check("per-route payloads computed", Array.isArray(report.routes) && report.routes.length >= 10 && report.routes.every((r) => r.path.startsWith("/") && r.extraBr > 0 && r.files > 0),
  JSON.stringify(report.routes.slice(0, 2)));
check("per-route payload excludes the initial bundle", report.routes.every((r) => r.extraBr < report.totals.initialJs.br + report.totals.publicLazyJs.br));
check("largest public route stays below the public budget",
  Math.max(...report.routes.map((r) => r.extraBr)) < report.budgets.find((b) => b.id === "public-js-br").limit - report.totals.initialJs.br);
check("report JSON-safe", !/NaN|undefined/.test(JSON.stringify(report)));
check("violations empty while green", report.ok ? report.violations.length === 0 : true);

console.log(failed ? `\n${failed} check(s) FAILED` : "\nall checks passed");
process.exitCode = failed ? 1 : 0;
