// Product telemetry boundary: bounded JSON compatibility or normalized PostgreSQL rows.
import { load, save, RUNTIME_DIR } from "./store.mjs";
import { todayISO, uid } from "./util.mjs";
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";

const MAX_RECORDS = 5000;
const EMPTY = () => ({ pageviews: [], events: [] });
let postgresRepo;
let jsonQueue = Promise.resolve();

function driver() {
  return String(process.env.ARCHCORE_STORAGE_DRIVER || "json").trim().toLowerCase();
}

async function pgRepo() {
  if (!postgresRepo) {
    const { createMetricsRepository } = await import("./repositories/metrics-postgres.mjs");
    postgresRepo = createMetricsRepository();
  }
  return postgresRepo;
}

function trim(arr) {
  if (arr.length > MAX_RECORDS) arr.splice(0, arr.length - MAX_RECORDS);
}

function updateJson(mutator) {
  const run = jsonQueue.then(() => {
    const state = load("metrics", EMPTY());
    if (!Array.isArray(state.pageviews)) state.pageviews = [];
    if (!Array.isArray(state.events)) state.events = [];
    const result = mutator(state);
    trim(state.pageviews);
    trim(state.events);
    save("metrics");
    return result;
  });
  jsonQueue = run.catch(() => {});
  return run;
}

async function snapshot() {
  const selected = driver();
  if (selected === "postgres") return (await pgRepo()).snapshot();
  if (selected !== "json") throw new Error(`Unsupported ARCHCORE_STORAGE_DRIVER: ${selected}`);
  const state = load("metrics", EMPTY());
  return {
    pageviews: Array.isArray(state.pageviews) ? state.pageviews : [],
    events: Array.isArray(state.events) ? state.events : []
  };
}

export async function trackPageview(pathname, ref = "") {
  const item = { t: Date.now(), path: String(pathname || "/").slice(0, 200), ref: String(ref || "").slice(0, 200) };
  const selected = driver();
  if (selected === "postgres") return (await pgRepo()).recordPageview(item);
  if (selected !== "json") throw new Error(`Unsupported ARCHCORE_STORAGE_DRIVER: ${selected}`);
  await updateJson((state) => state.pageviews.push(item));
  return true;
}

export async function trackEvent(type, name = "", meta = {}) {
  const item = {
    id: uid("e"), t: Date.now(), type: String(type || "event").slice(0, 40),
    name: String(name || "").slice(0, 120),
    meta: meta && typeof meta === "object" && !Array.isArray(meta) ? meta : {}
  };
  const selected = driver();
  if (selected === "postgres") return (await pgRepo()).recordEvent(item);
  if (selected !== "json") throw new Error(`Unsupported ARCHCORE_STORAGE_DRIVER: ${selected}`);
  await updateJson((state) => state.events.push(item));
  return true;
}

// Synchronous admin/content mutations use this best-effort helper so telemetry
// failures never create unhandled rejections or roll back an already-saved edit.
export function trackEventBestEffort(...args) {
  return trackEvent(...args).catch((err) => {
    console.error("[metrics] event write failed:", err.message);
    return null;
  });
}

export async function interactionCount() {
  const state = await snapshot();
  return state.pageviews.length + state.events.length;
}

function dayKey(t) {
  return todayISO(new Date(t));
}

function lastDays(days) {
  const out = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    out.push(todayISO(d));
  }
  return out;
}

export async function dashboard(days = 14, extra = {}) {
  const n = Math.max(1, Math.min(90, Number.isFinite(days) ? days : 14));
  const state = await snapshot();
  const keys = lastDays(n);
  const allowed = new Set(keys);
  const today = todayISO();
  const pv = state.pageviews.filter((p) => allowed.has(dayKey(p.t)));
  const ev = state.events.filter((e) => allowed.has(dayKey(e.t)));
  const seriesMap = Object.fromEntries(keys.map((k) => [k, { date: k, pageviews: 0, events: 0 }]));
  for (const p of pv) seriesMap[dayKey(p.t)].pageviews += 1;
  for (const e of ev) seriesMap[dayKey(e.t)].events += 1;
  const byPath = {}, byType = {}, byName = {};
  for (const p of pv) byPath[p.path] = (byPath[p.path] || 0) + 1;
  for (const e of ev) {
    byType[e.type] = (byType[e.type] || 0) + 1;
    const key = `${e.type}:${e.name}`;
    byName[key] = (byName[key] || 0) + 1;
  }
  const top = (obj, label) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([key, count]) => ({ [label]: key, count }));
  return {
    range: { days: n, from: keys[0], to: keys[keys.length - 1] },
    pageviews: {
      total: pv.length,
      today: state.pageviews.filter((p) => dayKey(p.t) === today).length,
      allTime: state.pageviews.length
    },
    events: { total: ev.length, allTime: state.events.length },
    series: keys.map((k) => seriesMap[k]),
    topPages: top(byPath, "path"),
    eventsByType: top(byType, "type"),
    topEvents: top(byName, "name"),
    users: extra.users || null,
    feedback: extra.feedback || null
  };
}

export async function recentActivity(limit = 50) {
  const state = await snapshot();
  const n = Math.max(1, Math.min(200, limit));
  const items = [
    ...state.pageviews.map((p) => ({ kind: "pageview", t: p.t, path: p.path })),
    ...state.events.map((e) => ({ kind: "event", t: e.t, type: e.type, name: e.name, meta: e.meta }))
  ];
  items.sort((a, b) => b.t - a.t);
  return items.slice(0, n);
}

// PostgreSQL startup must not hide an existing JSON metrics file. Import it
// once with the guarded staging importer and reconcile its SHA-256 first.
export async function assertPostgresMetricsReady() {
  if (driver() !== "postgres") return { ok: true, driver: driver() };
  const legacyFile = path.join(RUNTIME_DIR, "metrics.json");
  if (!fs.existsSync(legacyFile)) return { ok: true, imported: null };
  const raw = fs.readFileSync(legacyFile);
  const currentSha = crypto.createHash("sha256").update(raw).digest("hex");
  const imported = await (await pgRepo()).legacyImportStatus();
  if (!imported) {
    throw new Error(`[storage] PostgreSQL mode requires the guarded import of legacy metrics data because ${legacyFile} exists.`);
  }
  if (imported.sourceSha256 !== currentSha) {
    throw new Error("[storage] metrics.json changed after import; re-run reconciliation instead of starting with stale PostgreSQL telemetry.");
  }
  return { ok: true, imported: true, importedRows: imported.importedRows };
}
