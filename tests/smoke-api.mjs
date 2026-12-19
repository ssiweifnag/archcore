// End-to-end API smoke test. Usage: node tests/smoke-api.mjs [baseUrl]
// Exercises every backend endpoint against a running server (default http://localhost:4173).

const B = process.argv[2] || process.env.ARCHCORE_URL || "http://localhost:4173";
let failed = 0;

const j = async (method, path, body, token) => {
  const r = await fetch(B + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const ct = r.headers.get("content-type") || "";
  const data = ct.includes("json") ? await r.json() : await r.text();
  return { status: r.status, data, ct };
};
const check = (label, cond, extra = "") => {
  if (cond) console.log("  ok  ", label);
  else { failed += 1; console.log("  FAIL", label, extra); }
};

console.log("Smoke test against", B);

let r = await j("GET", "/healthz");
check("process liveness", r.status === 200 && r.data.status === "ok");
r = await j("GET", "/readyz");
check("persistence readiness", r.status === 200 && r.data.status === "ready" && ["json", "postgres"].includes(r.data.storage));

r = await j("GET", "/api/health");
check("health", r.status === 200 && r.data.status === "ok");

const uname = "tester_" + Math.random().toString(36).slice(2, 8);
r = await j("POST", "/api/legacy/auth/register", { username: uname, password: "secret123" });
check("register", r.status === 200 && r.data.token && r.data.user.credits === 200 && r.data.bonus === 200, JSON.stringify(r.data).slice(0, 120));
const token = r.data.token;
let bal = 200;
r = await j("GET", "/api/legacy/auth/me", null, token);
check("me", r.status === 200 && r.data.user.username === uname && r.data.user.credits === 200);
r = await j("POST", "/api/legacy/auth/login", { username: uname, password: "secret123" });
check("login", r.status === 200 && Boolean(r.data.token));
r = await j("POST", "/api/legacy/auth/login", { username: uname, password: "wrong-pass" });
check("login wrong password rejected", r.status === 401);
r = await j("GET", "/api/legacy/credits/balance", null, token);
check("balance", r.status === 200 && r.data.credits === 200 && r.data.max === null, JSON.stringify(r.data));

r = await j("GET", "/api/legacy/stats");
check("stats", r.status === 200 && r.data.cases === 67 && r.data.images === 201 && r.data.registered_users >= 1);
r = await j("GET", "/api/legacy/cases/meta");
check("cases meta", r.status === 200 && r.data.total === 67 && r.data.types.length > 5 && r.data.materials.length > 5 && r.data.yearRange.min < 0, JSON.stringify(r.data).slice(0, 160));
r = await j("GET", "/api/legacy/cases/W028");
check("case detail", r.status === 200 && r.data.case.project_name === "落水山莊" && r.data.case.images.length === 3 && r.data.case.features.length === 15);
r = await j("GET", "/api/legacy/cases/W029/image/1");
check("case image svg", r.status === 200 && r.ct.includes("image/svg+xml") && r.data.startsWith("<svg"));
r = await j("GET", "/api/legacy/cases/NOPE/image/0");
check("case image 404", r.status === 404);

r = await j("POST", "/api/legacy/search/text", { query: "混凝土 懸挑 住宅", topK: 5 });
check("search text zh", r.status === 200 && r.data.results.length > 0 && r.data.results[0].similarity > 0, JSON.stringify(r.data).slice(0, 200));
console.log("        top:", r.data.results?.map((x) => `${x.project_name}:${x.similarity}`).join(" | "));
r = await j("POST", "/api/legacy/search/text", { query: "dome stone", topK: 5 });
check("search text en", r.status === 200 && r.data.results.length > 0);
console.log("        top:", r.data.results?.map((x) => `${x.project_name_en}:${x.similarity}`).join(" | "));
r = await j("POST", "/api/legacy/search/text", { query: "展覽", filters: { types: ["文化建築"], materials: ["混凝土"], exclude: "羅浮宮" }, topK: 10 });
check("search text filters", r.status === 200 && r.data.results.every((x) => x.type === "文化建築" && x.materials.includes("混凝土")));

const vec = [0.5, 0.5, 0.45, 0.3, 0.2, 0.4, 0.3, 0.2, 0.4, 0.67, 0.25, 0.4, 0.5, 0.5, 0.5];
r = await j("POST", "/api/legacy/search/image", { features: vec, topK: 5 });
check("search image", r.status === 200 && r.data.results.length === 5);
console.log("        top:", r.data.results?.map((x) => `${x.project_name}:${x.similarity}`).join(" | "));
r = await j("POST", "/api/legacy/search/image", { features: [1, 2, 3] });
check("search image invalid features 400", r.status === 400);
r = await j("POST", "/api/legacy/sketchoff/search/sketch/image", { features: vec, topK: 5 });
check("sketch search uses drawings", r.status === 200 && r.data.results.every((x) => x.media_type === "MediaPlan"));
r = await j("POST", "/api/legacy/search/gallery/text", { query: "哥德", topK: 5 });
check("gallery alias", r.status === 200 && r.data.results.length > 0);
r = await j("POST", "/api/legacy/search/combined", { query: "穹頂", features: vec, weights: { text: 0.5, image: 0.5 }, filters: { types: ["宗教建築"] }, topK: 5 });
check("combined search", r.status === 200 && r.data.results.length > 0 && r.data.results.every((x) => x.type === "宗教建築"));
console.log("        top:", r.data.results?.map((x) => `${x.project_name}:${x.similarity}`).join(" | "));

r = await j("POST", "/api/legacy/summarize", { query: "混凝土 懸挑", lang: "zh" }, token);
bal -= 2;
check("summarize", r.status === 200 && r.data.summary.includes("案例") && r.data.credits === bal && r.data.cost === 2, JSON.stringify(r.data).slice(0, 160));
r = await j("POST", "/api/legacy/summarize", { query: "concrete cantilever", lang: "en" }, token);
bal -= 2;
check("summarize en", r.status === 200 && r.data.summary.includes("Case") && r.data.credits === bal && r.data.cost === 2);
r = await j("POST", "/api/legacy/credits/consume", { action: "summarize" }, token);
bal -= 2;
check("credits consume", r.status === 200 && r.data.credits === bal && r.data.cost === 2);
r = await j("POST", "/api/legacy/credits/consume", { action: "nope" }, token);
check("credits consume unknown 400", r.status === 400);
r = await j("POST", "/api/legacy/credits/consume", { action: "summarize" });
check("credits consume requires auth", r.status === 401);
r = await j("POST", "/api/legacy/summarize", { query: "x" });
check("summarize requires auth", r.status === 401);

// history CRUD
r = await j("GET", "/api/legacy/history/planning", null, token);
check("planning list empty", r.status === 200 && r.data.items.length === 0);
r = await j("POST", "/api/legacy/history/planning", { prompt: "圖書館設計", mode: "new", lang: "zh", keywords: ["圖書館"], cases: [], document: "# doc" }, token);
check("planning save", r.status === 200 && r.data.id);
const pid = r.data.id;
r = await j("GET", "/api/legacy/history/planning/" + pid, null, token);
check("planning get", r.status === 200 && r.data.item.document === "# doc");
r = await j("DELETE", "/api/legacy/history/planning/" + pid, null, token);
check("planning delete", r.status === 200 && r.data.success);
r = await j("POST", "/api/legacy/history/search", { type: "text", query: "穹頂", count: 3 }, token);
check("search history save", r.status === 200 && r.data.id);
r = await j("GET", "/api/legacy/history/search", null, token);
check("search history list", r.status === 200 && r.data.items.length === 1);
r = await j("DELETE", "/api/legacy/history/search", null, token);
check("search history clear", r.status === 200);

// history agent + atlas
r = await j("GET", "/api/history/graph");
check("history graph", r.status === 200 && r.data.nodes.length > 100 && r.data.edges.length > 200 && r.data.counts.case === 67, JSON.stringify(r.data.counts));
r = await j("GET", "/api/history/cases");
check("history cases", r.status === 200 && r.data.cases.length === 67 && r.data.suggested.zh.length >= 6 && r.data.suggested.en.length >= 5);
r = await j("GET", "/api/atlas/cases");
check("atlas payload", r.status === 200 && r.data.cases.length === 67 && r.data.chapters.length === 14 && r.data.legend.typeEn);
r = await j("GET", "/api/atlas/cases/W006");
check("atlas case", r.status === 200 && r.data.case.name === "帕德嫩神廟");

// RAG / history QA (each answer costs history_ask = 1 credit)
r = await j("POST", "/api/rag/search", { question: "哪些伊斯蘭建築使用穹頂？", lang: "zh" }, token);
bal -= 1;
check("rag search zh", r.status === 200 && r.data.success && r.data.cases.length > 0 && r.data.cases.some((c) => c.project_name === "圓頂清真寺") && r.data.credits === bal && r.data.cost === 1, JSON.stringify(r.data).slice(0, 200));
console.log("        cases:", r.data.cases?.map((c) => c.project_name).join(", "), "| credits:", r.data.credits);
r = await j("POST", "/api/rag/search", { question: "Which buildings use both domes and stone?", lang: "en" }, token);
bal -= 1;
check("rag search en", r.status === 200 && r.data.success && r.data.cases.length > 0 && r.data.answer.includes("Case") && r.data.credits === bal, JSON.stringify(r.data).slice(0, 200));
r = await j("POST", "/api/rag/search", { question: "哪些建築和萬神殿有相似特徵？", lang: "zh" }, token);
bal -= 1;
check("rag similarity", r.status === 200 && r.data.success && r.data.cases.length > 0 && r.data.credits === bal);
r = await j("POST", "/api/rag/search", { question: "介紹佛光寺東大殿", lang: "zh" }, token);
bal -= 1;
check("rag case detail", r.status === 200 && r.data.success && r.data.answer.includes("佛光寺東大殿") && r.data.credits === bal);
r = await j("POST", "/api/rag/search", { question: "查詢建築部位：屋頂", lang: "zh" }, token);
bal -= 1;
check("rag part query", r.status === 200 && r.data.success && r.data.cases.length > 0 && r.data.credits === bal);
r = await j("POST", "/api/rag/search_chunks", { query: "穹頂 混凝土", top_k: 5 });
check("rag chunks", r.status === 200 && r.data.results.length > 0 && r.data.total > 5);
r = await j("GET", "/api/rag/cases/W007");
check("rag case", r.status === 200 && r.data.case.project_name === "萬神殿");
r = await j("GET", "/api/rag/health");
check("rag health", r.status === 200 && r.data.cases === 67);

// courses / zhizhu (each Q&A costs course_ask = 1 credit)
r = await j("GET", "/api/courses");
check("courses payload", r.status === 200 && r.data.courses.length === 85 && r.data.program.totalCredits === 210 && r.data.graph.nodes.length > 85 && r.data.program.practiceRatio === "16.2%" && r.data.program.name === "建築學士學位學程" && r.data.program.college === "逢甲大學建築專業學院", JSON.stringify({ t: r.data.program.totalCredits, pr: r.data.program.practiceRatio, n: r.data.courses.length }));
r = await j("POST", "/api/zhizhu/qa", { question: "建築設計(三) 的先修課程是什麼？", lang: "zh", role: "student" }, token);
bal -= 1;
check("zhizhu prereq zh", r.status === 200 && r.data.success && r.data.related.length >= 2 && r.data.answer.includes("先修") && r.data.credits === bal && r.data.cost === 1, JSON.stringify(r.data).slice(0, 200));
r = await j("POST", "/api/zhizhu/qa", { question: "What are the prerequisites of Architectural Design III?", lang: "en", role: "teacher" }, token);
bal -= 1;
check("zhizhu prereq en", r.status === 200 && r.data.success && r.data.answer.includes("Prerequisites") && r.data.credits === bal, JSON.stringify(r.data).slice(0, 200));
r = await j("POST", "/api/zhizhu/qa", { question: "畢業需要多少學分？", lang: "zh" }, token);
bal -= 1;
check("zhizhu credits", r.status === 200 && r.data.answer.includes("156") && r.data.credits === bal);
r = await j("POST", "/api/zhizhu/qa", { question: "二年級有哪些必修課？", lang: "zh" }, token);
bal -= 1;
check("zhizhu list", r.status === 200 && r.data.answer.includes("必修課") && r.data.credits === bal);
r = await j("POST", "/api/zhizhu/qa", { question: "介紹建築構造", lang: "zh" }, token);
bal -= 1;
check("zhizhu detail", r.status === 200 && r.data.answer.includes("建築構造") && r.data.credits === bal);
r = await j("GET", "/api/legacy/credits/balance", null, token);
check("balance tracks every deduction", r.status === 200 && r.data.credits === bal && bal === 200 - 6 - 5 - 5, JSON.stringify({ got: r.data.credits, want: bal }));

// feedback + metrics
r = await j("POST", "/api/feedback", { type: "功能建議", content: "希望增加更多台灣案例", contact: "", source: "landing" });
check("feedback create", r.status === 200 && r.data.id);
const fid = r.data.id;
r = await j("POST", "/api/feedback", { type: "功能建議", content: "短" });
check("feedback too short 400", r.status === 400);
r = await j("POST", "/api/legacy/metrics/pageview", { path: "/" });
check("pageview", r.status === 200);

r = await j("GET", "/api/admin/metrics/dashboard?days=7", null, token);
check("admin forbidden for user", r.status === 403);
r = await j("POST", "/api/legacy/auth/login", { username: "owner", password: process.env.ARCHCORE_OWNER_PASSWORD || "owner-archcore" });
check("owner login", r.status === 200 && r.data.user.role === "owner");
const ot = r.data.token;
r = await j("GET", "/api/admin/metrics/dashboard?days=7", null, ot);
check("admin dashboard", r.status === 200 && r.data.pageviews.total >= 1 && r.data.users.total >= 2 && r.data.feedback.pending >= 1 && r.data.series.length === 7, JSON.stringify(r.data).slice(0, 200));
r = await j("GET", "/api/admin/feedback", null, ot);
check("admin feedback list", r.status === 200 && r.data.counts["待處理"] >= 1);
r = await j("PATCH", "/api/admin/feedback/" + fid, { status: "已處理" }, ot);
check("feedback patch", r.status === 200 && r.data.item.status === "已處理");
r = await j("GET", "/api/admin/metrics/recent?limit=5", null, ot);
check("admin recent", r.status === 200 && r.data.items.length === 5);
r = await j("GET", "/api/nope");
check("unknown api 404", r.status === 404 && r.data.error === "NOT_FOUND");

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll smoke checks passed");
process.exit(failed ? 1 : 0);
