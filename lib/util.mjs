// Small shared helpers.

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

export function todayISO(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function uid(prefix = "") {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}${Date.now().toString(36)}${rand}`;
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function round(v, n = 3) {
  const f = 10 ** n;
  return Math.round(v * f) / f;
}

export function isNonEmptyString(v) {
  return typeof v === "string" && v.trim().length > 0;
}

export function asInt(v, fallback = 0) {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
}
