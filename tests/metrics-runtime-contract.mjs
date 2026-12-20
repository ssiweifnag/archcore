import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "archcore-metrics-json-"));
process.env.ARCHCORE_DATA_DIR = dir;
process.env.ARCHCORE_STORAGE_DRIVER = "json";
try {
  const metrics = await import("../lib/metrics.mjs");
  await metrics.trackPageview("/home", "direct");
  await metrics.trackPageview("/search", "/home");
  await metrics.trackEvent("course_qa", "student", { lang: "zh" });
  await metrics.trackEventBestEffort("case_custom_added", "C001", { by: "owner" });
  assert.equal(await metrics.interactionCount(), 4);
  const dashboard = await metrics.dashboard(14);
  assert.equal(dashboard.pageviews.allTime, 2);
  assert.equal(dashboard.events.allTime, 2);
  assert.equal(dashboard.topPages.some((item) => item.path === "/home"), true);
  const recent = await metrics.recentActivity(4);
  assert.equal(recent.length, 4);
  assert.equal(recent.some((item) => item.kind === "event"), true);
  console.log("[metrics-runtime] JSON compatibility, async writes, dashboard and recent activity passed");
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
