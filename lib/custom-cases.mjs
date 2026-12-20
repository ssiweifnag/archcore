// Owner-added ("custom") cases from the admin console.
// Records are validated with the same rules as the built-in library, become searchable
// immediately (retrieval, history Q&A, atlas, stats), and persist in
// <ARCHCORE_DATA_DIR>/custom_cases.json so they survive restarts.
// Only cases added here can be removed again; built-in and pool cases stay untouched.

import { readManagedCases, saveManagedCase, deleteManagedCase } from "./case-storage-runtime.mjs";
import { LIBRARY, LIBRARY_BY_ID, addCase, removeCase, validateCase } from "./library.mjs";
import { trackEventBestEffort } from "./metrics.mjs";
import { HttpError } from "./util.mjs";
import { CHAPTERS, TYPE_EN, PERIOD_EN, SCALE_EN, REC_EN, MATERIAL_EN, FEATURE_EN, PART_EN } from "../data/chapters.mjs";

const CUSTOM_ID_START = 1;
const CUSTOM_ID_MAX = 999;
const MAX_ITEMS = 500;

async function readState() {
  const s = await readManagedCases("custom");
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
  for (const f of ["countryEn", "placeEn", "archEn"]) {
    const v = str(body[f]).slice(0, 120);
    if (v) record[f] = v;
  }
  return record;
}

// Restore persisted custom cases into the live library. Call once at startup.
export async function initCustomCases() {
  let restored = 0;
  for (const entry of (await readState()).items) {
    const rec = entry && entry.record;
    if (!rec || !rec.id || LIBRARY_BY_ID.has(rec.id)) continue;
    try {
      addCase(rec, { source: "admin" });
      restored += 1;
    } catch (err) {
      console.error(`[custom-cases] failed to restore ${rec.id}:`, err.message);
    }
  }
  return { restored };
}

async function addCustomCaseNow(input, { by = "owner" } = {}) {
  const state = await readState();
  if (state.items.length >= MAX_ITEMS) {
    throw new HttpError(409, "CASE_LIMIT", `At most ${MAX_ITEMS} custom cases can be stored.`);
  }
  const record = sanitizeInput(input && typeof input === "object" ? input : {});
  const problem = validateCase(record);
  if (problem) throw new HttpError(400, "INVALID_CASE", problem);
  if (LIBRARY_BY_ID.has(record.id)) {
    throw new HttpError(409, "CASE_EXISTS", `Case ${record.id} already exists.`);
  }
  const entry = { record, addedAt: new Date().toISOString(), addedBy: String(by || "owner").slice(0, 40) };
  try { await saveManagedCase("custom", entry, record); }
  catch (err) { if (err.code === "CASE_ID_CONFLICT" || err.code === "23505") throw new HttpError(409, "CASE_EXISTS", `Case ${record.id} already exists.`); throw err; }
  const item = addCase(record, { source: "admin" });
  trackEventBestEffort("case_custom_added", record.id, { by: entry.addedBy, total: LIBRARY.length });
  return { id: record.id, item, entry };
}

async function removeCustomCaseNow(id, { by = "owner" } = {}) {
  const state = await readState();
  const entry = state.items.find((e) => e && e.record && e.record.id === id);
  if (!entry || !LIBRARY_BY_ID.has(id)) {
    throw new HttpError(404, "CASE_NOT_FOUND", "Custom case not found.");
  }
  await deleteManagedCase("custom", id, entry);
  removeCase(id);
  trackEventBestEffort("case_custom_removed", id, { by: String(by || "owner").slice(0, 40), total: LIBRARY.length });
  return { id, total: LIBRARY.length };
}

let customMutationQueue = Promise.resolve();
function serializeCustomMutation(work) {
  const result = customMutationQueue.then(work);
  customMutationQueue = result.catch(() => {});
  return result;
}

export function addCustomCase(input, options) {
  return serializeCustomMutation(() => addCustomCaseNow(input, options));
}

export function removeCustomCase(id, options) {
  return serializeCustomMutation(() => removeCustomCaseNow(id, options));
}

export async function customCaseStatus() {
  const { items } = await readState();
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
    limits: { name: 120, en: 160, desc: 2000, descEn: 2000 }
  };
}
