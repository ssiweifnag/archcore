// Streaming planning assistant: NDJSON events written progressively (no dependencies).

import { readJson, sendJson } from "../http.mjs";
import { HttpError } from "../util.mjs";
import { resolveActor, spendCredits } from "../auth.mjs";
import { creditCost } from "../credits.mjs";
import { generatePlan } from "../planning.mjs";
import { trackEvent } from "../metrics.mjs";
import { chatStream, nvidiaConfig } from "../nvidia.mjs";
import { planDocumentMessages, planAskMessages, finalizePlanDoc, withDisclaimer } from "../ai.mjs";
import { planFigures, appendDrawingsSection, renderFigure, FIGURE_TYPES } from "../drawings.mjs";
import { buildSpatialProgramme, buildInteriorProgramme, isInteriorProgram, renderPlan3dSvg, PLAN3D_MODES, exportGltf, roomSchedule } from "../floorplan.mjs";
import { estimateCost, estimateOptions, ESTIMATE_LIMITS } from "../estimate.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Streams a model completion into the NDJSON response. Returns { aborted, text }.
async function streamModel({ messages, maxTokens, temperature, signal, closed, emit, event }) {
  let acc = "";
  for await (const delta of chatStream({ messages, maxTokens, temperature, signal })) {
    if (closed()) return { aborted: true, text: acc };
    acc += delta;
    emit({ event, delta });
  }
  return { aborted: false, text: acc.trim() };
}

const MODES = ["new", "refine", "summarize", "ask"];
const COST_ACTIONS = { new: "planning_new", refine: "planning_refine", summarize: "planning_summarize", ask: "planning_ask" };
const STEPS = ["design_points", "keywords", "search", "document", "drawings", "gallery"];

function sanitizePrevious(prev) {
  if (!prev || typeof prev !== "object") return null;
  return {
    prompt: typeof prev.prompt === "string" ? prev.prompt.slice(0, 2000) : "",
    keywords: Array.isArray(prev.keywords) ? prev.keywords.slice(0, 20).map(String) : [],
    cases: Array.isArray(prev.cases) ? prev.cases.slice(0, 8) : [],
    document: typeof prev.document === "string" ? prev.document.slice(0, 80000) : ""
  };
}

function parseBody(body) {
  const mode = MODES.includes(body.mode) ? body.mode : "new";
  const lang = body.lang === "en" ? "en" : "zh";
  const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 2000) : "";
  const instruction = typeof body.instruction === "string" ? body.instruction.trim().slice(0, 600) : "";
  const previous = sanitizePrevious(body.previous);
  return { mode, lang, prompt, instruction, previous };
}

export function registerPlanning(router) {
  const streamHandler = async (ctx) => {
    const { req, res } = ctx;
    const actor = resolveActor(req);
    const body = await readJson(req, 512 * 1024);
    const { mode, lang, prompt, instruction, previous } = parseBody(body);

    const combined = (prompt + " " + instruction).trim();
    if (mode === "new" && combined.length < 10) throw new HttpError(400, "PROMPT_TOO_SHORT", "Please describe your project in at least 10 characters.");
    if (mode === "refine" && !combined) throw new HttpError(400, "EMPTY_INSTRUCTION", "Please describe the revision direction.");
    if (mode === "ask" && !instruction && !prompt) throw new HttpError(400, "EMPTY_INSTRUCTION", "Please enter your follow-up question.");
    if ((mode === "refine" || mode === "summarize" || mode === "ask") && !previous) {
      throw new HttpError(400, "MISSING_CONTEXT", "This action needs an existing planning document as context.");
    }

    // Compute the local plan first so a failed generation never charges credits.
    const result = generatePlan({ prompt, mode, instruction, previous, lang });
    if (result.error) throw new HttpError(400, result.error, "Unable to generate a response for this request.");

    // Throws 402 INSUFFICIENT_CREDITS before any stream headers are written, so
    // the client receives a regular JSON error response.
    const cost = creditCost(COST_ACTIONS[mode] || "planning_new");
    const creditsLeft = spendCredits(actor, cost);

    const ai = nvidiaConfig();
    const aiEnabled = ai.enabled;

    res.writeHead(200, {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
      "Content-Encoding": "identity"
    });
    if (req.socket) { req.socket.setNoDelay(true); req.socket.setTimeout(0); }

    // `req.destroyed` becomes true once the request body has been fully read, so it must not be used
    // to detect a client abort — track the response 'close' event instead.
    let aborted = false;
    const upstream = new AbortController();
    res.on("close", () => { if (!res.writableEnded) { aborted = true; upstream.abort(); } });
    const closed = () => aborted || res.writableEnded || res.destroyed;
    const emit = (obj) => { if (!res.writableEnded && !res.destroyed) res.write(JSON.stringify(obj) + "\n"); };
    const wait = async (ms) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (closed()) return false;
        await sleep(Math.min(40, Math.max(5, end - Date.now())));
      }
      return !closed();
    };
    const done = (step) => emit({ event: "stage", step, status: "done" });
    const running = (step) => emit({ event: "stage", step, status: "running" });

    try {
      const byName = {};
      for (const e of result.events) byName[e.event] = e.data;
      emit({ event: "start", mode, lang, credits: creditsLeft, cost, engine: aiEnabled ? "nvidia" : "local", model: aiEnabled ? ai.model : null });

      if (mode === "ask") {
        running("search"); if (!(await wait(220))) return;
        emit({ event: "search", query: result.brief.query });
        done("search");
        running("document"); if (!(await wait(160))) return;
        emit({ event: "cases", cases: byName.reply.cases || [] });
        let replyMd = byName.reply.markdown || "";
        let engine = "local";
        let model = null;
        if (aiEnabled) {
          try {
            const messages = planAskMessages({ instruction: instruction || prompt, previous, localReply: byName.reply, lang });
            const r = await streamModel({ messages, maxTokens: ai.maxTokens, temperature: 0.4, signal: upstream.signal, closed, emit, event: "reply_delta" });
            if (r.aborted || closed()) return;
            if (r.text.length >= 20) {
              replyMd = withDisclaimer(r.text, lang, ai.model);
              engine = "nvidia"; model = ai.model;
            } else {
              console.error("[planning] NVIDIA reply was too short; using the local reply.");
            }
          } catch (err) {
            if (closed()) return;
            console.error("[planning] NVIDIA reply failed; using the local reply:", err.message);
          }
        }
        if (engine === "local") {
          for (const piece of chunkText(replyMd, 90)) {
            emit({ event: "reply_delta", delta: piece });
            if (!(await wait(28))) return;
          }
        }
        emit({ event: "reply", markdown: replyMd, engine, model });
        if (byName.document && byName.document.markdown) emit({ event: "document", markdown: byName.document.markdown });
        done("document");
        ["design_points", "keywords", "drawings", "gallery"].forEach(done);
        emit({ event: "done", ...byName.done, tokens: Math.round((replyMd.length + 200) / 1.6), credits: creditsLeft, cost, engine, model });
        trackEvent("planning", mode, { lang, credits: cost, engine });
        return;
      }

      running("design_points"); if (!(await wait(260))) return;
      emit({ event: "design_points", markdown: byName.design_points_data.markdown });
      done("design_points");

      running("keywords"); if (!(await wait(260))) return;
      emit({ event: "keywords", keywords: byName.keywords_data.keywords });
      done("keywords");

      running("search"); if (!(await wait(240))) return;
      emit({ event: "search", query: byName.search.query });
      emit({ event: "cases", cases: byName.cases_data.cases });
      done("search");

      running("document"); if (!(await wait(200))) return;
      let doc = byName.document.markdown;
      let engine = "local";
      let model = null;
      if (aiEnabled) {
        try {
          const messages = planDocumentMessages({
            prompt, mode, instruction: instruction || prompt, previous, lang,
            brief: result.brief, cases: byName.cases_data.cases || [], concise: mode === "summarize"
          });
          const r = await streamModel({ messages, maxTokens: ai.planMaxTokens, temperature: 0.45, signal: upstream.signal, closed, emit, event: "document_delta" });
          if (r.aborted || closed()) return;
          if (r.text.length >= 200) {
            doc = finalizePlanDoc(r.text, { lang, cases: byName.cases_data.cases || [], concise: mode === "summarize" });
            engine = "nvidia"; model = ai.model;
          } else {
            console.error("[planning] NVIDIA document was too short; using the local document.");
          }
        } catch (err) {
          if (closed()) return;
          console.error("[planning] NVIDIA document failed; using the local document:", err.message);
        }
      }
      if (engine === "local") {
        for (const piece of chunkText(doc, 420)) {
          emit({ event: "document_delta", delta: piece });
          if (!(await wait(18))) return;
        }
      }
      const figures = planFigures(result.brief, lang);
      doc = appendDrawingsSection(doc, figures, lang);
      emit({ event: "document", markdown: doc, engine, model });
      done("document");

      running("drawings"); if (!(await wait(200))) return;
      emit({ event: "drawings", figures });
      done("drawings");

      running("gallery"); if (!(await wait(180))) return;
      emit({ event: "gallery", images: (byName.cases_data.cases || []).map((c, i) => ({ url: `/api/legacy/cases/${c.project_id}/image/${i % 3}`, title: c.project_name, title_en: c.project_name_en, id: c.project_id })) });
      done("gallery");

      if (byName.done.instruction) emit({ event: "instruction", instruction: byName.done.instruction });
      emit({ event: "done", ...byName.done, drawings: figures, tokens: Math.round(180 + doc.length / 1.8), credits: creditsLeft, cost, engine, model });
      trackEvent("planning", mode, { lang, credits: cost, engine });
    } catch (err) {
      console.error("[planning] stream error:", err);
      emit({ event: "error", code: "STREAM_ERROR", message: "The planning stream was interrupted." });
    } finally {
      if (!res.writableEnded) res.end();
    }
  };

  // Concept drawings are deterministic SVGs addressed by type + brief: public so
  // they can load inside <img> (no auth header there), cacheable for a day.
  const figureHandler = (ctx) => {
    const type = ctx.query.get("type") || "";
    if (!FIGURE_TYPES.includes(type)) throw new HttpError(400, "INVALID_FIGURE_TYPE", "Unknown figure type.");
    const prog = (ctx.query.get("prog") || "generic").slice(0, 40);
    const site = (ctx.query.get("site") || "default").slice(0, 40);
    const seed = Math.max(0, Math.min(4294967295, Number.parseInt(ctx.query.get("seed") || "1", 10) || 1));
    const lang = ctx.query.get("lang") === "en" ? "en" : "zh";
    const mode = (ctx.query.get("mode") || "cutaway").slice(0, 20);
    const area = Math.max(0, Math.min(200000, Number.parseInt(ctx.query.get("area") || "0", 10) || 0));
    const classes = Math.max(0, Math.min(200, Number.parseInt(ctx.query.get("classes") || "0", 10) || 0));
    if (type === "plan3d" && !PLAN3D_MODES.includes(mode)) throw new HttpError(400, "INVALID_FIGURE_MODE", "Unknown 3D figure mode.");
    const svg = type === "plan3d"
      ? renderPlan3dSvg({ prog, site, seed, lang, area, classes, mode })
      : renderFigure({ type, prog, site, seed, lang });
    ctx.res.writeHead(200, {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=86400",
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff"
    });
    ctx.res.end(svg);
  };
  router.get("/api/legacy/planning/figure.svg", figureHandler);
  router.get("/api/rag/planning/figure.svg", figureHandler);

  // Machine-readable spatial programme behind the A-06 figure: footprint,
  // per-floor room packing, core and circulation — deterministic per seed.
  const floorplanHandler = (ctx) => {
    const prog = (ctx.query.get("prog") || "generic").slice(0, 40);
    const site = (ctx.query.get("site") || "default").slice(0, 40);
    const seed = Math.max(0, Math.min(4294967295, Number.parseInt(ctx.query.get("seed") || "1", 10) || 1));
    const lang = ctx.query.get("lang") === "en" ? "en" : "zh";
    const area = Math.max(0, Math.min(200000, Number.parseInt(ctx.query.get("area") || "0", 10) || 0));
    const classes = Math.max(0, Math.min(200, Number.parseInt(ctx.query.get("classes") || "0", 10) || 0));
    const programme = isInteriorProgram(prog)
      ? buildInteriorProgramme({ typeKey: prog, conditionKey: site, seed, lang, area })
      : buildSpatialProgramme({ programKey: prog, siteKey: site, seed, lang, area, classes });
    sendJson(ctx.res, 200, { success: true, programme, schedule: roomSchedule(programme) });
  };
  router.get("/api/legacy/planning/floorplan.json", floorplanHandler);
  router.get("/api/rag/planning/floorplan.json", floorplanHandler);

  // GLTF export for 3D floor plan (cad-viewer compatible)
  const gltfHandler = (ctx) => {
    const prog = (ctx.query.get("prog") || "generic").slice(0, 40);
    const site = (ctx.query.get("site") || "default").slice(0, 40);
    const seed = Math.max(0, Math.min(4294967295, Number.parseInt(ctx.query.get("seed") || "1", 10) || 1));
    const lang = ctx.query.get("lang") === "en" ? "en" : "zh";
    const area = Math.max(0, Math.min(200000, Number.parseInt(ctx.query.get("area") || "0", 10) || 0));
    const classes = Math.max(0, Math.min(200, Number.parseInt(ctx.query.get("classes") || "0", 10) || 0));
    const mode = (ctx.query.get("mode") || "cutaway").slice(0, 20);
    const includeRooms = ctx.query.get("rooms") !== "0";
    const includeWalls = ctx.query.get("walls") !== "0";
    const includeCore = ctx.query.get("core") !== "0";
    const includeCorridor = ctx.query.get("corridor") !== "0";
    const includeSlabs = ctx.query.get("slabs") !== "0";

    const programme = isInteriorProgram(prog)
      ? buildInteriorProgramme({ typeKey: prog, conditionKey: site, seed, lang, area })
      : buildSpatialProgramme({ programKey: prog, siteKey: site, seed, lang, area, classes });
    const gltfJson = exportGltf(programme, {
      includeRooms,
      includeWalls,
      includeCore,
      includeCorridor,
      includeSlabs,
    });
    ctx.res.writeHead(200, {
      "Content-Type": "model/gltf+json; charset=utf-8",
      "Cache-Control": "public, max-age=86400",
      "Content-Disposition": `inline; filename="floorplan-${prog}-${site}-seed${seed}.gltf"`,
      "X-Content-Type-Options": "nosniff"
    });
    ctx.res.end(gltfJson);
  };
  router.get("/api/legacy/planning/floorplan.gltf", gltfHandler);
  router.get("/api/rag/planning/floorplan.gltf", gltfHandler);

  router.post("/api/legacy/planning/generate_stream", streamHandler);
  router.post("/api/rag/planning/generate_stream", streamHandler);

  // EST-01: parametric concept-cost estimate — same assumptions the planning
  // brief quotes, exposed for the standalone estimate tool. Query params:
  // prog, area, classes, quality (economy|standard|premium), site, floors.
  const estimateHandler = (ctx) => {
    const prog = (ctx.query.get("prog") || "generic").slice(0, 40);
    const site = (ctx.query.get("site") || "default").slice(0, 40);
    const quality = (ctx.query.get("quality") || "standard").slice(0, 20);
    const area = Math.max(0, Math.min(ESTIMATE_LIMITS.areaMax, Number.parseInt(ctx.query.get("area") || "0", 10) || 0));
    const classes = Math.max(0, Math.min(ESTIMATE_LIMITS.classesMax, Number.parseInt(ctx.query.get("classes") || "0", 10) || 0));
    const floors = Math.max(ESTIMATE_LIMITS.floorsMin, Math.min(ESTIMATE_LIMITS.floorsMax, Number.parseInt(ctx.query.get("floors") || "1", 10) || 1));
    sendJson(ctx.res, 200, { success: true, estimate: estimateCost({ programKey: prog, area, classes, quality, siteKey: site, floors }) });
  };
  router.get("/api/legacy/planning/estimate.json", estimateHandler);
  router.get("/api/rag/planning/estimate.json", estimateHandler);

  // EST catalogue: programmes, quality/site multipliers, cost categories and
  // limits — the single source the estimate page renders its controls from.
  const estimateOptionsHandler = () => ({ success: true, options: estimateOptions() });
  router.get("/api/legacy/planning/estimate-options.json", estimateOptionsHandler);
  router.get("/api/rag/planning/estimate-options.json", estimateOptionsHandler);
}

function chunkText(text, size) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    let end = Math.min(text.length, i + size);
    // Prefer to break on a newline so markdown renders cleanly while streaming.
    const nl = text.lastIndexOf("\n", end);
    if (nl > i && end < text.length) end = nl + 1;
    out.push(text.slice(i, end));
    i = end;
  }
  return out;
}

export { STEPS };
