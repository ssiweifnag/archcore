// Automatic case growth (案例自動擴充).
// Adds records from the curated pool (data/case-pool.mjs) into the live library:
//   • on a timer (ARCHCORE_AUTO_CASE_INTERVAL_MIN, default 1440 min = daily);
//   • on owner request via POST /api/admin/cases/auto.
// What was added is persisted in data/runtime/auto_cases.json and restored on boot,
// so the library keeps growing across restarts. Disable the timer with ARCHCORE_AUTO_CASES=off.

import { readManagedCases, saveManagedCase } from "./case-storage-runtime.mjs";
import { CASE_POOL } from "../data/case-pool.mjs";
import { LIBRARY, LIBRARY_BY_ID, addCase } from "./library.mjs";
import { trackEventBestEffort } from "./metrics.mjs";
import { HttpError } from "./util.mjs";

const DEFAULT_INTERVAL_MIN = 24 * 60;
const MIN_INTERVAL_MS = 1000;
const MAX_MANUAL_BATCH = 10;
const OFF_FLAGS = new Set(["off", "0", "false", "no", "disabled"]);

const POOL_BY_ID = new Map(CASE_POOL.map((r) => [r.id, r]));
const runtime = { cfg: null, timer: null, nextRunAt: null, tickRunning: false };

function readConfig() {
  const flag = String(process.env.ARCHCORE_AUTO_CASES ?? "on").trim().toLowerCase();
  const enabled = !OFF_FLAGS.has(flag);
  const rawMin = Number.parseFloat(process.env.ARCHCORE_AUTO_CASE_INTERVAL_MIN ?? "");
  const intervalMin = Number.isFinite(rawMin) && rawMin > 0 ? rawMin : DEFAULT_INTERVAL_MIN;
  return { enabled, intervalMin, intervalMs: Math.max(MIN_INTERVAL_MS, Math.round(intervalMin * 60000)) };
}

async function readState() {
  const s = await readManagedCases("auto");
  return {
    added: Array.isArray(s.added) ? s.added : [],
    lastRunAt: s.lastRunAt || null
  };
}

function remainingPool() {
  return CASE_POOL.filter((r) => !LIBRARY_BY_ID.has(r.id));
}

// Restore previously auto-added cases into the live library. Call once at startup.
export async function initAutoCases() {
  runtime.cfg = readConfig();
  const state = await readState();
  let restored = 0;
  for (const entry of state.added) {
    if (!entry || LIBRARY_BY_ID.has(entry.id)) continue;
    const raw = POOL_BY_ID.get(entry.id);
    if (!raw) continue;
    try {
      addCase(raw, { source: "auto" });
      restored += 1;
    } catch (err) {
      console.error(`[auto-cases] failed to restore ${entry.id}:`, err.message);
    }
  }
  return { restored };
}

// Add the next not-yet-used pool record. Returns { entry, item } or null when the pool is exhausted.
async function autoAddNextNow({ by = "scheduler" } = {}) {
  const raw = remainingPool()[0];
  if (!raw) return null;
  const entry = { id: raw.id, title: raw.name, titleEn: raw.en, addedAt: new Date().toISOString(), by };
  await saveManagedCase("auto", entry, raw);
  const item = addCase(raw, { source: "auto" });
  trackEventBestEffort("case_auto_added", raw.id, { by, total: LIBRARY.length });
  return { entry, item };
}

let autoAddQueue = Promise.resolve();
export function autoAddNext(options) {
  const result = autoAddQueue.then(() => autoAddNextNow(options));
  autoAddQueue = result.catch(() => {});
  return result;
}

// Owner-triggered batch add. Throws 409 POOL_EXHAUSTED when nothing is left.
export async function autoAddBatch(count = 1) {
  const n = Math.min(MAX_MANUAL_BATCH, Math.max(1, Number.isFinite(count) ? Math.trunc(count) : 1));
  if (!remainingPool().length) {
    throw new HttpError(409, "POOL_EXHAUSTED", "The curated expansion pool is exhausted. Add new records to data/case-pool.mjs to keep growing.");
  }
  const added = [];
  for (let i = 0; i < n; i += 1) {
    const res = await autoAddNext({ by: "manual" });
    if (!res) break;
    added.push(res.entry);
  }
  return added;
}

export async function autoCaseStatus() {
  const cfg = runtime.cfg || readConfig();
  const state = await readState();
  const remaining = remainingPool().length;
  return {
    enabled: cfg.enabled,
    running: runtime.timer !== null,
    intervalMin: cfg.intervalMin,
    poolSize: CASE_POOL.length,
    addedCount: state.added.length,
    remaining,
    totalCases: LIBRARY.length,
    nextRunAt: runtime.nextRunAt ? new Date(runtime.nextRunAt).toISOString() : null,
    lastRunAt: state.lastRunAt,
    added: state.added
  };
}

async function tick() {
  if (runtime.tickRunning) return;
  runtime.tickRunning = true;
  const cfg = runtime.cfg || readConfig();
  try {
    const res = await autoAddNext({ by: "scheduler" });
    if (res) console.log(`[auto-cases] added ${res.entry.id} ${res.entry.titleEn} (${LIBRARY.length} cases total)`);
  } catch (err) {
    console.error("[auto-cases] scheduled add failed:", err.message);
  }
  if (remainingPool().length === 0) {
    stopAutoCaseScheduler();
    runtime.tickRunning = false;
    return;
  }
  runtime.nextRunAt = Date.now() + cfg.intervalMs;
  runtime.tickRunning = false;
}

export async function startAutoCaseScheduler() {
  stopAutoCaseScheduler();
  runtime.cfg = readConfig();
  if (!runtime.cfg.enabled) return autoCaseStatus();
  runtime.nextRunAt = Date.now() + runtime.cfg.intervalMs;
  runtime.timer = setInterval(tick, runtime.cfg.intervalMs);
  if (typeof runtime.timer.unref === "function") runtime.timer.unref();
  return autoCaseStatus();
}

export function stopAutoCaseScheduler() {
  if (runtime.timer) clearInterval(runtime.timer);
  runtime.timer = null;
  runtime.nextRunAt = null;
}
