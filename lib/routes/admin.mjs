// Owner-only dashboard: metrics and feedback triage.
// Data management, external links and NVIDIA settings live in lib/admin-modules/.

import { readJson } from "../http.mjs";
import { HttpError } from "../util.mjs";
import { requireOwner, userStats } from "../auth.mjs";
import { dashboard, recentActivity } from "../metrics.mjs";
import { listFeedback, updateFeedback, feedbackSummary } from "../feedback.mjs";

export function registerAdmin(router) {
  router.get("/api/admin/metrics/dashboard", (ctx) => {
    requireOwner(ctx.req);
    const days = Number.parseInt(ctx.query.get("days") || "14", 10);
    return { success: true, ...dashboard(days, { users: userStats(), feedback: feedbackSummary() }), feedbackSummary: feedbackSummary() };
  });

  router.get("/api/admin/metrics/recent", (ctx) => {
    requireOwner(ctx.req);
    const limit = Number.parseInt(ctx.query.get("limit") || "50", 10);
    return { success: true, items: recentActivity(limit) };
  });

  const list = (ctx) => {
    requireOwner(ctx.req);
    const status = ctx.query.get("status") || "";
    return { success: true, ...listFeedback({ status }) };
  };
  router.get("/api/admin/feedback", list);
  router.get("/api/feedback", list);

  const patch = async (ctx) => {
    requireOwner(ctx.req);
    const body = await readJson(ctx.req);
    const item = updateFeedback(ctx.params.id, body);
    return { success: true, item };
  };
  router.patch("/api/admin/feedback/:id", patch);
  router.patch("/api/feedback/:id", patch);

  router.get("/api/admin/feedback/:id", (ctx) => {
    requireOwner(ctx.req);
    const { items } = listFeedback({});
    const item = items.find((f) => f.id === ctx.params.id);
    if (!item) throw new HttpError(404, "NOT_FOUND", "Feedback entry not found.");
    return { success: true, item };
  });
}
