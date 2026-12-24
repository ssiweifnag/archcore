// Owner-added ("custom") cases from the admin console.
// Records are validated with the same rules as the built-in library, become searchable
// immediately (retrieval, history Q&A, atlas, stats), and persist in
// <ARCHCORE_DATA_DIR>/custom_cases.json so they survive restarts.
// Only cases added here can be removed again; built-in and pool cases stay untouched.

import { load, set } from "./store.mjs";
import { LIBRARY, LIBRARY_BY_ID, addCase, removeCase, validateCase, withProvenanceDefaults } from "./library.mjs";
import { trackEvent } from "./metrics.mjs";
import { HttpError } from "./util.mjs";
import { CHAPTERS, TYPE_EN, PERIOD_EN, SCALE_EN, REC_EN, MATERIAL_EN, FEATURE_EN, PART_EN, SPACE_TYPE_EN, FINISH_EN, LICENSES } from "../data/chapters.mjs";

const STORE_KEY = "custom_cases";
const CUSTOM_ID_START = 1;
const CUSTOM_ID_MAX = 999;
const MAX_ITEMS = 500;

function readState() {
  const s = load(STORE_KEY, { items: [] });
  return { items: Array.isArray(s.items) ? s.items : [] };
}

function str(v) {
  return typeof v === "string" ? v.trim() : "";
}

function list(v) {
  return Array.isArray(v) ? v.map((x) => str(x)).filter(Boolean) : [];
}

function num(v) {
  if (typeof v === "number") return v;
  const s = str(v);
  return s === "" ? Number.NaN : Number(s);
}

function deriveYearLabel(y0, y1) {
  if (!Number.isInteger(y0) || !Number.isInteger(y1)) return "";
  if (y0 === y1) return y0 < 0 ? `約前${-y0}年` : `${y0}年`;
  if (y0 < 0 && y1 < 0) return `約前${-y0}–前${-y1}年`;
  if (y0 < 0) return `前${-y0}–${y1}年`;
  return `${y0}–${y1}年`;
}

function nextCustomId() {
  for (let i = CUSTOM_ID_START; i <= CUSTOM_ID_MAX; i += 1) {
    const id = `C${String(i).padStart(3, "0")}`;
    if (!LIBRARY_BY_ID.has(id)) return id;
  }
  throw new HttpError(409, "CASE_LIMIT", "No free custom case id left (C001–C999).");
}

// Keep only known fields, trim strings and coerce numbers so the record passes validateCase.
function sanitizeInput(body) {
  const y0 = num(body.y0);
  const y1 = num(body.y1);
  const rawId = str(body.id).toUpperCase();
  const record = {
    id: rawId || nextCustomId(),
    name: str(body.name).slice(0, 120),
    en: str(body.en).slice(0, 160),
    type: str(body.type),
    scale: str(body.scale),
    chapter: str(body.chapter),
    period: str(body.period),
    year: str(body.year).slice(0, 80) || deriveYearLabel(y0, y1),
    y0,
    y1,
    country: str(body.country).slice(0, 80),
    place: str(body.place).slice(0, 80),
    lat: num(body.lat),
    lon: num(body.lon),
    arch: str(body.arch).slice(0, 120),
    mat: list(body.mat),
    feat: list(body.feat),
    part: list(body.part),
    desc: str(body.desc).slice(0, 2000),
    descEn: str(body.descEn).slice(0, 2000),
    rec: str(body.rec)
  };
  // DATA-01 provenance fields: pass through when supplied. Missing source/license
  // are filled with editorial defaults before validation; invalid explicit
  // values are rejected by validateCase.
  const spaceType = str(body.space_type);
  if (spaceType) record.space_type = spaceType;
  const finishes = list(body.finishes);
  if (finishes.length) record.finishes = finishes;
  const colors = list(body.colors);
  if (colors.length) record.colors = colors;
  const src = str(body.source).slice(0, 200);
  if (src) record.source = src;
  const lic = str(body.license);
  if (lic) record.license = lic;
  const verifiedBy = str(body.verified_by).slice(0, 120);
  if (verifiedBy) record.verified_by = verifiedBy;
  const verifiedAt = str(body.verified_at).slice(0, 20);
  if (verifiedAt) record.verified_at = verifiedAt;
  for (const f of ["countryEn", "placeEn", "archEn"]) {
    const v = str(body[f]).slice(0, 120);
    if (v) record[f] = v;
  }
  return record;
}

// Restore persisted custom cases into the live library. Call once at startup.
export function initCustomCases() {
  let restored = 0;
  for (const entry of readState().items) {
    const rec = entry && entry.record;
    if (!rec || !rec.id || LIBRARY_BY_ID.has(rec.id)) continue;
    try {
      addCase(withProvenanceDefaults(rec), { source: "admin" });
      restored += 1;
    } catch (err) {
      console.error(`[custom-cases] failed to restore ${rec.id}:`, err.message);
    }
  }
  return { restored };
}

export function addCustomCase(input, { by = "owner" } = {}) {
  const state = readState();
  if (state.items.length >= MAX_ITEMS) {
    throw new HttpError(409, "CASE_LIMIT", `At most ${MAX_ITEMS} custom cases can be stored.`);
  }
  const record = withProvenanceDefaults(sanitizeInput(input && typeof input === "object" ? input : {}));
  const problem = validateCase(record);
  if (problem) throw new HttpError(400, "INVALID_CASE", problem);
  if (LIBRARY_BY_ID.has(record.id)) {
    throw new HttpError(409, "CASE_EXISTS", `Case ${record.id} already exists.`);
  }
  const item = addCase(record, { source: "admin" });
  const entry = { record, addedAt: new Date().toISOString(), addedBy: String(by || "owner").slice(0, 40) };
  set(STORE_KEY, { items: [...state.items, entry] });
  trackEvent("case_custom_added", record.id, { by: entry.addedBy, total: LIBRARY.length });
  return { id: record.id, item, entry };
}

export function removeCustomCase(id, { by = "owner" } = {}) {
  const state = readState();
  const entry = state.items.find((e) => e && e.record && e.record.id === id);
  if (!entry || !LIBRARY_BY_ID.has(id)) {
    throw new HttpError(404, "CASE_NOT_FOUND", "Custom case not found.");
  }
  removeCase(id);
  set(STORE_KEY, { items: state.items.filter((e) => e !== entry) });
  trackEvent("case_custom_removed", id, { by: String(by || "owner").slice(0, 40), total: LIBRARY.length });
  return { id, total: LIBRARY.length };
}

export function customCaseStatus() {
  const { items } = readState();
  return {
    count: items.length,
    total: LIBRARY.length,
    items: [...items].reverse().map((e) => ({
      id: e.record.id,
      name: e.record.name,
      en: e.record.en,
      type: e.record.type,
      year: e.record.year,
      addedAt: e.addedAt || null,
      addedBy: e.addedBy || null
    }))
  };
}

const optionsOf = (map) => Object.keys(map).map((key) => ({ key, en: map[key] }));

// Taxonomy options and limits for the admin "add case" form.
export function caseSchema() {
  return {
    types: optionsOf(TYPE_EN),
    periods: optionsOf(PERIOD_EN),
    scales: optionsOf(SCALE_EN),
    recs: optionsOf(REC_EN),
    chapters: CHAPTERS.map((c) => ({ key: c.name, en: c.en })),
    materials: optionsOf(MATERIAL_EN),
    features: optionsOf(FEATURE_EN),
    parts: optionsOf(PART_EN),
    spaceTypes: optionsOf(SPACE_TYPE_EN),
    finishes: optionsOf(FINISH_EN),
    licenses: LICENSES,
    limits: { name: 120, en: 160, desc: 2000, descEn: 2000 }
  };
}
