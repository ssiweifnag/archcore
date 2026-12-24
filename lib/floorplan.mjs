// ArchCore — Phase A 3D floor-plan engine.
//
// Deterministic axonometric massing + per-floor room packing for the
// planning figures ("plan3d"). Pure functions only: same inputs must yield
// byte-identical SVG, because figures are served with a 1-day cache and the
// smoke tests assert determinism.
//
// Layout model (per floor):
//   - footprint w × d metres, grid 3 m;
//   - a 3 m corridor band along y = [0, 3);
//   - room shelves above it, depths from ROW_PATTERNS (sum = d − 3);
//   - a 9 × 6 m core (stairs/lifts) in the far corner of the first shelf.

import { PROGRAMS, SITES } from "./planning-content.mjs";
import { C, W, H, esc, rngFrom, hash32, frame, north, gridDefs, text, line } from "./drawings.mjs";
import { exportGltf } from "./floorplan-gltf.mjs";

const FLOOR_HEIGHT = 4.2;
const CORRIDOR_W = 3;
const CORE_W = 9;
const CORE_D = 6;
const WALL_CUT = 1.2;
const GRID = 3;
const MIN_FLOORS = 2;
const MAX_FLOORS = 6;
const SLAB_T = 0.3;
const EXPLODE_GAP = 12;
const FLOOR_TARGET = 2600;

const DEFAULT_GFA = Object.freeze({
  school: 4800,
  library: 3600,
  culture: 5200,
  housing: 12000,
  renewal: 6000,
  exhibition: 4200,
  generic: 4500,
});

const SITE_GEOMETRY = Object.freeze({
  slope: { aspect: 2.0, maxDepth: 30 },
  water: { aspect: 2.4, maxDepth: 27 },
  urban: { aspect: 1.5, maxDepth: 33 },
  oldtown: { aspect: 1.3, maxDepth: 30 },
  nature: { aspect: 2.2, maxDepth: 21 },
  default: { aspect: 1.8, maxDepth: 30 },
});

const ALLOWED_DEPTHS = Object.freeze([21, 27, 30, 33, 36]);

// Key: zone depth in grid units ((depth − corridor) / 3).
// Value: shelf depths in metres; the sum must equal the zone depth.
const ROW_PATTERNS = Object.freeze({
  4: [12],
  6: [9, 9],
  7: [12, 9],
  8: [12, 12],
  9: [9, 9, 9],
  10: [12, 9, 9],
  11: [12, 12, 9],
});

const GENERIC_FUNCS = Object.freeze([
  { zh: "主要機能空間", en: "Primary programme", ratio: "60%" },
  { zh: "公共與共享空間", en: "Public & shared space", ratio: "25%" },
  { zh: "支援與服務空間", en: "Support & services", ratio: "15%" },
]);

const CATEGORY_FILL = Object.freeze({
  primary: "rgba(121,211,189,0.12)",
  public: "rgba(234,195,126,0.12)",
  support: "rgba(137,174,196,0.10)",
  service: "rgba(233,138,108,0.10)",
});

const CATEGORY_LABELS = Object.freeze({
  primary: { zh: "主要機能", en: "Primary" },
  public: { zh: "公共空間", en: "Public" },
  support: { zh: "支援機能", en: "Support" },
  service: { zh: "服務機能", en: "Service" },
});

const CATEGORY_ORDER = Object.freeze(["primary", "public", "support", "service"]);

export const PLAN3D_MODES = Object.freeze(["cutaway", "exploded"]);

function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

function parseRatio(value) {
  const n = Number.parseFloat(String(value || "").replace("%", ""));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n > 1 ? n / 100 : n;
}

function categoryFor(index, total) {
  if (index === 0) return "primary";
  if (index === 1) return "public";
  if (index >= total - 1) return "support";
  return "public";
}

/**
 * Rough gross floor area for a class count (65 m² per class, 45 % net/gross).
 * Mirrors the legacy formula in lib/planning.mjs; kept as the single source
 * of truth so both modules stay in sync.
 */
export function estimateGfa(classes) {
  const n = clamp(Math.round(Number(classes) || 0), 0, 200);
  if (n <= 0) return 0;
  return Math.round((n * 65) / 0.45 / 100) * 100;
}

function resolveGfa({ programKey, area, classes }) {
  const ar = Number(area) || 0;
  if (ar >= 1200 && ar <= 90000) return Math.round(ar / 100) * 100;
  const cls = clamp(Math.round(Number(classes) || 0), 0, 200);
  if (cls > 0) return estimateGfa(cls);
  return DEFAULT_GFA[programKey] || DEFAULT_GFA.generic;
}

/**
 * Pick footprint width/depth for a target per-floor area and site character.
 * Deterministic scoring: site aspect + depth preference + capacity deficit.
 */
function chooseFootprint(perFloorArea, siteKey) {
  const geo = SITE_GEOMETRY[siteKey] || SITE_GEOMETRY.default;
  let best = null;
  for (const depth of ALLOWED_DEPTHS) {
    const zone = depth - CORRIDOR_W;
    const pattern = ROW_PATTERNS[zone / GRID];
    if (!pattern) continue;
    const rawW = Math.ceil(perFloorArea / zone / GRID) * GRID;
    const w = clamp(rawW, 24, 240);
    const deficit = perFloorArea - w * zone;
    const score =
      Math.abs(w / depth - geo.aspect) * 12 +
      Math.abs(depth - geo.maxDepth) * 0.8 +
      (deficit > 0 ? 1e6 + deficit : 0);
    if (!best || score < best.score) {
      best = { w, d: depth, score, side: w >= depth ? 0 : 1 };
    }
  }
  return best;
}

/**
 * Pack a list of rooms onto one floor plate. Consumes rooms from the front of
 * `rooms` (caller passes them sorted by area, descending); returns the rooms
 * that did not fit so the next floor can take them.
 */
export function packFloor(footprint, rooms, rng, side = 0) {
  const { w, d } = footprint;
  const zone = d - CORRIDOR_W;
  const pattern = ROW_PATTERNS[zone / GRID] || [Math.max(GRID, zone)];
  const rows = [];
  let cursor = CORRIDOR_W;
  for (let si = 0; si < pattern.length; si += 1) {
    const sd = pattern[si];
    if (si === 0 && sd > CORE_D) {
      rows.push({ y: cursor, depth: CORE_D, width: w - CORE_W });
      rows.push({ y: cursor + CORE_D, depth: sd - CORE_D, width: w });
    } else if (si === 0) {
      rows.push({ y: cursor, depth: sd, width: w - CORE_W });
    } else {
      rows.push({ y: cursor, depth: sd, width: w });
    }
    cursor += sd;
  }
  const queue = rooms.slice();
  const placed = [];
  for (const row of rows) {
    let x = 0;
    while (queue.length) {
      const room = queue[0];
      const avail = row.width - x;
      if (avail < GRID) break;
      const maxW = Math.floor(avail / GRID) * GRID;
      let width = Math.round(room.area / row.depth / GRID) * GRID;
      width = clamp(width, GRID, maxW);
      if (width < GRID) break;
      if (width * row.depth < room.area * 0.6 && maxW < room.area / row.depth) break;
      const door = rng() * Math.max(1, width - 1);
      placed.push({ ...room, x, y: row.y, w: width, d: row.depth, door });
      x += width;
      queue.shift();
    }
  }
  return {
    placed,
    overflow: queue,
    core: { x: w - CORE_W, y: CORRIDOR_W, w: CORE_W, d: CORE_D },
    corridor: { x: 0, y: 0, w, d: CORRIDOR_W },
    shelves: pattern,
    side,
  };
}

function buildRooms({ programKey, classes, gfa, lang }) {
  const prog = PROGRAMS[programKey];
  const funcs = (prog && prog.funcs) || GENERIC_FUNCS;
  const rooms = [];
  funcs.forEach((fn, fi) => {
    const share = parseRatio(fn.ratio);
    const budget = gfa * share;
    let count = clamp(Math.ceil(budget / 320), 1, 6);
    if (fi === 0 && programKey === "school" && classes > 0) {
      count = clamp(Math.round(classes), 1, 24);
    }
    const area = Math.max(60, Math.round(budget / count / 10) * 10);
    const cat = categoryFor(fi, funcs.length);
    const base = lang === "en" ? fn.en : fn.zh;
    for (let k = 0; k < count; k += 1) {
      rooms.push({
        id: `r-${fi}-${k}`,
        name: count > 1 ? `${base} ${k + 1}` : base,
        area,
        cat,
      });
    }
  });
  const lobbyArea = Math.max(60, Math.round((gfa * 0.04) / 10) * 10);
  rooms.push({
    id: "r-lobby",
    name: lang === "en" ? "Entrance hall" : "入口大廳",
    area: lobbyArea,
    cat: "service",
  });
  return rooms;
}

// ── Interior fit-out types (single level) ─────────────────────────────
// Interior programmes reuse the building programme shape (footprint +
// levels + placed rooms) so the axonometric renderer, the JSON endpoint
// and the GLTF exporter work unchanged. Differences: exactly one level,
// real room names with target areas, and no circulation core except where
// the condition implies one (full-floor office). `corridorDepth` is the
// front strip (arcade / mall concourse / office corridor); 0 = none.
const INTERIOR_GRID = 0.5;

export const INTERIOR_TYPES = Object.freeze({
  "residential-unit": {
    zh: "住宅單元",
    en: "Residential unit",
    floorHeight: 3.1,
    defaultArea: 90,
    minArea: 30,
    maxArea: 400,
    conditions: {
      corner: { zh: "邊間（雙面採光）", en: "Corner unit (dual aspect)", depth: 12, corridorDepth: 0, core: null },
      mid: { zh: "中間戶（單面採光）", en: "Mid unit (single aspect)", depth: 9, corridorDepth: 0, core: null },
    },
    rooms: [
      { zh: "客廳", en: "Living room", ratio: "27%", cat: "primary" },
      { zh: "主臥室", en: "Primary bedroom", ratio: "21%", cat: "primary" },
      { zh: "餐廚", en: "Dining & kitchen", ratio: "15%", cat: "public" },
      { zh: "次臥室", en: "Second bedroom", ratio: "14%", cat: "primary" },
      { zh: "衛浴", en: "Bathroom", ratio: "9%", cat: "support" },
      { zh: "玄關", en: "Entry", ratio: "7%", cat: "service" },
      { zh: "陽台", en: "Balcony", ratio: "7%", cat: "public" },
    ],
  },
  "office-partition": {
    zh: "辦公隔間",
    en: "Office partition",
    floorHeight: 3.6,
    defaultArea: 750,
    minArea: 120,
    maxArea: 3000,
    conditions: {
      "full-floor": { zh: "整層辦公", en: "Full floor", depth: 21, corridorDepth: 3, core: { w: 9, d: 6 } },
      partial: { zh: "局部隔間", en: "Partial floor", depth: 12, corridorDepth: 3, core: null },
    },
    rooms: [
      { zh: "開放工作區", en: "Open-plan work area", ratio: "42%", cat: "primary" },
      { zh: "檔案室與機房", en: "Storage & server", ratio: "13%", cat: "support" },
      { zh: "會議室", en: "Meeting room", ratio: "13%", cat: "public" },
      { zh: "主管室", en: "Executive office", ratio: "10%", cat: "primary" },
      { zh: "接待區", en: "Reception", ratio: "9%", cat: "public" },
      { zh: "茶水間", en: "Pantry", ratio: "7%", cat: "support" },
      { zh: "洽談室", en: "Focus room", ratio: "6%", cat: "public" },
    ],
  },
  storefront: {
    zh: "店面",
    en: "Storefront",
    floorHeight: 3.9,
    defaultArea: 130,
    minArea: 30,
    maxArea: 1500,
    conditions: {
      arcade: { zh: "騎樓店面", en: "Arcade storefront", depth: 12, corridorDepth: 3, core: null },
      mall: { zh: "百貨樓層店鋪", en: "Mall inline shop", depth: 9, corridorDepth: 3, core: null },
    },
    rooms: [
      { zh: "展示區", en: "Sales floor", ratio: "52%", cat: "primary" },
      { zh: "後場倉儲", en: "Stockroom", ratio: "20%", cat: "support" },
      { zh: "收銀區", en: "Checkout", ratio: "10%", cat: "public" },
      { zh: "員工休息室", en: "Staff room", ratio: "10%", cat: "support" },
      { zh: "顧客衛浴", en: "Customer WC", ratio: "8%", cat: "service" },
    ],
  },
});

export const INTERIOR_PROGRAM_KEYS = Object.freeze(Object.keys(INTERIOR_TYPES));

export function isInteriorProgram(key) {
  return Object.prototype.hasOwnProperty.call(INTERIOR_TYPES, key || "");
}

function roundTo(value, step) {
  return Math.round(value / step) * step;
}

/**
 * Shelf-pack interior rooms into the zone behind the front strip. Rooms
 * arrive with target areas; placed rooms carry their actual area (w × d)
 * so room-level output (names + m²) stays honest. `blocked` is an optional
 * core rect occupying the far corner of the first rows.
 */
function packInteriorRooms({ w, y0, zoneDepth, blocked }, rooms, rng) {
  const sorted = rooms.slice().sort((a, b) => b.area - a.area || a.id.localeCompare(b.id));
  // Balance rooms into rows by area (longest-processing-time first) so row
  // depths (area share of the plate width) stay even; the last row absorbs
  // leftover height. Widths are then fitted to the plate exactly, shrinking
  // the widest rooms first — every room is placed by construction.
  const rowCount = clamp(Math.round(zoneDepth / 4.5), 1, sorted.length);
  const rows = Array.from({ length: rowCount }, () => ({ rooms: [], area: 0 }));
  for (const room of sorted) {
    const lightest = rows.reduce((m, r, i) => (r.area < rows[m].area ? i : m), 0);
    rows[lightest].rooms.push(room);
    rows[lightest].area += room.area;
  }
  const placed = [];
  let y = y0;
  rows.forEach((row, ri) => {
    if (!row.rooms.length) return;
    const isLast = ri === rows.length - 1;
    const rowDepth = isLast ? y0 + zoneDepth - y : Math.max(1.5, row.area / w);
    const overlapsBlocked = blocked && y < blocked.y + blocked.d && y + rowDepth > blocked.y;
    const widthLimit = overlapsBlocked ? blocked.x : w;
    const widths = row.rooms.map((r) => Math.max(1.5, roundTo(r.area / rowDepth, INTERIOR_GRID)));
    let total = widths.reduce((sum, x) => sum + x, 0);
    while (total > widthLimit + 1e-9) {
      let mi = 0;
      widths.forEach((x, i) => {
        if (x > widths[mi]) mi = i;
      });
      if (widths[mi] <= 1.5) break;
      widths[mi] -= INTERIOR_GRID;
      total -= INTERIOR_GRID;
    }
    widths[widths.length - 1] = Math.max(1.5, widths[widths.length - 1] + (widthLimit - total));
    let x = 0;
    row.rooms.forEach((room, i) => {
      const width = widths[i];
      const door = rng() * Math.max(0.5, width - 1);
      placed.push({ ...room, x, y, w: width, d: rowDepth, door, area: Math.round(width * rowDepth * 10) / 10 });
      x += width;
    });
    y += rowDepth;
  });
  return placed;
}

/**
 * Build a single-level interior fit-out programme. Unknown type/condition
 * keys fall back to the residential unit / its first condition so stale
 * links never 500.
 */
export function buildInteriorProgramme({ typeKey = "residential-unit", conditionKey, area = 0, seed = 1, lang = "zh" } = {}) {
  const type = INTERIOR_TYPES[typeKey] || INTERIOR_TYPES["residential-unit"];
  const resolvedTypeKey = INTERIOR_TYPES[typeKey] ? typeKey : "residential-unit";
  const conditionKeys = Object.keys(type.conditions);
  const resolvedConditionKey = type.conditions[conditionKey] ? conditionKey : conditionKeys[0];
  const condition = type.conditions[resolvedConditionKey];
  const gfa = clamp(Math.round(Number(area) || 0) || type.defaultArea, type.minArea, type.maxArea);
  const depth = condition.depth;
  const corridorD = condition.corridorDepth;
  const zoneDepth = depth - corridorD;
  // Rooms sum to ~gfa; size the plate for gfa plus 12% packing slack and
  // the core footprint (when the condition has one) so the packer always fits.
  const coreArea = condition.core ? condition.core.w * condition.core.d : 0;
  const width = Math.max(6, Math.ceil(((gfa * 1.12 + coreArea) / zoneDepth) / INTERIOR_GRID) * INTERIOR_GRID);
  const rng = rngFrom(hash32(`interior|${resolvedTypeKey}|${resolvedConditionKey}|${seed}`));
  const rooms = type.rooms.map((r, i) => ({
    id: `in-${i}`,
    name: lang === "en" ? r.en : r.zh,
    area: Math.max(3, Math.round(gfa * parseRatio(r.ratio))),
    cat: r.cat,
  }));
  const core = condition.core
    ? { x: width - condition.core.w, y: corridorD, w: condition.core.w, d: condition.core.d }
    : { x: 0, y: 0, w: 0, d: 0 };
  const placed = packInteriorRooms(
    { w: width, y0: corridorD, zoneDepth, blocked: condition.core ? core : null },
    rooms,
    rng
  );
  return {
    kind: "interior",
    programKey: resolvedTypeKey,
    siteKey: resolvedConditionKey,
    lang,
    seed,
    progZh: type.zh,
    progEn: type.en,
    siteZh: condition.zh,
    siteEn: condition.en,
    gfa,
    floors: 1,
    floorHeight: type.floorHeight,
    footprint: { w: width, d: depth },
    side: 0,
    levels: [
      {
        index: 1,
        placed,
        core,
        corridor: { x: 0, y: 0, w: width, d: corridorD },
        shelves: [],
      },
    ],
    unplaced: Math.max(0, rooms.length - placed.length),
    disclaimer: null,
  };
}

/**
 * Build the full spatial programme: GFA → floors → footprint → per-floor
 * room packing. This object is also what /api/legacy/planning/floorplan.json
 * returns, so every value must be JSON-safe (plain numbers/strings/arrays).
 */
export function buildSpatialProgramme({
  programKey = "generic",
  siteKey = "default",
  area = 0,
  classes = 0,
  seed = 1,
  lang = "zh",
} = {}) {
  const prog = PROGRAMS[programKey] || null;
  const site = SITES[siteKey] || SITES.default || { zh: "一般基地", en: "Generic site" };
  const gfa = resolveGfa({ programKey, area, classes });
  let floors = clamp(Math.ceil(gfa / FLOOR_TARGET), MIN_FLOORS, MAX_FLOORS);
  let footprint = chooseFootprint(gfa / floors, siteKey);
  for (let guard = 0; guard < MAX_FLOORS && floors < MAX_FLOORS; guard += 1) {
    if (footprint.w * footprint.d * floors >= gfa * 0.9) break;
    floors += 1;
    footprint = chooseFootprint(gfa / floors, siteKey);
  }
  const sorted = buildRooms({ programKey, classes, gfa, lang }).sort(
    (a, b) => b.area - a.area || a.id.localeCompare(b.id)
  );
  // The entrance hall belongs on the ground floor: pull it out of the area
  // sort so it is the first room packed on L1.
  const lobby = sorted.find((r) => r.id === "r-lobby") || null;
  let pool = sorted.filter((r) => r !== lobby);
  const levels = [];
  for (let f = 1; f <= floors; f += 1) {
    const rng = rngFrom(hash32(`${programKey}|${siteKey}|${seed}|${f}`));
    const queue = f === 1 && lobby ? [lobby, ...pool] : pool;
    const packed = packFloor(footprint, queue, rng, footprint.side);
    levels.push({
      index: f,
      placed: packed.placed,
      core: packed.core,
      corridor: packed.corridor,
      shelves: packed.shelves,
    });
    pool = packed.overflow;
  }
  return {
    programKey,
    siteKey,
    lang,
    seed,
    progZh: prog ? prog.zh : "綜合建築",
    progEn: prog ? prog.en : "Generic building",
    siteZh: site.zh,
    siteEn: site.en,
    gfa,
    floors,
    floorHeight: FLOOR_HEIGHT,
    footprint: { w: footprint.w, d: footprint.d },
    side: footprint.side,
    levels,
    unplaced: pool.length,
    disclaimer: null,
  };
}

function estimateLabelWidth(label, size) {
  let units = 0;
  for (const ch of String(label)) {
    units += /[\u4e00-\u9fff]/.test(ch) ? 1 : 0.55;
  }
  return units * size;
}

// ── INT-06: room schedule (names + areas) ──────────────────────────
// The area of a placed room is its actual footprint on the plate (w × d),
// rounded to 0.1 m² — for interior rooms this equals the placed `area`, for
// building programmes it is the realised size rather than the target budget.
export function roomArea(room) {
  return Math.round(room.w * room.d * 10) / 10;
}

function formatArea(area) {
  return Number.isInteger(area) ? String(area) : area.toFixed(1);
}

/**
 * Machine-readable room schedule behind a programme: every placed room with
 * its name and actual area (m²), grouped per floor, plus floor-level totals
 * (net room area, corridor and core footprints, floor area and efficiency).
 * Pure and JSON-safe — served by floorplan.json and rendered by the demo UI.
 */
export function roomSchedule(programme) {
  const { w, d } = programme.footprint || { w: 0, d: 0 };
  const round1 = (v) => Math.round(v * 10) / 10;
  const floors = (programme.levels || []).map((level, i) => {
    const rooms = (level.placed || []).map((r) => ({
      id: r.id,
      name: r.name,
      cat: r.cat,
      area: roomArea(r)
    }));
    return {
      floor: level.index ?? i + 1,
      rooms,
      roomCount: rooms.length,
      netArea: round1(rooms.reduce((sum, r) => sum + r.area, 0)),
      corridorArea: round1((level.corridor && level.corridor.w * level.corridor.d) || 0),
      coreArea: round1((level.core && level.core.w * level.core.d) || 0)
    };
  });
  const netArea = round1(floors.reduce((sum, f) => sum + f.netArea, 0));
  const corridorArea = round1(floors.reduce((sum, f) => sum + f.corridorArea, 0));
  const coreArea = round1(floors.reduce((sum, f) => sum + f.coreArea, 0));
  const floorArea = round1(w * d * floors.length);
  return {
    unit: "m²",
    floors,
    totals: {
      rooms: floors.reduce((sum, f) => sum + f.roomCount, 0),
      netArea,
      corridorArea,
      coreArea,
      floorArea,
      efficiency: floorArea > 0 ? Math.round((netArea / floorArea) * 1000) / 1000 : 0,
      unplaced: programme.unplaced || 0
    }
  };
}

export function metricScaleBar(x, y, scale, lang) {
  const cos = Math.cos(Math.PI / 6);
  const pxPerM = cos * scale;
  const candidates = [5, 10, 20, 50, 100];
  const metres = candidates.find((m) => m * pxPerM >= 120) || 100;
  const len = metres * pxPerM;
  const seg = len / 4;
  const parts = [];
  for (let i = 0; i < 4; i += 1) {
    parts.push(
      `<rect x="${(x + i * seg).toFixed(1)}" y="${y}" width="${seg.toFixed(1)}" height="5" fill="${
        i % 2 === 0 ? C.ink : C.bg
      }" stroke="${C.dim}" stroke-width="0.4"/>`
    );
  }
  parts.push(text(x, y - 5, lang === "en" ? `${metres} m` : `${metres} 公尺`, { size: 8, fill: C.dim }));
  parts.push(text(x + len + 8, y + 4, lang === "en" ? "scale" : "比例尺", { size: 7.5, fill: C.dim }));
  return parts.join("");
}

export function legendFor(lang, y0) {
  const parts = [text(56, y0 - 5, lang === "en" ? "LEGEND" : "圖例", { size: 8, fill: C.dim, spacing: 2 })];
  CATEGORY_ORDER.forEach((cat, i) => {
    const y = y0 + i * 13;
    parts.push(
      `<rect x="56" y="${y}" width="10" height="8" fill="${CATEGORY_FILL[cat]}" stroke="${C.dim}" stroke-width="0.4"/>`
    );
    parts.push(text(72, y + 7, CATEGORY_LABELS[cat][lang === "en" ? "en" : "zh"], { size: 8.5, fill: C.dim }));
  });
  return parts.join("");
}

export function renderStackedFloors({ data, mode, lang }) {
  const { w, d } = data.footprint;
  const cos = Math.cos(Math.PI / 6);
  const sin = 0.5;
  const stride = mode === "exploded" ? EXPLODE_GAP : FLOOR_HEIGHT;
  const levelCount = data.levels.length || 1;
  const topMost = (levelCount - 1) * stride + FLOOR_HEIGHT + WALL_CUT;
  const minU = -d * cos;
  const maxU = w * cos;
  const minV = -topMost;
  const maxV = (w + d) * sin;
  const scale = Math.min(900 / Math.max(1, maxU - minU), 470 / Math.max(1, maxV - minV));
  const midU = (minU + maxU) / 2;
  const midV = (minV + maxV) / 2;
  const px = (x, y, z) => [
    600 + ((x - y) * cos - midU) * scale,
    380 + ((x + y) * sin - z - midV) * scale,
  ];
  const pt = (x, y, z) =>
    px(x, y, z)
      .map((n) => n.toFixed(1))
      .join(",");
  const poly = (pts, fill, stroke = "none", sw = 0) =>
    `<polygon points="${pts}" fill="${fill}"${
      stroke !== "none" ? ` stroke="${stroke}" stroke-width="${sw}"` : ""
    }/>`;
  const parts = [];
  parts.push(
    poly(`${pt(0, 0, -0.02)} ${pt(w, 0, -0.02)} ${pt(w, d, -0.02)} ${pt(0, d, -0.02)}`, "rgba(0,0,0,0.22)")
  );
  const labelPool = [];
  data.levels.forEach((level, li) => {
    const z0 = li * stride;
    // Slab: two visible side faces, then the top plate.
    parts.push(poly(`${pt(0, d, z0 - SLAB_T)} ${pt(w, d, z0 - SLAB_T)} ${pt(w, d, z0)} ${pt(0, d, z0)}`, "#123449"));
    parts.push(poly(`${pt(w, 0, z0 - SLAB_T)} ${pt(w, d, z0 - SLAB_T)} ${pt(w, d, z0)} ${pt(w, 0, z0)}`, "#1b4660"));
    parts.push(poly(`${pt(0, 0, z0)} ${pt(w, 0, z0)} ${pt(w, d, z0)} ${pt(0, d, z0)}`, "rgba(18,52,73,0.92)", "#5b8aa3", 0.6));
    // Corridor band (interior programmes without a front strip carry d=0).
    const c = level.corridor;
    if (c.w > 0 && c.d > 0) {
      parts.push(
        poly(
          `${pt(c.x, c.y, z0 + 0.02)} ${pt(c.x + c.w, c.y, z0 + 0.02)} ${pt(c.x + c.w, c.y + c.d, z0 + 0.02)} ${pt(c.x, c.y + c.d, z0 + 0.02)}`,
          "rgba(137,174,196,0.10)"
        )
      );
      const [cx, cy] = px(c.w / 2, c.d / 2, z0 + 0.02);
      parts.push(text(cx, cy + 3, lang === "en" ? "CORRIDOR" : "走廊", { size: 7, fill: C.dim, anchor: "middle" }));
    }
    // Core with stair hatching (absent in most interior programmes: w=0).
    const k = level.core;
    if (k.w > 0 && k.d > 0) {
      parts.push(
        poly(
          `${pt(k.x, k.y, z0 + 0.02)} ${pt(k.x + k.w, k.y, z0 + 0.02)} ${pt(k.x + k.w, k.y + k.d, z0 + 0.02)} ${pt(k.x, k.y + k.d, z0 + 0.02)}`,
          "rgba(234,195,126,0.16)",
          "#eac37e",
          0.8
        )
      );
      for (let s = 1; s <= 4; s += 1) {
        const sy = k.y + (k.d * s) / 5;
        const [ax, ay] = px(k.x + 1, sy, z0 + 0.03);
        const [bx, by] = px(k.x + k.w - 1, sy, z0 + 0.03);
        parts.push(line(ax, ay, bx, by, "#eac37e", 0.4));
      }
      const [kx, ky] = px(k.x + k.w / 2, k.y + k.d / 2, z0 + 0.03);
      parts.push(text(kx, ky + 3, lang === "en" ? "CORE" : "核心", { size: 7, fill: "#eac37e", anchor: "middle" }));
    }
    // Rooms + door ticks.
    for (const room of level.placed) {
      parts.push(
        poly(
          `${pt(room.x, room.y, z0 + 0.02)} ${pt(room.x + room.w, room.y, z0 + 0.02)} ${pt(room.x + room.w, room.y + room.d, z0 + 0.02)} ${pt(room.x, room.y + room.d, z0 + 0.02)}`,
          CATEGORY_FILL[room.cat] || CATEGORY_FILL.support,
          C.dim,
          0.5
        )
      );
      const dx = room.x + room.door;
      const [d1x, d1y] = px(dx, room.y, z0 + 0.03);
      const [d2x, d2y] = px(dx + 1, room.y, z0 + 0.03);
      parts.push(line(d1x, d1y, d2x, d2y, "#eac37e", 1.2));
      labelPool.push({ room, z: z0 });
    }
    // Back walls (far x and far y edges) and, on the top floor, the vermilion
    // outline that reads as the roof parapet.
    const wallTop = z0 + WALL_CUT;
    parts.push(poly(`${pt(0, 0, z0)} ${pt(w, 0, z0)} ${pt(w, 0, wallTop)} ${pt(0, 0, wallTop)}`, "#1b4660", "#5b8aa3", 0.5));
    parts.push(poly(`${pt(0, 0, z0)} ${pt(0, d, z0)} ${pt(0, d, wallTop)} ${pt(0, 0, wallTop)}`, "#123449", "#5b8aa3", 0.5));
    if (li === levelCount - 1) {
      const edges = [
        [0, 0, w, 0],
        [w, 0, w, d],
        [w, d, 0, d],
        [0, d, 0, 0],
      ];
      for (const [x1, y1, x2, y2] of edges) {
        const [ax, ay] = px(x1, y1, z0 + 0.04);
        const [bx, by] = px(x2, y2, z0 + 0.04);
        parts.push(line(ax, ay, bx, by, "#d6472c", 1.6));
      }
    }
  });
  const chosen = labelPool.sort((a, b) => b.room.area - a.room.area).slice(0, 40);
  let drawn = 0;
  for (const { room, z } of chosen) {
    if (drawn >= 12) break;
    const fits = estimateLabelWidth(room.name, 9) <= room.w * cos * scale - 4 && room.d * sin * scale >= 7;
    if (!fits) continue;
    const [lx, ly] = px(room.x + room.w / 2, room.y + room.d / 2, z + 0.05);
    parts.push(text(lx, ly + 3, esc(room.name), { size: 9, fill: C.ink, anchor: "middle" }));
    // INT-06: area sub-label (name + m²) when the room is deep enough.
    const areaLabel = `${formatArea(roomArea(room))} m²`;
    if (room.d * sin * scale >= 18 && estimateLabelWidth(areaLabel, 7) <= room.w * cos * scale - 4) {
      parts.push(text(lx, ly + 13, areaLabel, { size: 7, fill: C.dim, anchor: "middle" }));
    }
    drawn += 1;
  }
  return { svg: parts.join(""), scale };
}

/**
 * Compose a full figure from a spatial programme. Frame is drawn before the
 * body so the paper background does not paint over the model (the existing
 * renderFigure order is fixed in A3).
 */
export function renderProgrammeSvg({
  data,
  title,
  subtitle,
  figNo,
  mode = "cutaway",
  lang = "zh",
  disclaimer = null,
} = {}) {
  const resolvedMode = PLAN3D_MODES.includes(mode) ? mode : "cutaway";
  const note =
    resolvedMode === "exploded"
      ? lang === "en"
        ? "Exploded view: floors separated vertically"
        : "爆炸圖：各層垂直分離展示"
      : lang === "en"
        ? "Cutaway: 1.2 m wall stub above floor plates"
        : "剖切圖：牆體以 1.2 公尺高呈現";
  const noteLine =
    disclaimer || (lang === "en" ? "Schematic layout, not a construction drawing." : "示意配置，非實際設計圖說。");
  const stack = renderStackedFloors({ data, mode: resolvedMode, lang });
  const body = [
    stack.svg,
    north(1110, 150),
    metricScaleBar(56, 588, stack.scale, lang),
    legendFor(lang, 606),
    text(56, 678, noteLine, { size: 8.5, fill: "#eac37e" }),
    text(56, 690, note, { size: 8, fill: C.dim }),
  ].join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(
    title
  )}">${gridDefs()}${frame(title, subtitle, figNo, lang)}${body}</svg>`;
}

/**
 * Render the A-06 figure: axonometric stacked floors with a cutaway or
 * exploded view.
 */
export function renderPlan3dSvg({
  prog = "generic",
  site = "default",
  seed = 1,
  lang = "zh",
  area = 0,
  classes = 0,
  mode = "cutaway",
  programme = null,
} = {}) {
  const data =
    programme ||
    (isInteriorProgram(prog)
      ? buildInteriorProgramme({ typeKey: prog, conditionKey: site, area, seed, lang })
      : buildSpatialProgramme({ programKey: prog, siteKey: site, area, classes, seed, lang }));
  const title = lang === "en" ? "3D floor plan (axonometric cutaway)" : "3D 平面圖（軸測剖切）";
  const subtitle =
    lang === "en"
      ? `${data.progEn} · ${data.siteEn} · ${Math.round(data.gfa)} m² GFA · ${data.floors} floor${data.floors === 1 ? "" : "s"}`
      : `${data.progZh} · ${data.siteZh} · 樓地板 ${Math.round(data.gfa)} 平方公尺 · ${data.floors} 層`;
  return renderProgrammeSvg({ data, title, subtitle, figNo: "A-06", mode, lang });
}

export { exportGltf };
