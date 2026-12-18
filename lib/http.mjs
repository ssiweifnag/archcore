// Minimal HTTP plumbing: router, JSON helpers, security headers.

import { HttpError } from "./util.mjs";
import zlib from "node:zlib";
import { negotiateEncoding } from "./encoding.mjs";

export const JSON_LIMIT = 256 * 1024;

export function setBaseHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
}

const COMPRESS_MIN_BYTES = 256;

export function sendJson(res, status, data, extraHeaders = {}, options = {}) {
  if (res.writableEnded) return;
  const raw = JSON.stringify(data);
  // Skip compression only when the caller explicitly opts out (never the default).
  const skipCompress = options.compress === false;
  const acceptEncoding = options.acceptEncoding || "";
  const encoding = skipCompress ? "identity" : negotiateEncoding(acceptEncoding);
  let body = Buffer.from(raw, "utf8");
  let contentEncoding = null;
  if (encoding !== "identity" && body.length >= COMPRESS_MIN_BYTES) {
    try {
      body = encoding === "br"
        ? zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } })
        : zlib.gzipSync(body, { level: 9 });
      contentEncoding = encoding;
    } catch {
      body = Buffer.from(raw, "utf8");
      contentEncoding = null;
    }
  }
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.length,
    "Cache-Control": "no-store",
    ...(contentEncoding ? { "Content-Encoding": contentEncoding, Vary: "Accept-Encoding" } : {}),
    ...extraHeaders
  };
  res.writeHead(status, headers);
  res.end(body);
}

export function sendError(res, err) {
  if (err instanceof HttpError) {
    sendJson(res, err.status, { success: false, error: err.code, message: err.message });
    return;
  }
  console.error("[http] unhandled error:", err);
  sendJson(res, 500, { success: false, error: "INTERNAL_ERROR", message: "Internal server error." });
}

export function readBody(req, limit = JSON_LIMIT) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let done = false;
    const fail = (err) => { if (!done) { done = true; reject(err); } };
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        fail(new HttpError(413, "PAYLOAD_TOO_LARGE", "Request body is too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (done) return;
      done = true;
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
    req.on("error", (err) => fail(new HttpError(400, "BODY_READ_ERROR", err.message)));
  });
}

export async function readJson(req, limit = JSON_LIMIT) {
  const raw = await readBody(req, limit);
  if (!raw.trim()) return {};
  try {
    const data = JSON.parse(raw);
    if (data === null || typeof data !== "object" || Array.isArray(data)) {
      throw new HttpError(400, "INVALID_JSON", "Request body must be a JSON object.");
    }
    return data;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, "INVALID_JSON", "Request body is not valid JSON.");
  }
}

export function ipOf(req) {
  return req.socket.remoteAddress || "unknown";
}

export function clientIp(req) {
  // Behind a reverse proxy (nginx, Caddy, a PaaS router) every request arrives
  // from the proxy, which would collapse per-client rate limits into one bucket.
  // Trust X-Forwarded-For only when ARCHCORE_TRUST_PROXY is explicitly enabled.
  const trust = String(process.env.ARCHCORE_TRUST_PROXY || "").toLowerCase();
  if (trust === "1" || trust === "true" || trust === "yes") {
    const fwd = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
    if (fwd) return fwd.replace(/^::ffff:/, "");
  }
  return ipOf(req).replace(/^::ffff:/, "");
}

export class Router {
  constructor() {
    this.routes = [];
  }

  add(method, pattern, handler) {
    const keys = [];
    const regexStr = pattern
      .split("/")
      .map((seg) => {
        if (seg.startsWith(":")) { keys.push(seg.slice(1)); return "([^/]+)"; }
        return seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      })
      .join("/");
    this.routes.push({ method: method.toUpperCase(), pattern, regex: new RegExp(`^${regexStr}/?$`), keys, handler });
    return this;
  }

  get(pattern, handler) { return this.add("GET", pattern, handler); }
  post(pattern, handler) { return this.add("POST", pattern, handler); }
  patch(pattern, handler) { return this.add("PATCH", pattern, handler); }
  delete(pattern, handler) { return this.add("DELETE", pattern, handler); }

  match(method, pathname) {
    let pathMatched = false;
    for (const r of this.routes) {
      const m = r.regex.exec(pathname);
      if (!m) continue;
      pathMatched = true;
      if (r.method !== method) continue;
      const params = {};
      r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
      return { handler: r.handler, params, route: r.pattern };
    }
    return { handler: null, params: {}, methodNotAllowed: pathMatched, route: null };
  }
}
