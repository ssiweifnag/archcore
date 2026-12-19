// Account, credit balance, and per-user planning / search history.

import { readJson, clientIp } from "../http.mjs";
import { HttpError, uid } from "../util.mjs";
import { rateLimit } from "../ratelimit.mjs";
import { publicUser } from "../auth.mjs";
import {
  registerAccount, loginAccount, requireUserRuntime, balanceRuntime, spendCreditsRuntime
} from "../auth-runtime.mjs";
import { readDomainStore, updateDomainStore } from "../domain-store-runtime.mjs";
import { creditCost, creditCostsView, SIGNUP_BONUS } from "../credits.mjs";

const MAX_PLANNING = 30;
const MAX_SEARCHES = 20;
const MAX_DOC_CHARS = 80000;

function ownList(store, userId) {
  if (!Array.isArray(store[userId])) store[userId] = [];
  return store[userId];
}

function compactCase(c) {
  return {
    project_id: c.project_id, project_name: c.project_name, project_name_en: c.project_name_en,
    similarity: c.similarity, year_label: c.year_label, year_label_en: c.year_label_en,
    architect: c.architect, architect_en: c.architect_en, location: c.location, location_en: c.location_en,
    type: c.type, type_en: c.type_en, tags: c.tags || [], tags_en: c.tags_en || [],
    materials: c.materials || [], materials_en: c.materials_en || [],
    desc: c.desc || "", desc_en: c.desc_en || "",
    image_url: c.image_url || `/api/legacy/cases/${c.project_id}/image/0`,
    thumb_url: c.thumb_url || `/api/legacy/cases/${c.project_id}/image/0`
  };
}

function planningSummary(e) {
  return {
    id: e.id, title: e.title, prompt: e.prompt, mode: e.mode, lang: e.lang,
    keywords: e.keywords || [], caseCount: (e.cases || []).length,
    createdAt: e.createdAt, updatedAt: e.updatedAt, hasReply: Boolean(e.reply), tokens: e.tokens || 0
  };
}

export function registerAuth(router) {
  router.post("/api/legacy/auth/register", async (ctx) => {
    const ip = clientIp(ctx.req);
    if (!rateLimit(ip, "register", 10, 10 * 60 * 1000)) throw new HttpError(429, "RATE_LIMITED", "Too many registration attempts. Please try again later.");
    const { username, password } = await readJson(ctx.req);
    const { user, token } = await registerAccount(typeof username === "string" ? username.trim() : "", password, ctx.req);
    return { success: true, token, user: publicUser(user), bonus: SIGNUP_BONUS };
  });

  router.post("/api/legacy/auth/login", async (ctx) => {
    const ip = clientIp(ctx.req);
    if (!rateLimit(ip, "login", 20, 10 * 60 * 1000)) throw new HttpError(429, "RATE_LIMITED", "Too many sign-in attempts. Please try again later.");
    const { username, password } = await readJson(ctx.req);
    const { user, token } = await loginAccount(username, password, ctx.req);
    return { success: true, token, user: publicUser(user) };
  });

  router.get("/api/legacy/auth/me", async (ctx) => {
    const user = await requireUserRuntime(ctx.req);
    return { success: true, user: publicUser(user) };
  });

  router.get("/api/legacy/credits/balance", async (ctx) => {
    const user = await requireUserRuntime(ctx.req);
    return { success: true, ...await balanceRuntime(user) };
  });

  router.get("/api/legacy/credits/costs", () => {
    const view = creditCostsView();
    return { success: true, costs: view.costs, labels: view.labels };
  });

  router.post("/api/legacy/credits/consume", async (ctx) => {
    const user = await requireUserRuntime(ctx.req);
    const { action } = await readJson(ctx.req);
    const cost = creditCost(action);
    if (typeof cost !== "number") throw new HttpError(400, "UNKNOWN_ACTION", "Unknown credit action.");
    const credits = await spendCreditsRuntime(user, cost, action || "spend");
    return { success: true, credits, cost, action };
  });

  // ── planning history ────────────────────────────────────────────
  const listPlanning = async (ctx) => {
    const user = await requireUserRuntime(ctx.req);
    const store = await readDomainStore("planning_history", {});
    const items = ownList(store, user.id).map(planningSummary)
      .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
    return { success: true, items, total: items.length };
  };

  const getPlanning = async (ctx) => {
    const user = await requireUserRuntime(ctx.req);
    const store = await readDomainStore("planning_history", {});
    const item = ownList(store, user.id).find((e) => e.id === ctx.params.id);
    if (!item) throw new HttpError(404, "NOT_FOUND", "Planning record not found.");
    return { success: true, item };
  };

  const savePlanning = async (ctx) => {
    const user = await requireUserRuntime(ctx.req);
    const body = await readJson(ctx.req, 512 * 1024);
    const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 2000) : "";
    const document = typeof body.document === "string" ? body.document.slice(0, MAX_DOC_CHARS) : "";
    const mode = ["new", "refine", "summarize", "ask"].includes(body.mode) ? body.mode : "new";
    if (!prompt && !document) throw new HttpError(400, "INVALID_RECORD", "A planning record needs a prompt or a document.");
    const now = new Date().toISOString();
    const payload = {
      prompt, mode, lang: body.lang === "en" ? "en" : "zh",
      keywords: Array.isArray(body.keywords) ? body.keywords.slice(0, 20).map(String) : [],
      cases: Array.isArray(body.cases) ? body.cases.slice(0, 8).map(compactCase) : [],
      document, reply: typeof body.reply === "string" ? body.reply.slice(0, 20000) : "",
      instruction: typeof body.instruction === "string" ? body.instruction.slice(0, 500) : "",
      tokens: Number.isFinite(body.tokens) ? Math.round(body.tokens) : 0,
      updatedAt: now
    };
    let item;
    await updateDomainStore("planning_history", (store) => {
      const list = ownList(store, user.id);
      item = body.id ? list.find((e) => e.id === body.id) : null;
      if (item) {
        Object.assign(item, payload);
        if (!item.title || prompt) item.title = (prompt || item.prompt || "策劃書").slice(0, 48);
      } else {
        item = { id: uid("ph"), title: (prompt || "策劃書").slice(0, 48), createdAt: now, ...payload };
        list.unshift(item);
        if (list.length > MAX_PLANNING) list.length = MAX_PLANNING;
      }
      return store;
    }, {});
    return { success: true, id: item.id, item: planningSummary(item) };
  };

  const deletePlanning = async (ctx) => {
    const user = await requireUserRuntime(ctx.req);
    let removed = false;
    await updateDomainStore("planning_history", (store) => {
      const list = ownList(store, user.id);
      const idx = list.findIndex((e) => e.id === ctx.params.id);
      if (idx < 0) return store;
      list.splice(idx, 1);
      removed = true;
      return store;
    }, {});
    if (!removed) throw new HttpError(404, "NOT_FOUND", "Planning record not found.");
    return { success: true };
  };

  const clearPlanning = async (ctx) => {
    const user = await requireUserRuntime(ctx.req);
    let removed = 0;
    await updateDomainStore("planning_history", (store) => {
      removed = ownList(store, user.id).length;
      store[user.id] = [];
      return store;
    }, {});
    return { success: true, removed };
  };

  router.get("/api/legacy/history/planning", listPlanning);
  router.post("/api/legacy/history/planning", savePlanning);
  router.delete("/api/legacy/history/planning", clearPlanning);
  router.get("/api/legacy/history/planning/:id", getPlanning);
  router.delete("/api/legacy/history/planning/:id", deletePlanning);

  // ── search history ──────────────────────────────────────────────
  router.get("/api/legacy/history/search", async (ctx) => {
    const user = await requireUserRuntime(ctx.req);
    const store = await readDomainStore("search_history", {});
    return { success: true, items: ownList(store, user.id) };
  });

  router.post("/api/legacy/history/search", async (ctx) => {
    const user = await requireUserRuntime(ctx.req);
    const body = await readJson(ctx.req);
    const type = ["text", "image", "combined"].includes(body.type) ? body.type : "text";
    const query = typeof body.query === "string" ? body.query.trim().slice(0, 300) : "";
    if (type === "text" && !query) throw new HttpError(400, "INVALID_SEARCH", "Search query is required.");
    const filters = body.filters && typeof body.filters === "object" ? body.filters : {};
    const item = {
      id: uid("sh"), type, query, filters,
      count: Number.isFinite(body.count) ? body.count : 0,
      lang: body.lang === "en" ? "en" : "zh",
      createdAt: new Date().toISOString()
    };
    await updateDomainStore("search_history", (store) => {
      const list = ownList(store, user.id);
      if (type === "text") {
        const dup = list.findIndex((x) => x.type === type && x.query === query);
        if (dup >= 0) list.splice(dup, 1);
      }
      list.unshift(item);
      if (list.length > MAX_SEARCHES) list.length = MAX_SEARCHES;
      return store;
    }, {});
    return { success: true, id: item.id, item };
  });

  router.delete("/api/legacy/history/search/:id", async (ctx) => {
    const user = await requireUserRuntime(ctx.req);
    await updateDomainStore("search_history", (store) => {
      const list = ownList(store, user.id);
      const idx = list.findIndex((e) => e.id === ctx.params.id);
      if (idx >= 0) list.splice(idx, 1);
      return store;
    }, {});
    return { success: true };
  });

  router.delete("/api/legacy/history/search", async (ctx) => {
    const user = await requireUserRuntime(ctx.req);
    await updateDomainStore("search_history", (store) => {
      store[user.id] = [];
      return store;
    }, {});
    return { success: true };
  });
}
