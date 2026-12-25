// EST concept-estimate smoke test (pure functions, no server needed).
// Usage: node tests/smoke-estimate.mjs
// Why: the estimate must be deterministic and internally consistent —
// breakdown sums to the total, the range brackets it, quality/site/floor
// factors move the unit price in the documented direction, and unknown
// inputs fall back instead of producing NaN.

import {
  estimateCost,
  estimateOptions,
  ESTIMATE_PROGRAMS,
  ESTIMATE_QUALITIES,
  ESTIMATE_SITES,
  ESTIMATE_CATEGORIES,
  ESTIMATE_LIMITS
} from "../lib/estimate.mjs";

let failed = 0;
const check = (label, cond, extra = "") => {
  if (cond) console.log("  ok  ", label);
  else { failed += 1; console.log("  FAIL", label, extra); }
};

// ── baseline building estimate ──
const base = estimateCost({ programKey: "school", area: 3500, quality: "standard", siteKey: "default", floors: 3 });
check("baseline is deterministic", JSON.stringify(base) === JSON.stringify(estimateCost({ programKey: "school", area: 3500, quality: "standard", siteKey: "default", floors: 3 })));
check("currency is NT$", base.currency === "NT$");
check("unit price = base × floor factor (3 floors → ×1.012)", base.unitRate === Math.round(ESTIMATE_PROGRAMS.school.unitRate * 1.012), String(base.unitRate));
check("total = unitRate × area", base.total === base.unitRate * 3500, `${base.total} vs ${base.unitRate * 3500}`);
check("breakdown sums to total", base.breakdown.reduce((s, b) => s + b.amount, 0) === base.total, JSON.stringify(base.breakdown.map((b) => b.amount)));
check("breakdown covers all categories", base.breakdown.length === ESTIMATE_CATEGORIES.length && base.breakdown.every((b) => b.zh && b.en && b.amount > 0 && b.share > 0));
check("shares sum to ~1", Math.abs(base.breakdown.reduce((s, b) => s + b.share, 0) - 1) < 0.002, String(base.breakdown.reduce((s, b) => s + b.share, 0)));
check("range brackets the total (±15%)", base.range.low === Math.round(base.total * 0.85) && base.range.high === Math.round(base.total * 1.15), JSON.stringify(base.range));
check("ping conversion present", base.perPing > 0 && Math.abs(base.perPing - base.unitRate * 3.3058) < 1, String(base.perPing));
check("assumptions stated", base.assumptions.length >= 3 && base.assumptions.some((a) => a.includes("示範")));

// ── quality ladder ──
const econ = estimateCost({ programKey: "school", area: 3500, quality: "economy", floors: 3 });
const prem = estimateCost({ programKey: "school", area: 3500, quality: "premium", floors: 3 });
check("economy < standard < premium", econ.total < base.total && prem.total > base.total, `${econ.total}/${base.total}/${prem.total}`);
check("quality unit rates ordered", econ.unitRate < base.unitRate && prem.unitRate > base.unitRate);
check("invalid quality falls back to standard", estimateCost({ programKey: "school", area: 3500, quality: "luxury" }).quality === "standard");

// ── site + floors factors ──
const hillside = estimateCost({ programKey: "school", area: 3500, siteKey: "slope", floors: 3 });
check("slope site costs more than default", hillside.total > base.total && hillside.siteFactor === ESTIMATE_SITES.slope.factor, `${hillside.total}`);
const tall = estimateCost({ programKey: "school", area: 3500, floors: 6 });
check("more floors raise the unit rate", tall.unitRate > base.unitRate, `${tall.unitRate} vs ${base.unitRate}`);
check("floor factor capped", estimateCost({ programKey: "school", area: 3500, floors: 60 }).floorFactor <= 1.04);

// ── interior programmes ──
const inner = estimateCost({ programKey: "residential-unit", area: 90, quality: "standard" });
check("residential interior priced", inner.programKey === "residential-unit" && inner.scope === "interior" && inner.area === 90 && inner.total === inner.unitRate * 90, JSON.stringify({ k: inner.programKey, s: inner.scope, t: inner.total }));
check("interior breakdown has no sitework-heavy categories skewed", inner.breakdown.length === ESTIMATE_CATEGORIES.length);
const shop = estimateCost({ programKey: "storefront", area: 130 });
check("storefront priced above office", shop.unitRate > estimateCost({ programKey: "office-partition", area: 130 }).unitRate);

// ── area resolution + fallbacks ──
const byClasses = estimateCost({ programKey: "school", classes: 24, floors: 3 });
check("classes resolve to estimateGfa area", byClasses.area === Math.round((24 * 65) / 0.45 / 100) * 100, String(byClasses.area));
const unknown = estimateCost({ programKey: "nope", area: -5, quality: "x", siteKey: "mars", floors: "abc" });
check("unknown inputs fall back cleanly", unknown.programKey === "generic" && unknown.quality === "standard" && unknown.siteKey === "default" && unknown.area > 0 && Number.isFinite(unknown.total) && unknown.total > 0, JSON.stringify({ p: unknown.programKey, q: unknown.quality, s: unknown.siteKey, a: unknown.area, t: unknown.total }));
check("JSON-safe", !/NaN|undefined/.test(JSON.stringify(base)) && !/NaN|undefined/.test(JSON.stringify(unknown)));
check("programmes catalogue complete", Object.keys(ESTIMATE_PROGRAMS).length >= 10 && Object.keys(ESTIMATE_QUALITIES).length === 3);

// ── single-source catalogue served to the estimate page ─────────────
const opts = estimateOptions();
check("options: one entry per programme with labels and rates", opts.programs.length === Object.keys(ESTIMATE_PROGRAMS).length && opts.programs.every((p) => p.key && p.zh && p.en && p.scope && p.unitRate > 0));
check("options: programme keys match the engine", opts.programs.every((p) => ESTIMATE_PROGRAMS[p.key] && ESTIMATE_PROGRAMS[p.key].unitRate === p.unitRate && ESTIMATE_PROGRAMS[p.key].scope === p.scope));
check("options: qualities carry labels and factors", opts.qualities.length === 3 && opts.qualities.every((q) => q.zh && q.en && q.factor > 0) && opts.qualities.find((q) => q.key === "standard").factor === 1);
check("options: sites carry labels and factors", opts.sites.length === Object.keys(ESTIMATE_SITES).length && opts.sites.every((s) => s.zh && s.en && s.factor >= 1) && opts.sites.find((s) => s.key === "default").factor === 1);
check("options: category shares sum to 1 for both scopes", (() => {
  const build = opts.categories.reduce((n, c) => n + c.shareBuilding, 0);
  const interior = opts.categories.reduce((n, c) => n + c.shareInterior, 0);
  return opts.categories.length === ESTIMATE_CATEGORIES.length && Math.abs(build - 1) < 1e-9 && Math.abs(interior - 1) < 1e-9;
})(), JSON.stringify(opts.categories.map((c) => [c.shareBuilding, c.shareInterior])));
check("options: limits mirror the engine bounds", opts.limits.areaMin === ESTIMATE_LIMITS.areaMin && opts.limits.areaMax === ESTIMATE_LIMITS.areaMax && opts.limits.floorsMax === ESTIMATE_LIMITS.floorsMax && opts.limits.rangePct > 0 && opts.limits.pingPerM2 > 0);
check("options: defaults are inside the catalogue", (() => {
  const d = opts.limits.defaults;
  return !!opts.programs.find((p) => p.key === d.programKey) && !!opts.qualities.find((q) => q.key === d.quality) && !!opts.sites.find((s) => s.key === d.siteKey) && d.area >= opts.limits.areaMin && d.area <= opts.limits.areaMax && d.floors >= opts.limits.floorsMin && d.floors <= opts.limits.floorsMax;
})());
check("options: JSON-safe", !/NaN|undefined/.test(JSON.stringify(opts)));

console.log(failed ? `\n${failed} check(s) FAILED` : "\nall checks passed");
process.exitCode = failed ? 1 : 0;
