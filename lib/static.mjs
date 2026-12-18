// Static file serving for the SPA in public/ with SPA fallback and security headers.
// Text assets (html/css/js/svg/json/txt) are pre-compressed once per file version
// (brotli + gzip) and cached in memory, served with ETag revalidation (304) and
// Accept-Encoding negotiation. Images and fonts are served as-is.

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { PUBLIC_DIR } from "./store.mjs";
import { setBaseHeaders } from "./http.mjs";
import { recordStatic } from "./telemetry.mjs";
import { negotiateEncoding } from "./encoding.mjs";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json"
};

const CSP = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "connect-src 'self'",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join("; ");

const COMPRESSIBLE = new Set([".html", ".css", ".js", ".mjs", ".json", ".svg", ".txt", ".webmanifest"]);
const COMPRESS_MIN_BYTES = 512;
const BUFFER_MAX_BYTES = 4 * 1024 * 1024;
const MAX_CACHE_ENTRIES = 400;
const BROTLI_QUALITY = 9;

const assetCache = new Map(); // absolute path -> { mtimeMs, size, raw, etag, compressible, br, gzip }

function safeResolve(pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return null; }
  if (decoded.includes("\0")) return null;
  const normalized = path.posix.normalize(decoded).replace(/^([/\\])+/, "");
  if (normalized.startsWith("..") || normalized.includes("../")) return null;
  const target = path.resolve(PUBLIC_DIR, normalized);
  if (target !== PUBLIC_DIR && !target.startsWith(PUBLIC_DIR + path.sep)) return null;
  return target;
}

function loadAsset(file, stat) {
  const hit = assetCache.get(file);
  if (hit && hit.mtimeMs === stat.mtimeMs && hit.size === stat.size) return hit;
  const raw = fs.readFileSync(file);
  const etag = `"${crypto.createHash("sha1").update(raw).digest("base64url").slice(0, 20)}"`;
  const ext = path.extname(file).toLowerCase();
  const compressible = COMPRESSIBLE.has(ext) && raw.length >= COMPRESS_MIN_BYTES;
  const entry = {
    mtimeMs: stat.mtimeMs,
    size: stat.size,
    raw,
    etag,
    compressible,
    br: compressible ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }) : null,
    gzip: compressible ? zlib.gzipSync(raw, { level: 9 }) : null
  };
  if (assetCache.size >= MAX_CACHE_ENTRIES) assetCache.delete(assetCache.keys().next().value);
  assetCache.set(file, entry);
  return entry;
}


function etagMatches(header, etag) {
  return String(header).split(",").some((part) => {
    const v = part.trim();
    return v === "*" || v.replace(/^W\//, "") === etag;
  });
}

function sendFile(req, res, file, { status = 200, cache: cacheControl = "no-cache" } = {}) {
  const ext = path.extname(file).toLowerCase();
  const type = MIME[ext] || "application/octet-stream";
  let stat;
  try { stat = fs.statSync(file); } catch { return false; }
  if (!stat.isFile()) return false;

  // Large non-compressible files are streamed instead of buffered.
  if (!COMPRESSIBLE.has(ext) && stat.size > BUFFER_MAX_BYTES) {
    setBaseHeaders(res);
    res.setHeader("Content-Type", type);
    res.setHeader("Content-Length", stat.size);
    res.setHeader("Cache-Control", cacheControl);
    res.setHeader("Last-Modified", stat.mtime.toUTCString());
    if (req.method === "HEAD") { res.writeHead(status); res.end(); return true; }
    res.writeHead(status, { "Content-Type": type });
    fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
    recordStatic("identity");
    return true;
  }

  let asset;
  try { asset = loadAsset(file, stat); } catch { return false; }

  setBaseHeaders(res);
  if (ext === ".html") res.setHeader("Content-Security-Policy", CSP);
  res.setHeader("Content-Type", type);
  res.setHeader("Cache-Control", cacheControl);
  res.setHeader("Last-Modified", stat.mtime.toUTCString());
  res.setHeader("ETag", asset.etag);
  if (asset.compressible) res.setHeader("Vary", "Accept-Encoding");

  const inm = req.headers["if-none-match"];
  if (inm && etagMatches(inm, asset.etag)) {
    recordStatic("not_modified");
    res.writeHead(304);
    res.end();
    return true;
  }

  let encoding = "identity";
  let body = asset.raw;
  if (asset.compressible) {
    const wanted = negotiateEncoding(req.headers["accept-encoding"]);
    if (wanted === "br" && asset.br) { encoding = "br"; body = asset.br; }
    else if (wanted === "gzip" && asset.gzip) { encoding = "gzip"; body = asset.gzip; }
  }
  if (encoding !== "identity") res.setHeader("Content-Encoding", encoding);
  res.setHeader("Content-Length", body.length);
  recordStatic(encoding);
  if (req.method === "HEAD") { res.writeHead(status); res.end(); return true; }
  res.writeHead(status);
  res.end(body);
  return true;
}

export function serveStatic(req, res, pathname) {
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  const target = safeResolve(pathname === "/" ? "/index.html" : pathname);
  if (!target) return false;
  if (fs.existsSync(target) && fs.statSync(target).isFile()) {
    const ext = path.extname(target).toLowerCase();
    const cache = [".svg", ".png", ".jpg", ".webp", ".woff2", ".ico"].includes(ext) ? "public, max-age=86400" : "no-cache";
    return sendFile(req, res, target, { cache });
  }
  // SPA fallback for extension-less routes (hash routing never reaches here, but direct paths do).
  if (!path.extname(pathname)) {
    return sendFile(req, res, path.join(PUBLIC_DIR, "index.html"));
  }
  return false;
}
