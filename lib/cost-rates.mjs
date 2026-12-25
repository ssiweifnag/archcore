// Owner-editable quarterly construction market rates (EST market reference).
// The shipped table in data/cost-rates.mjs stays untouched; this module layers
// per-item price edits and quarter metadata on top, persists them in
// <ARCHCORE_DATA_DIR>/cost_rates.json, and serves one merged payload to the
// public estimate page and the owner dashboard.
//
// Quarterly workflow: the owner edits changed prices, then "starts a new
// quarter" — every item's current range rolls into the previous column so the
// page always compares the new quarter against the last one.

import { load, set } from "./store.mjs";
import { HttpError } from "./util.mjs";
import { COST_RATES_META, COST_RATE_SECTIONS } from "../data/cost-rates.mjs";

const STORE_KEY = "cost_rates";
const BASE_ID = COST_RATES_META.id;
const MAX_PRICE = 40;
const MAX_NOTE = 200;
const META_LIMITS = { label: 60, source: 120, note: 300, published: 20 };
// Reference ranges as printed in the source: "2100-3000", "13,000", "2.1-2.8",
// "110-135萬". Ranges, thousands separators, decimals and the 萬 suffix only.
const PRICE_RE = /^\d[\d,]*(?:\.\d+)?(?:萬)?(?:-\d[\d,]*(?:\.\d+)?(?:萬)?)?$/;

const ITEM_IDS = new Set();
for (const section of COST_RATE_SECTIONS) for (const item of section.items) ITEM_IDS.add(item.id);

function freshState() {
  return { baseId: BASE_ID, meta: {}, items: {} };
}

function state() {
  const saved = load(STORE_KEY, null);
  if (!saved || saved.baseId !== BASE_ID || typeof saved.items !== "object") return freshState();
  return saved;
}

function persist(next) {
  set(STORE_KEY, next);
  return next;
}

function text(v, field, max) {
  const s = String(v == null ? "" : v).trim();
  if (!s) throw new HttpError(400, "INVALID_INPUT", `${field} cannot be empty.`);
  if (s.length > max) throw new HttpError(400, "INVALID_INPUT", `${field} must be at most ${max} characters.`);
  return s;
}

function price(v, field) {
  const s = String(v == null ? "" : v).trim();
  if (!s || s.length > MAX_PRICE || !PRICE_RE.test(s)) {
    throw new HttpError(400, "INVALID_PRICE", `${field} must be a price or range like "2100-3000" or "145-190萬".`);
  }
  return s;
}

function mergedMeta(saved) {
  const m = saved.meta || {};
  return {
    id: BASE_ID,
    labelZh: m.labelZh || COST_RATES_META.labelZh,
    labelEn: m.labelEn || COST_RATES_META.labelEn,
    prevLabelZh: m.prevLabelZh || COST_RATES_META.prevLabelZh,
    prevLabelEn: m.prevLabelEn || COST_RATES_META.prevLabelEn,
    published: m.published || COST_RATES_META.published,
    sourceZh: m.sourceZh || COST_RATES_META.sourceZh,
    sourceEn: m.sourceEn || COST_RATES_META.sourceEn,
    noteZh: m.noteZh || COST_RATES_META.noteZh,
    noteEn: m.noteEn || COST_RATES_META.noteEn
  };
}

function effectiveItem(saved, item) {
  const o = (saved.items && saved.items[item.id]) || {};
  const previous = Object.prototype.hasOwnProperty.call(o, "previous") ? o.previous : item.previous;
  const current = Object.prototype.hasOwnProperty.call(o, "current") ? o.current : item.current;
  const note = Object.prototype.hasOwnProperty.call(o, "note") ? o.note : (item.note || "");
  return {
    id: item.id,
    no: item.no,
    name: item.name,
    unit: item.unit,
    previous,
    current,
    note,
    edited: Object.keys(o).length > 0
  };
}

/** Merged public payload: meta + three sections with effective prices. */
export function costRatesPayload() {
  const saved = state();
  const sections = COST_RATE_SECTIONS.map((section) => ({
    id: section.id,
    zh: section.zh,
    en: section.en,
    items: section.items.map((item) => effectiveItem(saved, item))
  }));
  return {
    meta: mergedMeta(saved),
    sections,
    stats: {
      sections: sections.length,
      items: sections.reduce((n, s) => n + s.items.length, 0),
      edited: sections.reduce((n, s) => n + s.items.filter((i) => i.edited).length, 0)
    }
  };
}

export function updateCostMeta(patch = {}, { by = "" } = {}) {
  const saved = state();
  const next = { ...saved, meta: { ...saved.meta } };
  const map = {
    labelZh: ["label", META_LIMITS.label], labelEn: ["label", META_LIMITS.label],
    prevLabelZh: ["label", META_LIMITS.label], prevLabelEn: ["label", META_LIMITS.label],
    published: ["published", META_LIMITS.published],
    sourceZh: ["source", META_LIMITS.source], sourceEn: ["source", META_LIMITS.source],
    noteZh: ["note", META_LIMITS.note], noteEn: ["note", META_LIMITS.note]
  };
  for (const [key, [field, max]] of Object.entries(map)) {
    if (patch[key] !== undefined) next.meta[key] = text(patch[key], field, max);
  }
  next.meta.updatedBy = String(by || "").slice(0, 80);
  next.meta.updatedAt = new Date().toISOString();
  persist(next);
  return costRatesPayload();
}

export function updateCostItem(id, patch = {}, { by = "" } = {}) {
  if (!ITEM_IDS.has(id)) throw new HttpError(404, "ITEM_NOT_FOUND", "Unknown cost item.");
  const hasField = patch.current !== undefined || patch.previous !== undefined || patch.note !== undefined;
  if (!hasField) throw new HttpError(400, "INVALID_INPUT", "Nothing to update.");
  const saved = state();
  const prev = (saved.items && saved.items[id]) || {};
  const item = { ...prev };
  if (patch.current !== undefined) item.current = price(patch.current, "current");
  if (patch.previous !== undefined) item.previous = price(patch.previous, "previous");
  if (patch.note !== undefined) {
    const s = String(patch.note == null ? "" : patch.note).trim();
    if (s.length > MAX_NOTE) throw new HttpError(400, "INVALID_INPUT", `note must be at most ${MAX_NOTE} characters.`);
    item.note = s;
  }
  const next = { ...saved, items: { ...saved.items, [id]: item } };
  next.meta = { ...next.meta, updatedBy: String(by || "").slice(0, 80), updatedAt: new Date().toISOString() };
  persist(next);
  return costRatesPayload();
}

/**
 * Start a new quarter: every effective current range rolls into `previous`,
 * `current` carries over unchanged so the owner only edits what moved, and the
 * old quarter label becomes the previous-quarter label.
 */
export function rollCostQuarter({ labelZh, labelEn, published } = {}, { by = "" } = {}) {
  const saved = state();
  const meta = mergedMeta(saved);
  const next = { baseId: BASE_ID, meta: { ...saved.meta }, items: {} };
  for (const section of COST_RATE_SECTIONS) {
    for (const base of section.items) {
      const eff = effectiveItem(saved, base);
      next.items[base.id] = { previous: eff.current, current: eff.current, note: eff.note };
    }
  }
  next.meta.labelZh = text(labelZh, "label", META_LIMITS.label);
  next.meta.labelEn = text(labelEn, "label", META_LIMITS.label);
  next.meta.prevLabelZh = meta.labelZh;
  next.meta.prevLabelEn = meta.labelEn;
  next.meta.published = text(published, "published", META_LIMITS.published);
  next.meta.updatedBy = String(by || "").slice(0, 80);
  next.meta.updatedAt = new Date().toISOString();
  persist(next);
  return costRatesPayload();
}

export function resetCostRates({ by = "" } = {}) {
  const next = freshState();
  next.meta = { updatedBy: String(by || "").slice(0, 80), updatedAt: new Date().toISOString() };
  persist(next);
  return costRatesPayload();
}

export const COST_RATE_PRICE_RE = PRICE_RE;
