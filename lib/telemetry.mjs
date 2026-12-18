// Request telemetry: request IDs, in-process Prometheus metrics and optional
// OpenTelemetry (OTLP/HTTP JSON) trace export. Zero dependencies.
//
// Env vars (all optional):
//   ARCHCORE_METRICS            on | off        expose GET /metrics (default: on)
//   ARCHCORE_METRICS_TOKEN      bearer token required for /metrics when set (never logged)
//   ARCHCORE_OTEL_ENDPOINT      OTLP/HTTP traces URL, e.g. http://127.0.0.1:4318/v1/traces (default: off)
//   ARCHCORE_OTEL_SERVICE_NAME  service.name resource attribute (default: archcore)
//   ARCHCORE_OTEL_HEADERS       extra export headers "k=v,k2=v2" (never logged)
//   ARCHCORE_OTEL_SAMPLE_RATIO  share of requests exported as spans, 0..1 (default: 1)
//   ARCHCORE_OTEL_FLUSH_MS      span batch flush interval in ms (default: 5000)
//   ARCHCORE_OTEL_TIMEOUT_MS    export request timeout in ms (default: 3000)
//   ARCHCORE_SLOW_REQUEST_MS    slow-request log threshold in ms (default: 1500)

import crypto from "node:crypto";
import { log, logTotals } from "./log.mjs";

export const SERVICE_VERSION = "1.0.0";

const BUCKETS_SECONDS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];
const MAX_QUEUE = 2048;
const FLUSH_BATCH = 64;
const REQUEST_ID_RE = /^[A-Za-z0-9._:-]{8,80}$/;
const TRACEPARENT_RE = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})(?:-.*)?$/;
const WARN_INTERVAL_MS = 60_000;

const startedAt = Date.now();
const httpCounters = new Map(); // method\0route\0status -> { method, route, status, count }
const durations = new Map(); // method\0route -> { method, route, count, sum, buckets[] }
const staticCounters = new Map(); // encoding -> count
let otel = null;
let otelInitialized = false;

function envNum(name, fallback, min, max) {
  const raw = String(process.env[name] ?? "").trim();
  if (!raw) return fallback;
  const n = Number.parseFloat(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function envOn(name, fallback) {
  const v = String(process.env[name] ?? "").trim().toLowerCase();
  if (!v) return fallback;
  return !(v === "off" || v === "0" || v === "false" || v === "no");
}

export function metricsConfig() {
  return { enabled: envOn("ARCHCORE_METRICS", true), token: String(process.env.ARCHCORE_METRICS_TOKEN || "") };
}

export function slowRequestMs() {
  return envNum("ARCHCORE_SLOW_REQUEST_MS", 1500, 50, 600_000);
}

export function metricsAuthorized(req, token) {
  if (!token) return true;
  const auth = String(req.headers.authorization || "");
  const supplied = /^bearer\s+/i.test(auth) ? auth.replace(/^bearer\s+/i, "").trim() : String(req.headers["x-metrics-token"] || "");
  if (!supplied) return false;
  const a = crypto.createHash("sha256").update(supplied).digest();
  const b = crypto.createHash("sha256").update(token).digest();
  return crypto.timingSafeEqual(a, b);
}

// Attaches a request id + trace context to every request and records telemetry
// when the response finishes (or the client disconnects early).
export function beginRequest(req, res) {
  const startedHr = process.hrtime.bigint();
  const startedNs = BigInt(Date.now()) * 1_000_000n; // Unix-epoch nanoseconds for OTLP timestamps
  const incoming = req.headers["x-request-id"];
  const id = typeof incoming === "string" && REQUEST_ID_RE.test(incoming) ? incoming : crypto.randomUUID();
  let traceId = crypto.randomBytes(16).toString("hex");
  let parentSpanId = "";
  let traceFlags = "01";
  const tp = req.headers.traceparent;
  if (typeof tp === "string") {
    const m = TRACEPARENT_RE.exec(tp.trim().toLowerCase());
    if (m && !/^0+$/.test(m[1]) && !/^0+$/.test(m[2])) {
      traceId = m[1];
      parentSpanId = m[2];
      traceFlags = m[3];
    }
  }
  const spanId = crypto.randomBytes(8).toString("hex");
  res.setHeader("X-Request-Id", id);
  const tctx = {
    id, traceId, spanId, parentSpanId, traceFlags, startedNs, startedHr,
    method: String(req.method || "GET").toUpperCase(),
    route: "unmatched",
    path: "",
    done: false,
    exported: false
  };
  res.on("finish", () => completeRequest(tctx, res, false));
  res.on("close", () => { if (!tctx.done) completeRequest(tctx, res, true); });
  return tctx;
}

function completeRequest(tctx, res, aborted) {
  if (tctx.done) return;
  tctx.done = true;
  const durationNs = process.hrtime.bigint() - tctx.startedHr;
  const durationMs = Number(durationNs) / 1e6;
  const endNs = tctx.startedNs + durationNs;
  const status = aborted ? 0 : (res.statusCode || 0);
  const route = tctx.route || "unmatched";
  recordHttp(tctx.method, route, status, durationMs);
  maybeQueueSpan(tctx, endNs, { status, route, aborted });
}

function recordHttp(method, route, status, durationMs) {
  const ck = `${method}\u0000${route}\u0000${status}`;
  let c = httpCounters.get(ck);
  if (!c) { c = { method, route, status, count: 0 }; httpCounters.set(ck, c); }
  c.count += 1;

  const dk = `${method}\u0000${route}`;
  let d = durations.get(dk);
  if (!d) { d = { method, route, count: 0, sum: 0, buckets: new Array(BUCKETS_SECONDS.length).fill(0) }; durations.set(dk, d); }
  const seconds = durationMs / 1000;
  d.count += 1;
  d.sum += seconds;
  for (let i = 0; i < BUCKETS_SECONDS.length; i += 1) {
    if (seconds <= BUCKETS_SECONDS[i]) d.buckets[i] += 1;
  }
}

export function recordStatic(encoding) {
  staticCounters.set(encoding, (staticCounters.get(encoding) || 0) + 1);
}

// ── OpenTelemetry (OTLP/HTTP JSON) ─────────────────────────────────────────

function parseOtelHeaders(raw) {
  const headers = {};
  for (const part of String(raw || "").split(",")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (/^[A-Za-z0-9-]+$/.test(name) && value) headers[name] = value;
  }
  return headers;
}

export function initTelemetry() {
  if (otelInitialized) return otel;
  otelInitialized = true;
  const raw = String(process.env.ARCHCORE_OTEL_ENDPOINT || "").trim();
  if (!raw) return null;
  let parsed;
  try {
    parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("unsupported protocol");
  } catch {
    log.warn("telemetry", "ARCHCORE_OTEL_ENDPOINT is not a valid http(s) URL; trace export disabled", { value: raw.slice(0, 80) });
    return null;
  }
  const flushMs = envNum("ARCHCORE_OTEL_FLUSH_MS", 5000, 100, 600_000);
  otel = {
    endpoint: parsed.toString(),
    display: parsed.origin + parsed.pathname,
    headers: parseOtelHeaders(process.env.ARCHCORE_OTEL_HEADERS),
    serviceName: String(process.env.ARCHCORE_OTEL_SERVICE_NAME || "archcore").slice(0, 80),
    sampleRatio: envNum("ARCHCORE_OTEL_SAMPLE_RATIO", 1, 0, 1),
    timeoutMs: envNum("ARCHCORE_OTEL_TIMEOUT_MS", 3000, 100, 60_000),
    queue: [],
    exported: 0,
    failed: 0,
    dropped: 0,
    lastWarnAt: 0,
    timer: null
  };
  otel.timer = setInterval(() => { flushOtel(); }, flushMs);
  if (typeof otel.timer.unref === "function") otel.timer.unref();
  log.info("telemetry", "OpenTelemetry OTLP trace export enabled", { endpoint: otel.display, service: otel.serviceName, sampleRatio: otel.sampleRatio });
  return otel;
}

function maybeQueueSpan(tctx, endNs, { status, route, aborted }) {
  if (!otel || tctx.exported) return;
  tctx.exported = true;
  if (otel.sampleRatio < 1 && Math.random() >= otel.sampleRatio) return;
  if (otel.queue.length >= MAX_QUEUE) { otel.dropped += 1; return; }
  otel.queue.push({
    traceId: tctx.traceId,
    spanId: tctx.spanId,
    parentSpanId: tctx.parentSpanId,
    name: `${tctx.method} ${route}`,
    method: tctx.method,
    route,
    path: tctx.path || route,
    status,
    aborted,
    reqId: tctx.id,
    startNs: tctx.startedNs,
    endNs
  });
  if (otel.queue.length >= FLUSH_BATCH) flushOtel();
}

function toOtlpSpan(s) {
  const attributes = [
    { key: "http.request.method", value: { stringValue: s.method } },
    { key: "http.route", value: { stringValue: s.route } },
    { key: "http.response.status_code", value: { intValue: String(s.status) } },
    { key: "url.path", value: { stringValue: s.path } },
    { key: "archcore.request_id", value: { stringValue: s.reqId } }
  ];
  if (s.aborted) attributes.push({ key: "archcore.request.aborted", value: { boolValue: true } });
  const span = {
    traceId: s.traceId,
    spanId: s.spanId,
    name: s.name,
    kind: 2,
    startTimeUnixNano: String(s.startNs),
    endTimeUnixNano: String(s.endNs),
    attributes
  };
  if (s.parentSpanId) span.parentSpanId = s.parentSpanId;
  if (s.aborted || s.status >= 500) span.status = { code: 2, message: s.aborted ? "client closed connection" : `HTTP ${s.status}` };
  return span;
}

export async function flushOtel() {
  if (!otel || otel.queue.length === 0) return { exported: 0, failed: 0 };
  const spans = otel.queue.splice(0, otel.queue.length);
  const payload = {
    resourceSpans: [{
      resource: {
        attributes: [
          { key: "service.name", value: { stringValue: otel.serviceName } },
          { key: "service.version", value: { stringValue: SERVICE_VERSION } },
          { key: "telemetry.sdk.name", value: { stringValue: "archcore-otel-lite" } },
          { key: "telemetry.sdk.language", value: { stringValue: "nodejs" } },
          { key: "process.runtime.name", value: { stringValue: "nodejs" } },
          { key: "process.runtime.version", value: { stringValue: process.version } }
        ]
      },
      scopeSpans: [{ scope: { name: "archcore", version: SERVICE_VERSION }, spans: spans.map(toOtlpSpan) }]
    }]
  };
  try {
    const r = await fetch(otel.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...otel.headers },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(otel.timeoutMs)
    });
    if (!r.ok) throw new Error(`collector responded HTTP ${r.status}`);
    otel.exported += spans.length;
    return { exported: spans.length, failed: 0 };
  } catch (err) {
    otel.failed += spans.length;
    const now = Date.now();
    if (now - otel.lastWarnAt > WARN_INTERVAL_MS) {
      otel.lastWarnAt = now;
      log.warn("telemetry", "OTLP trace export failed", { error: err && err.message ? err.message : String(err), droppedSpans: spans.length, endpoint: otel.display });
    }
    return { exported: 0, failed: spans.length };
  }
}

export async function shutdownTelemetry() {
  if (!otel) return;
  if (otel.timer) { clearInterval(otel.timer); otel.timer = null; }
  await flushOtel();
}

// ── Prometheus text exposition ─────────────────────────────────────────────

function escLabel(v) {
  return String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
}

function metricNum(n) {
  return Number.isFinite(n) ? String(Math.round(n * 1e6) / 1e6) : "0";
}

export function renderMetrics() {
  const lines = [];
  const push = (s) => lines.push(s);

  push("# HELP archcore_http_requests_total Total HTTP requests handled, by method, route and status.");
  push("# TYPE archcore_http_requests_total counter");
  const reqs = [...httpCounters.values()].sort((a, b) => `${a.route}|${a.method}|${a.status}`.localeCompare(`${b.route}|${b.method}|${b.status}`));
  for (const c of reqs) {
    push(`archcore_http_requests_total{method="${escLabel(c.method)}",route="${escLabel(c.route)}",status="${escLabel(c.status)}"} ${c.count}`);
  }

  push("# HELP archcore_http_request_duration_seconds HTTP request latency in seconds.");
  push("# TYPE archcore_http_request_duration_seconds histogram");
  const durs = [...durations.values()].sort((a, b) => `${a.route}|${a.method}`.localeCompare(`${b.route}|${b.method}`));
  for (const d of durs) {
    const labels = `method="${escLabel(d.method)}",route="${escLabel(d.route)}"`;
    let cum = 0;
    for (let i = 0; i < BUCKETS_SECONDS.length; i += 1) {
      cum += d.buckets[i];
      push(`archcore_http_request_duration_seconds_bucket{${labels},le="${BUCKETS_SECONDS[i]}"} ${cum}`);
    }
    push(`archcore_http_request_duration_seconds_bucket{${labels},le="+Inf"} ${d.count}`);
    push(`archcore_http_request_duration_seconds_sum{${labels}} ${metricNum(d.sum)}`);
    push(`archcore_http_request_duration_seconds_count{${labels}} ${d.count}`);
  }

  push("# HELP archcore_static_responses_total Static file responses by negotiated Content-Encoding (not_modified = 304).");
  push("# TYPE archcore_static_responses_total counter");
  for (const [enc, n] of [...staticCounters.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    push(`archcore_static_responses_total{encoding="${escLabel(enc)}"} ${n}`);
  }

  push("# HELP archcore_log_entries_total Log entries written since start, by level.");
  push("# TYPE archcore_log_entries_total counter");
  for (const [lvl, n] of Object.entries(logTotals())) push(`archcore_log_entries_total{level="${escLabel(lvl)}"} ${n}`);

  const mem = process.memoryUsage();
  push("# HELP archcore_process_start_time_seconds Process start time since the Unix epoch in seconds.");
  push("# TYPE archcore_process_start_time_seconds gauge");
  push(`archcore_process_start_time_seconds ${startedAt / 1000}`);
  push("# HELP archcore_process_uptime_seconds Process uptime in seconds.");
  push("# TYPE archcore_process_uptime_seconds gauge");
  push(`archcore_process_uptime_seconds ${metricNum(process.uptime())}`);
  push("# HELP archcore_process_resident_memory_bytes Resident memory size in bytes.");
  push("# TYPE archcore_process_resident_memory_bytes gauge");
  push(`archcore_process_resident_memory_bytes ${mem.rss}`);
  push("# HELP archcore_nodejs_heap_used_bytes V8 heap used in bytes.");
  push("# TYPE archcore_nodejs_heap_used_bytes gauge");
  push(`archcore_nodejs_heap_used_bytes ${mem.heapUsed}`);

  push("# HELP archcore_otel_spans_exported_total Spans successfully exported via OTLP.");
  push("# TYPE archcore_otel_spans_exported_total counter");
  push(`archcore_otel_spans_exported_total ${otel ? otel.exported : 0}`);
  push("# HELP archcore_otel_spans_failed_total Spans that could not be exported via OTLP.");
  push("# TYPE archcore_otel_spans_failed_total counter");
  push(`archcore_otel_spans_failed_total ${otel ? otel.failed : 0}`);
  push("# HELP archcore_otel_spans_dropped_total Spans dropped because the export queue was full.");
  push("# TYPE archcore_otel_spans_dropped_total counter");
  push(`archcore_otel_spans_dropped_total ${otel ? otel.dropped : 0}`);
  push("");
  return lines.join("\n");
}
