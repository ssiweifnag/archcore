// Owner-editable curriculum overrides for ArchWeave (知築經緯).
// The shipped curriculum in data/courses.mjs stays untouched; this module layers
// owner edits, additions, deletions and the key-course list on top, persists them in
// <ARCHCORE_DATA_DIR>/courses.json, and re-derives every computed field
// (category / weekly / prereq / next) so the public API, knowledge graph and
// curriculum Q&A always see one consistent programme.

import fs from "node:fs";
import path from "node:path";
import { load, set, RUNTIME_DIR } from "./store.mjs";
import { readCourseState, saveCourseState, assertPostgresCoursesReady } from "./course-storage-runtime.mjs";
import { trackEventBestEffort } from "./metrics.mjs";
import { HttpError } from "./util.mjs";
import { COURSES, COURSE_META, COURSE_LABELS, PROGRAM, IMPORTANT_COURSES } from "../data/courses.mjs";

const STORE_KEY = "courses";
let postgresState = null;
const isPostgres = () => String(process.env.ARCHCORE_STORAGE_DRIVER || "json").trim().toLowerCase() === "postgres";
// Identifies the built-in curriculum the stored overrides were written against.
// Overrides saved against a different base (e.g. the old demo dataset) are
// parked in courses-legacy-backup.json and the built-in curriculum starts clean.
const CURRICULUM_BASE = "fcu-114";
const LEGACY_BACKUP_FILE = "courses-legacy-backup.json";
const MAX_ADDED = 200;
const MAX_IMPORTANT = 80;

export const COURSE_LIMITS = Object.freeze({
  name: 80, en: 120, code: 24, series: 60, teacher: 80, assessment: 40,
  desc: 2000, descEn: 2000, item: 120,
  abilities: 20, books: 30, pre: 20,
  creditsMin: 1, creditsMax: 30, hoursMin: 0, hoursMax: 400
});

const DEFAULT_COURSE = Object.freeze({
  code: "", name: "", en: "", credits: 2, hours: 32, year: 1, term: "上學期", nature: "必修",
  majorClass: "理論課", direction: "人文類", type: "理論類", assessment: "考查", teacher: "",
  series: "", pre: [], core: false, abilities: [], books: [], desc: "", descEn: ""
});

const EDITABLE = Object.keys(DEFAULT_COURSE);

// ── small coercion helpers ─────────────────────────────────────────
function str(v) {
  return typeof v === "string" ? v.trim() : "";
}

function strList(v, maxItems) {
  const raw = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,、;；\n]/) : [];
  const out = [];
  for (const item of raw) {
    const s = str(item).slice(0, COURSE_LIMITS.item);
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

function intOf(v) {
  if (typeof v === "number") return Number.isInteger(v) ? v : Number.NaN;
  const s = str(v);
  if (!/^[+-]?\d+$/.test(s)) return Number.NaN;
  const n = Number.parseInt(s, 10);
  return Number.isFinite(n) ? n : Number.NaN;
}

function editableOf(c) {
  const out = {};
  for (const k of EDITABLE) {
    const v = c[k];
    out[k] = Array.isArray(v) ? v.slice() : v;
  }
  return out;
}

// Read persisted state defensively (the file is ours, but never trust disk blindly).
function readState() {
  const s = isPostgres() ? (postgresState || {}) : load(STORE_KEY, {});
  const hasData = s && typeof s === "object" && !Array.isArray(s) && Object.keys(s).length > 0;
  if (hasData && s.base !== CURRICULUM_BASE) {
    // Overrides saved against a previous built-in curriculum: keep a backup for
    // the owner, then switch to the built-in FCU 114 curriculum.
    try {
      fs.mkdirSync(RUNTIME_DIR, { recursive: true });
      fs.writeFileSync(path.join(RUNTIME_DIR, LEGACY_BACKUP_FILE), JSON.stringify(s, null, 2), "utf8");
    } catch (err) {
      console.error(`[courses] failed to back up legacy overrides: ${err.message}`);
    }
    console.log(`[courses] curriculum base changed → backed up legacy overrides to ${LEGACY_BACKUP_FILE} and starting from the built-in 114 curriculum`);
    set(STORE_KEY, { base: CURRICULUM_BASE, edits: {}, added: [], deleted: [], important: null, updatedAt: new Date().toISOString(), updatedBy: "system" });
    bump();
    return { edits: {}, added: [], deleted: [], important: null, updatedAt: null, updatedBy: null };
  }
  return {
    edits: s && typeof s.edits === "object" && s.edits ? s.edits : {},
    added: s && Array.isArray(s.added) ? s.added.filter((e) => e && e.record && typeof e.record.id === "string") : [],
    deleted: s && Array.isArray(s.deleted) ? [...new Set(s.deleted.filter((x) => typeof x === "string"))] : [],
    important: s && Array.isArray(s.important) ? s.important.filter((x) => typeof x === "string") : null,
    updatedAt: s && s.updatedAt ? String(s.updatedAt) : null,
    updatedBy: s && s.updatedBy ? String(s.updatedBy) : null
  };
}

function coerceSaved(src, base) {
  const out = {};
  if (!src || typeof src !== "object") return out;
  for (const k of EDITABLE) {
    if (src[k] === undefined) continue;
    const b = base[k];
    if (Array.isArray(b)) out[k] = strList(src[k], k === "pre" ? COURSE_LIMITS.pre : 30);
    else if (typeof b === "number") { const n = intOf(src[k]); if (Number.isFinite(n)) out[k] = n; }
    else if (typeof b === "boolean") out[k] = Boolean(src[k]);
    else out[k] = str(src[k]).slice(0, 2000);
  }
  return out;
}

// ── effective curriculum (built-in + owner layer, re-derived) ─────
function categoryOf(majorClass) {
  return majorClass === "實踐課" ? "集中實踐環節" : majorClass === "通識課" ? "通識教育基礎課" : "專業相關課程";
}

function derive(rawList) {
  const byName = new Map(rawList.map((c) => [c.name, c]));
  return rawList.map((c) => ({
    ...c,
    category: categoryOf(c.majorClass),
    weekly: Math.round((c.hours / 16) * 10) / 10,
    prereq: c.pre.map((nm) => {
      const x = byName.get(nm);
      return x && x.id !== c.id ? x.id : null;
    }).filter(Boolean),
    prereqNames: c.pre.slice(),
    next: rawList.filter((o) => o.id !== c.id && o.pre.includes(c.name)).map((o) => o.name)
  }));
}

function effectiveRaw(stateOverride = null) {
  const state = stateOverride || readState();
  const deleted = new Set(state.deleted);
  const list = [];
  for (const c of COURSES) {
    if (deleted.has(c.id)) continue;
    const raw = { ...editableOf(c), id: c.id };
    const edit = state.edits[c.id];
    if (edit && typeof edit === "object") Object.assign(raw, coerceSaved(edit, DEFAULT_COURSE));
    list.push(raw);
  }
  for (const entry of state.added) {
    const raw = { ...DEFAULT_COURSE, ...coerceSaved(entry.record, DEFAULT_COURSE), id: entry.record.id };
    raw.pre = Array.isArray(raw.pre) ? raw.pre : [];
    list.push(raw);
  }
  return list;
}

let revision = 0;
let effCache = null;
let effRev = -1;
let mutationTail = Promise.resolve();

function withMutationLock(work) {
  const current = mutationTail.then(work, work);
  mutationTail = current.then(() => undefined, () => undefined);
  return current;
}

function bump() {
  revision += 1;
  effCache = null;
}

let mutationTail = Promise.resolve();
async function withMutationLock(task) {
  const previous = mutationTail;
  let release;
  mutationTail = new Promise((resolve) => { release = resolve; });
  await previous;
  try { return await task(); }
  finally { release(); }
}

export function coursesRevision() {
  return revision;
}

export function getCourses() {
  if (effCache && effRev === revision) return effCache;
  effCache = derive(effectiveRaw());
  effRev = revision;
  return effCache;
}

export function getImportantCourses() {
  const stored = readState().important;
  const names = new Set(getCourses().map((c) => c.name));
  if (stored === null) return IMPORTANT_COURSES.filter((n) => names.has(n));
  return stored.filter((n) => names.has(n));
}

export function getCourseMeta() {
  return { ...COURSE_META, important: getImportantCourses() };
}

// ── validation ─────────────────────────────────────────────────────
function normalize(input, base) {
  const out = { ...base };
  const putStr = (k, max) => { if (input[k] !== undefined) out[k] = str(input[k]).slice(0, max); };
  putStr("code", COURSE_LIMITS.code);
  putStr("name", COURSE_LIMITS.name);
  putStr("en", COURSE_LIMITS.en);
  putStr("term", 8);
  putStr("nature", 12);
  putStr("majorClass", 12);
  putStr("direction", 20);
  putStr("type", 12);
  putStr("assessment", COURSE_LIMITS.assessment);
  putStr("teacher", COURSE_LIMITS.teacher);
  putStr("series", COURSE_LIMITS.series);
  putStr("desc", COURSE_LIMITS.desc);
  putStr("descEn", COURSE_LIMITS.descEn);
  if (input.credits !== undefined) out.credits = intOf(input.credits);
  if (input.hours !== undefined) out.hours = intOf(input.hours);
  if (input.year !== undefined) out.year = intOf(input.year);
  if (input.core !== undefined) out.core = Boolean(input.core);
  if (input.pre !== undefined) out.pre = strList(input.pre, COURSE_LIMITS.pre);
  if (input.abilities !== undefined) out.abilities = strList(input.abilities, COURSE_LIMITS.abilities);
  if (input.books !== undefined) out.books = strList(input.books, COURSE_LIMITS.books);
  out.en = out.en || out.name;
  return out;
}

function assertValid(record, list, selfId) {
  const problems = [];
  if (!record.name) problems.push("name is required");
  if (!record.code) problems.push("code is required");
  if (!Number.isInteger(record.credits) || record.credits < COURSE_LIMITS.creditsMin || record.credits > COURSE_LIMITS.creditsMax) {
    problems.push(`credits must be an integer between ${COURSE_LIMITS.creditsMin} and ${COURSE_LIMITS.creditsMax}`);
  }
  if (!Number.isInteger(record.hours) || record.hours < COURSE_LIMITS.hoursMin || record.hours > COURSE_LIMITS.hoursMax) {
    problems.push(`hours must be an integer between ${COURSE_LIMITS.hoursMin} and ${COURSE_LIMITS.hoursMax}`);
  }
  if (!COURSE_META.years.includes(record.year)) problems.push(`year must be one of ${COURSE_META.years.join(", ")}`);
  if (!COURSE_META.terms.includes(record.term)) problems.push(`term must be one of ${COURSE_META.terms.join(", ")}`);
  if (!COURSE_META.natures.includes(record.nature)) problems.push(`nature must be one of ${COURSE_META.natures.join(", ")}`);
  if (!COURSE_META.majorClasses.includes(record.majorClass)) problems.push(`majorClass must be one of ${COURSE_META.majorClasses.join(", ")}`);
  if (!COURSE_META.directions.includes(record.direction)) problems.push(`direction must be one of ${COURSE_META.directions.join(", ")}`);
  if (!COURSE_META.types.includes(record.type)) problems.push(`type must be one of ${COURSE_META.types.join(", ")}`);
  if (problems.length) throw new HttpError(400, "INVALID_COURSE", problems.join("; "));

  const others = list.filter((c) => c.id !== selfId);
  if (others.some((c) => c.name === record.name)) {
    throw new HttpError(409, "COURSE_EXISTS", `A course named ${record.name} already exists.`);
  }
  if (others.some((c) => c.code.toLowerCase() === record.code.toLowerCase())) {
    throw new HttpError(409, "COURSE_EXISTS", `Course code ${record.code} is already used.`);
  }
  if (record.pre.includes(record.name)) {
    throw new HttpError(400, "INVALID_COURSE", "A course cannot list itself as a prerequisite.");
  }
  const names = new Set(others.map((c) => c.name));
  const missing = record.pre.filter((n) => !names.has(n));
  if (missing.length) {
    throw new HttpError(400, "INVALID_COURSE", `Unknown prerequisite course(s): ${missing.slice(0, 5).join("、")}`);
  }
}

function nextCourseId(list) {
  const used = new Set(list.map((c) => c.id));
  for (let i = 1; i <= MAX_ADDED; i += 1) {
    const id = `u${String(i).padStart(3, "0")}`;
    if (!used.has(id)) return id;
  }
  throw new HttpError(409, "COURSE_LIMIT", `At most ${MAX_ADDED} owner-added courses can be stored.`);
}

async function persist(state, by) {
  const owner = String(by || "owner").slice(0, 40);
  const stored = {
    base: CURRICULUM_BASE,
    edits: state.edits || {},
    added: state.added || [],
    deleted: state.deleted || [],
    important: state.important === undefined ? null : state.important,
    updatedAt: new Date().toISOString(),
    updatedBy: owner
  };
  if (isPostgres()) {
    await saveCourseState(stored, derive(effectiveRaw(stored)));
    postgresState = stored;
  } else {
    await saveCourseState(stored);
  }
  bump();
  return owner;
}

// ── lifecycle ──────────────────────────────────────────────────────
export async function initCourses() {
  if (isPostgres()) {
    await assertPostgresCoursesReady();
    postgresState = await readCourseState();
    if (!postgresState || postgresState.base !== CURRICULUM_BASE) {
      throw new Error("[courses] PostgreSQL curriculum state is missing or has an unsupported base.");
    }
    bump();
  }
  const state = readState();
  const courses = getCourses();
  const edited = Object.keys(state.edits).length;
  const overrides = state.added.length + edited + state.deleted.length + (state.important !== null ? 1 : 0);
  if (overrides) {
    console.log(`[courses] restored curriculum overrides: ${state.added.length} added, ${edited} edited, ${state.deleted.length} deleted${state.important !== null ? ", custom key-course list" : ""}`);
  }
  return {
    total: courses.length,
    added: state.added.length,
    edited,
    deleted: state.deleted.length,
    overrides,
    importantCustomized: state.important !== null
  };
}

// Drop the derived-courses cache and rebuild it from the (possibly replaced)
// stored state — used after a backup restore. Safe to call at any time.
export async function reloadCourses() {
  bump();
  return await initCourses();
}

// ── mutations (owner admin console) ────────────────────────────────
async function addCourseInternal(input, { by = "owner" } = {}) {
  const state = readState();
  if (state.added.length >= MAX_ADDED) {
    throw new HttpError(409, "COURSE_LIMIT", `At most ${MAX_ADDED} owner-added courses can be stored.`);
  }
  const list = getCourses();
  const id = nextCourseId(list);
  const record = normalize(input && typeof input === "object" ? input : {}, { ...DEFAULT_COURSE });
  assertValid(record, list, null);
  const addedAt = new Date().toISOString();
  const owner = await persist({ ...state, added: [...state.added, { record: { ...record, id }, addedAt, addedBy: String(by || "owner").slice(0, 40) }] }, by);
  trackEventBestEffort("course_admin_added", record.name, { by: owner, id });
  console.log(`[admin] course added by ${owner}: ${id} ${record.name}`);
  return { id, course: getCourses().find((c) => c.id === id) };
}

async function updateCourseInternal(id, input, { by = "owner" } = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new HttpError(400, "INVALID_COURSE", "Request body must be a JSON object.");
  }
  if (!EDITABLE.some((k) => input[k] !== undefined)) {
    throw new HttpError(400, "EMPTY_COURSE_PATCH", "Provide at least one editable course field.");
  }
  const state = readState();
  const list = getCourses();
  const current = list.find((c) => c.id === id);
  if (!current) throw new HttpError(404, "COURSE_NOT_FOUND", "Course not found.");
  if (input.name !== undefined && str(input.name) && str(input.name) !== current.name) {
    throw new HttpError(400, "INVALID_COURSE", "Course names are used by prerequisite links and cannot be changed; delete and re-add the course to rename it.");
  }
  const record = normalize({ ...input, name: current.name }, editableOf(current));
  assertValid(record, list, id);

  const addedEntry = state.added.find((e) => e.record.id === id);
  let next;
  if (addedEntry) {
    const stamp = { updatedAt: new Date().toISOString(), updatedBy: String(by || "owner").slice(0, 40) };
    next = { ...state, added: state.added.map((e) => (e === addedEntry ? { ...e, record: { ...record, id }, ...stamp } : e)) };
  } else {
    next = { ...state, edits: { ...state.edits, [id]: record } };
  }
  const owner = await persist(next, by);
  trackEventBestEffort("course_admin_updated", record.name, { by: owner, id });
  console.log(`[admin] course updated by ${owner}: ${id} ${record.name}`);
  return { id, course: getCourses().find((c) => c.id === id) };
}

async function removeCourseInternal(id, { by = "owner" } = {}) {
  const state = readState();
  const current = getCourses().find((c) => c.id === id);
  if (!current) throw new HttpError(404, "COURSE_NOT_FOUND", "Course not found.");
  const addedEntry = state.added.find((e) => e.record.id === id);
  let next;
  if (addedEntry) {
    next = { ...state, added: state.added.filter((e) => e !== addedEntry) };
  } else {
    const edits = { ...state.edits };
    delete edits[id];
    next = { ...state, edits, deleted: [...new Set([...state.deleted, id])] };
  }
  if (Array.isArray(next.important)) next.important = next.important.filter((n) => n !== current.name);
  const owner = await persist(next, by);
  trackEventBestEffort("course_admin_removed", current.name, { by: owner, id });
  console.log(`[admin] course removed by ${owner}: ${id} ${current.name}`);
  return { id, name: current.name };
}

async function setImportantCoursesInternal(names, { by = "owner" } = {}) {
  if (!Array.isArray(names)) {
    throw new HttpError(400, "INVALID_IMPORTANT", "names must be an array of course names.");
  }
  const list = getCourses();
  const valid = new Set(list.map((c) => c.name));
  const clean = [...new Set(names.map(str).filter(Boolean))];
  if (clean.length > MAX_IMPORTANT) {
    throw new HttpError(400, "INVALID_IMPORTANT", `At most ${MAX_IMPORTANT} key courses can be selected.`);
  }
  const unknown = clean.filter((n) => !valid.has(n));
  if (unknown.length) {
    throw new HttpError(400, "INVALID_IMPORTANT", `Unknown course names: ${unknown.slice(0, 5).join("、")}`);
  }
  const state = readState();
  const owner = await persist({ ...state, important: clean }, by);
  trackEventBestEffort("course_admin_important", `${clean.length} courses`, { by: owner, names: clean });
  console.log(`[admin] key-course list updated by ${owner}: ${clean.length} courses`);
  return { important: getImportantCourses() };
}

async function resetCoursesInternal({ by = "owner" } = {}) {
  const owner = await persist({ edits: {}, added: [], deleted: [], important: null }, by);
  trackEventBestEffort("course_admin_reset", "", { by: owner });
  console.log(`[admin] curriculum overrides reset by ${owner}`);
  return { total: getCourses().length };
}

// ── bulk export / import (replace the whole curriculum) ────────────
export function exportCurriculum() {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    important: getImportantCourses(),
    courses: getCourses().map((c) => ({ ...editableOf(c), pre: c.pre.slice() }))
  };
}

async function replaceCurriculumInternal(payload, { by = "owner" } = {}) {
  const input = Array.isArray(payload) ? { courses: payload } : payload;
  if (!input || typeof input !== "object" || !Array.isArray(input.courses)) {
    throw new HttpError(400, "INVALID_IMPORT", "Import data must be an object with a courses array.");
  }
  if (input.courses.length === 0) {
    throw new HttpError(400, "INVALID_IMPORT", "Import data must contain at least one course.");
  }
  if (input.courses.length > MAX_ADDED) {
    throw new HttpError(400, "INVALID_IMPORT", `At most ${MAX_ADDED} courses can be imported.`);
  }
  if (input.important !== undefined && !Array.isArray(input.important)) {
    throw new HttpError(400, "INVALID_IMPORT", "important must be an array of course names.");
  }

  // Normalise every record first so prerequisite links may reference any imported course.
  const provisional = input.courses.map((raw, i) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new HttpError(400, "INVALID_IMPORT", `Course ${i + 1} must be an object.`);
    }
    const rec = normalize(raw, { ...DEFAULT_COURSE });
    return { ...rec, id: `u${String(i + 1).padStart(3, "0")}` };
  });
  for (let i = 0; i < provisional.length; i += 1) {
    const rec = provisional[i];
    try {
      assertValid(rec, provisional, rec.id);
    } catch (err) {
      if (err instanceof HttpError) {
        throw new HttpError(400, "INVALID_IMPORT", `Course ${i + 1}${rec.name ? ` (${rec.name})` : ""}: ${err.message}`);
      }
      throw err;
    }
  }

  const cleanImportant = input.important === undefined
    ? []
    : [...new Set(input.important.map(str).filter(Boolean))];
  if (cleanImportant.length > MAX_IMPORTANT) {
    throw new HttpError(400, "INVALID_IMPORT", `At most ${MAX_IMPORTANT} key courses can be selected.`);
  }
  const courseNames = new Set(provisional.map((c) => c.name));
  const unknown = cleanImportant.filter((n) => !courseNames.has(n));
  if (unknown.length) {
    throw new HttpError(400, "INVALID_IMPORT", `Unknown key-course names: ${unknown.slice(0, 5).join("、")}`);
  }

  const owner = String(by || "owner").slice(0, 40);
  const addedAt = new Date().toISOString();
  const next = {
    edits: {},
    added: provisional.map((record) => ({ record, addedAt, addedBy: owner })),
    deleted: COURSES.map((c) => c.id),
    important: cleanImportant
  };
  const persistedBy = await persist(next, by);
  trackEventBestEffort("course_admin_imported", `${provisional.length} courses`, { by: persistedBy, important: cleanImportant.length });
  console.log(`[admin] curriculum replaced by ${persistedBy}: ${provisional.length} courses`);
  return { count: provisional.length, important: cleanImportant.length };
}

// ── admin views ────────────────────────────────────────────────────
export function courseSchema() {
  return {
    years: COURSE_META.years.slice(),
    terms: COURSE_META.terms.slice(),
    natures: COURSE_META.natures.slice(),
    majorClasses: COURSE_META.majorClasses.slice(),
    directions: COURSE_META.directions.slice(),
    types: COURSE_META.types.slice(),
    categories: COURSE_META.categories.slice(),
    labels: COURSE_LABELS,
    program: { id: PROGRAM.id, name: PROGRAM.name, en: PROGRAM.en, code: PROGRAM.code, years: PROGRAM.years, degree: PROGRAM.degree },
    limits: {
      name: COURSE_LIMITS.name, en: COURSE_LIMITS.en, code: COURSE_LIMITS.code,
      credits: [COURSE_LIMITS.creditsMin, COURSE_LIMITS.creditsMax], hours: [COURSE_LIMITS.hoursMin, COURSE_LIMITS.hoursMax],
      abilities: COURSE_LIMITS.abilities, books: COURSE_LIMITS.books, pre: COURSE_LIMITS.pre,
      desc: COURSE_LIMITS.desc, descEn: COURSE_LIMITS.descEn, added: MAX_ADDED
    }
  };
}

export function coursesAdminView() {
  const state = readState();
  const courses = getCourses();
  const addedIds = new Set(state.added.map((e) => e.record.id));
  const deleted = new Set(state.deleted);
  return {
    total: courses.length,
    builtin: COURSES.length,
    added: state.added.length,
    edited: Object.keys(state.edits).filter((id) => !deleted.has(id)).length,
    deleted: deleted.size,
    important: getImportantCourses(),
    defaultImportant: IMPORTANT_COURSES.slice(),
    updatedAt: state.updatedAt,
    updatedBy: state.updatedBy,
    courses: courses.map((c) => ({
      ...c,
      source: addedIds.has(c.id) ? "custom" : "builtin",
      edited: Boolean(state.edits[c.id])
    })),
    schema: courseSchema()
  };
}


// Serialize owner curriculum mutations within the process so concurrent admin
// requests cannot derive updates from the same stale in-memory snapshot.
export const addCourse = (...args) => withMutationLock(() => addCourseInternal(...args));
export const updateCourse = (...args) => withMutationLock(() => updateCourseInternal(...args));
export const removeCourse = (...args) => withMutationLock(() => removeCourseInternal(...args));
export const setImportantCourses = (...args) => withMutationLock(() => setImportantCoursesInternal(...args));
export const resetCourses = (...args) => withMutationLock(() => resetCoursesInternal(...args));
export const replaceCurriculum = (...args) => withMutationLock(() => replaceCurriculumInternal(...args));

export function exportCourseState() {
  return isPostgres() ? (postgresState || {}) : load(STORE_KEY, {});
}

export async function restoreCourseState(state, { by = "backup-restore" } = {}) {
  if (!state || typeof state !== "object" || Array.isArray(state)) {
    throw new HttpError(400, "INVALID_COURSE_STATE", "Curriculum backup state must be an object.");
  }
  if (state.base && state.base !== CURRICULUM_BASE) {
    throw new HttpError(400, "CURRICULUM_BASE_MISMATCH", "Backup curriculum base does not match the FCU 114 programme.");
  }
  const clean = {
    edits: state.edits && typeof state.edits === "object" ? state.edits : {},
    added: Array.isArray(state.added) ? state.added : [],
    deleted: Array.isArray(state.deleted) ? state.deleted : [],
    important: Array.isArray(state.important) ? state.important : null
  };
  await persist(clean, by);
  return initCourses();
}
