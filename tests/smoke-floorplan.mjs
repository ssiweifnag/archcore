// Floor-plan engine smoke test (pure functions, no server needed).
// Usage: node tests/smoke-floorplan.mjs

import {
  estimateGfa,
  packFloor,
  buildSpatialProgramme,
  renderPlan3dSvg,
  PLAN3D_MODES
} from "../lib/floorplan.mjs";

let failed = 0;
const check = (label, cond, extra = "") => {
  if (cond) console.log("  ok  ", label);
  else { failed += 1; console.log("  FAIL", label, extra); }
};

// ── area maths ────────────────────────────────────────────────────
check("estimateGfa(24) = 3500", estimateGfa(24) === 3500, String(estimateGfa(24)));
check("estimateGfa(0) = 0", estimateGfa(0) === 0, String(estimateGfa(0)));
check("PLAN3D_MODES", PLAN3D_MODES.join(",") === "cutaway,exploded");

// ── programme ─────────────────────────────────────────────────────
const p = buildSpatialProgramme({ programKey: "school", siteKey: "urban", classes: 24, seed: 7, lang: "zh" });
check("gfa follows class count", p.gfa === 3500, String(p.gfa));
check("floors within 2..6", p.floors >= 2 && p.floors <= 6, String(p.floors));
check("levels match floors", p.levels.length === p.floors, String(p.levels.length));
check("footprint on 3 m grid", p.footprint.w % 3 === 0 && p.footprint.d % 3 === 0, `${p.footprint.w}x${p.footprint.d}`);
check("L1 has lobby", p.levels[0].placed.some((r) => r.id === "r-lobby"));
const rooms = p.levels.flatMap((l) => l.placed);
check("rooms inside footprint", rooms.every((r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= p.footprint.w && r.y + r.d <= p.footprint.d));
check("rooms clear of the core", rooms.every((r) => !(r.x + r.w > p.footprint.w - 9 && r.y < 9 && r.y + r.d > 3)), "core overlap");
check("every floor carries rooms", p.levels.every((l) => l.placed.length > 0));

// area input overrides the class estimate
const byArea = buildSpatialProgramme({ programKey: "library", area: 6800, seed: 2 });
check("area input respected", byArea.gfa === 6800, String(byArea.gfa));

// direct packer contract
const packed = packFloor({ w: 54, d: 24 }, [{ id: "a", name: "A", area: 90, cat: "primary" }], () => 0.5);
check("packFloor places a fitting room", packed.placed.length === 1 && packed.overflow.length === 0);
check("packFloor exposes core/corridor", packed.core.w === 9 && packed.corridor.d === 3);

// ── SVG determinism and variety ──────────────────────────────────
const svg = renderPlan3dSvg({ prog: "school", site: "urban", classes: 24, seed: 7, lang: "zh" });
const svg2 = renderPlan3dSvg({ prog: "school", site: "urban", classes: 24, seed: 7, lang: "zh" });
check("svg deterministic", svg === svg2, String(svg.length));
check("svg well-formed and clean", svg.startsWith("<svg") && svg.endsWith("</svg>") && !/NaN|undefined/.test(svg), String(svg.length));
check("A-06 frame present", svg.includes("A-06"));
const ex = renderPlan3dSvg({ prog: "school", site: "urban", classes: 24, seed: 7, lang: "en", mode: "exploded" });
check("exploded mode differs + English title", ex !== svg && ex.includes("3D floor plan"), String(ex.length));
const seeded = renderPlan3dSvg({ prog: "school", site: "urban", classes: 24, seed: 8, lang: "zh" });
check("seed changes the drawing", seeded !== svg);

// ── JSON safety ──────────────────────────────────────────────────
const programmeJson = buildSpatialProgramme({ programKey: "housing", siteKey: "slope", seed: 3 });
const json = JSON.stringify(programmeJson);
check("programme is JSON-safe", !/NaN|undefined/.test(json) && JSON.parse(json).floors >= 2, String(json.length));

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll floor-plan checks passed");
process.exit(failed ? 1 : 0);
