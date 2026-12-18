// Owner-editable runtime settings persisted in <ARCHCORE_DATA_DIR>/settings.json.
// Values saved here override the corresponding environment variables immediately
// (no restart needed). Secrets such as the NVIDIA API key are write-only: they are
// never returned by any API — callers only learn whether a key is configured.

import fs from "node:fs";
import path from "node:path";
import { load, set, RUNTIME_DIR } from "./store.mjs";
import { HttpError } from "./util.mjs";

const STORE_KEY = "settings";
const FILE_MODE = 0o600;
const API_KEY_RE = /^[\x21-\x7e]{8,300}$/;
const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/;

function readAll() {
  const s = load(STORE_KEY, {});
  return s && typeof s === "object" && !Array.isArray(s) ? s : {};
}

// Read one settings section (nvidia, credits, search, …) as a plain object.
export function readSection(name) {
  const v = readAll()[name];
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}

// Merge a section into settings.json without touching the other sections.
export function writeSection(name, next) {
  const all = readAll();
  set(STORE_KEY, { ...all, [name]: next });
  try {
    fs.chmodSync(path.join(RUNTIME_DIR, "settings.json"), FILE_MODE);
  } catch { /* best effort — chmod is a no-op on some platforms */ }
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

function writeNvidia(next) {
  const all = readAll();
  set(STORE_KEY, { ...all, nvidia: next });
  try {
    fs.chmodSync(path.join(RUNTIME_DIR, "settings.json"), FILE_MODE);
  } catch { /* best effort — chmod is a no-op on some platforms */ }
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

// Apply a dashboard settings patch. Accepted fields:
//   apiKey: "…"          set a new key (non-empty, 8–300 printable ASCII characters)
//   clearApiKey: true    remove the dashboard key (the NVIDIA_API_KEY env var applies again)
//   model: "org/model"   override the model id ("" clears the dashboard override)
//   baseUrl: "https://…" override the endpoint ("" clears the dashboard override)
export function updateNvidiaSettings(body = {}, by = "owner") {
  const cur = readNvidia();
  const next = {
    apiKey: typeof cur.apiKey === "string" ? cur.apiKey : "",
    model: typeof cur.model === "string" ? cur.model : "",
    baseUrl: typeof cur.baseUrl === "string" ? cur.baseUrl : ""
  };
  if (body.clearApiKey === true) {
    next.apiKey = "";
  } else if (body.apiKey !== undefined) {
    next.apiKey = validateApiKey(body.apiKey);
  }
  if (body.model !== undefined) next.model = validateModel(body.model);
  if (body.baseUrl !== undefined) next.baseUrl = validateBaseUrl(body.baseUrl);
  const saved = {
    ...next,
    updatedAt: new Date().toISOString(),
    updatedBy: String(by || "owner").slice(0, 40)
  };
  writeNvidia(saved);
  return { hasAdminKey: Boolean(saved.apiKey), model: saved.model, baseUrl: saved.baseUrl, updatedAt: saved.updatedAt };
}
