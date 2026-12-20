// Runtime-data backups stored in <ARCHCORE_DATA_DIR>/backups/.
// settings.json is never included or overwritten — it holds the write-only API keys.
// PostgreSQL backups include runtime settings only as an encrypted snapshot.
// Backups do contain account password hashes, so treat the files as sensitive.
//
// Restore semantics: every store listed in the bundle is replaced atomically;
// stores the bundle does not mention are left untouched. A safety snapshot of
// the current data is always created before a restore.

import fs from "node:fs";
import path from "node:path";
import { RUNTIME_DIR, set } from "./store.mjs";
import { HttpError } from "./util.mjs";
import { reloadCourses, exportCourseState, restoreCourseState } from "./courses-overrides.mjs";
import { exportLinksSnapshot, restoreLinksSnapshot } from "./links.mjs";
import { exportMcpSkillsSnapshot, restoreMcpSkillsSnapshot } from "./mcp-skills.mjs";
import { exportSettingsSnapshot, restoreSettingsSnapshot } from "./runtime-settings.mjs";

export const BACKUP_FORMAT = "archcore-backup";
export const BACKUP_VERSION = 1;
export const BACKUP_LIMITS = Object.freeze({ maxBackups: 50, maxNote: 200, maxImportBytes: 5 * 1024 * 1024 });

const BACKUP_DIR = path.join(RUNTIME_DIR, "backups");
const STORE_NAME_RE = /^[a-z][a-z0-9_]{1,40}$/;
const BACKUP_ID_RE = /^backup-[a-z0-9-]{6,80}$/;
const EXCLUDED_STORES = new Set(["settings"]);
// Stores whose live state is built at startup; restoring them needs a restart.
const RESTART_STORES = new Set(["custom_cases", "auto_cases"]);

function cleanNote(note) {
  return typeof note === "string" ? note.trim().slice(0, BACKUP_LIMITS.maxNote) : "";
}

function storeNamesOnDisk() {
  let dirents;
  try {
    dirents = fs.readdirSync(RUNTIME_DIR, { withFileTypes: true });
  } catch {
    return [];
  }
  const names = [];
  for (const d of dirents) {
    if (!d.isFile() || !d.name.endsWith(".json")) continue;
    const name = d.name.slice(0, -5);
    if (!STORE_NAME_RE.test(name) || EXCLUDED_STORES.has(name)) continue;
    names.push(name);
  }
  return names.sort();
}

function backupFiles() {
  let dirents;
  try {
    dirents = fs.readdirSync(BACKUP_DIR, { withFileTypes: true });
  } catch {
    return [];
  }
  return dirents
    .filter((d) => d.isFile() && d.name.endsWith(".json") && BACKUP_ID_RE.test(d.name.slice(0, -5)))
    .map((d) => d.name)
    .sort()
    .reverse(); // newest first (ids embed the creation timestamp)
}

function resolveFile(id) {
  if (typeof id !== "string" || !BACKUP_ID_RE.test(id)) {
    throw new HttpError(400, "INVALID_BACKUP_ID", "Invalid backup id.");
  }
  const file = path.join(BACKUP_DIR, `${id}.json`);
  if (!fs.existsSync(file)) throw new HttpError(404, "BACKUP_NOT_FOUND", "Backup not found.");
  return file;
}

function summarize(fileName) {
  const file = path.join(BACKUP_DIR, fileName);
  const id = fileName.slice(0, -5);
  const stat = fs.statSync(file);
  let meta = null;
  try {
    meta = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return { id, createdAt: stat.mtime.toISOString(), createdBy: "", kind: "unknown", note: "", size: stat.size, stores: [], invalid: true };
  }
  const stores = meta && meta.stores && typeof meta.stores === "object" && !Array.isArray(meta.stores) ? Object.keys(meta.stores) : [];
  return {
    id,
    createdAt: typeof meta.createdAt === "string" ? meta.createdAt : stat.mtime.toISOString(),
    createdBy: typeof meta.createdBy === "string" ? meta.createdBy : "",
    kind: typeof meta.kind === "string" ? meta.kind : "manual",
    note: typeof meta.note === "string" ? meta.note : "",
    size: stat.size,
    stores,
    invalid: false
  };
}

export function listBackups() {
  const items = backupFiles().map(summarize);
  const totalBytes = items.reduce((sum, x) => sum + (x.size || 0), 0);
  return { items, stats: { count: items.length, totalBytes, maxBackups: BACKUP_LIMITS.maxBackups } };
}

export async function createBackup({ by = "owner", kind = "manual", note = "" } = {}) {
  const stores = {};
  for (const name of storeNamesOnDisk()) {
    const raw = fs.readFileSync(path.join(RUNTIME_DIR, `${name}.json`), "utf8");
    try {
      stores[name] = JSON.parse(raw);
    } catch {
      throw new HttpError(500, "BACKUP_READ_FAILED", `Could not read data store ${name}.json.`);
    }
  }
  if (String(process.env.ARCHCORE_STORAGE_DRIVER || "json").trim().toLowerCase() === "postgres") {
    stores.courses = exportCourseState();
    stores.links = exportLinksSnapshot();
    stores.mcp_skills = exportMcpSkillsSnapshot();
    // Use a distinct key: plaintext legacy "settings" is forbidden in backup
    // bundles, while this snapshot has already been encrypted for PostgreSQL.
    stores.runtime_settings_encrypted = exportSettingsSnapshot();
  }
  const createdAt = new Date().toISOString();
  const stamp = createdAt.replace(/[-:T]/g, "").slice(0, 14);
  const rand = Math.random().toString(36).slice(2, 6);
  const id = `backup-${stamp}-${rand}`;
  const fileName = `${id}.json`;
  const bundle = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    id,
    createdAt,
    createdBy: String(by || "owner").slice(0, 40),
    kind: String(kind || "manual").slice(0, 20),
    note: cleanNote(note),
    stores
  };
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const target = path.join(BACKUP_DIR, fileName);
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(bundle, null, 2), "utf8");
  fs.renameSync(tmp, target);
  try { fs.chmodSync(target, 0o600); } catch { /* best effort */ }
  pruneBackups();
  return { ...summarize(fileName), fileName };
}

function pruneBackups() {
  const files = backupFiles();
  for (const fileName of files.slice(BACKUP_LIMITS.maxBackups)) {
    try { fs.unlinkSync(path.join(BACKUP_DIR, fileName)); } catch { /* best effort */ }
  }
}

export function downloadBackup(id) {
  const file = resolveFile(id);
  return { fileName: path.basename(file), buffer: fs.readFileSync(file) };
}

function validateBundle(bundle) {
  if (!bundle || typeof bundle !== "object" || Array.isArray(bundle)) {
    throw new HttpError(400, "INVALID_BACKUP", "Backup must be a JSON object.");
  }
  if (bundle.format !== BACKUP_FORMAT) {
    throw new HttpError(400, "INVALID_BACKUP", "Not an ArchCore backup file.");
  }
  if (bundle.version !== BACKUP_VERSION) {
    throw new HttpError(400, "UNSUPPORTED_BACKUP_VERSION", `Unsupported backup version: ${bundle.version}`);
  }
  const stores = bundle.stores;
  if (!stores || typeof stores !== "object" || Array.isArray(stores)) {
    throw new HttpError(400, "INVALID_BACKUP", "Backup contains no data stores.");
  }
  const clean = {};
  for (const [name, value] of Object.entries(stores)) {
    if (!STORE_NAME_RE.test(name)) {
      throw new HttpError(400, "INVALID_BACKUP", `Invalid store name: ${name}`);
    }
    if (EXCLUDED_STORES.has(name)) {
      throw new HttpError(400, "BACKUP_STORE_FORBIDDEN", `Store "${name}" is excluded from backups for security.`);
    }
    if (value === null || typeof value !== "object") {
      throw new HttpError(400, "INVALID_BACKUP", `Store "${name}" must be a JSON object or array.`);
    }
    clean[name] = value;
  }
  if (!Object.keys(clean).length) {
    throw new HttpError(400, "INVALID_BACKUP", "Backup contains no data stores.");
  }
  return clean;
}

export function getBackupBundle(id) {
  const file = resolveFile(id);
  let bundle;
  try {
    bundle = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    throw new HttpError(400, "INVALID_BACKUP", "Backup file is not valid JSON.");
  }
  validateBundle(bundle);
  return bundle;
}

export async function restoreBundle(bundle, { by = "owner", source = "stored" } = {}) {
  const stores = validateBundle(bundle);
  const safety = await createBackup({ by, kind: "pre-restore", note: `Automatic snapshot before restore (${source})` });
  const restored = [];
  for (const [name, value] of Object.entries(stores)) {
    if (name === "courses") {
      await restoreCourseState(JSON.parse(JSON.stringify(value)), { by });
      restored.push(name);
      continue;
    }
    if (name === "links") {
      await restoreLinksSnapshot(JSON.parse(JSON.stringify(value)));
      restored.push(name);
      continue;
    }
    if (name === "mcp_skills") {
      await restoreMcpSkillsSnapshot(JSON.parse(JSON.stringify(value)));
      restored.push(name);
      continue;
    }
    if (name === "runtime_settings_encrypted") {
      await restoreSettingsSnapshot(JSON.parse(JSON.stringify(value)));
      restored.push(name);
      continue;
    }
    // Clone so the cache never aliases the bundle object.
    set(name, JSON.parse(JSON.stringify(value)));
    restored.push(name);
  }
  const restartRequired = restored.some((name) => RESTART_STORES.has(name));
  return { restored, restartRequired, safetyBackupId: safety.id };
}

export function deleteBackup(id) {
  const file = resolveFile(id);
  fs.unlinkSync(file);
  return { id };
}
