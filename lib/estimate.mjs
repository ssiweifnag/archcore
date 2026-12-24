// EST — parametric concept-cost estimate (EST-01).
//
// Pure functions only. Unit rates are *site assumptions* for teaching and
// early briefing — they are NOT market prices and must never be presented as
// quotations. Keys intentionally reuse the planning/floor-plan vocabularies
// (PROGRAMS, INTERIOR_TYPES, SITES) so the planning brief, the floor-plan
// schedule and this estimate always talk about the same project.

import { estimateGfa } from "./floorplan.mjs";
import { PROGRAMS, SITES, INTERIOR_PROGRAMS } from "./planning-content.mjs";

// Display labels for the interior keys (floorplan.mjs holds the zh/en names).
const INTERIOR_LABELS = {
  "residential-unit": { zh: "住宅室內", en: "Residential interior" },
  "office-partition": { zh: "辦公隔間", en: "Office interior" },
  storefront: { zh: "店面", en: "Storefront" }
};

// Indicative unit construction cost (NT$ per m² of gross floor area).
// Editorial assumptions for concept-stage teaching; adjust here in one place.
export const ESTIMATE_PROGRAMS = Object.freeze({
  school: { unitRate: 62000, scope: "building" },
  library: { unitRate: 68000, scope: "building" },
  culture: { unitRate: 72000, scope: "building" },
  housing: { unitRate: 58000, scope: "building" },
  renewal: { unitRate: 64000, scope: "building" },
  exhibition: { unitRate: 78000, scope: "building" },
  generic: { unitRate: 65000, scope: "building" },
  "residential-unit": { unitRate: 42000, scope: "interior" },
  "office-partition": { unitRate: 36000, scope: "interior" },
  storefront: { unitRate: 48000, scope: "interior" }
});

export const ESTIMATE_QUALITIES = Object.freeze({
  economy: { zh: "經濟型", en: "Economy", factor: 0.85 },
  standard: { zh: "標準型", en: "Standard", factor: 1 },
  premium: { zh: "精緻型", en: "Premium", factor: 1.25 }
});

// Site condition multipliers; keys mirror SITES in planning-content.mjs.
export const ESTIMATE_SITES = Object.freeze({
  default: { factor: 1 },
  urban: { factor: 1.03 },
  water: { factor: 1.05 },
  oldtown: { factor: 1.06 },
  slope: { factor: 1.08 },
  nature: { factor: 1.1 }
});

// Cost breakdown shares (must sum to 1). Interiors spend much less on
// foundations/structure and more on finishes and MEP fit-out.
export const ESTIMATE_CATEGORIES = Object.freeze([
  { key: "foundations", zh: "基礎工程", en: "Foundations", shareBuilding: 0.08, shareInterior: 0.0 },
  { key: "structure", zh: "主體結構", en: "Structure", shareBuilding: 0.34, shareInterior: 0.04 },
  { key: "finishes", zh: "建築與裝修", en: "Finishes & fit-out", shareBuilding: 0.28, shareInterior: 0.52 },
  { key: "mep", zh: "機電設備", en: "MEP systems", shareBuilding: 0.22, shareInterior: 0.36 },
  { key: "sitework", zh: "景觀與戶外", en: "Sitework & landscape", shareBuilding: 0.05, shareInterior: 0.02 },
  { key: "design", zh: "設計與監造", en: "Design & supervision", shareBuilding: 0.03, shareInterior: 0.06 }
]);

const RANGE = 0.15; // conceptual estimate band: ±15%
const PING_PER_M2 = 3.3058;

function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

function labelFor(programKey, scope) {
  if (scope === "interior" && INTERIOR_LABELS[programKey]) return INTERIOR_LABELS[programKey];
  const p = PROGRAMS[programKey];
  if (p) return { zh: p.zh, en: p.en };
  if (scope === "interior" && INTERIOR_PROGRAMS[programKey]) {
    return { zh: INTERIOR_PROGRAMS[programKey].zh, en: INTERIOR_PROGRAMS[programKey].en };
  }
  return { zh: "綜合建築", en: "General building" };
}

function resolveArea({ area, classes, programKey, scope }) {
  const direct = Math.round(Number(area) || 0);
  if (direct >= 12 && direct <= 200000) return direct;
  const cls = clamp(Math.round(Number(classes) || 0), 0, 200);
  if (cls > 0) return estimateGfa(cls);
  return scope === "interior" ? 90 : 4500;
}

/**
 * Parametric concept estimate.
 * @param {{programKey?: string, area?: number, classes?: number,
 *          quality?: string, siteKey?: string, floors?: number}} input
 */
export function estimateCost({
  programKey = "generic",
  area = 0,
  classes = 0,
  quality = "standard",
  siteKey = "default",
  floors = 1
} = {}) {
  const known = ESTIMATE_PROGRAMS[programKey] ? programKey : "generic";
  const spec = ESTIMATE_PROGRAMS[known];
  const label = labelFor(known, spec.scope);
  const qualityKey = ESTIMATE_QUALITIES[quality] ? quality : "standard";
  const siteSpec = ESTIMATE_SITES[siteKey] || ESTIMATE_SITES.default;
  const resolvedSiteKey = ESTIMATE_SITES[siteKey] ? siteKey : "default";
  const resolvedArea = resolveArea({ area, classes, programKey: known, scope: spec.scope });
  const floorCount = clamp(Math.floor(Number(floors) || 1), 1, 60);
  const qualityFactor = ESTIMATE_QUALITIES[qualityKey].factor;
  const siteFactor = siteSpec.factor;
  const floorFactor = clamp(1 + (floorCount - 1) * 0.006, 1, 1.04);

  const unitRate = Math.round(spec.unitRate * qualityFactor * siteFactor * floorFactor);
  const total = unitRate * resolvedArea;
  const shareKey = spec.scope === "interior" ? "shareInterior" : "shareBuilding";
  const breakdown = ESTIMATE_CATEGORIES.map((c) => ({
    key: c.key,
    zh: c.zh,
    en: c.en,
    share: c[shareKey],
    amount: Math.round(total * c[shareKey])
  }));
  // Absorb rounding into the largest share so the breakdown always sums exactly.
  const drift = total - breakdown.reduce((s, b) => s + b.amount, 0);
  if (drift !== 0) {
    const largest = breakdown.reduce((m, b, i) => (b.amount > breakdown[m].amount ? i : m), 0);
    breakdown[largest].amount += drift;
  }

  return {
    programKey: known,
    labelZh: label.zh,
    labelEn: label.en,
    scope: spec.scope,
    currency: "NT$",
    area: resolvedArea,
    floors: floorCount,
    quality: qualityKey,
    siteKey: resolvedSiteKey,
    unitRate,
    perPing: Math.round(unitRate * PING_PER_M2),
    baseUnitRate: spec.unitRate,
    qualityFactor,
    siteFactor,
    floorFactor: Math.round(floorFactor * 1000) / 1000,
    total,
    range: { low: Math.round(total * (1 - RANGE)), high: Math.round(total * (1 + RANGE)) },
    breakdown,
    assumptions: [
      "單方造價為站內概念估價示範假設（NT$/m² 樓地板面積），非市場報價，實際造價依結構、規模與地區調整。",
      "總價 = 單方造價 × 樓地板面積；價格區間為概念階段 ±15% 估算範圍。",
      "分項占比為示意分配：建築以結構與裝修為主、室內裝修以裝修與機電為主。",
      "未含土地、建照規費、融資成本與稅費；涉及採購請另行比價與議價。"
    ]
  };
}
