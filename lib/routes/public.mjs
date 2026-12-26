// Public endpoints: health, stats, case metadata/images, feedback submission, pageview tracking.

import { readJson, sendJson, setBaseHeaders, clientIp } from "../http.mjs";
import { HttpError } from "../util.mjs";
import { rateLimit } from "../ratelimit.mjs";
import { CHAPTERS, TYPE_EN } from "../../data/chapters.mjs";
import { LIBRARY, LIBRARY_BY_ID, MEDIA_TYPES, libraryStats, toResult, getRawCase } from "../library.mjs";
import { renderCaseSvg, featureVectorFor } from "../imaging.mjs";
import { buildGraph, SUGGESTED_QUESTIONS } from "../history.mjs";
import { totals } from "../course-graph.mjs";
import { countUsers } from "../auth.mjs";
import { createFeedback, FEEDBACK_TYPES } from "../feedback.mjs";
import { trackPageview, interactionCount } from "../metrics.mjs";
import { publicAiStatus } from "../nvidia.mjs";
import { publicLinks } from "../links.mjs";
import { costRatesPayload, costRatesCsv as costRatesCsvText } from "../cost-rates.mjs";
import { computePerfBudget } from "../perf-budget.mjs";

function caseDetail(id) {
  const it = LIBRARY_BY_ID.get(id);
  if (!it) throw new HttpError(404, "CASE_NOT_FOUND", "Case not found.");
  return {
    project_id: it.id, id: it.id,
    project_name: it.title, project_name_en: it.titleEn,
    year: it.year, year_label: it.yearLabel, year_label_en: it.yearLabelEn,
    architect: it.architect, architect_en: it.architectEn,
    country: it.country, country_en: it.countryEn, place: it.place, place_en: it.placeEn,
    location: it.location, location_en: it.locationEn,
    type: it.type, type_en: it.typeEn, chapter: it.chapter, chapter_en: it.chapterEn,
    period: it.period, period_en: it.periodEn,
    materials: it.materials, materials_en: it.materialsEn,
    tags: it.tags, tags_en: it.tagsEn, parts: it.parts,
    space_type: it.spaceType, space_type_en: it.spaceTypeEn,
    finishes: it.finishes, finishes_en: it.finishesEn, colors: it.colors, colors_source: it.colorsSource,
    source: it.source, source_en: it.sourceEn, license: it.license,
    verified_by: it.verifiedBy, verified_at: it.verifiedAt,
    area: it.area, shape: it.shape, rec: it.rec,
    desc: it.desc, desc_en: it.descEn,
    media: MEDIA_TYPES.map((m, i) => ({ type: m, index: i, url: `/api/legacy/cases/${it.id}/image/${i}` })),
    images: MEDIA_TYPES.map((m, i) => `/api/legacy/cases/${it.id}/image/${i}`),
    features: featureVectorFor(getRawCase(it.id), 0)
  };
}

export function registerPublic(router) {
  router.get("/api/health", () => ({ success: true, status: "ok", service: "archcore", time: new Date().toISOString() }));

  router.get("/api/legacy/health", () => ({ success: true, status: "ok", service: "ArchCore API", cases: LIBRARY.length, time: new Date().toISOString() }));

  // Public AI engine info (no key, no base URL): which generative engine responses come from.
  router.get("/api/ai/status", () => ({ success: true, ...publicAiStatus() }));

  // Owner-managed external links shown on the About page (enabled only).
  router.get("/api/links", () => ({ success: true, items: publicLinks() }));

  router.get("/api/legacy/stats", () => {
    const g = buildGraph();
    const t = totals();
    return {
      success: true,
      cases: LIBRARY.length,
      images: LIBRARY.length * 3,
      hist_buildings: LIBRARY.length,
      atlas_buildings: LIBRARY.length,
      total_cases: LIBRARY.length,
      chapters: CHAPTERS.length,
      graph_nodes: g.nodes.length,
      graph_edges: g.edges.length,
      courses: t.count,
      credits_total: t.total,
      registered_users: countUsers(),
      interactions: interactionCount()
    };
  });

  // Collection overview used by the ArchVista hub page.
  router.get("/api/legacy/library/overview", () => ({ success: true, ...libraryStats() }));

  router.get("/api/legacy/cases/meta", () => {
    const s = libraryStats();
    return {
      success: true,
      total: LIBRARY.length,
      types: s.byType,
      materials: s.byMaterial,
      tags: s.byTag,
      mediaTypes: MEDIA_TYPES,
      yearRange: s.yearRange,
      chapters: s.byChapter,
      textChunks: s.textChunks
    };
  });

  router.get("/api/legacy/cases", () => {
    const results = LIBRARY.map((it) => toResult(it, 0.5, { mediaIndex: 0 }));
    return { success: true, total: results.length, results };
  });

  router.get("/api/legacy/cases/:id", (ctx) => ({ success: true, case: caseDetail(ctx.params.id) }));

  router.get("/api/legacy/cases/:id/image/:idx", (ctx) => {
    const raw = getRawCase(ctx.params.id);
    const idx = Number.parseInt(ctx.params.idx, 10);
    if (!raw || !(idx >= 0 && idx < MEDIA_TYPES.length)) throw new HttpError(404, "IMAGE_NOT_FOUND", "Image not found.");
    const svg = renderCaseSvg(raw, idx);
    setBaseHeaders(ctx.res);
    ctx.res.writeHead(200, {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Content-Length": Buffer.byteLength(svg),
      "Cache-Control": "public, max-age=86400"
    });
    ctx.res.end(svg);
    return undefined;
  });

  router.get("/api/legacy/cases/:id/image", (ctx) => ({ success: true, images: MEDIA_TYPES.map((m, i) => `/api/legacy/cases/${ctx.params.id}/image/${i}`) }));

  // History agent metadata used by the front-end (suggested questions, chapters).
  router.get("/api/meta/suggestions", () => ({ success: true, history: SUGGESTED_QUESTIONS, feedbackTypes: FEEDBACK_TYPES }));

  // Quarterly construction market rates (EST reference table; owner-editable).
  const costRates = () => ({ success: true, ...costRatesPayload() });
  router.get("/api/costs/rates", costRates);
  router.get("/api/legacy/costs/rates", costRates);

  // CSV export of the same table (UTF-8 BOM + quoted cells for Excel).
  const costRatesCsv = (ctx) => {
    const lang = ctx.query.get("lang") === "en" ? "en" : "zh";
    const csv = costRatesCsvText(lang);
    ctx.res.writeHead(200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="archcore-cost-rates-${costRatesPayload().meta.id}.csv"`,
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff"
    });
    ctx.res.end(csv);
    return undefined;
  };
  router.get("/api/costs/rates.csv", costRatesCsv);
  router.get("/api/legacy/costs/rates.csv", costRatesCsv);

  // Public load dashboard: bundle budgets + per-route download cost, computed
  // from public/ and cached (the files only change when the service restarts).
  let perfCache = null;
  router.get("/api/perf/budget", () => {
    if (!perfCache || Date.now() - perfCache.at > 10 * 60 * 1000) {
      const { files, ...report } = computePerfBudget();
      perfCache = { at: Date.now(), report: { ...report, generatedAt: new Date().toISOString() } };
    }
    return { success: true, ...perfCache.report };
  });

  // Feedback (public submission; rate limited).
  router.post("/api/feedback", async (ctx) => {
    const ip = clientIp(ctx.req);
    if (!rateLimit(ip, "feedback", 10, 10 * 60 * 1000)) throw new HttpError(429, "RATE_LIMITED", "Too many feedback submissions. Please try again later.");
    const body = await readJson(ctx.req);
    const item = createFeedback(body);
    return { success: true, id: item.id, item };
  });

  // Pageview tracking (fire-and-forget from the SPA).
  const pageview = async (ctx) => {
    const body = await readJson(ctx.req);
    trackPageview(body.path, body.ref);
    return { success: true };
  };
  router.post("/api/legacy/metrics/pageview", pageview);
  router.post("/api/metrics/pageview", pageview);
}
