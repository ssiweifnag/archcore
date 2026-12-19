// Owner-only dashboard: metrics and feedback triage.
// Data management, external links and NVIDIA settings live in lib/admin-modules/.

import { readJson } from "../http.mjs";
import { HttpError } from "../util.mjs";
import { requireOwnerRuntime, userStatsRuntime } from "../auth-runtime.mjs";
import { dashboard, recentActivity } from "../metrics.mjs";
import { listFeedback, updateFeedback, feedbackSummary } from "../feedback.mjs";

export function registerAdmin(router) {
  router.get("/api/admin/metrics/dashboard", async (ctx) => {
    await requireOwnerRuntime(ctx.req);
    const days = Number.parseInt(ctx.query.get("days") || "14", 10);
    const feedback = await feedbackSummary();
    const metrics = await dashboard(days, { users: await userStatsRuntime(), feedback });
    return { success: true, ...metrics, feedbackSummary: feedback };
  });

  router.get("/api/admin/metrics/recent", async (ctx) => {
    await requireOwnerRuntime(ctx.req);
    const limit = Number.parseInt(ctx.query.get("limit") || "50", 10);
    return { success: true, items: await recentActivity(limit) };
  });

  const list = async (ctx) => {
    await requireOwnerRuntime(ctx.req);
    const status = ctx.query.get("status") || "";
    return { success: true, ...await listFeedback({ status }) };
  };
  router.get("/api/admin/feedback", list);
  router.get("/api/feedback", list);

  const patch = async (ctx) => {
    await requireOwnerRuntime(ctx.req);
    const body = await readJson(ctx.req);
    const item = await updateFeedback(ctx.params.id, body);
    return { success: true, item };
  };
  router.patch("/api/admin/feedback/:id", patch);
  router.patch("/api/feedback/:id", patch);

  router.get("/api/admin/feedback/:id", async (ctx) => {
    await requireOwnerRuntime(ctx.req);
    const { items } = await listFeedback({});
    const item = items.find((f) => f.id === ctx.params.id);
    if (!item) throw new HttpError(404, "NOT_FOUND", "Feedback entry not found.");
    return { success: true, item };
  });
}
