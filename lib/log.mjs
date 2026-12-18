// Structured logger with an in-memory ring buffer for the admin log viewer.
// Console output is human-readable by default; set ARCHCORE_LOG_FORMAT=json to
// emit one JSON object per line (ready for log shippers). Metadata is scrubbed
// for secret-looking keys before it is stored or printed.
//   ARCHCORE_LOG_LEVEL   debug | info | warn | error   (default: info)
//   ARCHCORE_LOG_BUFFER  ring-buffer size, 50–5000        (default: 500)
//   ARCHCORE_LOG_FORMAT  pretty | json                    (default: pretty)

const LEVELS = Object.freeze({ debug: 10, info: 20, warn: 30, error: 40 });
export const LOG_LEVELS = Object.freeze(Object.keys(LEVELS));
const MAX_MESSAGE = 500;
const MAX_META = 2000;
const SECRET_KEY_RE = /(key|token|secret|password|passwd|authorization|cookie)/i;

function envInt(name, fallback, min, max) {
  const n = Number.parseInt(process.env[name] || "", 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function envLevel() {
  const raw = String(process.env.ARCHCORE_LOG_LEVEL || "info").toLowerCase();
  return Object.prototype.hasOwnProperty.call(LEVELS, raw) ? raw : "info";
}

const activeLevel = envLevel();
const jsonFormat = /^(1|true|yes|json)$/i.test(process.env.ARCHCORE_LOG_FORMAT || "");
export const LOG_CAPACITY = envInt("ARCHCORE_LOG_BUFFER", 500, 50, 5000);

let seq = 0;
let entries = []; // oldest first
const totals = { debug: 0, info: 0, warn: 0, error: 0 }; // monotonic per-level counters (never cleared)

function scrub(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return value.length > 300 ? `${value.slice(0, 300)}…` : value;
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (depth > 3) return "[…]";
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => scrub(v, depth + 1));
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SECRET_KEY_RE.test(k) ? "[redacted]" : scrub(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

function cleanMeta(meta) {
  if (!meta || typeof meta !== "object") return null;
  const safe = scrub(meta);
  const line = JSON.stringify(safe);
  if (!line || line === "{}") return null;
  return line.length <= MAX_META ? safe : { truncated: true, preview: line.slice(0, MAX_META) };
}

function write(level, category, message, meta) {
  if (!LEVELS[level] || LEVELS[level] < LEVELS[activeLevel]) return null;
  const ts = new Date().toISOString();
  const cat = String(category || "app").slice(0, 40);
  const msg = String(message ?? "").slice(0, MAX_MESSAGE);
  const clean = cleanMeta(meta);
  seq += 1;
  totals[level] += 1;
  const entry = { seq, ts, level, category: cat, message: msg, meta: clean };
  entries.push(entry);
  if (entries.length > LOG_CAPACITY) entries.splice(0, entries.length - LOG_CAPACITY);
  const line = jsonFormat
    ? JSON.stringify(entry)
    : `${ts} ${level.toUpperCase().padEnd(5)} [${cat}] ${msg}${clean ? ` ${JSON.stringify(clean)}` : ""}`;
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
  return entry;
}

export const log = {
  debug: (category, message, meta) => write("debug", category, message, meta),
  info: (category, message, meta) => write("info", category, message, meta),
  warn: (category, message, meta) => write("warn", category, message, meta),
  error: (category, message, meta) => write("error", category, message, meta)
};

// Newest-first slice of the ring buffer, optionally filtered by level, category or keyword.
export function queryLogs({ level = "", category = "", q = "", limit = 200 } = {}) {
  const max = Math.max(1, Math.min(LOG_CAPACITY, Number.parseInt(limit, 10) || 200));
  const lvl = LOG_LEVELS.includes(level) ? level : "";
  const cat = String(category || "").trim().toLowerCase();
  const needle = String(q || "").trim().toLowerCase();
  const items = [];
  for (let i = entries.length - 1; i >= 0 && items.length < max; i -= 1) {
    const e = entries[i];
    if (lvl && e.level !== lvl) continue;
    if (cat && e.category.toLowerCase() !== cat) continue;
    if (needle) {
      const hay = `${e.category} ${e.message} ${e.meta ? JSON.stringify(e.meta) : ""}`.toLowerCase();
      if (!hay.includes(needle)) continue;
    }
    items.push(e);
  }
  return items;
}

export function logStats() {
  const byLevel = Object.fromEntries(LOG_LEVELS.map((l) => [l, 0]));
  const categories = {};
  for (const e of entries) {
    byLevel[e.level] = (byLevel[e.level] || 0) + 1;
    categories[e.category] = (categories[e.category] || 0) + 1;
  }
  return { total: entries.length, capacity: LOG_CAPACITY, byLevel, categories };
}

export function clearLogs() {
  const cleared = entries.length;
  entries = [];
  return cleared;
}

export function logTotals() {
  return { ...totals };
}
