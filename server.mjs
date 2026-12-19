// ArchCore · Architecture Discipline Agents — zero-dependency Node.js server.

import http from "node:http";
import { Router, sendJson, sendError, setBaseHeaders, clientIp } from "./lib/http.mjs";
import { serveStatic } from "./lib/static.mjs";
import { checkDatabase } from "./lib/db/postgres.mjs";
import { registerRoutes } from "./lib/api.mjs";
import { ensureOwner, usesDefaultOwnerPassword } from "./lib/auth.mjs";
import { initializeAuthRuntime, storageDriver } from "./lib/auth-runtime.mjs";
import { initAutoCases, startAutoCaseScheduler, stopAutoCaseScheduler } from "./lib/case-autogen.mjs";
import { initCustomCases } from "./lib/custom-cases.mjs";
import { assertPostgresManagedCasesReady } from "./lib/case-storage-runtime.mjs";
import { initCourses } from "./lib/courses-overrides.mjs";
import { assertPostgresCoursesReady } from "./lib/course-storage-runtime.mjs";
import { initLinks } from "./lib/links.mjs";
import { initMcpSkills } from "./lib/mcp-skills.mjs";
import { initRuntimeSettings } from "./lib/runtime-settings.mjs";
import { nvidiaConfig } from "./lib/nvidia.mjs";
import { log } from "./lib/log.mjs";
import {
  beginRequest, initTelemetry, shutdownTelemetry, metricsConfig, metricsAuthorized,
  renderMetrics, slowRequestMs
} from "./lib/telemetry.mjs";

const PORT = Number.parseInt(process.env.PORT || "4173", 10);
const HOST = process.env.HOST || "0.0.0.0";

if (storageDriver() === "json") ensureOwner();
await initRuntimeSettings();
await initializeAuthRuntime();
await assertPostgresManagedCasesReady();
await assertPostgresCoursesReady();
const otelExporter = initTelemetry();
const router = registerRoutes(new Router());
const customRestored = await initCustomCases();
const coursesRestored = await initCourses();
const linksRestored = await initLinks();
const autoRestored = await initAutoCases();
const autoStatus = await startAutoCaseScheduler();
const mcpStatus = await initMcpSkills();

function apiNotFound(res, methodNotAllowed) {
  if (methodNotAllowed) sendJson(res, 405, { success: false, error: "METHOD_NOT_ALLOWED", message: "Method not allowed for this endpoint." });
  else sendJson(res, 404, { success: false, error: "NOT_FOUND", message: "API endpoint not found." });
}

const server = http.createServer(async (req, res) => {
  const started = Date.now();
  const tctx = beginRequest(req, res);
  setBaseHeaders(res);

  let url;
  try {
    url = new URL(req.url || "/", "http://localhost");
  } catch {
    tctx.route = "bad_request";
    sendJson(res, 400, { success: false, error: "BAD_REQUEST", message: "Malformed request URL." });
    return;
  }
  const pathname = url.pathname;

  // Liveness is process-only; readiness also verifies the configured persistence backend.
  if ((req.method === "GET" || req.method === "HEAD") && pathname === "/healthz") {
    tctx.route = pathname;
    tctx.path = pathname;
    sendJson(res, 200, { success: true, status: "ok", service: "archcore", time: new Date().toISOString() });
    return;
  }
  if ((req.method === "GET" || req.method === "HEAD") && pathname === "/readyz") {
    tctx.route = pathname;
    tctx.path = pathname;
    const driver = storageDriver();
    try {
      const database = driver === "postgres" ? await checkDatabase() : null;
      if (driver !== "json" && driver !== "postgres") throw new Error(`Unsupported storage driver: ${driver}`);
      sendJson(res, 200, {
        success: true, status: "ready", service: "archcore", storage: driver,
        ...(database ? { database: database.database } : {}),
        time: new Date().toISOString()
      });
    } catch (err) {
      log.error("readiness", "dependency check failed", { storage: driver, error: err.message });
      sendJson(res, 503, { success: false, status: "not_ready", service: "archcore", storage: driver, error: "PERSISTENCE_UNAVAILABLE" });
    }
    return;
  }

  // Prometheus metrics (opt-out with ARCHCORE_METRICS=off; optional bearer token).
  if ((req.method === "GET" || req.method === "HEAD") && pathname === "/metrics") {
    tctx.route = "/metrics";
    tctx.path = "/metrics";
    const cfg = metricsConfig();
    if (!cfg.enabled) {
      sendJson(res, 404, { success: false, error: "NOT_FOUND", message: "Resource not found." });
      return;
    }
    if (!metricsAuthorized(req, cfg.token)) {
      sendJson(res, 401, { success: false, error: "UNAUTHORIZED", message: "Metrics token required." });
      return;
    }
    const body = renderMetrics();
    res.writeHead(200, {
      "Content-Type": "text/plain; version=0.0.4; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Length": Buffer.byteLength(body)
    });
    res.end(req.method === "HEAD" ? undefined : body);
    return;
  }

  if (pathname === "/api" || pathname.startsWith("/api/")) {
    const { handler, params, methodNotAllowed, route } = router.match(req.method, pathname);
    tctx.route = route || (methodNotAllowed ? "method_not_allowed" : "unmatched");
    tctx.path = pathname;
    if (!handler) { apiNotFound(res, methodNotAllowed); return; }
    try {
      const ctx = { req, res, params, url, query: url.searchParams, ip: clientIp(req) };
      const out = await handler(ctx);
      if (out !== undefined && !res.writableEnded) sendJson(res, 200, out, {}, { acceptEncoding: req.headers["accept-encoding"], compress: out.success !== false });
    } catch (err) {
      if (res.headersSent) {
        log.error("api", "error after headers sent", { method: req.method, path: pathname, error: err.message, reqId: tctx.id });
        if (!res.writableEnded) res.end();
      } else {
        if (!(err && err.code && err.status && err.status < 500)) {
          log.error("api", "unhandled error", { method: req.method, path: pathname, error: err && err.message ? err.message : String(err), reqId: tctx.id });
        }
        sendError(res, err);
      }
    }
    if (!pathname.includes("/generate_stream")) {
      const ms = Date.now() - started;
      const slow = ms >= slowRequestMs();
      const line = `${req.method} ${pathname} ${res.statusCode} ${ms}ms${slow ? " (slow)" : ""}`;
      const meta = { method: req.method, path: pathname, status: res.statusCode, ms, reqId: tctx.id, ...(slow ? { slow: true } : {}) };
      if (res.statusCode >= 500) log.error("http", line, meta);
      else if (res.statusCode >= 400 || slow) log.warn("http", line, meta);
      else log.info("http", line, meta);
    }
    return;
  }

  if (req.method === "GET" || req.method === "HEAD") {
    tctx.route = "static";
    if (serveStatic(req, res, pathname)) return;
  }
  tctx.route = "not_found";
  sendJson(res, 404, { success: false, error: "NOT_FOUND", message: "Resource not found." });
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`[server] port ${PORT} is already in use. Set PORT to another value, e.g. PORT=4174 node server.mjs`);
  } else {
    console.error("[server] error:", err);
  }
  process.exitCode = 1;
});

server.listen(PORT, HOST, () => {
  const ai = nvidiaConfig();
  let aiHost = "";
  try { aiHost = new URL(ai.baseUrl).host; } catch { aiHost = ai.baseUrl; }
  const aiLine = ai.enabled
    ? `NVIDIA NIM model "${ai.model}" via ${aiHost}`
    : `local deterministic engines (${ai.reason === "disabled_by_config" ? "ARCHCORE_AI_ENABLED=off" : "set NVIDIA_API_KEY to enable NVIDIA models"})`;
  console.log(`\n  ArchCore · 建築學科智能體平台 is running`);
  console.log(`  ➜  Local:   http://localhost:${PORT}/`);
  console.log(`  ➜  Health:  http://localhost:${PORT}/api/health (or /healthz)`);
  console.log(`  ➜  Owner:   username "owner" (bootstrap password configured via ARCHCORE_OWNER_PASSWORD)`);
  if (usesDefaultOwnerPassword()) console.log(`  ⚠  ARCHCORE_OWNER_PASSWORD is not set — change the default owner password before exposing this server publicly.`);
  console.log(`  ➜  AI:      ${aiLine}`);
  console.log(`  ➜  Cases:   ${autoStatus.totalCases} cases; auto-growth ${autoStatus.enabled ? `on (every ${autoStatus.intervalMin} min, ${autoStatus.remaining} in pool)` : "off"}${autoRestored.restored ? `, restored ${autoRestored.restored}` : ""}${customRestored.restored ? `, ${customRestored.restored} custom` : ""}`);
  console.log(`  ➜  Courses: ${coursesRestored.total} in the ArchWeave curriculum${coursesRestored.overrides ? ` (${coursesRestored.added} added, ${coursesRestored.edited} edited, ${coursesRestored.deleted} deleted${coursesRestored.importantCustomized ? ", custom key-course list" : ""})` : " (built-in)"}`);
  console.log(`  ➜  MCP:     ${mcpStatus.total} skill(s) (${mcpStatus.builtin} built-in, ${mcpStatus.custom} custom), ${mcpStatus.tools} tool(s)`);
  const mCfg = metricsConfig();
  const metricsNote = mCfg.enabled ? (mCfg.token ? "token required" : "open") : "disabled (ARCHCORE_METRICS=off)";
  console.log(`  ➜  Metrics: http://localhost:${PORT}/metrics (${metricsNote})${otelExporter ? ` · OTLP traces → ${otelExporter.display}` : ""}\n`);
});

function shutdown() {
  console.log("\n[server] shutting down…");
  stopAutoCaseScheduler();
  server.close(async () => { await shutdownTelemetry(); process.exit(0); });
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
