// Self-contained test for performance + observability features:
//   - static serving: brotli/gzip negotiation, Vary, ETag → 304, CSP kept on compressed HTML
//   - X-Request-Id echo/generation, W3C traceparent propagation
//   - GET /metrics (Prometheus text): auth token, counters, histograms, route templates
//   - OTLP/HTTP JSON span export to a local mock collector (headers, resource, attributes)
//   - structured http logs carry reqId and never leak tokens/secrets
// Spawns its own servers on an isolated port and temp data dir (ARCHCORE_DATA_DIR).
// Usage: node tests/smoke-observability.mjs

import { spawn } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Ports 4184-4186: clear of the other smoke tests and of the WHATWG fetch "bad port" list (e.g. 4190).
const BASE_PORT = Number(process.env.ARCHCORE_TEST_PORT || 4184);
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "archcore-obs-"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const METRICS_TOKEN = "metrics-secret-abc123";
const OTEL_HEADER_SECRET = "otel-secret-xyz789";

let failed = 0;
let checks = 0;
const check = (label, cond, extra = "") => {
  checks += 1;
  if (cond) console.log("  ok  ", label);
  else { failed += 1; console.log("  FAIL", label, extra); }
};

// Raw HTTP request (no auto-decompression) so headers and bytes are checked as sent.
function raw(port, method, urlPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: urlPath, method, headers: { "Accept-Encoding": "identity", ...headers } }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
    req.end();
  });
}

async function j(port, method, urlPath, body, token, headers = {}) {
  const r = await fetch(`http://127.0.0.1:${port}${urlPath}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined
  });
  const ct = r.headers.get("content-type") || "";
  const data = ct.includes("json") ? await r.json() : await r.text();
  return { status: r.status, data, headers: r.headers };
}

function startServer(port, extraEnv) {
  const child = spawn(process.execPath, ["server.mjs"], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(port), HOST: "127.0.0.1",
      ARCHCORE_DATA_DIR: DATA_DIR, ARCHCORE_OWNER_PASSWORD: "test-owner-pass",
      ARCHCORE_AI_ENABLED: "off", ARCHCORE_AUTO_CASES: "off", ...extraEnv
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let out = "";
  child.stdout.on("data", (d) => { out += d.toString(); });
  child.stderr.on("data", (d) => { out += d.toString(); });
  return { child, port, out: () => out };
}

async function waitUp(srv) {
  for (let i = 0; i < 100; i += 1) {
    if (srv.child.exitCode !== null) throw new Error("server exited early: " + srv.out().slice(-400));
    try { const r = await fetch(`http://127.0.0.1:${srv.port}/healthz`); if (r.ok) return; } catch { /* not up yet */ }
    await sleep(100);
  }
  throw new Error("server did not start in time");
}

async function stopServer(srv) {
  if (!srv || srv.child.exitCode !== null) return;
  srv.child.kill("SIGTERM");
  for (let i = 0; i < 40 && srv.child.exitCode === null; i += 1) await sleep(100);
  if (srv.child.exitCode === null) srv.child.kill("SIGKILL");
  await sleep(120);
}

// Mock OTLP collector.
const collected = [];
const collector = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    collected.push({ url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString("utf8") });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end("{}");
  });
});
await new Promise((r) => collector.listen(0, "127.0.0.1", r));
const COLLECTOR_PORT = collector.address().port;

const allSpans = () => collected.flatMap((c) => {
  try {
    const payload = JSON.parse(c.body);
    return (payload.resourceSpans || []).flatMap((rs) => (rs.scopeSpans || []).flatMap((ss) => ss.spans || []));
  } catch { return []; }
});
const attr = (span, key) => {
  const a = (span.attributes || []).find((x) => x.key === key);
  return a && a.value ? (a.value.stringValue ?? a.value.intValue ?? a.value.boolValue) : undefined;
};
const metricValue = (text, series) => {
  const line = text.split("\n").find((l) => l.startsWith(series + " "));
  return line ? Number.parseFloat(line.slice(series.length + 1)) : NaN;
};

console.log("Observability smoke test on ports", BASE_PORT, "data:", DATA_DIR);

let srvA = null;
let srvB = null;
let srvC = null;
try {
  srvA = startServer(BASE_PORT, {
    ARCHCORE_METRICS_TOKEN: METRICS_TOKEN,
    ARCHCORE_OTEL_ENDPOINT: `http://127.0.0.1:${COLLECTOR_PORT}/v1/traces`,
    ARCHCORE_OTEL_HEADERS: `X-Col-Token=${OTEL_HEADER_SECRET}, X-Tenant=obs-test`,
    ARCHCORE_OTEL_SERVICE_NAME: "archcore-obs-test",
    ARCHCORE_OTEL_FLUSH_MS: "100"
  });
  await waitUp(srvA);
  const P = BASE_PORT;

  // ── A. Static compression + ETag revalidation ────────────────────────────
  const appJs = fs.readFileSync(path.join(ROOT, "public/js/app.js"));
  let r = await raw(P, "GET", "/js/app.js", { "Accept-Encoding": "br, gzip" });
  check("static: br negotiated when offered", r.status === 200 && r.headers["content-encoding"] === "br" && r.headers.vary === "Accept-Encoding", JSON.stringify(r.headers));
  check("static: br payload decompresses to the source file", zlib.brotliDecompressSync(r.body).equals(appJs));
  check("static: compressed Content-Length matches body and shrinks transfer", Number(r.headers["content-length"]) === r.body.length && r.body.length < appJs.length, `${r.body.length} vs ${appJs.length}`);
  check("static: ETag + Last-Modified + Cache-Control on JS", /^".+"$/.test(r.headers.etag || "") && Boolean(r.headers["last-modified"]) && r.headers["cache-control"] === "no-cache", JSON.stringify(r.headers));
  const appEtag = r.headers.etag;

  r = await raw(P, "GET", "/js/app.js", { "Accept-Encoding": "gzip" });
  check("static: gzip negotiated when br not offered", r.status === 200 && r.headers["content-encoding"] === "gzip" && zlib.gunzipSync(r.body).equals(appJs), JSON.stringify(r.headers));

  r = await raw(P, "GET", "/js/app.js", { "Accept-Encoding": "gzip, br;q=0.4" });
  check("static: Accept-Encoding q-values respected (gzip wins)", r.headers["content-encoding"] === "gzip", JSON.stringify(r.headers));

  r = await raw(P, "GET", "/js/app.js", { "Accept-Encoding": "identity" });
  check("static: identity served uncompressed", r.status === 200 && !r.headers["content-encoding"] && r.body.equals(appJs), JSON.stringify(r.headers));
  check("static: Vary still advertised for cache correctness", r.headers.vary === "Accept-Encoding");

  r = await raw(P, "GET", "/css/landing.css", { "Accept-Encoding": "br" });
  const cssEtag = r.headers.etag;
  const cssBrLen = r.body.length;
  check("static: CSS served brotli with ETag", r.status === 200 && r.headers["content-encoding"] === "br" && /^".+"$/.test(cssEtag || ""), JSON.stringify(r.headers));
  r = await raw(P, "GET", "/css/landing.css", { "Accept-Encoding": "br", "If-None-Match": cssEtag });
  check("static: If-None-Match → 304 with empty body", r.status === 304 && r.body.length === 0 && r.headers.etag === cssEtag && r.headers.vary === "Accept-Encoding", `${r.status} ${JSON.stringify(r.headers)}`);
  r = await raw(P, "GET", "/css/landing.css", { "Accept-Encoding": "br", "If-None-Match": `W/${cssEtag}` });
  check("static: weak ETag comparison also → 304", r.status === 304, String(r.status));
  r = await raw(P, "GET", "/css/landing.css", { "Accept-Encoding": "br", "If-None-Match": '"stale-etag"' });
  check("static: stale ETag → full 200 response", r.status === 200 && r.body.length === cssBrLen, String(r.status));

  r = await raw(P, "HEAD", "/css/landing.css", { "Accept-Encoding": "br" });
  check("static: HEAD reports negotiated encoding + length without a body", r.status === 200 && r.headers["content-encoding"] === "br" && Number(r.headers["content-length"]) === cssBrLen && r.body.length === 0, JSON.stringify(r.headers));

  r = await raw(P, "GET", "/", { "Accept-Encoding": "br" });
  const html = zlib.brotliDecompressSync(r.body).toString("utf8");
  check("static: index.html brotli-compressed with CSP intact", r.status === 200 && r.headers["content-encoding"] === "br" &&
    /script-src 'self'/.test(r.headers["content-security-policy"] || "") && /frame-ancestors 'none'/.test(r.headers["content-security-policy"] || "") &&
    html.includes("<!doctype html>") && html.includes("/js/app.js"), JSON.stringify(r.headers));

  r = await raw(P, "GET", "/favicon.svg", { "Accept-Encoding": "br" });
  check("static: SVG gets brotli, an ETag and a 1-day public cache", r.status === 200 && r.headers["content-encoding"] === "br" && /^".+"$/.test(r.headers.etag || "") &&
    r.headers["cache-control"] === "public, max-age=86400" && r.headers["content-type"] === "image/svg+xml", JSON.stringify(r.headers));

  r = await raw(P, "GET", "/does-not-exist.js", { "Accept-Encoding": "br" });
  check("static: missing asset → 404 JSON with X-Request-Id", r.status === 404 && /^[0-9a-f-]{36}$/.test(r.headers["x-request-id"] || "") && JSON.parse(r.body.toString()).error === "NOT_FOUND", JSON.stringify(r.headers));

  // ── B. Request IDs ───────────────────────────────────────────────────────
  r = await raw(P, "GET", "/healthz", { "X-Request-Id": "obs-test-req-0001" });
  check("request id: valid incoming X-Request-Id is echoed", r.status === 200 && r.headers["x-request-id"] === "obs-test-req-0001", JSON.stringify(r.headers));
  r = await raw(P, "GET", "/healthz", { "X-Request-Id": "bad id!" });
  check("request id: invalid incoming id is replaced by a UUID", /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(r.headers["x-request-id"] || ""), JSON.stringify(r.headers));

  // ── C. Trace propagation + span export ───────────────────────────────────
  const TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736";
  const PARENT_ID = "00f067aa0ba902b7";
  r = await raw(P, "GET", "/api/health", { traceparent: `00-${TRACE_ID}-${PARENT_ID}-01`, "X-Request-Id": "obs-trace-req-0001" });
  check("trace: API health responds with echoed request id", r.status === 200 && r.headers["x-request-id"] === "obs-trace-req-0001", JSON.stringify(r.headers));
  r = await raw(P, "GET", "/api/legacy/cases/obs-probe-123");
  const probeRouteStatus = r.status;
  await raw(P, "GET", "/js/views/about.js", { "Accept-Encoding": "gzip" });
  await sleep(450);

  const spans = allSpans();
  const traceSpan = spans.find((s) => attr(s, "archcore.request_id") === "obs-trace-req-0001");
  check("trace: OTLP/JSON batch delivered to the collector", collected.length >= 1 && collected.every((c) => c.url === "/v1/traces" && String(c.headers["content-type"]).includes("application/json")), `batches=${collected.length}`);
  check("trace: configured ARCHCORE_OTEL_HEADERS are sent (and were not logged)", collected.some((c) => c.headers["x-col-token"] === OTEL_HEADER_SECRET && c.headers["x-tenant"] === "obs-test"), JSON.stringify(collected[0] ? collected[0].headers : {}));
  check("trace: span inherits traceId + parentSpanId from traceparent", Boolean(traceSpan) && traceSpan.traceId === TRACE_ID && traceSpan.parentSpanId === PARENT_ID && /^[0-9a-f]{16}$/.test(traceSpan.spanId) && traceSpan.name === "GET /api/health" && traceSpan.kind === 2, JSON.stringify(traceSpan || {}).slice(0, 300));
  check("trace: span attributes carry method/route/status/path/request id", Boolean(traceSpan) && attr(traceSpan, "http.request.method") === "GET" && attr(traceSpan, "http.route") === "/api/health" && String(attr(traceSpan, "http.response.status_code")) === "200" && attr(traceSpan, "url.path") === "/api/health" && attr(traceSpan, "archcore.request_id") === "obs-trace-req-0001", JSON.stringify(traceSpan || {}).slice(0, 400));
  check("trace: span has valid start/end nanosecond timestamps", Boolean(traceSpan) && /^\d{19,}$/.test(traceSpan.startTimeUnixNano) && /^\d{19,}$/.test(traceSpan.endTimeUnixNano) && BigInt(traceSpan.endTimeUnixNano) >= BigInt(traceSpan.startTimeUnixNano));
  let resourceAttrs = [];
  try { resourceAttrs = JSON.parse(collected[0].body).resourceSpans[0].resource.attributes; } catch { /* checked above */ }
  const rattr = (k) => { const a = resourceAttrs.find((x) => x.key === k); return a && a.value ? a.value.stringValue : undefined; };
  check("trace: resource attributes identify the service", rattr("service.name") === "archcore-obs-test" && rattr("telemetry.sdk.language") === "nodejs" && rattr("service.version") === "1.0.0", JSON.stringify(resourceAttrs).slice(0, 200));
  const caseSpan = spans.find((s) => attr(s, "url.path") === "/api/legacy/cases/obs-probe-123");
  check("trace: spans use route templates, never raw parameter values", Boolean(caseSpan) && caseSpan.name === "GET /api/legacy/cases/:id" && attr(caseSpan, "http.route") === "/api/legacy/cases/:id" && String(attr(caseSpan, "http.response.status_code")) === String(probeRouteStatus), JSON.stringify(caseSpan || {}).slice(0, 260));
  const staticSpan = spans.find((s) => s.name === "GET static");
  check("trace: static file requests are traced as GET static", Boolean(staticSpan) && /^[0-9a-f]{32}$/.test(staticSpan.traceId) && attr(staticSpan, "url.path") === "static", JSON.stringify(staticSpan || {}).slice(0, 240));
  const notFoundApi = await raw(P, "GET", "/api/nope/nope", { "X-Request-Id": "obs-unmatched-0001" });
  await sleep(350);
  const unmatchedSpan = allSpans().find((s) => attr(s, "archcore.request_id") === "obs-unmatched-0001");
  check("trace: 404 API span labelled unmatched with status 404 (4xx stays non-error per HTTP semconv)", notFoundApi.status === 404 && Boolean(unmatchedSpan) && unmatchedSpan.name === "GET unmatched" &&
    String(attr(unmatchedSpan, "http.response.status_code")) === "404" && attr(unmatchedSpan, "url.path") === "/api/nope/nope" && !(unmatchedSpan.status && unmatchedSpan.status.code === 2), JSON.stringify(unmatchedSpan || {}).slice(0, 260));

  // ── D. Metrics endpoint ──────────────────────────────────────────────────
  r = await raw(P, "GET", "/metrics");
  check("metrics: token protected → 401 without credentials", r.status === 401 && JSON.parse(r.body.toString()).error === "UNAUTHORIZED", `${r.status} ${r.body.toString().slice(0, 120)}`);
  r = await raw(P, "GET", "/metrics", { Authorization: "Bearer wrong-token" });
  check("metrics: wrong bearer token → 401", r.status === 401, String(r.status));
  r = await raw(P, "GET", "/metrics", { Authorization: `Bearer ${METRICS_TOKEN}` });
  const mt = r.body.toString("utf8");
  check("metrics: correct bearer token → 200 Prometheus text", r.status === 200 && /^text\/plain; version=0\.0\.4/.test(r.headers["content-type"] || "") && r.headers["cache-control"] === "no-store", `${r.status} ${r.headers["content-type"]}`);
  check("metrics: exposes request counter for health + route templates", metricValue(mt, 'archcore_http_requests_total{method="GET",route="/healthz",status="200"}') >= 3 &&
    metricValue(mt, 'archcore_http_requests_total{method="GET",route="/api/health",status="200"}') >= 1 &&
    metricValue(mt, 'archcore_http_requests_total{method="GET",route="/api/legacy/cases/:id",status="' + probeRouteStatus + '"}') >= 1 &&
    metricValue(mt, 'archcore_http_requests_total{method="GET",route="unmatched",status="404"}') >= 1, mt.split("\n").filter((l) => l.startsWith("archcore_http_requests_total")).slice(0, 8).join(" | ").slice(0, 400));
  check("metrics: raw parameter values never become label values", !mt.includes("obs-probe-123"));
  const histCount = metricValue(mt, 'archcore_http_request_duration_seconds_count{method="GET",route="/api/health"}');
  const histInf = metricValue(mt, 'archcore_http_request_duration_seconds_bucket{method="GET",route="/api/health",le="+Inf"}');
  const histSum = metricValue(mt, 'archcore_http_request_duration_seconds_sum{method="GET",route="/api/health"}');
  const histLe = metricValue(mt, 'archcore_http_request_duration_seconds_bucket{method="GET",route="/api/health",le="0.005"}');
  check("metrics: histogram has +Inf bucket == count, monotonic buckets and a sum", histCount >= 1 && histInf === histCount && histSum >= 0 && histLe <= histInf &&
    /# TYPE archcore_http_request_duration_seconds histogram/.test(mt), `count=${histCount} inf=${histInf} sum=${histSum}`);
  check("metrics: static encoding counters recorded (br/gzip/identity/304)", metricValue(mt, 'archcore_static_responses_total{encoding="br"}') >= 3 && metricValue(mt, 'archcore_static_responses_total{encoding="gzip"}') >= 1 &&
    metricValue(mt, 'archcore_static_responses_total{encoding="identity"}') >= 1 && metricValue(mt, 'archcore_static_responses_total{encoding="not_modified"}') >= 1, mt.split("\n").filter((l) => l.startsWith("archcore_static")).join(" | "));
  check("metrics: log totals by level and process gauges present", metricValue(mt, 'archcore_log_entries_total{level="info"}') >= 1 &&
    metricValue(mt, "archcore_process_resident_memory_bytes") > 0 && metricValue(mt, "archcore_process_uptime_seconds") > 0 && metricValue(mt, "archcore_process_start_time_seconds") > 1700000000 &&
    metricValue(mt, "archcore_nodejs_heap_used_bytes") > 0);
  check("metrics: OTLP exported span counter advanced", metricValue(mt, "archcore_otel_spans_exported_total") >= 3 && metricValue(mt, "archcore_otel_spans_failed_total") === 0, `exported=${metricValue(mt, "archcore_otel_spans_exported_total")}`);
  check("metrics: HELP/TYPE lines well-formed and every sample parses", mt.split("\n").filter(Boolean).every((l) => l.startsWith("#") || /^[a-z_]+(\{[^}]*\})? -?[0-9.eE+-]+$/.test(l)));
  r = await raw(P, "HEAD", "/metrics", { Authorization: `Bearer ${METRICS_TOKEN}` });
  check("metrics: HEAD returns headers only", r.status === 200 && r.body.length === 0 && Number(r.headers["content-length"]) > 0, JSON.stringify(r.headers));
  r = await raw(P, "GET", "/metrics", { "X-Metrics-Token": METRICS_TOKEN });
  check("metrics: X-Metrics-Token header is accepted as well", r.status === 200, String(r.status));
  r = await raw(P, "GET", "/metrics", { Authorization: `Bearer ${METRICS_TOKEN}` });
  const mt2 = r.body.toString("utf8");
  check("metrics: scrapes are counted themselves (200 with token, 401 without)", metricValue(mt2, 'archcore_http_requests_total{method="GET",route="/metrics",status="200"}') >= 1 &&
    metricValue(mt2, 'archcore_http_requests_total{method="GET",route="/metrics",status="401"}') >= 2 &&
    metricValue(mt2, 'archcore_http_requests_total{method="HEAD",route="/metrics",status="200"}') === 1,
    mt2.split("\n").filter((l) => l.includes('route="/metrics"')).join(" | ").slice(0, 300));

  // ── E. Structured logs: reqId + no secret leakage ────────────────────────
  const login = await j(P, "POST", "/api/legacy/auth/login", { username: "owner", password: "test-owner-pass" });
  const owner = login.data && login.data.token;
  check("logs: owner login works for the log viewer", login.status === 200 && Boolean(owner), String(login.status));
  r = await raw(P, "GET", "/api/health", { "X-Request-Id": "obs-log-req-0001" });
  const logsRes = await j(P, "GET", "/api/admin/logs?category=http&limit=20", null, owner);
  const items = (logsRes.data && logsRes.data.items) || [];
  const entry = items.find((e) => e.meta && e.meta.reqId === "obs-log-req-0001");
  check("logs: http entries carry reqId matching the response X-Request-Id", Boolean(entry) && entry.meta.path === "/api/health" && entry.meta.status === 200 && typeof entry.meta.ms === "number", JSON.stringify(items[0] || {}).slice(0, 240));
  const allLogs = await j(P, "GET", "/api/admin/logs?limit=500", null, owner);
  const rawLogs = JSON.stringify(allLogs.data);
  check("logs: telemetry startup entry names the collector but no secrets leak", rawLogs.includes("OpenTelemetry OTLP trace export enabled") && rawLogs.includes(`127.0.0.1:${COLLECTOR_PORT}/v1/traces`) &&
    !rawLogs.includes(OTEL_HEADER_SECRET) && !rawLogs.includes(METRICS_TOKEN) && !rawLogs.includes("X-Col-Token"), rawLogs.slice(0, 160));

  // ── F. Second server: default /metrics is open, no OTLP configured ───────
  const PORT_B = BASE_PORT + 1;
  srvB = startServer(PORT_B, {});
  await waitUp(srvB);
  r = await raw(PORT_B, "GET", "/metrics");
  check("metrics: open when ARCHCORE_METRICS_TOKEN is unset", r.status === 200 && r.body.toString().includes("archcore_http_requests_total"), String(r.status));
  r = await raw(PORT_B, "GET", "/healthz");
  check("request id: generated UUID when the client sends none", /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(r.headers["x-request-id"] || ""), JSON.stringify(r.headers));
  check("telemetry: without ARCHCORE_OTEL_ENDPOINT no 'OTLP trace export enabled' log is emitted", !/OTLP trace export enabled/.test(srvB.out()));
  check("startup banner: metrics + traces line printed", /Metrics: http:\/\/localhost:\d+\/metrics/.test(srvB.out()), srvB.out().slice(-400));

  // ── G. Third server: metrics can be disabled ─────────────────────────────
  const PORT_C = BASE_PORT + 2;
  srvC = startServer(PORT_C, { ARCHCORE_METRICS: "off" });
  await waitUp(srvC);
  r = await raw(PORT_C, "GET", "/metrics");
  check("metrics: ARCHCORE_METRICS=off → 404 NOT_FOUND", r.status === 404 && JSON.parse(r.body.toString()).error === "NOT_FOUND", String(r.status));
  check("startup banner: disabled metrics are reported", /metrics \(disabled/.test(srvC.out()), srvC.out().slice(-300));
} catch (err) {
  failed += 1;
  console.log("  FAIL unexpected error:", err && err.stack ? err.stack : err);
} finally {
  await stopServer(srvA);
  await stopServer(srvB);
  await stopServer(srvC);
  await new Promise((r) => collector.close(r));
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch { /* best effort */ }
}

console.log(`\n${failed === 0 ? "PASS" : "FAIL"} — ${checks} checks, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
