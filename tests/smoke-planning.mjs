// Streaming planning smoke test. Usage: node tests/smoke-planning.mjs [baseUrl]

const B = process.argv[2] || process.env.ARCHCORE_URL || "http://localhost:4173";
let failed = 0;
const check = (label, cond, extra = "") => {
  if (cond) console.log("  ok  ", label);
  else { failed += 1; console.log("  FAIL", label, extra); }
};

const uname = "plan_" + Math.random().toString(36).slice(2, 8);
let r = await fetch(B + "/api/legacy/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: uname, password: "secret123" }) });
const { token } = await r.json();

async function stream(body, expectStatus = 200) {
  const res = await fetch(B + "/api/legacy/planning/generate_stream", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify(body)
  });
  if (res.status !== expectStatus) return { status: res.status, events: [], raw: await res.text() };
  const text = await res.text();
  const events = text.split("\n").filter(Boolean).map((l) => JSON.parse(l));
  return { status: res.status, events, raw: text };
}

// 1) new
let s = await stream({ prompt: "設計一個現代化的圖書館，要求節能環保", lang: "zh", mode: "new" });
const names = s.events.map((e) => e.event);
check("new: status 200", s.status === 200);
check("new: event sequence", names[0] === "start" && names.includes("design_points") && names.includes("keywords") && names.includes("cases") && names.includes("document") && names.at(-1) === "done", names.join(","));
const doc = s.events.find((e) => e.event === "document")?.markdown || "";
check("new: 6 sections", ["# 1. 設計要點分析", "# 2. 關鍵詞", "# 3. 參考案例連結", "# 4. 相關案例詳情", "# 5. 項目企劃", "# 6. 案例圖片集"].every((h) => doc.includes(h)));
check("new: gallery images", (doc.match(/!\[[^\]]*\]\(\/api\/legacy\/cases\/[^)]+\)/g) || []).length >= 3);
const done1 = s.events.at(-1);
let bal = 200;
check("new: registration bonus is 200 credits", bal === 200 && done1.cost === 10 && done1.credits === bal - 10, JSON.stringify({ c: done1.credits, cost: done1.cost }));
bal -= done1.cost;
console.log("        cases:", (done1.cases || []).map((c) => `${c.project_name}:${c.similarity}`).join(" | "));

// concept drawings (section 7 + deterministic SVG figures)
const drawEv = s.events.find((e) => e.event === "drawings");
const figs = (drawEv && drawEv.figures) || [];
check("new: drawings event carries 6 figures in order", figs.map((f) => f.type).join(",") === "site,plan,section,elevation,axon,plan3d" && figs.every((f) => f.no && f.title && f.caption && f.url.startsWith("/api/legacy/planning/figure.svg?")), JSON.stringify(figs.map((f) => f.type)));
check("new: doc includes section 7 with all figures", doc.includes("# 7. 專案概念圖") && figs.every((f) => doc.includes(`![${f.title}](${f.url})`)));
check("new: done event carries drawings", Array.isArray(done1.drawings) && done1.drawings.length === 6);
const drawStages = s.events.filter((e) => e.event === "stage" && e.step === "drawings").map((e) => e.status);
check("new: drawings stage ran between document and gallery", drawStages.join(",") === "running,done" && names.indexOf("drawings") > names.indexOf("document") && names.indexOf("drawings") < names.indexOf("gallery"), drawStages.join(","));
let figsOk = true;
let figDetail = "";
const figBodies = [];
for (const f of figs) {
  const fr = await fetch(B + f.url);
  const body = await fr.text();
  figBodies.push(body);
  const good = fr.status === 200 && (fr.headers.get("content-type") || "").includes("image/svg+xml") && body.startsWith("<svg") && body.includes("</svg>") && !/NaN|undefined|null/.test(body) && (fr.headers.get("cache-control") || "").includes("max-age=86400");
  if (!good) { figsOk = false; figDetail = `${f.type}:${fr.status}:${fr.headers.get("content-type")}:${body.length}`; break; }
}
check("figures: all 6 SVGs served, cached, free of NaN/undefined", figsOk, figDetail);
const again = await (await fetch(B + figs[0].url)).text();
check("figures: deterministic output for same URL", again === figBodies[0] && again.length > 2000, String(again.length));
const other = await fetch(B + figs[0].url.replace(/seed=\d+/, "seed=987654"));
const otherBody = await other.text();
check("figures: seed changes the drawing", other.status === 200 && otherBody !== figBodies[0]);
const badFig = await fetch(B + "/api/legacy/planning/figure.svg?type=floor");
const badFigData = await badFig.json().catch(() => ({}));
check("figures: unknown type → 400 INVALID_FIGURE_TYPE", badFig.status === 400 && badFigData.error === "INVALID_FIGURE_TYPE", String(badFig.status));
const ragFig = await fetch(B + "/api/rag/planning/figure.svg?type=axon&lang=en");
const ragFigBody = await ragFig.text();
check("figures: rag alias serves English axon 3D drawing", ragFig.status === 200 && ragFigBody.includes("Axonometric 3D") && ragFigBody.includes("A-05"), String(ragFig.status));
// Phase A: 3D floor plan (plan3d / A-06) figure + floorplan.json programme
const p3url = "/api/legacy/planning/figure.svg?type=plan3d&prog=school&site=urban&classes=24&seed=7";
const p3 = await fetch(B + p3url);
const p3Body = await p3.text();
check("plan3d: SVG served, cached and free of NaN/undefined", p3.status === 200 && (p3.headers.get("content-type") || "").includes("image/svg+xml") && p3Body.startsWith("<svg") && p3Body.includes("</svg>") && !/NaN|undefined/.test(p3Body) && (p3.headers.get("cache-control") || "").includes("max-age=86400") && p3Body.includes("A-06"), `${p3.status}:${p3Body.length}`);
const p3exp = await (await fetch(B + p3url + "&mode=exploded")).text();
check("plan3d: exploded mode differs from cutaway", p3exp !== p3Body && p3exp.startsWith("<svg"), String(p3exp.length));
const p3bad = await fetch(B + p3url + "&mode=bogus");
const p3badData = await p3bad.json().catch(() => ({}));
check("plan3d: unknown mode → 400 INVALID_FIGURE_MODE", p3bad.status === 400 && p3badData.error === "INVALID_FIGURE_MODE", String(p3bad.status));
const fp = await fetch(B + "/api/legacy/planning/floorplan.json?prog=school&site=urban&classes=24&seed=7");
const fpData = await fp.json().catch(() => ({}));
const programme = fpData.programme || {};
const lvls = programme.levels || [];
const fpW = (programme.footprint || {}).w;
const fpD = (programme.footprint || {}).d;
const roomsIn = lvls.every((l) => (l.placed || []).every((r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= fpW && r.y + r.d <= fpD));
check("floorplan: programme JSON, floors 2..6, one level per floor", fp.status === 200 && fpData.success === true && programme.floors >= 2 && programme.floors <= 6 && lvls.length === programme.floors, JSON.stringify({ s: fp.status, f: programme.floors, l: lvls.length }));
check("floorplan: L1 starts with the entrance hall; rooms inside footprint", (lvls[0]?.placed || []).some((r) => r.id === "r-lobby") && roomsIn, JSON.stringify({ l1: (lvls[0]?.placed || []).length }));
const sch = fpData.schedule || {};
const schRooms = (sch.floors || []).flatMap((f) => f.rooms || []);
check("floorplan: room schedule lists every room with name + area", sch.unit === "m²" && (sch.floors || []).length === lvls.length && schRooms.length === lvls.reduce((s, l) => s + (l.placed || []).length, 0) && schRooms.every((r) => typeof r.name === "string" && r.name.length > 0 && r.area > 0) && (sch.totals || {}).netArea > 0 && (sch.totals || {}).floorArea > 0, JSON.stringify({ n: schRooms.length, t: sch.totals }));
const fpInt = await fetch(B + "/api/legacy/planning/floorplan.json?prog=residential-unit&site=corner&seed=5&lang=zh");
const fpIntData = await fpInt.json().catch(() => ({}));
const intRooms = ((fpIntData.schedule || {}).floors || []).flatMap((f) => f.rooms || []);
check("floorplan: interior schedule names rooms with areas (客廳 …)", fpInt.status === 200 && intRooms.length === 7 && intRooms.some((r) => r.name === "客廳") && intRooms.every((r) => r.area > 0), JSON.stringify(intRooms.map((r) => r.name)));
const previous = { prompt: done1.prompt, keywords: done1.keywords, cases: done1.cases, document: doc };

// EST-01: concept estimate quoted in the brief (5.3) + estimate.json endpoint
check("estimate: brief quotes concept cost with range", doc.includes("概念造價估算") && doc.includes("NT$") && doc.includes("合理區間") && doc.includes("預備費"), doc.split("\n").find((l) => l.includes("概念造價")) || "");
check("market: building brief quotes an 8-item market excerpt", doc.includes("市場行情參考（節錄）") && doc.includes("竹節鋼筋 SD280") && doc.includes("115 年第四季（2026 Q4）") && (doc.match(/^\| .* \| .* \| .* \| ?/gm) || []).length >= 8, doc.split("\n").find((l) => l.includes("市場行情參考")) || "");
check("market: brief links the full rates CSV", doc.includes("[下載完整行情表 CSV](/api/costs/rates.csv)"));
const estRes = await fetch(B + "/api/legacy/planning/estimate.json?prog=school&area=3500&floors=3&quality=standard");
const estData = await estRes.json().catch(() => ({}));
const est = estData.estimate || {};
check("estimate: endpoint breakdown sums to total", estRes.status === 200 && est.currency === "NT$" && est.total === est.unitRate * 3500 && (est.breakdown || []).reduce((s, b) => s + b.amount, 0) === est.total && est.range.low < est.total && est.total < est.range.high, JSON.stringify({ t: est.total, r: est.range }));
const estIntRes = await fetch(B + "/api/rag/planning/estimate.json?prog=residential-unit&area=90");
const estInt = (await estIntRes.json().catch(() => ({}))).estimate || {};
check("estimate: rag alias prices interiors", estIntRes.status === 200 && estInt.scope === "interior" && estInt.total === estInt.unitRate * 90, JSON.stringify({ s: estInt.scope, t: estInt.total }));
// The estimate page renders its controls from this catalogue (single source).
const estOptRes = await fetch(B + "/api/legacy/planning/estimate-options.json");
const estOptData = await estOptRes.json().catch(() => ({}));
const estOpt = estOptData.options || {};
check("estimate options: catalogue served with programmes, factors, categories, limits",
  estOptRes.status === 200 && (estOpt.programs || []).length >= 10 && (estOpt.qualities || []).length === 3 && (estOpt.sites || []).length >= 6 && (estOpt.categories || []).length === 6 && estOpt.limits && estOpt.limits.areaMax > 0,
  JSON.stringify({ p: (estOpt.programs || []).length, q: (estOpt.qualities || []).length, s: (estOpt.sites || []).length, c: (estOpt.categories || []).length }));
const estOptRag = await fetch(B + "/api/rag/planning/estimate-options.json");
check("estimate options: rag alias serves the same catalogue", estOptRag.status === 200 && ((await estOptRag.json().catch(() => ({}))).options || {}).limits, String(estOptRag.status));

// INT-07: interior briefs route to indoor programmes (correct figures,
// cases and section wording), without disturbing the building flow above.
const intS = await stream({ prompt: "我想設計一個 90 平方公尺的住宅室內，包含客廳、主臥室與餐廚，重視自然採光", lang: "zh", mode: "new" });
bal -= 10; // the interior "new" brief above also costs 10 credits
const intDoc = intS.events.find((e) => e.event === "document")?.markdown || "";
const intDraws = (intS.events.find((e) => e.event === "drawings")?.figures) || [];
const intDone = intS.events.at(-1);
check("interior: 6 sections with indoor wording", ["# 1. 設計要點分析", "# 2. 關鍵詞", "# 3. 參考案例連結", "# 4. 相關案例詳情", "# 5. 項目企劃", "# 6. 案例圖片集"].every((h) => intDoc.includes(h)) && intDoc.includes("住宅室內") && intDoc.includes("空間條件") && !intDoc.includes("場地條件"));
check("market: interior brief switches to the interior excerpt", intDoc.includes("市場行情參考（節錄）") && intDoc.includes("乾式石膏板輕隔間") && !intDoc.includes("竹節鋼筋 SD280"), intDoc.split("\n").find((l) => l.includes("市場行情參考")) || "");
check("interior: cases retrieved (indoor ones rank first once ingested)", (intDone.cases || []).length >= 3 && (!intDone.cases.some((c) => c.project_id.startsWith("A1")) || intDone.cases[0].project_id.startsWith("A1")), JSON.stringify((intDone.cases || []).map((c) => c.project_id)));
check("interior: plan3d figure uses the interior programme", intDraws.length === 6 && intDraws[5].type === "plan3d" && intDraws[5].url.includes("prog=residential-unit") && intDraws[5].url.includes("site=corner"), intDraws[5] && intDraws[5].url);
check("interior: no building types in figure URLs", intDraws.every((f) => !f.url.includes("prog=school") && !f.url.includes("prog=housing") && !f.url.includes("prog=generic")), JSON.stringify(intDraws.map((f) => f.url)));
const fpIntDoc = await fetch(B + "/api/legacy/planning/floorplan.json?prog=residential-unit&site=corner&seed=5&lang=zh");
const fpIntDocData = await fpIntDoc.json().catch(() => ({}));
check("interior: floorplan still serves the room schedule", fpIntDoc.status === 200 && ((fpIntDocData.schedule || {}).floors || []).length === 1, JSON.stringify({ s: fpIntDoc.status }));

// 2) ask
s = await stream({ mode: "ask", instruction: "如何進一步提升節能效果？", previous, lang: "zh" });
const reply = s.events.find((e) => e.event === "reply")?.markdown || "";
check("ask: reply returned", reply.includes("節能") && reply.includes("### 回覆"), reply.slice(0, 80));
check("ask: deltas streamed", s.events.filter((e) => e.event === "reply_delta").length >= 2);
check("ask: credits deducted", s.events.at(-1).cost === 4 && s.events.at(-1).credits === bal - 4, JSON.stringify({ c: s.events.at(-1).credits, cost: s.events.at(-1).cost }));
bal -= s.events.at(-1).cost;

// 3) refine
s = await stream({ mode: "refine", instruction: "補充無障礙設計與高齡友善動線", previous, lang: "zh" });
const doc2 = s.events.find((e) => e.event === "document")?.markdown || "";
check("refine: revision note in doc", doc2.includes("深化修訂方向") && doc2.includes("無障礙設計"));
check("refine: doc keeps section 7 drawings", doc2.includes("# 7. 專案概念圖") && (doc2.match(/figure\.svg\?type=/g) || []).length === 6, String((doc2.match(/figure\.svg\?type=/g) || []).length));
check("refine: credits deducted", s.events.at(-1).cost === 8 && s.events.at(-1).credits === bal - 8, JSON.stringify({ c: s.events.at(-1).credits, cost: s.events.at(-1).cost }));
bal -= s.events.at(-1).cost;

// 4) summarize
s = await stream({ mode: "summarize", previous, lang: "zh" });
const doc3 = s.events.find((e) => e.event === "document")?.markdown || "";
check("summarize: concise doc", doc3.includes("精要總結版") && doc3.includes("# 5. 項目企劃"));
const gallery3 = ((doc3.split("# 6.")[1] || "").split("# 7.")[0]).match(/!\[[^\]]*\]\(/g) || [];
check("summarize: gallery limited to 3", gallery3.length === 3, String(gallery3.length));
check("summarize: drawings still appended after gallery", doc3.includes("# 7. 專案概念圖") && (doc3.match(/figure\.svg\?type=/g) || []).length === 6);
check("summarize: credits deducted", s.events.at(-1).cost === 6 && s.events.at(-1).credits === bal - 6, JSON.stringify({ c: s.events.at(-1).credits, cost: s.events.at(-1).cost }));
bal -= s.events.at(-1).cost;

// 5) English new
s = await stream({ prompt: "Design a contemporary art museum in an old town, focusing on daylight and heritage", lang: "en", mode: "new" });
const docEn = s.events.find((e) => e.event === "document")?.markdown || "";
check("en: 6 sections", ["# 1. Design brief analysis", "# 2. Keywords", "# 3. Reference case links", "# 4. Related case details", "# 5. Project plan", "# 6. Case image gallery"].every((h) => docEn.includes(h)), docEn.slice(0, 200));
check("en: market excerpt is localised", docEn.includes("Market-rate reference (excerpt)") && docEn.includes("SD280") && docEn.includes("2026 Q4"), docEn.split("\n").find((l) => l.includes("Market-rate reference")) || "");
check("en: market excerpt links the rates CSV", docEn.includes("[download the full rates CSV](/api/costs/rates.csv)"));
console.log("        en cases:", (s.events.at(-1).cases || []).map((c) => `${c.project_name_en}:${c.similarity}`).join(" | "));
check("en: section 7 concept drawings with English titles", docEn.includes("# 7. Concept drawings") && docEn.includes("Axonometric 3D") && docEn.includes("Site plan") && docEn.includes("3D floor plan") && (docEn.match(/figure\.svg\?type=/g) || []).length === 6);
check("en: drawings event figures use English titles", ((s.events.find((e) => e.event === "drawings") || {}).figures || []).every((f) => f.title === f.title_en && f.url.includes("lang=en")));
check("en: credits deducted", s.events.at(-1).cost === 10 && s.events.at(-1).credits === bal - 10, JSON.stringify({ c: s.events.at(-1).credits, cost: s.events.at(-1).cost }));
bal -= s.events.at(-1).cost;
const balRes = await (await fetch(B + "/api/legacy/credits/balance", { headers: { Authorization: "Bearer " + token } })).json();
check("balance endpoint matches running total", balRes.credits === bal && balRes.max === null, JSON.stringify({ got: balRes.credits, want: bal }));

// 6) validation errors
s = await stream({ prompt: "", mode: "new", lang: "zh" }, 400);
check("empty prompt 400", s.status === 400);
s = await stream({ mode: "refine", instruction: "x", previous: null, lang: "zh" }, 400);
check("missing context 400", s.status === 400);
const noAuth = await fetch(B + "/api/legacy/planning/generate_stream", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: "design a modern library", mode: "new" }) });
check("guest stream accepted 200 (no token)", noAuth.status === 200);
await noAuth.text();

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll planning stream checks passed");
process.exit(failed ? 1 : 0);
