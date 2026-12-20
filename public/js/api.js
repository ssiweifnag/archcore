// Fetch wrapper: bearer token, JSON handling, NDJSON stream reader.

const TOKEN_KEY = "archcore_token";
let token = "";
try { token = localStorage.getItem(TOKEN_KEY) || ""; } catch { /* ignore */ }

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

export function getToken() { return token; }

export function createIdempotencyKey() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `archcore-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

export function setToken(next) {
  token = next || "";
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* ignore */ }
}

let unauthorizedHandler = null;
export function onUnauthorized(fn) { unauthorizedHandler = fn; }

function authHeaders(extra = {}) {
  const headers = { ...extra };
  if (token) headers.Authorization = "Bearer " + token;
  return headers;
}

async function parseError(res) {
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON body */ }
  const code = (data && data.error) || `HTTP_${res.status}`;
  return new ApiError(res.status, code, (data && data.message) || res.statusText || code);
}

export async function api(path, { method = "GET", body, signal, quiet401 = false, idempotencyKey } = {}) {
  const extraHeaders = body !== undefined ? { "Content-Type": "application/json" } : {};
  if (idempotencyKey) extraHeaders["Idempotency-Key"] = idempotencyKey;
  const headers = authHeaders(extraHeaders);
  let res;
  try {
    res = await fetch(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal });
  } catch (err) {
    if (err && err.name === "AbortError") throw err;
    throw new ApiError(0, "NETWORK", "Network error");
  }
  if (!res.ok) {
    const e = await parseError(res);
    if (res.status === 401 && !quiet401 && unauthorizedHandler) unauthorizedHandler(e);
    throw e;
  }
  let data = null;
  try { data = await res.json(); } catch { throw new ApiError(res.status, "BAD_RESPONSE", "Unexpected response from server."); }
  if (data && data.success === false) {
    const e = new ApiError(res.status, data.error || "UNKNOWN", data.message);
    if (res.status === 401 && !quiet401 && unauthorizedHandler) unauthorizedHandler(e);
    throw e;
  }
  return data;
}

export const get = (path, opts = {}) => api(path, { ...opts, method: "GET" });
export const post = (path, body = {}, opts = {}) => api(path, { ...opts, method: "POST", body });
export const patch = (path, body = {}, opts = {}) => api(path, { ...opts, method: "PATCH", body });
export const del = (path, opts = {}) => api(path, { ...opts, method: "DELETE" });

// POST and consume an NDJSON stream, invoking onEvent(obj) for each line.
export async function apiStream(path, body, onEvent, { signal, idempotencyKey } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json", ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}) }),
      body: JSON.stringify(body),
      signal
    });
  } catch (err) {
    if (err && err.name === "AbortError") throw err;
    throw new ApiError(0, "NETWORK", "Network error");
  }
  if (!res.ok) {
    const e = await parseError(res);
    if (res.status === 401 && unauthorizedHandler) unauthorizedHandler(e);
    throw e;
  }
  if (!res.body) throw new ApiError(500, "NO_STREAM", "Streaming is not supported by this browser.");
  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  const emitLine = (line) => {
    const s = line.trim();
    if (!s) return;
    let obj;
    try { obj = JSON.parse(s); } catch { return; }
    onEvent(obj);
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      emitLine(buffer.slice(0, nl));
      buffer = buffer.slice(nl + 1);
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) emitLine(buffer);
}
