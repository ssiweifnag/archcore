// Search (text / image / combined / sketch), summarisation, and RAG history endpoints.

import { readJson } from "../http.mjs";
import { HttpError, clamp, round } from "../util.mjs";
import { LIBRARY, LIBRARY_BY_ID, MEDIA_TYPES, searchText, searchImage, searchCombined, summarize } from "../library.mjs";
import { resolveActor, spendCredits } from "../auth.mjs";
import { creditCost } from "../credits.mjs";
import { answerQuestion, SUGGESTED_QUESTIONS } from "../history.mjs";
import { aiSummarize, aiHistoryAnswer } from "../ai.mjs";

function strList(v, max = 30) {
  return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, max) : [];
}

export function normFilters(raw) {
  const f = raw && typeof raw === "object" ? raw : {};
  const out = {
    types: strList(f.types),
    materials: strList(f.materials),
    mediaTypes: strList(f.mediaTypes).filter((m) => MEDIA_TYPES.includes(m)),
    exclude: typeof f.exclude === "string" ? f.exclude.slice(0, 200) : ""
  };
  const yMin = typeof f.yearMin === "number" ? f.yearMin : Number.parseFloat(f.yearMin);
  const yMax = typeof f.yearMax === "number" ? f.yearMax : Number.parseFloat(f.yearMax);
  if (Number.isFinite(yMin)) out.yearMin = yMin;
  if (Number.isFinite(yMax)) out.yearMax = yMax;
  return out;
}

function topKOf(v, fallback = 24) {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? clamp(n, 1, 60) : fallback;
}

function featuresOf(body) {
  if (!Array.isArray(body.features)) return null;
  const vec = body.features.slice(0, 15).map(Number);
  if (vec.length < 15 || vec.some((n) => !Number.isFinite(n))) {
    throw new HttpError(400, "INVALID_FEATURES", "features must be an array of 15 numbers.");
  }
  return vec;
}

function metaOf() {
  const types = [...new Set(LIBRARY.map((i) => i.type))];
  const materials = [...new Set(LIBRARY.flatMap((i) => i.materials))];
  return { types, materials, total: LIBRARY.length };
}

function ragCase(id) {
  const it = LIBRARY_BY_ID.get(id);
  if (!it) throw new HttpError(404, "CASE_NOT_FOUND", "Case not found.");
  return {
    id: it.id, project_name: it.title, project_name_en: it.titleEn, year_label: it.yearLabel, year_label_en: it.yearLabelEn,
    architect: it.architect, architect_en: it.architectEn, location: it.location, location_en: it.locationEn,
    type: it.type, type_en: it.typeEn, chapter: it.chapter, chapter_en: it.chapterEn, period: it.period, period_en: it.periodEn,
    materials: it.materials, materials_en: it.materialsEn, tags: it.tags, tags_en: it.tagsEn, parts: it.parts,
    desc: it.desc, desc_en: it.descEn, area: it.area, images: [0, 1, 2].map((i) => `/api/legacy/cases/${it.id}/image/${i}`)
  };
}

function chunksFor(query, topK) {
  const { results, tokens } = searchText({ query, topK: Math.max(topK, 6), filters: {} });
  const chunks = [];
  for (const r of results) {
    const it = LIBRARY_BY_ID.get(r.project_id);
    chunks.push({
      chunk_id: `${it.id}-summary`, project_id: it.id, project_name: it.title, project_name_en: it.titleEn, chunk_type: "summary",
      text: `${it.title}（${it.titleEn}），${it.yearLabel}，${it.architect}，${it.location}。${it.desc}`,
      score: r.score, similarity: r.similarity
    });
    chunks.push({
      chunk_id: `${it.id}-features`, project_id: it.id, project_name: it.title, project_name_en: it.titleEn, chunk_type: "features",
      text: `特徵：${it.tags.join("、")}；建築部位：${it.parts.join("、")}；類型：${it.type}`,
      score: round(r.score * 0.92), similarity: Math.round(r.similarity * 0.92)
    });
    chunks.push({
      chunk_id: `${it.id}-materials`, project_id: it.id, project_name: it.title, project_name_en: it.titleEn, chunk_type: "materials",
      text: `材料：${it.materials.join("、")}；規模：${it.area}`,
      score: round(r.score * 0.85), similarity: Math.round(r.similarity * 0.85)
    });
  }
  chunks.sort((a, b) => b.score - a.score);
  return { results: chunks.slice(0, topK * 3), total: chunks.length, tokens };
}

export function registerSearch(router) {
  const handlerText = async (ctx) => {
    const body = await readJson(ctx.req);
    const query = typeof body.query === "string" ? body.query.slice(0, 500) : "";
    const filters = normFilters(body.filters);
    const res = searchText({ query, filters, topK: topKOf(body.topK) });
    return { success: true, query, ...res, filters, meta: metaOf() };
  };

  const handlerImage = async (ctx) => {
    const body = await readJson(ctx.req);
    const features = featuresOf(body);
    if (!features) throw new HttpError(400, "MISSING_FEATURES", "An image feature vector is required.");
    const mode = ["photo", "sketch", "render"].includes(body.mode) ? body.mode : "photo";
    const res = searchImage({ features, filters: normFilters(body.filters), topK: topKOf(body.topK), mode });
    if (res.error) throw new HttpError(400, res.error, "Invalid image features.");
    return { success: true, mode, ...res, meta: metaOf() };
  };

  const handlerCombined = async (ctx) => {
    const body = await readJson(ctx.req);
    const query = typeof body.query === "string" ? body.query.slice(0, 500) : "";
    const features = body.features ? featuresOf(body) : null;
    if (!query.trim() && !features) throw new HttpError(400, "EMPTY_QUERY", "Provide a text query or image features.");
    const w = body.weights && typeof body.weights === "object" ? body.weights : {};
    const weights = { text: Number.isFinite(Number(w.text)) ? clamp(Number(w.text), 0, 1) : 0.6, image: Number.isFinite(Number(w.image)) ? clamp(Number(w.image), 0, 1) : 0.4 };
    const mode = ["photo", "sketch", "render"].includes(body.mode) ? body.mode : "photo";
    const res = searchCombined({ query, features, weights, filters: normFilters(body.filters), topK: topKOf(body.topK), mode });
    return { success: true, query, weights, mode, ...res, meta: metaOf() };
  };

  const handlerSketch = async (ctx) => {
    const body = await readJson(ctx.req);
    const features = featuresOf(body);
    if (!features) throw new HttpError(400, "MISSING_FEATURES", "An image feature vector is required.");
    const res = searchImage({ features, filters: normFilters(body.filters), topK: topKOf(body.topK, 18), mode: "sketch" });
    if (res.error) throw new HttpError(400, res.error, "Invalid image features.");
    return { success: true, mode: "sketch", ...res, meta: metaOf() };
  };

  for (const base of ["/api/legacy/search", "/api/legacy/search/gallery"]) {
    router.post(`${base}/text`, handlerText);
    router.post(`${base}/image`, handlerImage);
    router.post(`${base}/combined`, handlerCombined);
  }
  router.post("/api/legacy/sketchoff/search/sketch/image", handlerSketch);
  router.post("/api/legacy/sketchoff/search/image", handlerSketch);

  const doSummarize = async (ctx) => {
    const actor = resolveActor(ctx.req);
    const body = await readJson(ctx.req);
    const query = typeof body.query === "string" ? body.query.slice(0, 500) : "";
    const lang = body.lang === "en" ? "en" : "zh";
    let results = Array.isArray(body.results) ? body.results.slice(0, 10) : null;
    if (!results) results = searchText({ query, filters: normFilters(body.filters), topK: 5 }).results;
    const localSummary = summarize(query, results, lang);
    const cost = creditCost("summarize");
    const credits = spendCredits(actor, cost);
    const { summary, engine, model } = await aiSummarize({ query, results, lang, localSummary });
    return { success: true, summary, engine, model, credits, cost, count: results.length };
  };
  router.post("/api/legacy/summarize", doSummarize);
  router.post("/api/rag/summarize", doSummarize);

  // ── RAG (history agent) ─────────────────────────────────────────
  router.get("/api/rag/health", () => ({
    success: true, status: "ok", service: "ChronoArch RAG",
    cases: LIBRARY.length, chunks: LIBRARY.length * 11, suggested: SUGGESTED_QUESTIONS
  }));

  router.post("/api/rag/search", async (ctx) => {
    const actor = resolveActor(ctx.req);
    const body = await readJson(ctx.req);
    const question = typeof body.question === "string" ? body.question : (typeof body.query === "string" ? body.query : "");
    if (!question.trim()) throw new HttpError(400, "EMPTY_QUESTION", "Please enter a question.");
    const lang = body.lang === "en" ? "en" : "zh";
    const q = question.slice(0, 500);
    const local = answerQuestion(q, lang);

    // If no cases found, return early without charging credits
    if (!local.cases || local.cases.length === 0) {
      return { success: true, answer: local.answer, cases: [], node_ids: local.node_ids, visual_query: local.visual_query, credits: 0, cost: 0, engine: "local", model: null, noResults: true };
    }

    const cost = creditCost("history_ask");
    const credits = spendCredits(actor, cost);
    const result = await aiHistoryAnswer({ question: q, lang, local });
    return { ...result, credits, cost };
  });

  router.post("/api/rag/search_chunks", async (ctx) => {
    const body = await readJson(ctx.req);
    const query = typeof body.query === "string" ? body.query.slice(0, 500) : "";
    if (!query.trim()) throw new HttpError(400, "EMPTY_QUERY", "Please enter a query.");
    return { success: true, query, ...chunksFor(query, topKOf(body.top_k ?? body.topK, 8)) };
  });

  router.get("/api/rag/cases/:id", (ctx) => ({ success: true, case: ragCase(ctx.params.id) }));
}
