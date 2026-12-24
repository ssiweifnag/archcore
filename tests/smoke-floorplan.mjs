// Floor-plan engine smoke test (pure functions, no server needed).
// Usage: node tests/smoke-floorplan.mjs

import {
  estimateGfa,
  packFloor,
  buildSpatialProgramme,
  buildInteriorProgramme,
  isInteriorProgram,
  INTERIOR_TYPES,
  INTERIOR_PROGRAM_KEYS,
  renderPlan3dSvg,
  PLAN3D_MODES,
  exportGltf,
  roomSchedule,
  roomArea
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

// ── interior fit-out types ──────────────────────────────────────────
check("interior keys recognised", isInteriorProgram("storefront") && isInteriorProgram("residential-unit") && !isInteriorProgram("school") && !isInteriorProgram("nope"));
check("three interior types", INTERIOR_PROGRAM_KEYS.length === 3, INTERIOR_PROGRAM_KEYS.join(","));
for (const [typeKey, type] of Object.entries(INTERIOR_TYPES)) {
  const condKeys = Object.keys(type.conditions);
  check(`${typeKey} has ≥2 conditions`, condKeys.length >= 2, condKeys.join(","));
  for (const condKey of condKeys) {
    const ip = buildInteriorProgramme({ typeKey, conditionKey: condKey, seed: 5, lang: "zh" });
    const placed = ip.levels[0].placed;
    check(`${typeKey}/${condKey}: single level`, ip.floors === 1 && ip.levels.length === 1);
    check(`${typeKey}/${condKey}: every room placed`, placed.length === type.rooms.length && ip.unplaced === 0, `${placed.length}/${type.rooms.length}`);
    check(`${typeKey}/${condKey}: rooms inside footprint`, placed.every((r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= ip.footprint.w + 1e-9 && r.y + r.d <= ip.footprint.d + 1e-9));
    const core = ip.levels[0].core;
    if (core.w > 0) {
      check(`${typeKey}/${condKey}: rooms clear of core`, placed.every((r) => !(r.x + r.w > core.x && r.y < core.y + core.d && r.y + r.d > core.y)));
    }
    const placedSum = placed.reduce((s, r) => s + r.area, 0);
    check(`${typeKey}/${condKey}: placed areas plausible`, placedSum >= ip.gfa * 0.55 && placedSum <= ip.footprint.w * ip.footprint.d, `${placedSum} vs gfa ${ip.gfa}`);
    const again = buildInteriorProgramme({ typeKey, conditionKey: condKey, seed: 5, lang: "zh" });
    check(`${typeKey}/${condKey}: deterministic`, JSON.stringify(again.levels[0].placed) === JSON.stringify(placed));
    const isvg = renderPlan3dSvg({ prog: typeKey, site: condKey, seed: 5, lang: "zh" });
    check(`${typeKey}/${condKey}: svg clean + named`, isvg.startsWith("<svg") && !/NaN|undefined/.test(isvg) && isvg.includes(type.zh), String(isvg.length));
  }
}
const fb = buildInteriorProgramme({ typeKey: "nope", conditionKey: "nope", seed: 1 });
check("unknown interior keys fall back", fb.programKey === "residential-unit" && fb.levels[0].placed.length > 0);
check("interior area clamped to type range", buildInteriorProgramme({ typeKey: "residential-unit", area: 99999 }).gfa === 400);

// ── GLTF export carries real geometry ───────────────────────────────
function checkGltf(label, programme) {
  const gltf = JSON.parse(exportGltf(programme));
  const uri = gltf.buffers[0].uri || "";
  check(`${label}: buffer embedded as data URI`, uri.startsWith("data:application/octet-stream;base64,"), uri.slice(0, 48));
  const bytes = Buffer.from(uri.split(",")[1] || "", "base64").length;
  check(`${label}: byteLength matches payload`, bytes === gltf.buffers[0].byteLength, `${bytes} vs ${gltf.buffers[0].byteLength}`);
  check(`${label}: bufferViews within buffer`, gltf.bufferViews.every((v) => v.byteOffset + v.byteLength <= gltf.buffers[0].byteLength));
  check(`${label}: POSITION accessors carry min/max`, gltf.accessors.filter((a) => a.type === "VEC3").every((a) => Array.isArray(a.min) && Array.isArray(a.max)));
  check(`${label}: primitive accessor refs in range`, gltf.meshes.every((m) => m.primitives.every((pr) => pr.attributes.POSITION < gltf.accessors.length && pr.indices < gltf.accessors.length)));
  // Every index value must address a vertex in its own POSITION accessor —
  // strict loaders (Blender) reject out-of-range indices.
  const buf = Buffer.from(uri.split(",")[1], "base64");
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const indicesInRange = gltf.meshes.every((m) =>
    m.primitives.every((pr) => {
      const posAcc = gltf.accessors[pr.attributes.POSITION];
      const idxAcc = gltf.accessors[pr.indices];
      const idxView = gltf.bufferViews[idxAcc.bufferView];
      const base = (idxView.byteOffset || 0) + (idxAcc.byteOffset || 0);
      let max = -1;
      for (let i = 0; i < idxAcc.count; i++) max = Math.max(max, view.getUint32(base + i * 4, true));
      return max < posAcc.count;
    })
  );
  check(`${label}: index values within POSITION count`, indicesInRange);
  return gltf;
}
const interiorGltf = checkGltf("interior gltf", buildInteriorProgramme({ typeKey: "storefront", conditionKey: "arcade", seed: 9 }));
check("interior gltf names the sales-floor mesh", interiorGltf.meshes.some((m) => m.name.includes("in-0")));
checkGltf("building gltf", buildSpatialProgramme({ programKey: "school", siteKey: "urban", classes: 12, seed: 3 }));

// ── INT-06 room schedule (names + areas) ─────────────────────────────
const sch = roomSchedule(p);
check("schedule: unit is m²", sch.unit === "m²");
check("schedule: one entry per floor", sch.floors.length === p.levels.length, `${sch.floors.length}/${p.levels.length}`);
check("schedule: every placed room listed with a name", sch.floors.every((f, i) => f.rooms.length === p.levels[i].placed.length && f.rooms.every((r) => typeof r.name === "string" && r.name.length > 0)));
check("schedule: room area = w × d rounded to 0.1", sch.floors.every((f, i) => f.rooms.every((r, j) => {
  const pr = p.levels[i].placed[j];
  return r.area === roomArea(pr) && r.area === Math.round(pr.w * pr.d * 10) / 10 && r.area > 0;
})));
check("schedule: floor net area = sum of its rooms", sch.floors.every((f) => Math.abs(f.netArea - f.rooms.reduce((s, r) => s + r.area, 0)) < 0.11));
check("schedule: total net area = sum of floors", Math.abs(sch.totals.netArea - sch.floors.reduce((s, f) => s + f.netArea, 0)) < 0.11);
check("schedule: room count matches", sch.totals.rooms === sch.floors.reduce((s, f) => s + f.roomCount, 0) && sch.totals.rooms === rooms.length, `${sch.totals.rooms}/${rooms.length}`);
check("schedule: floor area = footprint × floors", sch.totals.floorArea === Math.round(p.footprint.w * p.footprint.d * p.levels.length * 10) / 10, String(sch.totals.floorArea));
check("schedule: corridor + core areas reported", sch.totals.corridorArea > 0 && sch.totals.coreArea > 0, `${sch.totals.corridorArea}/${sch.totals.coreArea}`);
check("schedule: efficiency within (0, 1]", sch.totals.efficiency > 0 && sch.totals.efficiency <= 1, String(sch.totals.efficiency));
check("schedule: JSON-safe", !/NaN|undefined/.test(JSON.stringify(sch)));
const isch = roomSchedule(buildInteriorProgramme({ typeKey: "residential-unit", conditionKey: "corner", seed: 5, lang: "zh" }));
check("interior schedule: single floor with named rooms", isch.floors.length === 1 && isch.floors[0].floor === 1 && isch.floors[0].rooms.length === 7 && isch.floors[0].rooms.some((r) => r.name === "客廳") && isch.floors[0].rooms.every((r) => r.area > 0), JSON.stringify(isch.floors[0].rooms.map((r) => r.name)));
const ischEn = roomSchedule(buildInteriorProgramme({ typeKey: "residential-unit", conditionKey: "corner", seed: 5, lang: "en" }));
check("interior schedule follows programme language", ischEn.floors[0].rooms.some((r) => r.name === "Living room"));
const areaSvg = renderPlan3dSvg({ prog: "residential-unit", site: "corner", seed: 5, lang: "zh" });
check("svg labels carry room names and m² areas", areaSvg.includes("客廳") && areaSvg.includes(" m²") && !/NaN|undefined/.test(areaSvg));
check("svg area label matches schedule value", isch.floors[0].rooms.some((r) => areaSvg.includes(`${Number.isInteger(r.area) ? r.area : r.area.toFixed(1)} m²`)), isch.floors[0].rooms.map((r) => r.area).join(","));

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll floor-plan checks passed");
process.exit(failed ? 1 : 0);
