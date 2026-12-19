// Owner-editable runtime settings. In PostgreSQL mode the NVIDIA API key is
// encrypted with AES-256-GCM before persistence; the encryption key is env-only.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { load, set, RUNTIME_DIR } from "./store.mjs";
import { HttpError } from "./util.mjs";
import { readSettingsState, saveSettingsState, assertPostgresSettingsReady } from "./settings-storage-runtime.mjs";

const STORE_KEY = "settings";
const FILE_MODE = 0o600;
const API_KEY_RE = /^[\x21-\x7e]{8,300}$/;
const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/;
const ENVELOPE = "aes-256-gcm-v1";
let postgresSettings = null;
const isPostgres = () => String(process.env.ARCHCORE_STORAGE_DRIVER || "json").trim().toLowerCase() === "postgres";

function encryptionKey() {
  const raw = String(process.env.ARCHCORE_SETTINGS_ENCRYPTION_KEY || "").trim();
  if (/^[a-f0-9]{64}$/i.test(raw)) return Buffer.from(raw, "hex");
  const key = Buffer.from(raw, "base64");
  if (key.length === 32) return key;
  throw new HttpError(503, "SETTINGS_ENCRYPTION_KEY_REQUIRED", "PostgreSQL settings require ARCHCORE_SETTINGS_ENCRYPTION_KEY as 32-byte base64 or 64-character hex.");
}

function encryptSecret(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(String(value), "utf8"), cipher.final()]);
  return { __encrypted: ENVELOPE, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: ciphertext.toString("base64") };
}

function decryptSecret(value) {
  if (!value || typeof value !== "object" || value.__encrypted !== ENVELOPE) {
    throw new Error("Runtime settings contain an unencrypted NVIDIA API key in PostgreSQL; refusing to load plaintext.");
  }
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(value.iv, "base64"));
  decipher.setAuthTag(Buffer.from(value.tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(value.data, "base64")), decipher.final()]).toString("utf8");
}

// Used by the staging importer and runtime persistence. Never logs or returns key material.
export function encryptSettingsForPostgres(settings) {
  const copy = JSON.parse(JSON.stringify(settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {}));
  if (copy.nvidia && typeof copy.nvidia === "object" && !Array.isArray(copy.nvidia)) {
    const key = copy.nvidia.apiKey;
    if (typeof key === "string" && key) copy.nvidia.apiKey = encryptSecret(key);
  }
  return copy;
}

export function decryptSettingsFromPostgres(settings) {
  const copy = JSON.parse(JSON.stringify(settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {}));
  if (copy.nvidia && typeof copy.nvidia === "object" && !Array.isArray(copy.nvidia)) {
    const key = copy.nvidia.apiKey;
    if (key && typeof key === "object") copy.nvidia.apiKey = decryptSecret(key);
    else if (typeof key === "string" && key) {
      throw new Error("Runtime settings contain a plaintext NVIDIA API key in PostgreSQL; refusing to load it.");
    }
  }
  return copy;
}

function readAll() {
  if (isPostgres()) return postgresSettings || {};
  const s = load(STORE_KEY, {});
  return s && typeof s === "object" && !Array.isArray(s) ? s : {};
}

async function writeAll(next) {
  if (isPostgres()) {
    const encrypted = encryptSettingsForPostgres(next);
    await saveSettingsState(encrypted);
    postgresSettings = next;
    return;
  }
  set(STORE_KEY, next);
  try { fs.chmodSync(path.join(RUNTIME_DIR, "settings.json"), FILE_MODE); }
  catch { /* best effort — chmod is a no-op on some platforms */ }
}

export async function initRuntimeSettings() {
  if (isPostgres()) {
    await assertPostgresSettingsReady();
    const stored = await readSettingsState();
    postgresSettings = decryptSettingsFromPostgres(stored);
  }
  return { ready: true, encrypted: isPostgres() };
}

// Read one settings section (nvidia, credits, search, …) as a plain object.
export function readSection(name) {
  const v = readAll()[name];
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}

// Merge a section without touching the other sections.
export async function writeSection(name, next) {
  const all = readAll();
  await writeAll({ ...all, [name]: next });
}

function readNvidia() {
  return readSection("nvidia");
}

// Read-only view for the model provider. Never return this object from an endpoint.
export function nvidiaOverrides() {
  const n = readNvidia();
  return {
    apiKey: typeof n.apiKey === "string" ? n.apiKey : "",
    model: typeof n.model === "string" ? n.model : "",
    baseUrl: typeof n.baseUrl === "string" ? n.baseUrl : ""
  };
}

// Non-secret bookkeeping of the last dashboard update (safe to return to the owner).
export function nvidiaSavedMeta() {
  const n = readNvidia();
  return {
    updatedAt: typeof n.updatedAt === "string" ? n.updatedAt : "",
    updatedBy: typeof n.updatedBy === "string" ? n.updatedBy : ""
  };
}

async function writeNvidia(next) {
  const all = readAll();
  await writeAll({ ...all, nvidia: next });
}

function cleanString(v, max) {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

export function validateApiKey(raw) {
  const key = typeof raw === "string" ? raw.trim() : "";
  if (!API_KEY_RE.test(key)) {
    throw new HttpError(400, "INVALID_API_KEY", "API key must be 8–300 printable ASCII characters with no spaces.");
  }
  return key;
}

function validateModel(raw) {
  const m = cleanString(raw, 200);
  if (m && !MODEL_RE.test(m)) {
    throw new HttpError(400, "INVALID_MODEL", "Model id may contain letters, digits and . _ : / - (max 200 characters).");
  }
  return m;
}

export function validateBaseUrl(raw) {
  const s = cleanString(raw, 300).replace(/\/+$/, "");
  if (!s) return "";
  let u;
  try { u = new URL(s); } catch { throw new HttpError(400, "INVALID_URL", "Base URL is not a valid URL."); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new HttpError(400, "INVALID_URL", "Base URL must use http or https.");
  if (u.username || u.password) throw new HttpError(400, "INVALID_URL", "Base URL must not contain credentials.");
  return s;
}

// Apply a dashboard settings patch. API keys remain write-only.
export async function updateNvidiaSettings(body = {}, by = "owner") {
  const cur = readNvidia();
  const next = {
    apiKey: typeof cur.apiKey === "string" ? cur.apiKey : "",
    model: typeof cur.model === "string" ? cur.model : "",
    baseUrl: typeof cur.baseUrl === "string" ? cur.baseUrl : ""
  };
  if (body.clearApiKey === true) next.apiKey = "";
  else if (body.apiKey !== undefined) next.apiKey = validateApiKey(body.apiKey);
  if (body.model !== undefined) next.model = validateModel(body.model);
  if (body.baseUrl !== undefined) next.baseUrl = validateBaseUrl(body.baseUrl);
  const saved = { ...next, updatedAt: new Date().toISOString(), updatedBy: String(by || "owner").slice(0, 40) };
  await writeNvidia(saved);
  return { hasAdminKey: Boolean(saved.apiKey), model: saved.model, baseUrl: saved.baseUrl, updatedAt: saved.updatedAt };
}

export function exportSettingsSnapshot() {
  return isPostgres() ? encryptSettingsForPostgres(readAll()) : readAll();
}

export async function restoreSettingsSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    throw new HttpError(400, "INVALID_SETTINGS_BACKUP", "Settings backup must be an object.");
  }
  let restored;
  if (snapshot.nvidia && snapshot.nvidia.apiKey && typeof snapshot.nvidia.apiKey === "object") {
    restored = decryptSettingsFromPostgres(snapshot);
  } else {
    restored = snapshot;
  }
  await writeAll(restored);
  return { restored: true };
}
