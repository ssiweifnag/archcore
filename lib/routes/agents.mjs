// Agent data endpoints: history knowledge graph, global atlas, curriculum graph & Q&A.

import { readJson } from "../http.mjs";
import { HttpError } from "../util.mjs";
import { requireUserRuntime, spendCreditsRuntime } from "../auth-runtime.mjs";
import { creditCost } from "../credits.mjs";
import { buildGraph, listCases, getCase, atlasPayload, answerQuestion, SUGGESTED_QUESTIONS } from "../history.mjs";
import { coursesPayload, answerCourseQuestion } from "../course-graph.mjs";
import { trackEvent } from "../metrics.mjs";
import { aiCourseAnswer, aiHistoryAnswer } from "../ai.mjs";

const ROLES = ["student", "teacher"];

export function registerAgents(router) {
  // ── ChronoArch history agent ────────────────────────────────────
  router.get("/api/history/graph", () => ({ success: true, ...buildGraph() }));

  router.get("/api/history/cases", () => ({
    success: true, cases: listCases(), suggested: SUGGESTED_QUESTIONS
  }));

  router.get("/api/history/cases/:id", (ctx) => {
    const b = getCase(ctx.params.id);
    if (!b) throw new HttpError(404, "CASE_NOT_FOUND", "Heritage case not found in the sample dataset.");
    return { success: true, case: { ...b, image_url: `/api/legacy/cases/${b.id}/image/0` } };
  });

  // ── Global atlas ────────────────────────────────────────────────
  router.get("/api/atlas/cases", () => ({ success: true, ...atlasPayload() }));

  router.get("/api/atlas/cases/:id", (ctx) => {
    const payload = atlasPayload();
    const c = payload.cases.find((x) => x.id === ctx.params.id);
    if (!c) throw new HttpError(404, "CASE_NOT_FOUND", "Atlas case not found.");
    return { success: true, case: c, legend: payload.legend };
  });

  // ── ArchWeave curriculum ────────────────────────────────────────
  router.get("/api/courses", () => ({ success: true, ...coursesPayload() }));

  router.post("/api/zhizhu/qa", async (ctx) => {
    const user = await requireUserRuntime(ctx.req);
    const body = await readJson(ctx.req);
    const question = typeof body.question === "string" ? body.question.trim() : "";
    if (!question) throw new HttpError(400, "EMPTY_QUESTION", "Please enter a question.");
    const lang = body.lang === "en" ? "en" : "zh";
    const role = ROLES.includes(body.role) ? body.role : "student";
    const q = question.slice(0, 500);
    const local = answerCourseQuestion(q, lang, role);
    const cost = creditCost("course_ask");
    const credits = await spendCreditsRuntime(user, cost, "agent_qa", ctx.req.headers?.["idempotency-key"]);
    const result = await aiCourseAnswer({ question: q, lang, role, local });
    await trackEvent("course_qa", role, { lang });
    return { ...result, role, credits, cost };
  });

  // Legacy alias for the history Q&A (same behaviour as /api/rag/search).
  router.post("/api/history/qa", async (ctx) => {
    const user = await requireUserRuntime(ctx.req);
    const body = await readJson(ctx.req);
    const question = typeof body.question === "string" ? body.question.trim() : "";
    if (!question) throw new HttpError(400, "EMPTY_QUESTION", "Please enter a question.");
    const lang = body.lang === "en" ? "en" : "zh";
    const q = question.slice(0, 500);
    const local = answerQuestion(q, lang);
    const cost = creditCost("history_ask");
    const credits = await spendCreditsRuntime(user, cost, "ai_action", ctx.req.headers?.["idempotency-key"]);
    const result = await aiHistoryAnswer({ question: q, lang, local });
    await trackEvent("history_qa", "", { lang });
    return { ...result, credits, cost };
  });
}
