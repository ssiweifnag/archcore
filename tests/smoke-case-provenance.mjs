// DATA-01 case provenance schema smoke test (pure functions, no server needed).
// Usage: node tests/smoke-case-provenance.mjs
// Why: every served case must carry source/license (and a space type); pool and
// custom records must validate once defaults are applied; malformed provenance
// (unknown license, bad dates, non-hex colors) must be rejected by validateCase.

import { validateCase, withProvenanceDefaults, LIBRARY } from "../lib/library.mjs";
import { CASE_POOL } from "../data/case-pool.mjs";
import { LICENSES, DEFAULT_LICENSE, DEFAULT_SOURCE } from "../data/chapters.mjs";

let failed = 0;
const check = (label, cond, extra = "") => {
  if (cond) console.log("  ok  ", label);
  else { failed += 1; console.log("  FAIL", label, extra); }
};
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

// ── served items always carry provenance (built-ins via buildItem defaults) ──
check("library loaded", LIBRARY.length > 0, String(LIBRARY.length));
check("every served case has source + license", LIBRARY.every((it) =>
  typeof it.source === "string" && it.source.length > 0 && LICENSES.includes(it.license)));
check("every served case has a space type", LIBRARY.every((it) => typeof it.spaceType === "string" && it.spaceType.length > 0));
check("finishesEn parallels finishes", LIBRARY.every((it) => it.finishesEn.length === it.finishes.length));
check("colors are hex when present", LIBRARY.every((it) => it.colors.every((c) => HEX_RE.test(c))));
check("built-in ingest tag", LIBRARY.every((it) => it.ingest === "builtin"));

// ── every curated pool record validates once defaults are applied ──
const badPool = CASE_POOL
  .filter((r) => validateCase(withProvenanceDefaults(r)) !== null)
  .map((r) => `${r.id}: ${validateCase(withProvenanceDefaults(r))}`);
check(`all ${CASE_POOL.length} pool records validate after defaults`, badPool.length === 0, badPool.slice(0, 3).join(" | "));

// ── defaults behaviour ──
const interiorBase = CASE_POOL.find((r) => r.id === "A101");
check("A101 is an interior record", !!interiorBase && interiorBase.chapter === "室內設計");
const filled = withProvenanceDefaults(interiorBase);
check("defaults fill source/license/space_type",
  filled.source === DEFAULT_SOURCE && filled.license === DEFAULT_LICENSE &&
  typeof filled.space_type === "string" && filled.space_type.length > 0,
  JSON.stringify(filled.space_type));
check("interior defaults validate", validateCase(filled) === null, String(validateCase(filled)));
const explicit = withProvenanceDefaults({ ...interiorBase, source: "某文獻", license: "CC0-1.0", space_type: "商業空間" });
check("explicit values never overwritten", explicit.source === "某文獻" && explicit.license === "CC0-1.0" && explicit.space_type === "商業空間");
check("invalid explicit license is not silently replaced", validateCase(withProvenanceDefaults({ ...interiorBase, license: "GPL-3.0" })) !== null);
const hallBase = CASE_POOL.find((r) => r.chapter !== "室內設計");
check("non-interior gets no injected space_type", !("space_type" in withProvenanceDefaults(hallBase)));

// ── validateCase rejections (one broken field at a time) ──
const variant = (patch, omit = []) => {
  const rec = { ...filled };
  for (const k of omit) delete rec[k];
  return { ...rec, ...patch };
};
const rejects = (label, rec, needle) => {
  const problem = validateCase(rec);
  check(label, problem !== null && problem.includes(needle), String(problem));
};
rejects("missing source rejected", variant({}, ["source"]), "source");
rejects("unknown license rejected", variant({ license: "MIT" }), "license");
rejects("interior without space_type rejected", variant({}, ["space_type"]), "space_type");
rejects("unknown space_type rejected", variant({ space_type: "不存在" }), "space_type");
rejects("unknown finish rejected", variant({ finishes: ["不存在"] }), "finishes");
rejects("too many finishes rejected", variant({ finishes: Array(9).fill("木地板") }), "finishes");
rejects("non-hex color rejected", variant({ colors: ["red"] }), "colors");
rejects("too many colors rejected", variant({ colors: Array(13).fill("#112233") }), "colors");
rejects("verified_at without verified_by rejected", variant({ verified_at: "2026-12-24" }), "verified_by");
rejects("impossible date rejected", variant({ verified_by: "方思惟", verified_at: "2026-02-30" }), "verified_at");
rejects("non-leap Feb 29 rejected", variant({ verified_by: "方思惟", verified_at: "2026-02-29" }), "verified_at");

// ── fully-populated valid record passes ──
const rich = variant({
  finishes: ["木地板", "塗料牆面"],
  colors: ["#112233", "#AABBCC"],
  verified_by: "方思惟",
  verified_at: "2024-02-29"
});
check("rich record validates", validateCase(rich) === null, String(validateCase(rich)));

console.log(failed ? `\n${failed} check(s) FAILED` : "\nall checks passed");
process.exitCode = failed ? 1 : 0;
