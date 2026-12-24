// INT-04 color board smoke test (pure functions, no server needed).
// Usage: node tests/smoke-color-palette.mjs
// Why: every served case shows a palette; curated interior cases (A101–A121)
// carry editorial colors derived from their own material/feature descriptions,
// all others fall back to the deterministic procedural palette behind their
// SVG illustration. The board must never overwrite declared colors and the
// procedural source must be honestly labelled.

import { paletteColors, renderCaseSvg } from "../lib/imaging.mjs";
import { resolveColors, toResult, LIBRARY, LIBRARY_BY_ID } from "../lib/library.mjs";
import { CASE_POOL } from "../data/case-pool.mjs";
import { BUILDINGS } from "../data/buildings.mjs";

let failed = 0;
const check = (label, cond, extra = "") => {
  if (cond) console.log("  ok  ", label);
  else { failed += 1; console.log("  FAIL", label, extra); }
};
const HEX_RE = /^#[0-9A-F]{6}$/;

// ── procedural palette: deterministic, matches the SVG illustration ──
const sample = { id: "T001", name: "示範", en: "Sample", type: "宗教建築", feat: [] };
const p1 = paletteColors(sample);
const p2 = paletteColors(sample);
check("paletteColors returns 5 colors", p1.length === 5, JSON.stringify(p1));
check("paletteColors deterministic", JSON.stringify(p1) === JSON.stringify(p2));
check("paletteColors are uppercase hex", p1.every((c) => HEX_RE.test(c)), JSON.stringify(p1));
check("paletteColors distinct", new Set(p1).size === p1.length, JSON.stringify(p1));
const svg = renderCaseSvg(sample, 0);
const hexToRgbStr = (hex) => { const n = parseInt(hex.slice(1), 16); return `rgb(${n >> 16},${(n >> 8) & 255},${n & 255})`; };
check("palette body/roof/sky/ground paint SVG 0", p1.slice(0, 4).every((c) => svg.includes(hexToRgbStr(c))), p1.join(" "));

// ── resolveColors: editorial wins, procedural fallback ──
const withColors = resolveColors({ ...sample, colors: ["#112233"] });
check("editorial colors take precedence", withColors.source === "editorial" && JSON.stringify(withColors.colors) === JSON.stringify(["#112233"]));
const noColors = resolveColors(sample);
check("missing colors fall back to procedural", noColors.source === "procedural" && noColors.colors.length === 5);
const emptyColors = resolveColors({ ...sample, colors: [] });
check("empty colors still procedural", emptyColors.source === "procedural" && emptyColors.colors.length === 5);

// ── curated interior pool A101–A121 is fully editorialised ──
const interiorPool = CASE_POOL.filter((r) => r.chapter === "室內設計");
check(`interior pool has 21 records (got ${interiorPool.length})`, interiorPool.length === 21);
check("every interior record declares editorial colors", interiorPool.every((r) => Array.isArray(r.colors) && r.colors.length >= 4 && r.colors.length <= 8),
  interiorPool.filter((r) => !(Array.isArray(r.colors) && r.colors.length >= 4)).map((r) => r.id).join(","));
check("interior colors are uppercase hex", interiorPool.every((r) => (r.colors || []).every((c) => HEX_RE.test(c))),
  interiorPool.flatMap((r) => (r.colors || []).filter((c) => !HEX_RE.test(c))).slice(0, 3).join(" "));

// ── served library: board never empty, guaranteed by the fallback ──
check("every served case has palette colors", LIBRARY.every((it) => it.colors.length >= 1 && it.colors.every((c) => HEX_RE.test(c))));
check("every served case labels colorsSource", LIBRARY.every((it) => it.colorsSource === "editorial" || it.colorsSource === "procedural"));
const proceduralCount = LIBRARY.filter((it) => it.colorsSource === "procedural").length;
console.log(`  info  procedural fallback on ${proceduralCount}/${LIBRARY.length} served cases`);
check("toResult exposes snake_case board", (() => {
  const r = toResult(LIBRARY[0]);
  return Array.isArray(r.colors) && r.colors_source === LIBRARY[0].colorsSource;
})());
check("library item lookup works for board source", LIBRARY_BY_ID.has(BUILDINGS[0].id));

// ── raw built-ins without declared colors resolve procedurally (atlas path) ──
const rawNoColors = BUILDINGS.find((b) => !b.colors);
check("a raw built-in without colors exists for fallback check", !!rawNoColors);
if (rawNoColors) {
  const resolved = resolveColors(rawNoColors);
  check("raw built-in resolves procedural", resolved.source === "procedural" && resolved.colors.length === 5);
}

console.log(failed ? `\n${failed} check(s) FAILED` : "\nall checks passed");
process.exitCode = failed ? 1 : 0;
