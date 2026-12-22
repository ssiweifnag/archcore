import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { registerSite } from "../lib/routes/site.mjs";
import { Router, sendJson, setBaseHeaders } from "../lib/http.mjs";
import http from "node:http";

// Helper to create a test server with site routes
function createTestServer() {
  const router = new Router();
  registerSite(router);
  const server = createServer(async (req, res) => {
    setBaseHeaders(res);
    const url = new URL(req.url || "/", "http://localhost");
    const pathname = url.pathname;

    if (pathname === "/api" || pathname.startsWith("/api/")) {
      const { handler, params, methodNotAllowed, route } = router.match(req.method, pathname);
      if (!handler) {
        if (methodNotAllowed) sendJson(res, 405, { success: false, error: "METHOD_NOT_ALLOWED", message: "Method not allowed for this endpoint." });
        else sendJson(res, 404, { success: false, error: "NOT_FOUND", message: "API endpoint not found." });
        return;
      }
      try {
        const ctx = { req, res, params, url, query: url.searchParams, ip: req.socket.remoteAddress || "unknown" };
        const out = await handler(ctx);
        if (out !== undefined && !res.writableEnded) sendJson(res, 200, out);
      } catch (err) {
        if (!res.writableEnded) sendJson(res, err.status || 500, { success: false, error: err.code || "INTERNAL_ERROR", message: err.message || "Internal server error." });
      }
      return;
    }

    sendJson(res, 404, { success: false, error: "NOT_FOUND", message: "Resource not found." });
  });
  return { server, router };
}

async function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let data = "";
      res.on("data", (chunk) => data += chunk);
      res.on("end", () => {
        try {
          const json = JSON.parse(data);
          resolve({ status: res.statusCode, data: json });
        } catch {
          resolve({ status: res.statusCode, data: data });
        }
      });
    });
    req.on("error", reject);
    req.setTimeout(5000, () => {
      req.destroy();
      reject(new Error("Request timeout"));
    });
  });
}

test("site routes: /api/site/map returns embed key", async () => {
  const { server } = createTestServer();

  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;

  try {
    const { status, data } = await fetchJson(`http://localhost:${port}/api/site/map`);

    assert.equal(status, 200);
    assert.ok(data.success === true);
    assert.ok(typeof data.key === "string");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("site routes: /api/site/weather validates coordinates", async () => {
  const { server } = createTestServer();

  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;

  try {
    // Missing lat
    let { status, data } = await fetchJson(`http://localhost:${port}/api/site/weather?lon=120.68`);
    assert.equal(status, 400);
    assert.ok(data.error === "INVALID_COORDINATES");

    // Invalid lat (>90)
    ({ status, data } = await fetchJson(`http://localhost:${port}/api/site/weather?lat=91&lon=120.68`));
    assert.equal(status, 400);
    assert.ok(data.error === "INVALID_COORDINATES");

    // Invalid lon (>180)
    ({ status, data } = await fetchJson(`http://localhost:${port}/api/site/weather?lat=24.15&lon=181`));
    assert.equal(status, 400);
    assert.ok(data.error === "INVALID_COORDINATES");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("site routes: /api/site/weather returns forecast data", async () => {
  const { server } = createTestServer();

  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;

  try {
    const { status, data } = await fetchJson(`http://localhost:${port}/api/site/weather?lat=24.15&lon=120.68`);

    assert.equal(status, 200);
    assert.ok(data.success === true);
    assert.ok(Array.isArray(data.days));
    assert.ok(data.days.length > 0);
    assert.ok(data.days.length <= 7);

    // Verify structure of each day
    for (const day of data.days) {
      assert.ok(typeof day.date === "string");
      assert.ok(typeof day.code === "number");
      assert.ok(typeof day.max === "number");
      assert.ok(typeof day.min === "number");
      assert.ok(typeof day.pop === "number");
      assert.ok(typeof day.rain === "number");
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("site routes: /api/site/weather caches forecast", async () => {
  const { server } = createTestServer();

  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;

  try {
    // First request
    const { data: data1 } = await fetchJson(`http://localhost:${port}/api/site/weather?lat=24.15&lon=120.68`);

    // Second request with same coords should be cached (same data)
    const { data: data2 } = await fetchJson(`http://localhost:${port}/api/site/weather?lat=24.15&lon=120.68`);

    assert.deepEqual(data1.days, data2.days);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("site routes: /api/site/weather rate limited", async () => {
  const { server } = createTestServer();

  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;

  try {
    // Make 21 requests (limit is 20)
    for (let i = 0; i < 21; i++) {
      const { status, data } = await fetchJson(`http://localhost:${port}/api/site/weather?lat=24.15&lon=120.68`);
      if (i === 20) {
        // 21st request should be rate limited
        assert.equal(status, 429);
        assert.ok(data.error === "RATE_LIMITED");
      }
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});