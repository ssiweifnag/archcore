// Self-contained integration test for the owner admin console:
//   - admin module registry (GET /api/admin/modules)
//   - custom case data (add → searchable/atlas/graph → persisted → removed)
//   - external links (validated, ordered, public endpoint hides disabled items)
//   - NVIDIA API key / model / endpoint stored from the dashboard (mock NVIDIA endpoint)
//   - credit prices (admin CRUD, public costs endpoint, reset, persistence) + real per-action deduction
//   - web search provider (keyless by default, keyed providers, env fallback) + case research (mock Tavily endpoint, heuristic + NVIDIA extraction)
//   - editable ArchWeave curriculum (export / import-replace / reset)
//   - quarterly construction market rates (public table, owner edits, roll, reset)
//   - user management (disable/enable, password reset, delete), credit grants (real balance change + reversal),
//     structured system logs (ring buffer), backup & restore (stored snapshots + bundle import)
// Uses its own port, a temp data dir and a mock NVIDIA/search server — the real data/runtime
// directory and any real API key are never touched.
// Usage: node tests/smoke-admin-console.mjs

import http from "node:http";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.ARCHCORE_TEST_PORT || 4192);
const MOCK_PORT = Number(process.env.ARCHCORE_TEST_MOCK_PORT || 4193);
const B = `http://127.0.0.1:${PORT}`;
const MOCK_BASE = `http://127.0.0.1:${MOCK_PORT}/v1`;
const ADMIN_KEY = "nvapi-admin-key-0001";
const ADMIN_KEY_2 = "nvapi-admin-key-0002";
const ENV_KEY = "nvapi-env-key-0003";
const ADMIN_MODEL = "mock/admin-model-a";
const MOCK_ORIGIN = `http://127.0.0.1:${MOCK_PORT}`;
const SEARCH_KEY = "tvly-admin-search-key-0009";
const SEARCH_KEY_2 = "tvly-admin-search-key-0010";
const SEARCH_ENV_KEY = "tvly-env-search-key-0011";
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "archcore-admin-"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = 0;
const check = (label, cond, extra = "") => {
  if (cond) console.log("  ok  ", label);
  else { failed += 1; console.log("  FAIL", label, extra); }
};

// ── Mock NVIDIA + search endpoint ───────────────────────────────────
const mock = {
  accepted: new Set([ADMIN_KEY, ADMIN_KEY_2, ENV_KEY]),
  requests: [],
  searchKeys: new Set([SEARCH_KEY, SEARCH_KEY_2, SEARCH_ENV_KEY]),
  searchRequests: [],
  searchMode: "ok",      // ok | fail | empty
  researchReply: "json"  // json | badjson
};

// Deterministic search results for the mock Tavily provider. Titles/snippets carry HTML
// to verify tag stripping; facts are chosen so the heuristic extractor can parse them.
function searchFixtures() {
  return [
    { title: "<b>Sydney Opera House</b>", url: "https://example.org/unesco/opera-house", content: "The <em>Sydney Opera House</em> is a performing arts centre on Sydney Harbour in Sydney, Australia. Designed by Jorn Utzon, it opened in 1973 and is famous for its curved concrete shells and glass curtain walls." },
    { title: "Sydney Opera House – facts", url: "https://example.org/facts", content: "Its shell-shaped roof rises above the harbour. The facade combines glass and steel, while the interior halls use timber." },
    { title: "Sydney Opera House history", url: "https://example.org/history", content: "Construction lasted fourteen years and the building opened in 1973. It is one of the most recognisable landmarks in the world." },
    { title: "Sydney Opera House visiting guide", url: "https://example.org/visit", content: "Located at Bennelong Point on Sydney Harbour, the venue hosts opera, theatre and concerts for visitors from around the globe." },
    { title: "Utzon and the Sydney Opera House", url: "https://example.org/utzon", content: "Danish designer Jorn Utzon created the iconic shells of this harbour landmark." },
    { title: "Opera House harbour icon", url: "https://example.org/icon", content: "The Opera House attracts millions of visitors each year and is illuminated at night." }
  ];
}

function mockReply(system, user) {
  if (user.includes("Reply with the single word: ok")) return "ok";
  if (user.includes("Return keys: name, en, type")) {
    if (mock.researchReply === "badjson") return "Sorry, the search results do not contain enough detail.";
    return JSON.stringify({
      name: "雪梨歌劇院", en: "Sydney Opera House", type: "文化建築", scale: "單體建築",
      chapter: "當代建築", period: "當代時期", rec: "理解", year: "1973", y0: 1973, y1: 1973,
      country: "澳洲", countryEn: "Australia", place: "雪梨", placeEn: "Sydney",
      arch: "約恩·烏松", archEn: "Jørn Utzon", lat: -33.8568, lon: 151.2153,
      mat: ["混凝土", "鋼", "玻璃"], feat: ["曲面", "拱券", "屋頂花園"], part: ["屋頂", "立面"],
      desc: "雪梨歌劇院位於澳洲雪梨港，由丹麥建築師約恩·烏松設計，於一九七三年落成，以貝殼狀屋頂與港灣景觀聞名於世。",
      descEn: "Sydney Opera House, designed by Jørn Utzon and completed in 1973, is famed for its shell-like roofs on Sydney Harbour."
    });
  }
  return "NVIDIA-MOCK-SUMMARY 這是由後台設定的 NVIDIA 模型產生的檢索總結，先點出最相關的案例並說明理由。";
}

const mockServer = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const raw = Buffer.concat(chunks).toString("utf8");
    let body = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch { body = {}; }
    const url = new URL(req.url, "http://localhost");
    const auth = req.headers.authorization || "";
    const send = (status, obj) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
    // Mock Tavily-compatible search provider (POST /tavily/search) — separate key set.
    if (url.pathname === "/tavily/search") {
      if (req.method !== "POST") return send(405, { detail: { error: "method not allowed" } });
      const skey = auth.startsWith("Bearer ") ? auth.slice(7) : "";
      const q = typeof body.query === "string" ? body.query : "";
      mock.searchRequests.push({ method: req.method, key: skey, query: q, max: body.max_results });
      if (!mock.searchKeys.has(skey)) return send(401, { detail: { error: "Unauthorized" } });
      if (mock.searchMode === "fail") return send(500, { detail: { error: "mock search failure" } });
      if (mock.searchMode === "empty") return send(200, { query: q, results: [] });
      const limit = Math.max(1, Math.min(6, Number(body.max_results) || 3));
      return send(200, { query: q, results: searchFixtures().slice(0, limit) });
    }
    mock.requests.push({ method: req.method, path: url.pathname, auth, model: body.model });
    const key = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!mock.accepted.has(key)) return send(401, { error: { message: "Invalid API key" } });
    if (req.method === "GET" && url.pathname === "/v1/models") {
      return send(200, { data: [{ id: "meta/llama-3.3-70b-instruct" }, { id: ADMIN_MODEL }, { id: "mock/env-model" }] });
    }
    if (req.method === "POST" && url.pathname === "/v1/chat/completions") {
      const msgs = Array.isArray(body.messages) ? body.messages : [];
      const system = (msgs.find((m) => m.role === "system") || {}).content || "";
      const user = ([...msgs].reverse().find((m) => m.role === "user") || {}).content || "";
      return send(200, {
        id: "mock", model: body.model,
        choices: [{ index: 0, message: { role: "assistant", content: mockReply(system, user) }, finish_reason: "stop" }],
        usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 }
      });
    }
    send(404, { error: { message: "not found" } });
  });
});

await new Promise((resolve) => mockServer.listen(MOCK_PORT, "127.0.0.1", resolve));
const lastReq = () => mock.requests[mock.requests.length - 1];

// ── ArchCore helpers ────────────────────────────────────────────────
const j = async (method, urlPath, body, token) => {
  const r = await fetch(B + urlPath, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: body !== undefined && body !== null ? JSON.stringify(body) : undefined
  });
  const ct = r.headers.get("content-type") || "";
  const data = ct.includes("json") ? await r.json() : await r.text();
  return { status: r.status, data, raw: typeof data === "string" ? data : JSON.stringify(data) };
};

function startServer(extraEnv = {}) {
  const child = spawn(process.execPath, ["server.mjs"], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(PORT), HOST: "127.0.0.1",
      ARCHCORE_DATA_DIR: DATA_DIR, ARCHCORE_OWNER_PASSWORD: "test-owner-pass",
      ARCHCORE_AUTO_CASES: "off", NVIDIA_API_KEY: "", NVIDIA_BASE_URL: "", ARCHCORE_NVIDIA_MODEL: "", ARCHCORE_AI_ENABLED: "",
      TAVILY_API_KEY: "", BRAVE_SEARCH_API_KEY: "", BRAVE_API_KEY: "", SERPER_API_KEY: "",
      BING_SEARCH_V7_SUBSCRIPTION_KEY: "", BING_API_KEY: "", ARCHCORE_SEARCH_PROVIDER: "", SEARCH_PROVIDER: "",
      ARCHCORE_SEARCH_BASE_URL: "", SEARCH_BASE_URL: "", ARCHCORE_SEARCH_TIMEOUT_MS: "",
      ...extraEnv
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let log = "";
  child.stdout.on("data", (d) => { log += d.toString(); });
  child.stderr.on("data", (d) => { log += d.toString(); });
  return { child, log: () => log };
}

async function waitUp(child) {
  for (let i = 0; i < 80; i += 1) {
    if (child.exitCode !== null) throw new Error("server exited early");
    try { const r = await fetch(`${B}/healthz`); if (r.ok) return true; } catch { /* not up yet */ }
    await sleep(100);
  }
  throw new Error("server did not start in time");
}

async function stopServer(srv) {
  if (srv.child.exitCode !== null) return;
  srv.child.kill("SIGTERM");
  for (let i = 0; i < 40 && srv.child.exitCode === null; i += 1) await sleep(100);
  if (srv.child.exitCode === null) srv.child.kill("SIGKILL");
  await sleep(150);
}

const ownerLogin = async () => {
  const r = await j("POST", "/api/legacy/auth/login", { username: "owner", password: "test-owner-pass" });
  return r.data && r.data.token;
};

const registerUser = async () => {
  const r = await j("POST", "/api/legacy/auth/register", { username: "tester_" + Math.random().toString(36).slice(2, 8), password: "secret123" });
  return r.data && r.data.token;
};

const streamPlanning = async (tok, body) => {
  const res = await fetch(`${B}/api/legacy/planning/generate_stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok },
    body: JSON.stringify(body)
  });
  const text = await res.text();
  return { status: res.status, events: text.split("\n").filter(Boolean).map((l) => JSON.parse(l)) };
};

function validCase(over = {}) {
  return {
    name: "星圖實驗館",
    en: "Quasar Xylotheque Pavilion",
    type: "公共建築",
    scale: "單體建築",
    chapter: "史前建築",
    period: "史前時期",
    rec: "記憶",
    y0: -3000,
    y1: -2800,
    country: "臺灣",
    countryEn: "Taiwan",
    place: "花蓮",
    placeEn: "Hualien",
    arch: "測試事務所",
    archEn: "Test Office",
    lat: 23.5,
    lon: 121.0,
    mat: ["石材"],
    feat: ["圓形平面", "方形平面"],
    part: ["屋頂"],
    desc: "以在地石材構築的實驗展館，回應山海環境與部落記憶。",
    descEn: "A pavilion built from local stone that responds to the mountain-sea setting.",
    ...over
  };
}

let srv = null;
let owner = null;
let user = null;
let baseTotal = 0;

console.log("Admin console smoke test on", B, "mock:", MOCK_BASE, "data:", DATA_DIR);

try {
  srv = startServer();
  await waitUp(srv.child);

  // ═══ Part A — auth gates on the new admin endpoints ════════════
  let r = await j("GET", "/api/legacy/health");
  baseTotal = r.data.cases;
  check("baseline library has 67 cases", r.status === 200 && baseTotal === 67, String(baseTotal));

  const anonCases = [
    ["GET", "/api/admin/modules"], ["GET", "/api/admin/cases/custom"], ["POST", "/api/admin/cases/custom"],
    ["GET", "/api/admin/cases/auto"], ["GET", "/api/admin/links"], ["POST", "/api/admin/links"],
    ["PATCH", "/api/admin/ai/settings"],
    ["GET", "/api/admin/credits"], ["PATCH", "/api/admin/credits"], ["POST", "/api/admin/credits/reset"],
    ["GET", "/api/admin/search"], ["PATCH", "/api/admin/search/settings"], ["POST", "/api/admin/search/test"],
    ["GET", "/api/admin/mcp"], ["POST", "/api/admin/mcp/skills"], ["PATCH", "/api/admin/mcp/skills/x"],
    ["DELETE", "/api/admin/mcp/skills/x"], ["POST", "/api/admin/mcp/skills/x/test"],
    ["GET", "/api/admin/courses"], ["POST", "/api/admin/courses"], ["POST", "/api/admin/courses/important"],
    ["POST", "/api/admin/courses/reset"], ["PATCH", "/api/admin/courses/c01"], ["DELETE", "/api/admin/courses/c01"],
    ["GET", "/api/admin/courses/export"], ["POST", "/api/admin/courses/import"],
    ["POST", "/api/admin/cases/research"],
    ["GET", "/api/admin/users"], ["PATCH", "/api/admin/users/u_x/disable"], ["PATCH", "/api/admin/users/u_x/password"],
    ["DELETE", "/api/admin/users/u_x"],
    ["GET", "/api/admin/credits/grants"], ["POST", "/api/admin/credits/grants"], ["DELETE", "/api/admin/credits/grants/g_x"],
    ["GET", "/api/admin/logs"], ["POST", "/api/admin/logs/clear"],
    ["GET", "/api/admin/backups"], ["POST", "/api/admin/backups"], ["GET", "/api/admin/backups/backup-x/download"],
    ["POST", "/api/admin/backups/backup-x/restore"], ["POST", "/api/admin/backups/import"], ["DELETE", "/api/admin/backups/backup-x"]
  ];
  for (const [m, p] of anonCases) {
    r = await j(m, p, m === "GET" ? null : {});
    check(`anonymous ${m} ${p} → 401`, r.status === 401, `${r.status} ${r.raw.slice(0, 120)}`);
  }
  owner = await ownerLogin();
  user = await registerUser();
  check("owner + user tokens issued", Boolean(owner) && Boolean(user));
  for (const [m, p] of anonCases) {
    r = await j(m, p, m === "GET" ? null : {}, user);
    check(`non-owner ${m} ${p} → 403`, r.status === 403, `${r.status} ${r.raw.slice(0, 120)}`);
  }

  // ═══ Part B — admin module registry ════════════════════════════
  r = await j("GET", "/api/admin/modules", null, owner);
  const mods = r.data.modules || [];
  check("modules list: 14 modules in tab order", r.status === 200 && r.data.success === true &&
    mods.map((m) => m.id).join(",") === "overview,cases,links,nvidia,credits,search,mcp,courses,costs,users,grants,logs,backup,feedback", JSON.stringify(mods.map((m) => m.id)));
  check("modules list: bilingual title + description + state", mods.every((m, i) =>
    m.order === i && m.state === "active" && m.title && m.title.zh && m.title.en && m.description && m.description.zh && m.description.en));
  const routesById = Object.fromEntries(mods.map((m) => [m.id, m.hasRoutes]));
  check("modules list: hasRoutes flags", routesById.overview === false && routesById.feedback === false &&
    routesById.cases === true && routesById.links === true && routesById.nvidia === true &&
    routesById.credits === true && routesById.search === true && routesById.mcp === true && routesById.courses === true &&
    routesById.users === true && routesById.grants === true && routesById.logs === true && routesById.backup === true, JSON.stringify(routesById));

  // ═══ Part C — custom cases ═════════════════════════════════════
  r = await j("GET", "/api/admin/cases/custom", null, owner);
  const schema = r.data.schema || {};
  check("custom cases: empty at start, total matches library", r.status === 200 && r.data.count === 0 && r.data.total === baseTotal && Array.isArray(r.data.items) && r.data.items.length === 0, r.raw.slice(0, 200));
  check("custom cases: schema exposes taxonomy options", ["types", "periods", "scales", "recs", "chapters", "materials", "features", "parts"].every((k) => Array.isArray(schema[k]) && schema[k].length > 0 && schema[k][0].key && schema[k][0].en) && schema.limits && schema.limits.name === 120, JSON.stringify(Object.keys(schema)));

  r = await j("POST", "/api/admin/cases/custom", {}, owner);
  check("custom case: empty payload → 400 INVALID_CASE", r.status === 400 && r.data.error === "INVALID_CASE" && Boolean(r.data.message), r.raw.slice(0, 160));
  r = await j("POST", "/api/admin/cases/custom", validCase({ id: "BAD" }), owner);
  check("custom case: malformed id → 400 INVALID_CASE", r.status === 400 && r.data.error === "INVALID_CASE", r.raw.slice(0, 160));
  r = await j("POST", "/api/admin/cases/custom", validCase({ feat: ["圓形平面"] }), owner);
  check("custom case: fewer than two features → 400 INVALID_CASE", r.status === 400 && r.data.error === "INVALID_CASE" && /feat/.test(r.data.message), r.raw.slice(0, 160));
  r = await j("POST", "/api/admin/cases/custom", validCase({ id: "W001" }), owner);
  check("custom case: built-in id → 409 CASE_EXISTS", r.status === 409 && r.data.error === "CASE_EXISTS", r.raw.slice(0, 160));

  r = await j("POST", "/api/admin/cases/custom", validCase(), owner);
  check("custom case: auto id C001 assigned", r.status === 200 && r.data.success === true && r.data.id === "C001" && r.data.total === baseTotal + 1 && r.data.count === 1, r.raw.slice(0, 240));
  check("custom case: list shows newest first with author", r.data.items[0] && r.data.items[0].id === "C001" && r.data.items[0].name === "星圖實驗館" && r.data.items[0].addedBy === "owner" && Boolean(r.data.items[0].addedAt), JSON.stringify(r.data.items[0]));

  r = await j("POST", "/api/admin/cases/custom", validCase({ name: "第二館", en: "Second Nebula Archive" }), owner);
  check("custom case: second auto id C002", r.status === 200 && r.data.id === "C002" && r.data.total === baseTotal + 2 && r.data.count === 2 && r.data.items[0].id === "C002", r.raw.slice(0, 240));

  r = await j("GET", "/api/legacy/cases/C001");
  const c1 = r.data.case || {};
  check("custom case: detail endpoint serves C001", r.status === 200 && c1.id === "C001" && c1.project_name === "星圖實驗館" && c1.project_name_en === "Quasar Xylotheque Pavilion" && c1.year === -3000 && c1.year_label === "約前3000–前2800年" && c1.desc === "以在地石材構築的實驗展館，回應山海環境與部落記憶。", r.raw.slice(0, 240));
  const imgRes = await fetch(`${B}/api/legacy/cases/C001/image/0`);
  const imgText = await imgRes.text();
  check("custom case: generated SVG image available", imgRes.status === 200 && (imgRes.headers.get("content-type") || "").includes("image/svg") && imgText.includes("<svg"), `${imgRes.status} ${imgRes.headers.get("content-type")}`);

  r = await j("POST", "/api/legacy/search/text", { query: "Xylotheque", topK: 5 });
  check("custom case: text search finds C001 first", r.status === 200 && r.data.results && r.data.results[0] && r.data.results[0].id === "C001", JSON.stringify((r.data.results || []).slice(0, 2).map((x) => x.id)));
  r = await j("POST", "/api/rag/search_chunks", { query: "Xylotheque", top_k: 3 });
  check("custom case: RAG chunks include C001", r.status === 200 && Array.isArray(r.data.results) && r.data.results.some((x) => x.project_id === "C001"), JSON.stringify((r.data.results || []).slice(0, 3).map((x) => x.chunk_id)));
  r = await j("GET", "/api/rag/cases/C001");
  check("custom case: RAG case endpoint serves C001", r.status === 200 && r.data.case && r.data.case.id === "C001");
  r = await j("GET", "/api/atlas/cases");
  check("custom case: atlas includes C001 + C002", r.status === 200 && ["C001", "C002"].every((id) => r.data.cases.some((c) => c.id === id)));
  r = await j("GET", "/api/history/graph");
  check("custom case: history graph has case:C001 + case:C002", r.status === 200 && ["case:C001", "case:C002"].every((id) => r.data.nodes.some((n) => n.id === id)));
  r = await j("GET", "/api/history/cases/C001");
  check("custom case: history agent serves C001", r.status === 200 && r.data.case && r.data.case.id === "C001", r.raw.slice(0, 160));
  r = await j("GET", "/api/legacy/health");
  check("custom case: library total increased by 2", r.data.cases === baseTotal + 2, String(r.data.cases));

  r = await j("DELETE", "/api/admin/cases/custom/W001", null, owner);
  check("custom case: built-in case cannot be deleted → 404 CASE_NOT_FOUND", r.status === 404 && r.data.error === "CASE_NOT_FOUND", r.raw.slice(0, 160));
  r = await j("DELETE", "/api/admin/cases/custom/C999", null, owner);
  check("custom case: unknown id → 404 CASE_NOT_FOUND", r.status === 404 && r.data.error === "CASE_NOT_FOUND", r.raw.slice(0, 160));

  // Restart: custom cases persist.
  await stopServer(srv);
  srv = startServer();
  await waitUp(srv.child);
  check("restart: startup log reports custom cases restored", /Cases:\s+\d+ cases; auto-growth[^\n]*2 custom/.test(srv.log()) || /\b2 custom\b/.test(srv.log()), srv.log().split("\n").filter((l) => /Cases:/.test(l)).join(" | "));
  r = await j("GET", "/api/legacy/cases/C001");
  check("restart: C001 restored and served", r.status === 200 && r.data.case && r.data.case.id === "C001", r.raw.slice(0, 160));
  r = await j("GET", "/api/legacy/health");
  check("restart: library total still 69", r.data.cases === baseTotal + 2, String(r.data.cases));
  owner = await ownerLogin();
  r = await j("GET", "/api/admin/cases/custom", null, owner);
  check("restart: custom list restored (2 items, newest first)", r.status === 200 && r.data.count === 2 && r.data.items[0].id === "C002" && r.data.items[1].id === "C001", r.raw.slice(0, 200));
  r = await j("GET", "/api/history/graph");
  check("restart: history graph rebuilt with case:C001", r.status === 200 && r.data.nodes.some((n) => n.id === "case:C001"));

  r = await j("DELETE", "/api/admin/cases/custom/C002", null, owner);
  check("custom case: delete C002", r.status === 200 && r.data.success === true && r.data.id === "C002" && r.data.count === 1 && r.data.total === baseTotal + 1, r.raw.slice(0, 200));
  r = await j("DELETE", "/api/admin/cases/custom/C001", null, owner);
  check("custom case: delete C001", r.status === 200 && r.data.count === 0 && r.data.total === baseTotal, r.raw.slice(0, 200));
  r = await j("GET", "/api/legacy/cases/C001");
  check("custom case: detail gone after delete → 404", r.status === 404 && r.data.error === "CASE_NOT_FOUND", r.raw.slice(0, 160));
  r = await j("GET", "/api/legacy/cases/C002");
  check("custom case: C002 detail gone → 404", r.status === 404 && r.data.error === "CASE_NOT_FOUND", r.raw.slice(0, 160));
  r = await j("GET", "/api/history/graph");
  check("custom case: graph cache invalidated after delete", r.status === 200 && !r.data.nodes.some((n) => n.id === "case:C001") && r.data.nodes.length > 0);
  r = await j("POST", "/api/legacy/search/text", { query: "Xylotheque", topK: 5 });
  check("custom case: search no longer returns C001", r.status === 200 && !(r.data.results || []).some((x) => x.id === "C001"));
  r = await j("GET", "/api/atlas/cases");
  check("custom case: atlas no longer lists C001", r.status === 200 && !r.data.cases.some((c) => c.id === "C001"));
  r = await j("GET", "/api/legacy/health");
  check("custom case: library total back to baseline", r.data.cases === baseTotal, String(r.data.cases));
  r = await j("DELETE", "/api/admin/cases/custom/C001", null, owner);
  check("custom case: second delete → 404 CASE_NOT_FOUND", r.status === 404 && r.data.error === "CASE_NOT_FOUND");

  await stopServer(srv);
  srv = startServer();
  await waitUp(srv.child);
  r = await j("GET", "/api/legacy/cases/C001");
  check("restart after delete: C001 stays gone", r.status === 404);
  r = await j("GET", "/api/legacy/health");
  check("restart after delete: library total is baseline", r.data.cases === baseTotal, String(r.data.cases));
  owner = await ownerLogin();

  // ═══ Part D — external links ═══════════════════════════════════
  r = await j("GET", "/api/links");
  check("links: public endpoint empty at start", r.status === 200 && r.data.success === true && Array.isArray(r.data.items) && r.data.items.length === 0, r.raw.slice(0, 160));
  r = await j("GET", "/api/admin/links", null, owner);
  check("links: admin list empty at start", r.status === 200 && r.data.items.length === 0);

  const badLinks = [
    [{ titleZh: "X", url: "ftp://example.com/x" }, "ftp protocol"],
    [{ titleZh: "X", url: "javascript:alert(1)" }, "javascript protocol"],
    [{ titleZh: "X", url: "https://user:pass@example.com/x" }, "embedded credentials"],
    [{ titleEn: "No URL" }, "missing url"]
  ];
  for (const [payload, label] of badLinks) {
    r = await j("POST", "/api/admin/links", payload, owner);
    check(`links: reject ${label} → 400 INVALID_URL`, r.status === 400 && r.data.error === "INVALID_URL", r.raw.slice(0, 160));
  }
  r = await j("POST", "/api/admin/links", { url: "https://example.org/nolink" }, owner);
  check("links: missing title → 400 INVALID_LINK", r.status === 400 && r.data.error === "INVALID_LINK", r.raw.slice(0, 160));

  r = await j("POST", "/api/admin/links", { titleZh: "臺灣建築學會", titleEn: "Taiwan Architecture Institute", url: "https://example.org/a", descZh: "學會官網", descEn: "Institute website", order: 20, enabled: true }, owner);
  check("links: create A (enabled)", r.status === 200 && r.data.success === true && r.data.item && r.data.item.id && r.data.item.enabled === true && r.data.item.order === 20 && r.data.items.length === 1, r.raw.slice(0, 240));
  const idA = r.data.item && r.data.item.id;
  r = await j("POST", "/api/admin/links", { titleEn: "Hidden Resource", url: "https://example.org/b", order: 5, enabled: false }, owner);
  const idB = r.data.item && r.data.item.id;
  check("links: create B (disabled)", r.status === 200 && r.data.item.enabled === false && r.data.items.length === 2, r.raw.slice(0, 200));
  r = await j("POST", "/api/admin/links", { titleZh: "資源 C", url: "https://example.org/c", order: 10 }, owner);
  const idC = r.data.item && r.data.item.id;
  check("links: create C (enabled default, order 10)", r.status === 200 && r.data.item.enabled === true && r.data.item.order === 10 && r.data.items.length === 3, r.raw.slice(0, 200));

  r = await j("GET", "/api/links");
  let pub = r.data.items || [];
  check("links: public shows only enabled items ordered by order (C, A)", r.status === 200 && pub.length === 2 && pub[0].id === idC && pub[1].id === idA, JSON.stringify(pub.map((x) => [x.id, x.titleEn])));
  check("links: public items expose only display fields", pub[0] && Object.keys(pub[0]).sort().join(",") === "descEn,descZh,id,titleEn,titleZh,url" && !r.raw.includes("createdBy") && !r.raw.includes("Hidden Resource"), JSON.stringify(Object.keys(pub[0] || {})));

  r = await j("PATCH", `/api/admin/links/${idC}`, { order: 30 }, owner);
  check("links: patch order on C", r.status === 200 && r.data.item.id === idC && r.data.item.order === 30 && r.data.item.titleZh === "資源 C", r.raw.slice(0, 200));
  r = await j("GET", "/api/links");
  check("links: public order follows patch (A, C)", r.data.items.map((x) => x.id).join(",") === `${idA},${idC}`, JSON.stringify(r.data.items.map((x) => x.id)));

  r = await j("PATCH", `/api/admin/links/${idB}`, { enabled: true }, owner);
  check("links: enable hidden link B", r.status === 200 && r.data.item.enabled === true, r.raw.slice(0, 160));
  r = await j("GET", "/api/links");
  check("links: public now ordered B, A, C", r.data.items.map((x) => x.id).join(",") === `${idB},${idA},${idC}`, JSON.stringify(r.data.items.map((x) => [x.id, x.titleEn])));

  r = await j("PATCH", `/api/admin/links/${idA}`, { url: "javascript:alert(2)" }, owner);
  check("links: patch re-validates url → 400 INVALID_URL", r.status === 400 && r.data.error === "INVALID_URL", r.raw.slice(0, 160));
  r = await j("PATCH", `/api/admin/links/${idA}`, { titleZh: "", titleEn: "" }, owner);
  check("links: patch rejects removing both titles → 400 INVALID_LINK", r.status === 400 && r.data.error === "INVALID_LINK", r.raw.slice(0, 160));
  r = await j("PATCH", "/api/admin/links/l_missing", { order: 1 }, owner);
  check("links: patch unknown id → 404 LINK_NOT_FOUND", r.status === 404 && r.data.error === "LINK_NOT_FOUND", r.raw.slice(0, 160));
  r = await j("PATCH", `/api/admin/links/${idA}`, { titleEn: "" }, owner);
  check("links: patch allows clearing one title when the other remains", r.status === 200 && r.data.item.titleZh === "臺灣建築學會" && r.data.item.titleEn === "", r.raw.slice(0, 200));
  r = await j("PATCH", `/api/admin/links/${idA}`, { titleEn: "Taiwan Architecture Institute" }, owner);
  check("links: patch restores English title", r.status === 200 && r.data.item.titleEn === "Taiwan Architecture Institute");

  await stopServer(srv);
  srv = startServer();
  await waitUp(srv.child);
  r = await j("GET", "/api/links");
  check("restart: links persist in order B, A, C", r.status === 200 && r.data.items.map((x) => x.id).join(",") === `${idB},${idA},${idC}` && r.data.items.find((x) => x.id === idA).titleZh === "臺灣建築學會", JSON.stringify(r.data.items.map((x) => x.id)));
  owner = await ownerLogin();

  r = await j("DELETE", `/api/admin/links/${idA}`, null, owner);
  check("links: delete A", r.status === 200 && r.data.success === true && r.data.id === idA && r.data.items.length === 2, r.raw.slice(0, 200));
  r = await j("DELETE", `/api/admin/links/${idA}`, null, owner);
  check("links: delete missing → 404 LINK_NOT_FOUND", r.status === 404 && r.data.error === "LINK_NOT_FOUND", r.raw.slice(0, 160));
  r = await j("GET", "/api/links");
  check("links: public drops deleted A", r.data.items.map((x) => x.id).join(",") === `${idB},${idC}`);
  await j("DELETE", `/api/admin/links/${idB}`, null, owner);
  r = await j("DELETE", `/api/admin/links/${idC}`, null, owner);
  check("links: all deleted → admin list empty", r.status === 200 && r.data.items.length === 0, r.raw.slice(0, 160));
  await stopServer(srv);
  srv = startServer();
  await waitUp(srv.child);
  r = await j("GET", "/api/links");
  check("restart: empty link list persists", r.status === 200 && r.data.items.length === 0);
  owner = await ownerLogin();

  // ═══ Part E — NVIDIA API key / model / endpoint from the dashboard ═══
  r = await j("GET", "/api/ai/status");
  check("nvidia: no key → public status local", r.data.enabled === false && r.data.engine === "local" && r.data.model === null, r.raw);
  r = await j("GET", "/api/admin/ai/status", null, owner);
  let ast = r.data.status || {};
  check("nvidia: admin status reports keySource none / missing_api_key", r.status === 200 && ast.enabled === false && ast.keySource === "none" && ast.apiKeyConfigured === false && ast.reason === "missing_api_key" && ast.saved && ast.saved.model === "" && ast.saved.baseUrl === "", JSON.stringify(ast));

  const badSettings = [
    [{ apiKey: "short" }, "INVALID_API_KEY", "short key"],
    [{ apiKey: "has space in key" }, "INVALID_API_KEY", "key with spaces"],
    [{ apiKey: "" }, "INVALID_API_KEY", "empty key"],
    [{ model: "bad model!" }, "INVALID_MODEL", "invalid model id"],
    [{ baseUrl: "ftp://example.com" }, "INVALID_URL", "ftp base url"],
    [{ baseUrl: "https://u:p@example.com/v1" }, "INVALID_URL", "base url with credentials"]
  ];
  for (const [payload, code, label] of badSettings) {
    r = await j("PATCH", "/api/admin/ai/settings", payload, owner);
    check(`nvidia: reject ${label} → 400 ${code}`, r.status === 400 && r.data.error === code, r.raw.slice(0, 160));
  }
  r = await j("GET", "/api/admin/ai/status", null, owner);
  check("nvidia: rejected patches changed nothing", r.data.status.keySource === "none" && r.data.status.saved.model === "" && r.data.status.saved.baseUrl === "");

  r = await j("PATCH", "/api/admin/ai/settings", { apiKey: ADMIN_KEY, model: ADMIN_MODEL, baseUrl: `${MOCK_BASE}/` }, owner);
  ast = r.data.status || {};
  check("nvidia: save key + model + endpoint → enabled via admin", r.status === 200 && r.data.success === true && ast.enabled === true && ast.engine === "nvidia" && ast.keySource === "admin" && ast.apiKeyConfigured === true && ast.model === ADMIN_MODEL && ast.baseUrl === MOCK_BASE && ast.reason === "ok", JSON.stringify(ast));
  check("nvidia: save response carries saved summary (no key)", r.data.saved && r.data.saved.hasAdminKey === true && r.data.saved.model === ADMIN_MODEL && r.data.saved.baseUrl === MOCK_BASE && Boolean(r.data.saved.updatedAt) && !r.raw.includes(ADMIN_KEY) && !("apiKey" in ast) && !("apiKey" in r.data.saved), r.raw.slice(0, 240));
  check("nvidia: audit log notes key=set without the key", /\[admin\] NVIDIA settings updated by owner: key=set, model=mock\/admin-model-a, baseUrl=custom/.test(srv.log()) && !srv.log().includes(ADMIN_KEY));

  r = await j("GET", "/api/admin/ai/status", null, owner);
  check("nvidia: admin status shows admin key source and saved overrides", r.data.status.keySource === "admin" && r.data.status.saved.model === ADMIN_MODEL && r.data.status.saved.baseUrl === MOCK_BASE && !r.raw.includes(ADMIN_KEY), r.raw.slice(0, 240));
  r = await j("GET", "/api/ai/status");
  check("nvidia: public status now enabled with admin model, leaks nothing", r.data.enabled === true && r.data.engine === "nvidia" && r.data.model === ADMIN_MODEL && !r.raw.includes(ADMIN_KEY) && !r.raw.includes(String(MOCK_PORT)) && !("baseUrl" in r.data) && !("keySource" in r.data), r.raw);

  let before = mock.requests.length;
  r = await j("POST", "/api/admin/ai/test", {}, owner);
  check("nvidia: connection test ok via mock with admin key", r.status === 200 && r.data.result && r.data.result.ok === true && r.data.result.model === ADMIN_MODEL && r.data.result.sample === "ok" && mock.requests.length === before + 1 && lastReq().auth === `Bearer ${ADMIN_KEY}` && lastReq().path === "/v1/chat/completions", JSON.stringify(r.data).slice(0, 240));

  r = await j("GET", "/api/admin/ai/models", null, owner);
  check("nvidia: model list fetched with admin key", r.status === 200 && r.data.ok === true && r.data.models.includes(ADMIN_MODEL) && lastReq().auth === `Bearer ${ADMIN_KEY}`, r.raw.slice(0, 200));

  const u2 = await registerUser();
  before = mock.requests.length;
  r = await j("POST", "/api/legacy/summarize", { query: "混凝土 懸挑", lang: "zh" }, u2);
  check("nvidia: summarize uses admin key + model", r.status === 200 && r.data.engine === "nvidia" && r.data.model === ADMIN_MODEL && String(r.data.summary).includes("NVIDIA-MOCK-SUMMARY") && mock.requests.length === before + 1 && lastReq().auth === `Bearer ${ADMIN_KEY}` && lastReq().model === ADMIN_MODEL, JSON.stringify(r.data).slice(0, 240));

  const settingsPath = path.join(DATA_DIR, "settings.json");
  let stored = {};
  try { stored = JSON.parse(fs.readFileSync(settingsPath, "utf8")); } catch { stored = {}; }
  check("nvidia: settings.json stores the key/server-side overrides", stored.nvidia && stored.nvidia.apiKey === ADMIN_KEY && stored.nvidia.model === ADMIN_MODEL && stored.nvidia.baseUrl === MOCK_BASE, JSON.stringify(Object.keys(stored.nvidia || {})));

  // Restart without env key: dashboard key persists.
  await stopServer(srv);
  srv = startServer();
  await waitUp(srv.child);
  r = await j("GET", "/api/ai/status");
  check("restart: admin key persists without env key", r.data.enabled === true && r.data.engine === "nvidia" && r.data.model === ADMIN_MODEL, r.raw);
  owner = await ownerLogin();
  r = await j("GET", "/api/admin/ai/status", null, owner);
  check("restart: keySource still admin", r.data.status.keySource === "admin" && r.data.status.apiKeyConfigured === true && !r.raw.includes(ADMIN_KEY));
  before = mock.requests.length;
  r = await j("POST", "/api/admin/ai/test", {}, owner);
  check("restart: test still authorized with persisted admin key", r.data.result && r.data.result.ok === true && lastReq().auth === `Bearer ${ADMIN_KEY}` && mock.requests.length === before + 1, JSON.stringify(r.data).slice(0, 200));
  check("restart: startup log never prints the key", !srv.log().includes(ADMIN_KEY));

  // Restart with env key + env model: admin settings take precedence.
  await stopServer(srv);
  srv = startServer({ NVIDIA_API_KEY: ENV_KEY, NVIDIA_BASE_URL: MOCK_BASE, ARCHCORE_NVIDIA_MODEL: "mock/env-model" });
  await waitUp(srv.child);
  owner = await ownerLogin();
  r = await j("GET", "/api/admin/ai/status", null, owner);
  ast = r.data.status || {};
  check("precedence: admin key/model override env", ast.keySource === "admin" && ast.apiKeyConfigured === true && ast.model === ADMIN_MODEL && ast.baseUrl === MOCK_BASE && ast.enabled === true, JSON.stringify(ast).slice(0, 240));
  before = mock.requests.length;
  r = await j("POST", "/api/admin/ai/test", {}, owner);
  check("precedence: test uses admin key, not env key", r.data.result && r.data.result.ok === true && lastReq().auth === `Bearer ${ADMIN_KEY}` && lastReq().model === ADMIN_MODEL && mock.requests.length === before + 1, JSON.stringify(lastReq()).slice(0, 200));

  r = await j("PATCH", "/api/admin/ai/settings", { clearApiKey: true }, owner);
  ast = r.data.status || {};
  check("clear key: falls back to env key (keySource env)", r.status === 200 && ast.enabled === true && ast.keySource === "env" && ast.apiKeyConfigured === true && r.data.saved.hasAdminKey === false && !r.raw.includes(ADMIN_KEY) && !r.raw.includes(ENV_KEY), JSON.stringify(ast).slice(0, 240));
  before = mock.requests.length;
  r = await j("POST", "/api/admin/ai/test", {}, owner);
  check("clear key: test now uses env key", r.data.result && r.data.result.ok === true && lastReq().auth === `Bearer ${ENV_KEY}` && !srv.log().includes(ENV_KEY) && !srv.log().includes(ADMIN_KEY), JSON.stringify(r.data).slice(0, 200));

  r = await j("PATCH", "/api/admin/ai/settings", { apiKey: ADMIN_KEY_2 }, owner);
  check("set new key: admin key overrides env again", r.status === 200 && r.data.status.keySource === "admin" && r.data.status.model === ADMIN_MODEL && r.data.saved.model === ADMIN_MODEL && !r.raw.includes(ADMIN_KEY_2), r.raw.slice(0, 200));
  before = mock.requests.length;
  r = await j("POST", "/api/admin/ai/test", {}, owner);
  check("set new key: test authorized with the new admin key", r.data.result && r.data.result.ok === true && lastReq().auth === `Bearer ${ADMIN_KEY_2}` && mock.requests.length === before + 1, JSON.stringify(lastReq()).slice(0, 160));

  r = await j("PATCH", "/api/admin/ai/settings", { model: "", baseUrl: "" }, owner);
  ast = r.data.status || {};
  check("clear overrides: model/baseUrl fall back to env", r.status === 200 && r.data.saved.model === "" && r.data.saved.baseUrl === "" && ast.model === "mock/env-model" && ast.baseUrl === MOCK_BASE && ast.keySource === "admin", JSON.stringify(ast).slice(0, 240));

  // Restart with no env key and no model/base override: defaults apply, admin key stays.
  await stopServer(srv);
  srv = startServer();
  await waitUp(srv.child);
  owner = await ownerLogin();
  r = await j("GET", "/api/admin/ai/status", null, owner);
  ast = r.data.status || {};
  check("defaults: admin key with cleared overrides → default model", ast.enabled === true && ast.keySource === "admin" && ast.model === "meta/llama-3.3-70b-instruct", JSON.stringify(ast).slice(0, 240));
  check("defaults: endpoint back to NVIDIA hosted default", ast.baseUrl === "https://integrate.api.nvidia.com/v1", String(ast.baseUrl));

  r = await j("PATCH", "/api/admin/ai/settings", { clearApiKey: true }, owner);
  ast = r.data.status || {};
  check("clear key with no env: disabled, keySource none", r.status === 200 && ast.enabled === false && ast.engine === "local" && ast.keySource === "none" && ast.apiKeyConfigured === false && ast.reason === "missing_api_key" && r.data.saved.hasAdminKey === false, JSON.stringify(ast).slice(0, 240));
  r = await j("GET", "/api/ai/status");
  check("clear key with no env: public status local", r.data.enabled === false && r.data.engine === "local" && r.data.model === null, r.raw);
  before = mock.requests.length;
  r = await j("POST", "/api/admin/ai/test", {}, owner);
  check("clear key with no env: connection test reports disabled, no outbound call", r.status === 200 && r.data.result && r.data.result.ok === false && r.data.result.code === "NVIDIA_DISABLED" && mock.requests.length === before, JSON.stringify(r.data).slice(0, 200));
  const u3 = await registerUser();
  r = await j("POST", "/api/legacy/summarize", { query: "混凝土 懸挑", lang: "zh" }, u3);
  check("clear key with no env: summarize falls back to local engine", r.status === 200 && r.data.engine === "local" && mock.requests.length === before, JSON.stringify(r.data).slice(0, 160));

  // ARCHCORE_AI_ENABLED=off still wins over a stored admin key.
  r = await j("PATCH", "/api/admin/ai/settings", { apiKey: ADMIN_KEY, model: ADMIN_MODEL, baseUrl: MOCK_BASE }, owner);
  check("re-save admin key before AI-off restart", r.status === 200 && r.data.status.enabled === true && r.data.status.keySource === "admin");
  await stopServer(srv);
  srv = startServer({ ARCHCORE_AI_ENABLED: "off" });
  await waitUp(srv.child);
  owner = await ownerLogin();
  r = await j("GET", "/api/admin/ai/status", null, owner);
  ast = r.data.status || {};
  check("AI off: admin key stored but disabled_by_config", ast.enabled === false && ast.engine === "local" && ast.reason === "disabled_by_config" && ast.apiKeyConfigured === true && ast.keySource === "admin", JSON.stringify(ast).slice(0, 240));
  r = await j("GET", "/api/ai/status");
  check("AI off: public status local", r.data.enabled === false && r.data.engine === "local" && r.data.model === null, r.raw);
  before = mock.requests.length;
  r = await j("POST", "/api/admin/ai/test", {}, owner);
  check("AI off: connection test reports disabled, no outbound call", r.data.result && r.data.result.ok === false && r.data.result.code === "NVIDIA_DISABLED" && mock.requests.length === before, JSON.stringify(r.data).slice(0, 200));
  await stopServer(srv);
  srv = null;

  // ═══ Part F — credit prices (configurable) + real per-action deduction ═══
  srv = startServer();
  await waitUp(srv.child);
  owner = await ownerLogin();
  r = await j("PATCH", "/api/admin/ai/settings", { clearApiKey: true }, owner);
  check("credits prep: NVIDIA key cleared so planning runs on the local engine", r.status === 200 && r.data.status && r.data.status.enabled === false, r.raw.slice(0, 160));

  const DEFAULTS = { planning_new: 10, planning_refine: 8, planning_summarize: 6, planning_ask: 4, summarize: 2, history_ask: 0, course_ask: 1 };
  r = await j("GET", "/api/legacy/credits/costs");
  check("credits: public costs endpoint returns defaults without auth", r.status === 200 && r.data.success === true && JSON.stringify(r.data.costs) === JSON.stringify(DEFAULTS) && r.data.labels && r.data.labels.planning_new, r.raw.slice(0, 220));
  check("credits: public costs endpoint exposes only costs + labels", Object.keys(r.data).sort().join(",") === "costs,labels,success", Object.keys(r.data).join(","));

  r = await j("GET", "/api/admin/credits", null, owner);
  check("credits: admin view lists 7 actions with defaults + limits + labels", r.status === 200 && JSON.stringify(r.data.costs) === JSON.stringify(DEFAULTS) && JSON.stringify(r.data.defaults) === JSON.stringify(DEFAULTS) && r.data.limits && r.data.limits.min === 0 && r.data.limits.max === 999 && Object.keys(r.data.labels).length === 7, r.raw.slice(0, 260));

  const badCredits = [
    [{}, "EMPTY_CREDIT_PATCH", "empty body"],
    [{ costs: {} }, "EMPTY_CREDIT_PATCH", "empty costs object"],
    [{ costs: { planning_new: -1 } }, "INVALID_CREDIT_COST", "negative cost"],
    [{ costs: { planning_new: 1000 } }, "INVALID_CREDIT_COST", "cost above 999"],
    [{ costs: { planning_new: 2.5 } }, "INVALID_CREDIT_COST", "fractional cost"],
    [{ costs: { planning_new: "abc" } }, "INVALID_CREDIT_COST", "non-numeric cost"],
    [{ costs: { unlimited: 1 } }, "UNKNOWN_CREDIT_KEY", "unknown action key"]
  ];
  for (const [payload, code, label] of badCredits) {
    r = await j("PATCH", "/api/admin/credits", payload, owner);
    check(`credits: reject ${label} → 400 ${code}`, r.status === 400 && r.data.error === code, r.raw.slice(0, 160));
  }
  r = await j("GET", "/api/legacy/credits/costs");
  check("credits: rejected patches changed nothing", JSON.stringify(r.data.costs) === JSON.stringify(DEFAULTS), r.raw.slice(0, 200));

  const OVERRIDES = { planning_new: 25, planning_refine: 9, planning_summarize: 7, planning_ask: 0, summarize: 3, history_ask: 2, course_ask: 1 };
  r = await j("PATCH", "/api/admin/credits", { costs: OVERRIDES }, owner);
  check("credits: owner patch applies all 7 prices", r.status === 200 && r.data.success === true && JSON.stringify(r.data.costs) === JSON.stringify(OVERRIDES) && r.data.updatedBy === "owner" && Boolean(r.data.updatedAt), r.raw.slice(0, 260));
  r = await j("PATCH", "/api/admin/credits", { planning_new: "30" }, owner);
  check("credits: flat partial patch accepts numeric string and keeps other overrides", r.status === 200 && r.data.costs.planning_new === 30 && r.data.costs.planning_refine === 9 && r.data.costs.summarize === 3, r.raw.slice(0, 220));
  const FINAL = { ...OVERRIDES, planning_new: 30 };
  r = await j("GET", "/api/legacy/credits/costs");
  check("credits: public costs reflect overrides immediately", r.status === 200 && JSON.stringify(r.data.costs) === JSON.stringify(FINAL), r.raw.slice(0, 220));
  check("credits: audit log records updates", /\[admin\] credit costs updated by owner/.test(srv.log()));

  const cu = await registerUser();
  r = await j("POST", "/api/legacy/credits/consume", { action: "history_ask" }, cu);
  check("credits: consume endpoint deducts the configured price (history_ask override=2)", r.status === 200 && r.data.cost === 2 && r.data.credits === 198, r.raw.slice(0, 200));
  r = await j("POST", "/api/legacy/credits/consume", { action: "planning_ask" }, cu);
  check("credits: zero-cost action charges nothing and keeps the balance", r.status === 200 && r.data.cost === 0 && r.data.credits === 198, r.raw.slice(0, 200));
  r = await j("POST", "/api/legacy/credits/consume", { action: "nope" }, cu);
  check("credits: unknown consume action → 400 UNKNOWN_ACTION", r.status === 400 && r.data.error === "UNKNOWN_ACTION", r.raw.slice(0, 160));

  const pu = await registerUser();
  let ps = await streamPlanning(pu, { prompt: "設計一個社區圖書館，強調自然採光", lang: "zh", mode: "new" });
  let pd = ps.events.at(-1) || {};
  const pdoc = (ps.events.find((e) => e.event === "document") || {}).markdown || "";
  check("credits: planning new deducts the overridden price 30 (200 → 170)", ps.status === 200 && pd.event === "done" && pd.cost === 30 && pd.credits === 170, JSON.stringify({ status: ps.status, cost: pd.cost, credits: pd.credits }));
  const pprev = { prompt: pd.prompt, keywords: pd.keywords, cases: pd.cases, document: pdoc };
  ps = await streamPlanning(pu, { mode: "ask", instruction: "如何進一步提升節能效果？", previous: pprev, lang: "zh" });
  pd = ps.events.at(-1) || {};
  check("credits: planning ask at price 0 leaves the balance unchanged", ps.status === 200 && pd.event === "done" && pd.cost === 0 && pd.credits === 170, JSON.stringify({ status: ps.status, cost: pd.cost, credits: pd.credits }));
  ps = await streamPlanning(pu, { mode: "summarize", previous: pprev, lang: "zh" });
  pd = ps.events.at(-1) || {};
  check("credits: planning summarize deducts the overridden price 7 (170 → 163)", ps.status === 200 && pd.event === "done" && pd.cost === 7 && pd.credits === 163, JSON.stringify({ status: ps.status, cost: pd.cost, credits: pd.credits }));

  const su = await registerUser();
  r = await j("POST", "/api/legacy/summarize", { query: "混凝土 懸挑", lang: "zh" }, su);
  check("credits: case summary endpoint deducts the overridden price 3 (200 → 197)", r.status === 200 && r.data.cost === 3 && r.data.credits === 197, JSON.stringify({ status: r.status, cost: r.data.cost, credits: r.data.credits }).slice(0, 200));

  await stopServer(srv);
  srv = startServer();
  await waitUp(srv.child);
  owner = await ownerLogin();
  r = await j("GET", "/api/legacy/credits/costs");
  check("restart: credit overrides persist", JSON.stringify(r.data.costs) === JSON.stringify(FINAL), r.raw.slice(0, 220));
  let storedF = {};
  try { storedF = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "settings.json"), "utf8")); } catch { storedF = {}; }
  check("restart: settings.json stores credit costs under credits.costs", storedF.credits && JSON.stringify(storedF.credits.costs) === JSON.stringify(FINAL) && storedF.credits.updatedBy === "owner", JSON.stringify(Object.keys(storedF.credits || {})));
  r = await j("GET", "/api/admin/credits", null, owner);
  check("restart: admin view shows persisted overrides, defaults and author", r.data.costs.planning_new === 30 && r.data.updatedBy === "owner" && r.data.defaults.planning_new === 10 && Boolean(r.data.updatedAt), r.raw.slice(0, 220));

  r = await j("POST", "/api/admin/credits/reset", {}, owner);
  check("credits: reset restores all defaults", r.status === 200 && JSON.stringify(r.data.costs) === JSON.stringify(DEFAULTS) && r.data.updatedBy === "owner", r.raw.slice(0, 220));
  check("credits: audit log records reset", /\[admin\] credit costs reset by owner/.test(srv.log()));
  r = await j("GET", "/api/legacy/credits/costs");
  check("credits: public costs back to defaults after reset", JSON.stringify(r.data.costs) === JSON.stringify(DEFAULTS), r.raw.slice(0, 220));
  const ru = await registerUser();
  r = await j("POST", "/api/legacy/summarize", { query: "混凝土 懸挑", lang: "zh" }, ru);
  check("credits: summarize back to the default price 2 after reset (200 → 198)", r.status === 200 && r.data.cost === 2 && r.data.credits === 198, JSON.stringify({ status: r.status, cost: r.data.cost, credits: r.data.credits }).slice(0, 200));

  // ═══ Part G — web search provider + research-a-case ════════════
  r = await j("GET", "/api/admin/search", null, owner);
  let sst = r.data.status || {};
  check("search: keyless DuckDuckGo is enabled by default without any key, lists 6 providers", r.status === 200 && sst.enabled === true && sst.provider === "duckduckgo" && sst.providerLabel === "DuckDuckGo" && sst.keySource === "keyless" && sst.keyless === true && sst.baseUrl === "https://html.duckduckgo.com" && Array.isArray(sst.providers) && sst.providers.map((p) => p.id).join(",") === "tavily,brave,serper,bing,duckduckgo,wikipedia" && sst.providers.filter((p) => p.keyless).map((p) => p.id).join(",") === "duckduckgo,wikipedia", JSON.stringify(sst).slice(0, 320));
  check("search: admin status exposes no key material", r.status === 200 && !("apiKey" in sst) && sst.saved && sst.saved.provider === "" && sst.saved.baseUrl === "" && !("apiKey" in sst.saved), r.raw.slice(0, 260));

  // A keyed provider without a key is not configured; the rest of this section drives the mock Tavily endpoint.
  r = await j("PATCH", "/api/admin/search/settings", { provider: "tavily" }, owner);
  sst = r.data.status || {};
  check("search: keyed provider without a key → disabled until a key is set", r.status === 200 && sst.enabled === false && sst.provider === "tavily" && sst.keySource === "none" && sst.keyless === false, JSON.stringify(sst).slice(0, 260));

  r = await j("POST", "/api/admin/search/test", {}, owner);
  check("search: test before config → ok:false SEARCH_NOT_CONFIGURED", r.status === 200 && r.data.result && r.data.result.ok === false && r.data.result.code === "SEARCH_NOT_CONFIGURED", r.raw.slice(0, 200));
  r = await j("POST", "/api/admin/cases/research", { query: "雪梨歌劇院" }, owner);
  check("research: before config → 400 SEARCH_NOT_CONFIGURED", r.status === 400 && r.data.error === "SEARCH_NOT_CONFIGURED", r.raw.slice(0, 160));

  const badSearch = [
    [{ provider: "google" }, "INVALID_PROVIDER", "unknown provider"],
    [{ provider: "tavily", apiKey: "short" }, "INVALID_API_KEY", "short key"],
    [{ provider: "tavily", apiKey: "bad key with spaces" }, "INVALID_API_KEY", "key with spaces"],
    [{ provider: "tavily", baseUrl: "ftp://example.com" }, "INVALID_URL", "ftp base url"],
    [{ provider: "tavily", baseUrl: "https://u:p@example.com" }, "INVALID_URL", "base url with credentials"]
  ];
  for (const [payload, code, label] of badSearch) {
    r = await j("PATCH", "/api/admin/search/settings", payload, owner);
    check(`search: reject ${label} → 400 ${code}`, r.status === 400 && r.data.error === code, r.raw.slice(0, 160));
  }
  r = await j("GET", "/api/admin/search", null, owner);
  check("search: rejected patches changed nothing", r.data.status.enabled === false && r.data.status.provider === "tavily" && r.data.status.keySource === "none" && r.data.status.saved.provider === "tavily" && r.data.status.saved.baseUrl === "", JSON.stringify(r.data.status).slice(0, 240));

  r = await j("PATCH", "/api/admin/search/settings", { provider: "tavily", apiKey: SEARCH_KEY, baseUrl: `${MOCK_ORIGIN}/tavily` }, owner);
  sst = r.data.status || {};
  check("search: save provider + key + endpoint → enabled via admin", r.status === 200 && r.data.success === true && sst.enabled === true && sst.provider === "tavily" && sst.providerLabel === "Tavily" && sst.keySource === "admin" && sst.baseUrl === `${MOCK_ORIGIN}/tavily` && sst.saved.provider === "tavily" && sst.saved.baseUrl === `${MOCK_ORIGIN}/tavily` && sst.updatedBy === "owner" && Boolean(sst.updatedAt) && Boolean(sst.saved.updatedAt), JSON.stringify(sst).slice(0, 320));
  check("search: responses never echo the key", !r.raw.includes(SEARCH_KEY) && !("apiKey" in sst) && !("apiKey" in sst.saved), r.raw.slice(0, 200));
  check("search: audit log notes key=set without the key", /\[admin\] search settings updated by owner: provider=tavily, key=set, baseUrl=custom/.test(srv.log()) && !srv.log().includes(SEARCH_KEY));

  let sbefore = mock.searchRequests.length;
  r = await j("POST", "/api/admin/search/test", {}, owner);
  const sres = r.data.result || {};
  check("search: test ok via mock with admin key", r.status === 200 && sres.ok === true && sres.provider === "tavily" && Array.isArray(sres.results) && sres.results.length === 3 && sres.results.every((x) => x.title && x.url.startsWith("https://") && x.snippet) && mock.searchRequests.length === sbefore + 1 && mock.searchRequests.at(-1).key === SEARCH_KEY && mock.searchRequests.at(-1).max === 3, JSON.stringify(sres).slice(0, 240));
  check("search: HTML stripped from titles and snippets", sres.results && sres.results[0] && !/[<>]/.test(sres.results[0].title + sres.results[0].snippet) && sres.results[0].title === "Sydney Opera House", JSON.stringify(sres.results && sres.results[0]).slice(0, 200));

  mock.searchMode = "fail";
  r = await j("POST", "/api/admin/search/test", {}, owner);
  check("search: provider HTTP error → ok:false SEARCH_FAILED, key not leaked", r.status === 200 && r.data.result && r.data.result.ok === false && r.data.result.code === "SEARCH_FAILED" && !r.raw.includes(SEARCH_KEY), r.raw.slice(0, 200));
  mock.searchMode = "empty";
  r = await j("POST", "/api/admin/search/test", {}, owner);
  check("search: empty provider response → ok:false SEARCH_NO_RESULTS", r.status === 200 && r.data.result && r.data.result.ok === false && r.data.result.code === "SEARCH_NO_RESULTS", r.raw.slice(0, 200));
  mock.searchMode = "ok";

  r = await j("POST", "/api/admin/cases/research", { query: "" }, owner);
  check("research: empty query → 400 EMPTY_QUERY", r.status === 400 && r.data.error === "EMPTY_QUERY", r.raw.slice(0, 160));

  // Heuristic engine (NVIDIA key was cleared in Part F).
  sbefore = mock.searchRequests.length;
  r = await j("POST", "/api/admin/cases/research", { query: "雪梨歌劇院" }, owner);
  const hres = r.data || {};
  const hd = hres.draft || {};
  check("research (heuristic): 200 with engine heuristic + 6 sources", r.status === 200 && r.data.success === true && hres.engine === "heuristic" && hres.provider === "tavily" && Array.isArray(hres.sources) && hres.sources.length === 6 && mock.searchRequests.length === sbefore + 1 && mock.searchRequests.at(-1).query === "雪梨歌劇院" && mock.searchRequests.at(-1).max === 6, JSON.stringify({ status: r.status, engine: hres.engine, src: (hres.sources || []).length, aiSkipped: hres.aiSkipped }).slice(0, 240));
  check("research (heuristic): AI skip reason reported", hres.aiSkipped === "AI_OFF", String(hres.aiSkipped));
  check("research (heuristic): taxonomy + location + year extracted from snippets", hd.name === "雪梨歌劇院" && hd.type === "文化建築" && hd.period === "當代時期" && hd.chapter === "當代建築" && hd.rec === "理解" && hd.scale === "單體建築" && hd.year === "1973" && hd.y0 === 1973 && hd.country === "澳洲" && hd.countryEn === "Australia" && hd.place === "雪梨" && hd.placeEn === "Sydney" && hd.en === "Sydney Opera House" && hd.arch.includes("Jorn Utzon"), JSON.stringify({ type: hd.type, period: hd.period, chapter: hd.chapter, year: hd.year, country: hd.country, place: hd.place, en: hd.en, arch: hd.arch }).slice(0, 320));
  check("research (heuristic): materials/features/parts mapped to taxonomy keys", Array.isArray(hd.mat) && hd.mat.includes("混凝土") && hd.mat.includes("玻璃") && hd.mat.includes("鋼") && Array.isArray(hd.feat) && hd.feat.includes("曲面") && hd.feat.includes("玻璃幕牆") && Array.isArray(hd.part) && hd.part.includes("屋頂") && hd.part.includes("立面") && hd.desc.length > 20 && hd.descEn.length > 20, JSON.stringify({ mat: hd.mat, feat: hd.feat, part: hd.part }).slice(0, 300));

  // NVIDIA extraction (re-enable the admin NVIDIA key against the mock).
  r = await j("PATCH", "/api/admin/ai/settings", { apiKey: ADMIN_KEY, model: ADMIN_MODEL, baseUrl: MOCK_BASE }, owner);
  check("research prep: NVIDIA re-enabled via admin key", r.status === 200 && r.data.status && r.data.status.enabled === true && r.data.status.model === ADMIN_MODEL, r.raw.slice(0, 200));
  const aiReqs = mock.requests.length;
  r = await j("POST", "/api/admin/cases/research", { query: "雪梨歌劇院" }, owner);
  const ares = r.data || {};
  const ad = ares.draft || {};
  check("research (nvidia): engine nvidia with mock model", r.status === 200 && ares.engine === "nvidia" && ares.model === ADMIN_MODEL && ares.aiSkipped === "" && mock.requests.length === aiReqs + 1 && lastReq().path === "/v1/chat/completions" && lastReq().auth === `Bearer ${ADMIN_KEY}` && lastReq().model === ADMIN_MODEL, JSON.stringify({ status: r.status, engine: ares.engine, model: ares.model, aiSkipped: ares.aiSkipped, n: mock.requests.length - aiReqs }).slice(0, 240));
  check("research (nvidia): draft sanitized against taxonomy", ad.name === "雪梨歌劇院" && ad.en === "Sydney Opera House" && ad.type === "文化建築" && ad.scale === "單體建築" && ad.chapter === "當代建築" && ad.period === "當代時期" && ad.rec === "理解" && ad.year === "1973" && ad.y0 === 1973 && ad.y1 === 1973 && ad.lat === -33.8568 && ad.lon === 151.2153 && ad.country === "澳洲" && ad.place === "雪梨" && ad.archEn === "Jørn Utzon" && JSON.stringify(ad.mat) === JSON.stringify(["混凝土", "鋼", "玻璃"]) && ad.feat.includes("曲面") && ad.feat.includes("拱券") && ad.feat.includes("屋頂花園") && ad.part.includes("屋頂") && ad.part.includes("立面") && ad.desc.length >= 20 && ad.descEn.length >= 20 && ad.id === "", JSON.stringify(ad).slice(0, 420));

  mock.researchReply = "badjson";
  r = await j("POST", "/api/admin/cases/research", { query: "雪梨歌劇院" }, owner);
  const bres = r.data || {};
  check("research: unparseable AI reply falls back to heuristic (AI_BAD_JSON)", r.status === 200 && bres.engine === "heuristic" && bres.aiSkipped === "AI_BAD_JSON" && (bres.draft || {}).type === "文化建築" && (bres.draft || {}).year === "1973", JSON.stringify({ engine: bres.engine, aiSkipped: bres.aiSkipped }).slice(0, 200));
  mock.researchReply = "json";

  r = await j("GET", "/api/admin/cases/custom", null, owner);
  check("research: drafts are never persisted as custom cases", r.status === 200 && r.data.count === 0, r.raw.slice(0, 160));

  // Persistence across restart.
  await stopServer(srv);
  srv = startServer();
  await waitUp(srv.child);
  owner = await ownerLogin();
  r = await j("GET", "/api/admin/search", null, owner);
  sst = r.data.status || {};
  check("restart: search admin settings persist (enabled, tavily, admin key)", sst.enabled === true && sst.provider === "tavily" && sst.keySource === "admin" && sst.baseUrl === `${MOCK_ORIGIN}/tavily` && !r.raw.includes(SEARCH_KEY), JSON.stringify(sst).slice(0, 260));
  let storedS = {};
  try { storedS = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "settings.json"), "utf8")); } catch { storedS = {}; }
  check("restart: settings.json stores the search key under search.apiKey", storedS.search && storedS.search.apiKey === SEARCH_KEY && storedS.search.provider === "tavily" && storedS.search.baseUrl === `${MOCK_ORIGIN}/tavily`, JSON.stringify(Object.keys(storedS.search || {})));
  sbefore = mock.searchRequests.length;
  r = await j("POST", "/api/admin/search/test", {}, owner);
  check("restart: test still authorized with persisted admin search key", r.data.result && r.data.result.ok === true && mock.searchRequests.length === sbefore + 1 && mock.searchRequests.at(-1).key === SEARCH_KEY && !srv.log().includes(SEARCH_KEY), JSON.stringify(r.data).slice(0, 200));

  r = await j("PATCH", "/api/admin/search/settings", { clearApiKey: true }, owner);
  sst = r.data.status || {};
  check("search clear key: provider/endpoint stay, disabled without env", r.status === 200 && sst.enabled === false && sst.provider === "tavily" && sst.keySource === "none" && sst.saved.provider === "tavily" && sst.saved.baseUrl === `${MOCK_ORIGIN}/tavily` && !r.raw.includes(SEARCH_KEY), JSON.stringify(sst).slice(0, 260));
  r = await j("POST", "/api/admin/search/test", {}, owner);
  check("search clear key: test reports SEARCH_NOT_CONFIGURED", r.data.result && r.data.result.ok === false && r.data.result.code === "SEARCH_NOT_CONFIGURED", r.raw.slice(0, 200));

  // Keyless provider needs no key at all, then hand control back to the env default.
  r = await j("PATCH", "/api/admin/search/settings", { provider: "duckduckgo" }, owner);
  sst = r.data.status || {};
  check("search: keyless provider needs no key (duckduckgo → enabled, keySource keyless)", r.status === 200 && sst.enabled === true && sst.provider === "duckduckgo" && sst.keyless === true && sst.keySource === "keyless" && sst.baseUrl === `${MOCK_ORIGIN}/tavily` && !("apiKey" in sst) && !("apiKey" in sst.saved), JSON.stringify(sst).slice(0, 260));
  r = await j("PATCH", "/api/admin/search/settings", { provider: "", baseUrl: "" }, owner);
  sst = r.data.status || {};
  check("search: clearing saved provider returns to the env default (keyless duckduckgo here)", r.status === 200 && sst.saved.provider === "" && sst.saved.baseUrl === "" && sst.provider === "duckduckgo" && sst.keySource === "keyless", JSON.stringify(sst).slice(0, 260));

  // Env fallback: env key enables search when no dashboard key is stored.
  await stopServer(srv);
  srv = startServer({ TAVILY_API_KEY: SEARCH_ENV_KEY, ARCHCORE_SEARCH_BASE_URL: `${MOCK_ORIGIN}/tavily` });
  await waitUp(srv.child);
  owner = await ownerLogin();
  r = await j("GET", "/api/admin/search", null, owner);
  sst = r.data.status || {};
  check("env fallback: TAVILY_API_KEY + base URL enable search (keySource env)", sst.enabled === true && sst.provider === "tavily" && sst.keySource === "env" && sst.baseUrl === `${MOCK_ORIGIN}/tavily` && !r.raw.includes(SEARCH_ENV_KEY), JSON.stringify(sst).slice(0, 260));
  sbefore = mock.searchRequests.length;
  r = await j("POST", "/api/admin/search/test", {}, owner);
  check("env fallback: test uses the env key", r.data.result && r.data.result.ok === true && mock.searchRequests.length === sbefore + 1 && mock.searchRequests.at(-1).key === SEARCH_ENV_KEY && !srv.log().includes(SEARCH_ENV_KEY), JSON.stringify(r.data).slice(0, 200));
  r = await j("POST", "/api/admin/cases/research", { query: "雪梨歌劇院" }, owner);
  check("env fallback: research works with the env key", r.status === 200 && r.data.success === true && r.data.provider === "tavily" && Array.isArray(r.data.sources) && r.data.sources.length === 6 && (r.data.draft || {}).type === "文化建築", r.raw.slice(0, 160));

  r = await j("PATCH", "/api/admin/search/settings", { provider: "tavily", apiKey: SEARCH_KEY_2 }, owner);
  sst = r.data.status || {};
  check("precedence: admin key overrides the env key", r.status === 200 && sst.keySource === "admin" && sst.enabled === true && sst.baseUrl === `${MOCK_ORIGIN}/tavily` && !r.raw.includes(SEARCH_KEY_2) && !r.raw.includes(SEARCH_ENV_KEY), JSON.stringify(sst).slice(0, 260));
  sbefore = mock.searchRequests.length;
  r = await j("POST", "/api/admin/search/test", {}, owner);
  check("precedence: test uses the admin key, not the env key", r.data.result && r.data.result.ok === true && mock.searchRequests.at(-1).key === SEARCH_KEY_2 && mock.searchRequests.length === sbefore + 1 && !srv.log().includes(SEARCH_KEY_2) && !srv.log().includes(SEARCH_KEY), JSON.stringify(r.data).slice(0, 200));

  // ═══ Part H — editable ArchWeave curriculum (Feng Chia University School of Architecture, 114 academic year) ═══
  // H0 — a courses.json saved against a previous built-in dataset must not leak onto the new one:
  // overrides are keyed by old course ids, so a store without the current curriculum base is backed up and reset.
  fs.writeFileSync(path.join(DATA_DIR, "courses.json"), JSON.stringify({
    edits: { c01: { credits: 9 } }, added: [], deleted: ["c02"], important: ["設計基礎 I"], updatedAt: "2026-01-01T00:00:00.000Z", updatedBy: "owner"
  }));
  await stopServer(srv);
  srv = startServer();
  await waitUp(srv.child);
  owner = await ownerLogin();
  check("courses legacy: overrides without a curriculum base are backed up, not applied", /\[courses\] curriculum base changed/.test(srv.log()) &&
    fs.existsSync(path.join(DATA_DIR, "courses-legacy-backup.json")), srv.log().split("\n").filter((l) => /\[courses\]/.test(l)).join(" | ").slice(0, 240));
  r = await j("GET", "/api/admin/courses", null, owner);
  check("courses legacy: built-in Feng Chia curriculum loads clean", r.status === 200 && r.data.total === 85 && r.data.added === 0 && r.data.edited === 0 && r.data.deleted === 0 && r.data.important.length === 16,
    JSON.stringify({ total: r.data.total, edited: r.data.edited, deleted: r.data.deleted }).slice(0, 200));

  r = await j("GET", "/api/admin/courses", null, owner);
  const cav = r.data || {};
  check("courses: admin view lists 85 built-in courses and 16 key courses", r.status === 200 && cav.success === true &&
    cav.total === 85 && cav.builtin === 85 && cav.added === 0 && cav.edited === 0 && cav.deleted === 0 &&
    Array.isArray(cav.courses) && cav.courses.length === 85 && Array.isArray(cav.important) && cav.important.length === 16,
    JSON.stringify({ total: cav.total, builtin: cav.builtin, edited: cav.edited, important: (cav.important || []).length }).slice(0, 200));
  const cSchema = cav.schema || {};
  check("courses: schema exposes taxonomy, labels and limits", ["years", "terms", "natures", "majorClasses", "directions", "types", "categories"].every((k) => Array.isArray(cSchema[k]) && cSchema[k].length > 0) &&
    Boolean(cSchema.labels && cSchema.labels["理論課"]) && Boolean(cSchema.limits) && cSchema.limits.name === 80 && Array.isArray(cSchema.limits.credits) &&
    cSchema.terms.includes("上學期") && cSchema.terms.includes("下學期") && cSchema.natures.includes("必修") && cSchema.natures.includes("選修"), JSON.stringify(Object.keys(cSchema)));
  check("courses: rows tagged built-in and unedited", cav.courses.every((c) => c.source === "builtin" && c.edited === false));
  const c02Credits = (cav.courses.find((c) => c.id === "c02") || {}).credits || 0;
  const c03Credits = (cav.courses.find((c) => c.id === "c03") || {}).credits || 0;
  check("courses: fixture ids c02 / c03 carry 1 / 2 credits", c02Credits === 1 && c03Credits === 2, JSON.stringify({ c02Credits, c03Credits }));

  r = await j("GET", "/api/courses");
  check("courses: public baseline 85 courses / 210 listed credits / 3360 estimated hours", r.status === 200 && r.data.success === true && r.data.courses.length === 85 &&
    r.data.program.totalCredits === 210 && r.data.meta.totals.hours === 3360 && r.data.program.practiceRatio === "16.2%" && r.data.program.gradCredits === 156,
    JSON.stringify({ n: (r.data.courses || []).length, credits: r.data.program && r.data.program.totalCredits }).slice(0, 200));

  r = await j("POST", "/api/admin/courses", {}, owner);
  check("courses: empty add → 400 INVALID_COURSE", r.status === 400 && r.data.error === "INVALID_COURSE" && Boolean(r.data.message), r.raw.slice(0, 160));
  r = await j("POST", "/api/admin/courses", { name: "建築設計(一)", code: "X999", credits: 3, hours: 48 }, owner);
  check("courses: duplicate name → 409 COURSE_EXISTS", r.status === 409 && r.data.error === "COURSE_EXISTS", r.raw.slice(0, 160));

  const testCourse = {
    name: "測試專題", code: "T999", en: "Test Seminar", credits: 3, hours: 48,
    year: 3, term: "上學期", nature: "選修", majorClass: "理論課", direction: "人文類", type: "理論類",
    assessment: "考查", teacher: "測試教師", series: "", pre: [], core: false,
    abilities: ["設計思維"], books: [], desc: "測試課程簡介。", descEn: "A test course."
  };
  r = await j("POST", "/api/admin/courses", testCourse, owner);
  check("courses: add assigns u001, totals 86 / 213", r.status === 200 && r.data.success === true && r.data.id === "u001" &&
    r.data.course.name === "測試專題" && r.data.view.total === 86 && r.data.view.added === 1 && r.data.view.builtin === 85, r.raw.slice(0, 240));

  r = await j("GET", "/api/courses");
  check("courses: public payload reflects the addition immediately", r.status === 200 && r.data.courses.length === 86 &&
    r.data.program.totalCredits === 213 && r.data.graph.nodes.some((n) => n.id === "course:u001"),
    JSON.stringify({ n: r.data.courses.length, credits: r.data.program.totalCredits }).slice(0, 200));

  r = await j("PATCH", "/api/admin/courses/u001", { credits: 4, en: "Test Seminar II" }, owner);
  check("courses: edit the added course", r.status === 200 && r.data.course.credits === 4 && r.data.course.en === "Test Seminar II",
    r.raw.slice(0, 200));
  r = await j("GET", "/api/courses");
  check("courses: public totals follow the edit (214 credits)", r.status === 200 && r.data.program.totalCredits === 214,
    String(r.data.program && r.data.program.totalCredits));

  r = await j("PATCH", "/api/admin/courses/c03", { credits: 5 }, owner);
  check("courses: edit a built-in course (c03 credits → 5)", r.status === 200 && r.data.course.credits === 5 &&
    r.data.view.edited === 1 && r.data.view.total === 86, r.raw.slice(0, 220));
  r = await j("GET", "/api/courses");
  check("courses: public total 217 credits after edits", r.status === 200 && r.data.program.totalCredits === 217 &&
    r.data.courses.find((c) => c.id === "c03").credits === 5,
    JSON.stringify({ credits: r.data.program && r.data.program.totalCredits }).slice(0, 160));

  r = await j("PATCH", "/api/admin/courses/c03", { name: "更名課程" }, owner);
  check("courses: renaming a course → 400 INVALID_COURSE", r.status === 400 && r.data.error === "INVALID_COURSE" && /rename/i.test(r.data.message || ""), r.raw.slice(0, 200));

  r = await j("POST", "/api/admin/courses/important", { names: ["測試專題", "中國建築史"] }, owner);
  check("courses: custom key-course list saved", r.status === 200 && r.data.view.important.length === 2 && r.data.view.important.includes("測試專題"), r.raw.slice(0, 200));
  r = await j("GET", "/api/courses");
  const impEdges = (r.data.graph.edges || []).filter((e) => e.kind === "重要");
  check("courses: graph marks exactly the two key courses", r.status === 200 && impEdges.length === 2 && impEdges.some((e) => e.target === "course:u001"), JSON.stringify(impEdges).slice(0, 240));
  r = await j("POST", "/api/admin/courses/important", { names: ["不存在的課程"] }, owner);
  check("courses: unknown key course → 400 INVALID_IMPORTANT", r.status === 400 && r.data.error === "INVALID_IMPORTANT", r.raw.slice(0, 160));

  r = await j("PATCH", "/api/admin/ai/settings", { clearApiKey: true }, owner);
  check("courses: AI disabled for deterministic Q&A", r.status === 200 && r.data.status && r.data.status.enabled === false, r.raw.slice(0, 200));
  r = await j("POST", "/api/zhizhu/qa", { question: "測試專題有幾學分？" }, user);
  check("courses: curriculum Q&A reflects the edited course", r.status === 200 && typeof r.data.answer === "string" &&
    r.data.answer.includes("測試專題") && /\*\*學分\*\*：4/.test(r.data.answer), r.raw.slice(0, 240));

  const clog = srv.log();
  check("courses: audit log records add / edit / key-course changes", /\[admin\] course added by owner: u001/.test(clog) &&
    /\[admin\] course updated by owner: c03/.test(clog) && /\[admin\] key-course list updated by owner: 2 courses/.test(clog),
    clog.split("\n").filter((l) => /\[admin\] course|key-course/.test(l)).join(" | ").slice(0, 320));

  r = await j("DELETE", "/api/admin/courses/c02", null, owner);
  check("courses: delete a built-in course", r.status === 200 && r.data.id === "c02" && r.data.view.deleted === 1 && r.data.view.total === 85, r.raw.slice(0, 200));
  r = await j("GET", "/api/courses");
  const c02Gone = !r.data.courses.some((c) => c.id === "c02") && !r.data.graph.nodes.some((n) => n.id === "course:c02");
  const dangling = r.data.courses.some((c) => (c.prereq || []).includes("c02"));
  check("courses: deleted course leaves no node or dangling prerequisite", r.status === 200 && c02Gone && !dangling,
    JSON.stringify({ n: r.data.courses.length, dangling }).slice(0, 160));

  r = await j("DELETE", "/api/admin/courses/u001", null, owner);
  check("courses: delete the custom course", r.status === 200 && r.data.view.added === 0 && r.data.view.deleted === 1 &&
    r.data.view.total === 84 && !r.data.view.important.includes("測試專題"), r.raw.slice(0, 220));

  await stopServer(srv);
  srv = startServer();
  await waitUp(srv.child);
  owner = await ownerLogin();
  check("courses restart: startup log reports the overrides", /Courses: 84 in the ArchWeave curriculum \(0 added, 1 edited, 1 deleted/.test(srv.log()),
    srv.log().split("\n").filter((l) => /Courses:/.test(l)).join(" | "));
  r = await j("GET", "/api/admin/courses", null, owner);
  check("courses restart: overrides restored", r.status === 200 && r.data.total === 84 && r.data.added === 0 && r.data.edited === 1 &&
    r.data.deleted === 1 && r.data.important.length === 1 && r.data.important[0] === "中國建築史",
    JSON.stringify({ total: r.data.total, edited: r.data.edited, deleted: r.data.deleted, important: r.data.important }).slice(0, 220));
  r = await j("GET", "/api/courses");
  const pubSum = (r.data.courses || []).reduce((s, c) => s + c.credits, 0);
  check("courses restart: public programme matches the overrides", r.status === 200 && r.data.courses.length === 84 &&
    r.data.program.totalCredits === pubSum && r.data.program.totalCredits === 213 - c02Credits,
    JSON.stringify({ n: r.data.courses.length, credits: r.data.program.totalCredits, sum: pubSum, expect: 213 - c02Credits }).slice(0, 220));

  r = await j("POST", "/api/admin/courses/reset", {}, owner);
  check("courses: reset restores the built-in programme", r.status === 200 && r.data.view.total === 85 && r.data.view.builtin === 85 &&
    r.data.view.added === 0 && r.data.view.edited === 0 && r.data.view.deleted === 0 && r.data.view.important.length === 16, r.raw.slice(0, 220));
  r = await j("GET", "/api/courses");
  check("courses: public payload back to baseline after reset", r.status === 200 && r.data.courses.length === 85 &&
    r.data.program.totalCredits === 210 && r.data.meta.totals.hours === 3360,
    JSON.stringify({ n: r.data.courses.length, credits: r.data.program.totalCredits }).slice(0, 160));
  check("courses: audit log records the reset", /\[admin\] curriculum overrides reset by owner/.test(srv.log()),
    srv.log().split("\n").filter((l) => /reset by owner/.test(l)).join(" | "));

  // ═══ Part H2 — export / import-replace the curriculum ═════════
  r = await j("GET", "/api/admin/courses/export", null, owner);
  const exp = r.data.export || {};
  check("courses export: 85 built-in courses with 16 key courses", r.status === 200 && r.data.success === true &&
    exp.version === 1 && Array.isArray(exp.courses) && exp.courses.length === 85 &&
    Array.isArray(exp.important) && exp.important.length === 16 && Boolean(exp.exportedAt),
    JSON.stringify({ n: (exp.courses || []).length, important: (exp.important || []).length }).slice(0, 200));
  check("courses export: editable fields only, priors as names", exp.courses.every((c) => typeof c.name === "string" &&
    typeof c.code === "string" && Number.isFinite(c.credits) && Array.isArray(c.pre) && Array.isArray(c.abilities)) &&
    !r.raw.includes('"addedAt"') && !r.raw.includes('"deleted"'), r.raw.slice(0, 200));

  const importedCourses = [
    {
      name: "匯入專題一", code: "I101", en: "Imported Studio I", credits: 4, hours: 64,
      year: 2, term: "上學期", nature: "必修", majorClass: "設計課", direction: "專業設計課", type: "設計類",
      assessment: "考查", teacher: "匯入教師", series: "", pre: [], core: true,
      abilities: ["整合設計"], books: [], desc: "匯入課程一。", descEn: "Imported course one."
    },
    {
      name: "匯入專題二", code: "I102", en: "Imported Studio II", credits: 2, hours: 32,
      year: 3, term: "下學期", nature: "選修", majorClass: "理論課", direction: "人文類", type: "理論類",
      assessment: "考試", teacher: "", series: "", pre: ["匯入專題一"], core: false,
      abilities: [], books: [], desc: "", descEn: ""
    }
  ];
  r = await j("POST", "/api/admin/courses/import", {}, owner);
  check("courses import: payload without courses → 400 INVALID_IMPORT", r.status === 400 && r.data.error === "INVALID_IMPORT", r.raw.slice(0, 200));
  r = await j("POST", "/api/admin/courses/import", { courses: [] }, owner);
  check("courses import: empty courses → 400 INVALID_IMPORT", r.status === 400 && r.data.error === "INVALID_IMPORT", r.raw.slice(0, 200));
  r = await j("POST", "/api/admin/courses/import", { courses: [importedCourses[0], { ...importedCourses[0], code: "I103" }] }, owner);
  check("courses import: duplicate names → 400 INVALID_IMPORT", r.status === 400 && r.data.error === "INVALID_IMPORT" && /匯入專題一/.test(r.data.message || ""), r.raw.slice(0, 240));
  r = await j("POST", "/api/admin/courses/import", { important: ["不存在"], courses: importedCourses }, owner);
  check("courses import: unknown key course → 400 INVALID_IMPORT", r.status === 400 && r.data.error === "INVALID_IMPORT" && /不存在/.test(r.data.message || ""), r.raw.slice(0, 240));
  r = await j("GET", "/api/admin/courses", null, owner);
  check("courses import: failed imports leave the curriculum untouched", r.status === 200 && r.data.total === 85 && r.data.added === 0 && r.data.deleted === 0 && r.data.important.length === 16,
    JSON.stringify({ total: r.data.total, deleted: r.data.deleted }).slice(0, 160));

  r = await j("POST", "/api/admin/courses/import", { important: ["匯入專題一"], courses: importedCourses }, owner);
  check("courses import: replaces every course with the imported set", r.status === 200 && r.data.success === true && r.data.imported === 2 &&
    r.data.view.total === 2 && r.data.view.added === 2 && r.data.view.builtin === 85 && r.data.view.deleted === 85 &&
    r.data.view.important.length === 1 && r.data.view.important[0] === "匯入專題一", r.raw.slice(0, 260));
  r = await j("GET", "/api/courses");
  const impOne = r.data.courses.find((c) => c.name === "匯入專題一") || {};
  const impTwo = r.data.courses.find((c) => c.name === "匯入專題二") || {};
  const impEdges2 = (r.data.graph.edges || []).filter((e) => e.kind === "重要");
  check("courses import: public curriculum has 2 courses and 6 credits", r.status === 200 && r.data.courses.length === 2 &&
    r.data.program.totalCredits === 6 && impOne.id === "u001" && impOne.credits === 4 && impTwo.id === "u002",
    JSON.stringify({ n: r.data.courses.length, credits: r.data.program.totalCredits }).slice(0, 200));
  check("courses import: prerequisite links resolve inside the imported set", Array.isArray(impTwo.prereq) && impTwo.prereq.includes("u001") &&
    r.data.graph.nodes.some((n) => n.id === "course:u002") && impEdges2.length === 1 && impEdges2[0].target === "course:u001",
    JSON.stringify({ pre: impTwo.prereq, edges: impEdges2 }).slice(0, 240));
  check("courses import: audit log records the replacement", /\[admin\] curriculum replaced by owner: 2 courses/.test(srv.log()),
    srv.log().split("\n").filter((l) => /curriculum replaced/.test(l)).join(" | "));

  await stopServer(srv);
  srv = startServer();
  await waitUp(srv.child);
  owner = await ownerLogin();
  check("courses import restart: startup log reports the imported curriculum", /Courses: 2 in the ArchWeave curriculum \(2 added, 0 edited, 85 deleted/.test(srv.log()),
    srv.log().split("\n").filter((l) => /Courses:/.test(l)).join(" | "));
  r = await j("GET", "/api/admin/courses", null, owner);
  check("courses import restart: imported courses and key list restored", r.status === 200 && r.data.total === 2 && r.data.added === 2 &&
    r.data.deleted === 85 && r.data.important.length === 1 && r.data.important[0] === "匯入專題一" &&
    r.data.courses.some((c) => c.name === "匯入專題二" && c.source === "custom"),
    JSON.stringify({ total: r.data.total, important: r.data.important }).slice(0, 220));

  r = await j("POST", "/api/admin/courses/reset", {}, owner);
  r = await j("GET", "/api/courses");
  check("courses import: reset returns to the built-in programme", r.status === 200 && r.data.courses.length === 85 &&
    r.data.program.totalCredits === 210, JSON.stringify({ n: r.data.courses.length, credits: r.data.program.totalCredits }).slice(0, 160));

  // ═══ Part I — user management, credit grants, system logs, backup & restore ═══
  // Users
  const regMu = await j("POST", "/api/legacy/auth/register", { username: "mut_" + Math.random().toString(36).slice(2, 8), password: "secret123" });
  const muName = regMu.data.user.username;
  const muTok = regMu.data.token;
  const muId = regMu.data.user.id;
  r = await j("GET", "/api/admin/users", null, owner);
  check("users: list includes owner + registered user, sanitized", r.status === 200 && r.data.success === true &&
    Array.isArray(r.data.items) && r.data.items.some((u) => u.username === "owner" && u.role === "owner") &&
    r.data.items.some((u) => u.id === muId && u.role === "user" && u.disabled === false) &&
    r.data.items.every((u) => !("salt" in u) && !("hash" in u) && !("password" in u)) &&
    !r.raw.includes("salt") && !r.raw.includes('"hash"'), r.raw.slice(0, 200));
  check("users: stats report totals and owners", r.data.stats && r.data.stats.total === r.data.items.length &&
    r.data.stats.owners >= 1 && r.data.stats.disabled === 0 && typeof r.data.stats.activeToday === "number", JSON.stringify(r.data.stats));
  r = await j("GET", `/api/admin/users?q=${encodeURIComponent(muName)}`, null, owner);
  check("users: q filter narrows the list", r.status === 200 && r.data.items.length === 1 && r.data.items[0].username === muName, r.raw.slice(0, 160));
  r = await j("GET", "/api/admin/users?role=owner", null, owner);
  check("users: role filter returns owners only", r.status === 200 && r.data.items.length >= 1 && r.data.items.every((u) => u.role === "owner"), r.raw.slice(0, 160));

  r = await j("PATCH", `/api/admin/users/${muId}/disable`, {}, owner);
  check("users: disable without flag → 400 INVALID_USER_PATCH", r.status === 400 && r.data.error === "INVALID_USER_PATCH", r.raw.slice(0, 160));
  r = await j("PATCH", "/api/admin/users/u_missing/disable", { disabled: true }, owner);
  check("users: unknown id → 404 USER_NOT_FOUND", r.status === 404 && r.data.error === "USER_NOT_FOUND", r.raw.slice(0, 160));

  r = await j("PATCH", `/api/admin/users/${muId}/disable`, { disabled: true }, owner);
  check("users: disable revokes sessions and flags the account", r.status === 200 && r.data.success === true &&
    r.data.item.disabled === true && Boolean(r.data.item.disabledAt) && !r.raw.includes("salt"), r.raw.slice(0, 200));
  r = await j("GET", "/api/legacy/auth/me", null, muTok);
  check("users: disabled user's existing token is rejected → 401", r.status === 401, `${r.status} ${r.raw.slice(0, 120)}`);
  r = await j("POST", "/api/legacy/auth/login", { username: muName, password: "secret123" });
  check("users: disabled user cannot sign in → 403 ACCOUNT_DISABLED", r.status === 403 && r.data.error === "ACCOUNT_DISABLED", `${r.status} ${r.raw.slice(0, 160)}`);
  r = await j("PATCH", `/api/admin/users/${muId}/disable`, { disabled: false }, owner);
  check("users: re-enable clears the disabled flag", r.status === 200 && r.data.item.disabled === false && r.data.item.disabledAt === null, r.raw.slice(0, 200));
  const muLogin = await j("POST", "/api/legacy/auth/login", { username: muName, password: "secret123" });
  check("users: re-enabled user can sign in again", muLogin.status === 200 && Boolean(muLogin.data.token), `${muLogin.status} ${muLogin.raw.slice(0, 120)}`);
  r = await j("GET", "/api/legacy/auth/me", null, muTok);
  check("users: the token from before the disable stays revoked", r.status === 401, `${r.status} ${r.raw.slice(0, 120)}`);
  r = await j("GET", "/api/legacy/auth/me", null, muLogin.data.token);
  check("users: the fresh token works", r.status === 200 && r.data.user.username === muName, r.raw.slice(0, 120));

  const ownerRow = (await j("GET", "/api/admin/users?role=owner", null, owner)).data.items.find((u) => u.username === "owner");
  r = await j("PATCH", `/api/admin/users/${ownerRow.id}/disable`, { disabled: true }, owner);
  check("users: owner cannot be disabled → 400 CANNOT_MODIFY_SELF", r.status === 400 && r.data.error === "CANNOT_MODIFY_SELF", r.raw.slice(0, 160));
  r = await j("DELETE", `/api/admin/users/${ownerRow.id}`, null, owner);
  check("users: owner cannot be deleted → 400 CANNOT_MODIFY_SELF", r.status === 400 && r.data.error === "CANNOT_MODIFY_SELF", r.raw.slice(0, 160));
  r = await j("PATCH", `/api/admin/users/${muId}/password`, { password: "123" }, owner);
  check("users: short password → 400 INVALID_PASSWORD", r.status === 400 && r.data.error === "INVALID_PASSWORD", r.raw.slice(0, 160));
  r = await j("PATCH", "/api/admin/users/u_missing/password", { password: "longenough1" }, owner);
  check("users: password reset for unknown id → 404 USER_NOT_FOUND", r.status === 404 && r.data.error === "USER_NOT_FOUND", r.raw.slice(0, 160));

  r = await j("PATCH", `/api/admin/users/${muId}/password`, { password: "newpass456" }, owner);
  check("users: password reset succeeds without issuing a token for the actor", r.status === 200 && r.data.success === true &&
    r.data.token === null && Boolean(r.data.item.passwordResetAt), r.raw.slice(0, 200));
  r = await j("GET", "/api/legacy/auth/me", null, muLogin.data.token);
  check("users: password reset revokes the user's current token → 401", r.status === 401, `${r.status} ${r.raw.slice(0, 120)}`);
  r = await j("POST", "/api/legacy/auth/login", { username: muName, password: "secret123" });
  check("users: old password no longer works → 401", r.status === 401 && r.data.error === "INVALID_CREDENTIALS", `${r.status} ${r.raw.slice(0, 160)}`);
  const muLogin2 = await j("POST", "/api/legacy/auth/login", { username: muName, password: "newpass456" });
  check("users: new password signs in", muLogin2.status === 200 && Boolean(muLogin2.data.token), `${muLogin2.status} ${muLogin2.raw.slice(0, 120)}`);
  r = await j("DELETE", `/api/admin/users/${muId}`, null, owner);
  check("users: delete removes the account", r.status === 200 && r.data.success === true && r.data.id === muId, r.raw.slice(0, 160));
  r = await j("POST", "/api/legacy/auth/login", { username: muName, password: "newpass456" });
  check("users: deleted user cannot sign in → 401", r.status === 401, `${r.status} ${r.raw.slice(0, 160)}`);
  r = await j("DELETE", `/api/admin/users/${muId}`, null, owner);
  check("users: deleting again → 404 USER_NOT_FOUND", r.status === 404 && r.data.error === "USER_NOT_FOUND", r.raw.slice(0, 160));

  // A user that survives until the backup section (keeps the original password).
  const regPw = await j("POST", "/api/legacy/auth/register", { username: "pwu_" + Math.random().toString(36).slice(2, 8), password: "secret123" });
  const pwName = regPw.data.user.username;
  const pwId = regPw.data.user.id;
  const pwTok = regPw.data.token;

  // Credit grants (real balance changes: a grant adds credits, deleting it reverses them)
  r = await j("GET", "/api/admin/credits/grants", null, owner);
  check("grants: empty ledger at start, no unlimited flag any more", r.status === 200 && r.data.success === true && r.data.total === 0 &&
    r.data.totalAmount === 0 && r.data.unlimited === undefined && r.data.limits.max === 100000, r.raw.slice(0, 200));
  r = await j("POST", "/api/admin/credits/grants", { username: pwName, amount: 0 }, owner);
  check("grants: zero amount → 400 INVALID_AMOUNT", r.status === 400 && r.data.error === "INVALID_AMOUNT", r.raw.slice(0, 160));
  r = await j("POST", "/api/admin/credits/grants", { username: pwName, amount: 12.5 }, owner);
  check("grants: fractional amount → 400 INVALID_AMOUNT", r.status === 400 && r.data.error === "INVALID_AMOUNT", r.raw.slice(0, 160));
  r = await j("POST", "/api/admin/credits/grants", { username: "no_such_user_xyz", amount: 10 }, owner);
  check("grants: unknown user → 404 USER_NOT_FOUND", r.status === 404 && r.data.error === "USER_NOT_FOUND", r.raw.slice(0, 160));
  r = await j("POST", "/api/admin/credits/grants", { username: pwName, amount: "250", note: " 開幕活動 " }, owner);
  const grantId = (r.data.item || {}).id;
  check("grants: record created (numeric string accepted, note trimmed)", r.status === 200 && r.data.success === true &&
    r.data.item.username === pwName && r.data.item.amount === 250 && r.data.item.note === "開幕活動" && r.data.item.by === "owner" &&
    r.data.item.balanceAfter === 450 && r.data.balance === 450 &&
    r.data.total === 1 && r.data.totalAmount === 250 && typeof grantId === "string" && grantId.length > 0, r.raw.slice(0, 260));
  r = await j("GET", "/api/legacy/auth/me", null, pwTok);
  check("grants: grant immediately raises the user's balance (200 signup → 450)", r.status === 200 && r.data.user.credits === 450, r.raw.slice(0, 160));
  r = await j("GET", "/api/admin/credits/grants?limit=5", null, owner);
  check("grants: list shows the record newest first", r.status === 200 && r.data.items.length === 1 && r.data.items[0].id === grantId &&
    r.data.total === 1 && r.data.totalAmount === 250, r.raw.slice(0, 200));
  r = await j("DELETE", `/api/admin/credits/grants/${grantId}`, null, owner);
  check("grants: delete removes the record and reverses the balance (450 → 200)", r.status === 200 && r.data.success === true && r.data.id === grantId &&
    r.data.balance === 200 && r.data.total === 0 && r.data.totalAmount === 0, r.raw.slice(0, 200));
  r = await j("GET", "/api/legacy/auth/me", null, pwTok);
  check("grants: user balance back to 200 after the grant is removed", r.status === 200 && r.data.user.credits === 200, r.raw.slice(0, 160));
  r = await j("DELETE", `/api/admin/credits/grants/${grantId}`, null, owner);
  check("grants: deleting again → 404 GRANT_NOT_FOUND", r.status === 404 && r.data.error === "GRANT_NOT_FOUND", r.raw.slice(0, 160));

  // System logs
  r = await j("GET", "/api/admin/logs", null, owner);
  const logItems = r.data.items || [];
  check("logs: ring buffer serves entries newest first with stats", r.status === 200 && r.data.success === true &&
    Array.isArray(logItems) && logItems.length > 0 && logItems.every((e, i) => i === 0 || logItems[i - 1].seq > e.seq) &&
    r.data.capacity === 500 && Array.isArray(r.data.levels) && r.data.levels.join(",") === "debug,info,warn,error" &&
    r.data.stats && r.data.stats.total >= logItems.length && typeof r.data.stats.byLevel === "object", r.raw.slice(0, 200));
  const httpEntry = logItems.find((e) => e.category === "http");
  check("logs: HTTP requests are logged with method/path/status/ms", Boolean(httpEntry) && httpEntry.meta &&
    typeof httpEntry.meta.method === "string" && typeof httpEntry.meta.path === "string" &&
    typeof httpEntry.meta.status === "number" && typeof httpEntry.meta.ms === "number", JSON.stringify(httpEntry || {}).slice(0, 240));
  check("logs: audit entries record admin actions", logItems.some((e) => e.category === "audit" && /credit grant applied/.test(e.message) && e.meta && e.meta.by === "owner") &&
    logItems.some((e) => e.category === "audit" && /user disabled/.test(e.message)) &&
    logItems.some((e) => e.category === "audit" && /password reset/.test(e.message)),
    logItems.filter((e) => e.category === "audit").slice(0, 4).map((e) => e.message).join(" | ").slice(0, 240));
  check("logs: API keys never appear in the log buffer", !r.raw.includes(SEARCH_KEY_2) && !r.raw.includes(SEARCH_KEY) &&
    !r.raw.includes(ADMIN_KEY) && !r.raw.includes("nvapi-") && !r.raw.includes("tvly-"), r.raw.slice(0, 160));
  r = await j("GET", "/api/admin/logs?level=warn&limit=50", null, owner);
  check("logs: level filter returns only that level", r.status === 200 && r.data.items.length > 0 && r.data.items.every((e) => e.level === "warn"), r.raw.slice(0, 160));
  r = await j("GET", "/api/admin/logs?level=bogus", null, owner);
  check("logs: invalid level → 400 INVALID_LOG_LEVEL", r.status === 400 && r.data.error === "INVALID_LOG_LEVEL", r.raw.slice(0, 160));
  r = await j("GET", "/api/admin/logs?q=" + encodeURIComponent("password reset") + "&limit=20", null, owner);
  check("logs: keyword search matches audit messages", r.status === 200 && r.data.items.length > 0 &&
    r.data.items.every((e) => /password reset/i.test(`${e.category} ${e.message} ${JSON.stringify(e.meta || {})}`)), r.raw.slice(0, 200));
  r = await j("GET", "/api/admin/logs?category=audit&limit=100", null, owner);
  check("logs: category filter returns audit entries only", r.status === 200 && r.data.items.length > 0 && r.data.items.every((e) => e.category === "audit"), r.raw.slice(0, 160));
  r = await j("POST", "/api/admin/logs/clear", {}, owner);
  check("logs: clear empties the buffer and reports the count", r.status === 200 && r.data.success === true && r.data.cleared > 0, r.raw.slice(0, 160));
  r = await j("GET", "/api/admin/logs", null, owner);
  const afterClear = r.data.items || [];
  check("logs: old entries are gone; only the clear audit + fresh HTTP lines remain", r.status === 200 &&
    afterClear.length >= 1 && afterClear.length <= 3 && r.data.stats.total === afterClear.length &&
    afterClear.every((e) => e.category === "audit" || e.category === "http") &&
    afterClear.some((e) => e.category === "audit" && /logs cleared by owner/.test(e.message)) &&
    !afterClear.some((e) => /credit grant applied|user disabled/.test(e.message)),
    JSON.stringify(afterClear.map((e) => e.category + ":" + e.message)).slice(0, 260));

  // Quarterly construction cost rates (owner-editable market table)
  r = await j("GET", "/api/costs/rates");
  const crBase = r.data || {};
  const crItems = (crBase.sections || []).flatMap((s) => s.items || []);
  check("costs: public market table serves 115 items in 3 sections", r.status === 200 && crBase.success === true &&
    (crBase.sections || []).length === 3 && crItems.length === 115 &&
    (crBase.meta || {}).published === "2026-11-19", JSON.stringify({ n: crItems.length }));
  r = await j("GET", "/api/admin/costs");
  check("costs: owner endpoint requires auth", r.status === 401);
  r = await j("GET", "/api/admin/costs", null, owner);
  check("costs: owner reads the same payload", r.status === 200 && r.data.stats.items === 115 && r.data.stats.edited === 0);
  r = await j("PATCH", "/api/admin/costs/items/st-21", { current: "19,999" }, owner);
  check("costs: item price edit applies", r.status === 200 && r.data.sections[0].items.find((i) => i.id === "st-21").current === "19,999" && r.data.stats.edited === 1, r.raw.slice(0, 160));
  r = await j("PATCH", "/api/admin/costs/items/st-21", { current: "free" }, owner);
  check("costs: invalid price → 400 INVALID_PRICE", r.status === 400 && r.data.error === "INVALID_PRICE", r.raw.slice(0, 160));
  r = await j("PATCH", "/api/admin/costs/items/nope", { current: "1" }, owner);
  check("costs: unknown item → 404 ITEM_NOT_FOUND", r.status === 404 && r.data.error === "ITEM_NOT_FOUND", r.raw.slice(0, 160));
  r = await j("PATCH", "/api/admin/costs/meta", { published: "2027-02-01" }, owner);
  check("costs: quarter metadata edit applies", r.status === 200 && r.data.meta.published === "2027-02-01");
  r = await j("POST", "/api/admin/costs/roll", { labelZh: "116 年第一季（測試）", labelEn: "2027 Q1 (test)", published: "2027-02-01" }, owner);
  const rolled21 = r.data.sections && r.data.sections[0].items.find((i) => i.id === "st-21");
  check("costs: roll carries the edited price into the previous column", r.status === 200 && rolled21 &&
    rolled21.previous === "19,999" && rolled21.current === "19,999" &&
    r.data.meta.prevLabelZh === "115 年第四季（2026 Q4）" && r.data.meta.labelZh === "116 年第一季（測試）", r.raw.slice(0, 200));
  r = await j("GET", "/api/costs/rates");
  check("costs: public endpoint reflects the rolled quarter", r.status === 200 &&
    r.data.meta.labelZh === "116 年第一季（測試）" &&
    r.data.sections[0].items.find((i) => i.id === "st-21").current === "19,999");
  r = await j("POST", "/api/admin/costs/reset", {}, owner);
  check("costs: reset restores the built-in table", r.status === 200 &&
    r.data.meta.labelZh === "115 年第四季（2026 Q4）" &&
    r.data.sections[0].items.find((i) => i.id === "st-21").current === "18,300" && r.data.stats.edited === 0);

  const csvRes = await fetch(B + "/api/costs/rates.csv");
  const csvBuf = Buffer.from(await csvRes.arrayBuffer());
  const csvText = csvBuf.toString("utf8");
  check("costs: CSV export served as an attachment with the rate table", csvRes.status === 200 &&
    (csvRes.headers.get("content-type") || "").includes("text/csv") &&
    (csvRes.headers.get("content-disposition") || "").includes("attachment") &&
    csvBuf[0] === 0xef && csvBuf[1] === 0xbb && csvBuf[2] === 0xbf &&
    csvText.includes("類別,項次,項目規格,單位,") &&
    csvText.split("\r\n").filter((l) => l.length).length >= 120, `${csvRes.status}:${csvBuf.length}`);

  // Backup & restore
  const bkSettingsPath = path.join(DATA_DIR, "settings.json");
  const settingsBefore = fs.existsSync(bkSettingsPath) ? fs.readFileSync(bkSettingsPath, "utf8") : null;
  check("backup: settings.json exists with the admin search key before backup", settingsBefore !== null && settingsBefore.includes(SEARCH_KEY_2), settingsBefore === null ? "missing" : "key not found");

  r = await j("POST", "/api/admin/links", { titleZh: "備份測試連結", titleEn: "Backup test link", url: "https://example.org/backup-test", order: 42, enabled: true }, owner);
  const bkLinkId = r.data.item && r.data.item.id;
  check("backup: (setup) test link created", r.status === 200 && Boolean(bkLinkId), r.raw.slice(0, 160));

  r = await j("GET", "/api/admin/backups", null, owner);
  check("backup: empty at start with limits", r.status === 200 && r.data.success === true && Array.isArray(r.data.items) && r.data.items.length === 0 &&
    r.data.stats.maxBackups === 50 && r.data.limits.maxImportBytes === 5 * 1024 * 1024 && r.data.limits.maxNote === 200, r.raw.slice(0, 200));

  r = await j("POST", "/api/admin/backups", { note: "part-i snapshot" }, owner);
  const bk1 = r.data.item || {};
  check("backup: create stores a manual snapshot with metadata", r.status === 200 && r.data.success === true &&
    /^backup-\d{14}-[a-z0-9]{2,6}$/.test(bk1.id || "") && bk1.kind === "manual" && bk1.note === "part-i snapshot" &&
    bk1.createdBy === "owner" && bk1.size > 0 && bk1.invalid === false && Array.isArray(bk1.stores) &&
    bk1.stores.includes("users") && bk1.stores.includes("links") && !bk1.stores.includes("settings") &&
    r.data.items.length === 1 && r.data.stats.count === 1, JSON.stringify(bk1).slice(0, 260));

  const dlRes = await fetch(`${B}/api/admin/backups/${bk1.id}/download`, { headers: { Authorization: "Bearer " + owner } });
  const dlText = await dlRes.text();
  let bundle = null;
  try { bundle = JSON.parse(dlText); } catch { bundle = null; }
  const dlDisp = dlRes.headers.get("content-disposition") || "";
  check("backup: download returns an attachment with the bundle", dlRes.status === 200 && /attachment; filename="backup-[^"]+\.json"/.test(dlDisp) &&
    dlRes.headers.get("cache-control") === "no-store" && bundle && bundle.format === "archcore-backup" && bundle.version === 1 &&
    bundle.id === bk1.id && bundle.stores && Array.isArray(bundle.stores.users) &&
    bundle.stores.users.some((u) => u.username === "owner" && typeof u.hash === "string" && typeof u.salt === "string") &&
    bundle.stores.links && Array.isArray(bundle.stores.links.items) && bundle.stores.links.items.some((l) => l.id === bkLinkId),
    `${dlRes.status} ${dlDisp} ${dlText.slice(0, 160)}`);
  check("backup: settings.json and API keys are never included", Boolean(bundle) && !("settings" in (bundle.stores || {})) &&
    !dlText.includes(SEARCH_KEY_2) && !dlText.includes(ADMIN_KEY), dlText.slice(0, 160));

  // Mutate state, then restore the snapshot.
  r = await j("DELETE", `/api/admin/users/${pwId}`, null, owner);
  check("backup: (setup) user deleted before restore", r.status === 200 && r.data.id === pwId, r.raw.slice(0, 160));
  r = await j("DELETE", `/api/admin/links/${bkLinkId}`, null, owner);
  check("backup: (setup) link deleted before restore", r.status === 200, r.raw.slice(0, 160));
  r = await j("GET", "/api/links");
  check("backup: (setup) public links no longer list the test link", r.status === 200 && !r.data.items.some((l) => l.id === bkLinkId), r.raw.slice(0, 160));

  r = await j("POST", `/api/admin/backups/${bk1.id}/restore`, {}, owner);
  const expectRestart = Boolean(bundle && (bundle.stores.custom_cases !== undefined || bundle.stores.auto_cases !== undefined));
  check("backup: restore replaces the stores and takes a safety snapshot", r.status === 200 && r.data.success === true &&
    Array.isArray(r.data.restored) && r.data.restored.includes("users") && r.data.restored.includes("links") &&
    typeof r.data.safetyBackupId === "string" && r.data.safetyBackupId !== bk1.id &&
    r.data.restartRequired === expectRestart && r.data.items.length === 2 &&
    r.data.items.some((b) => b.kind === "pre-restore" && b.id === r.data.safetyBackupId), r.raw.slice(0, 260));
  r = await j("GET", "/api/admin/users", null, owner);
  check("backup: restore brings back the deleted user", r.status === 200 && r.data.items.some((u) => u.id === pwId && u.username === pwName), r.raw.slice(0, 200));
  r = await j("POST", "/api/legacy/auth/login", { username: pwName, password: "secret123" });
  check("backup: restored user can sign in with the original password", r.status === 200 && Boolean(r.data.token), `${r.status} ${r.raw.slice(0, 160)}`);
  r = await j("GET", "/api/links");
  check("backup: restore brings back the deleted link on the public endpoint", r.status === 200 && r.data.items.some((l) => l.id === bkLinkId), r.raw.slice(0, 200));
  r = await j("GET", "/api/courses");
  check("backup: restoring the courses store keeps the public curriculum consistent", r.status === 200 &&
    r.data.courses.length === 85 && r.data.program.totalCredits === 210, JSON.stringify({ n: r.data.courses.length, credits: r.data.program.totalCredits }).slice(0, 160));
  const settingsAfter = fs.existsSync(bkSettingsPath) ? fs.readFileSync(bkSettingsPath, "utf8") : null;
  check("backup: settings.json is byte-identical after backup + restore", settingsBefore !== null && settingsAfter === settingsBefore, "settings.json changed");

  r = await j("POST", "/api/admin/backups/import", {}, owner);
  check("backup import: missing format → 400 INVALID_BACKUP", r.status === 400 && r.data.error === "INVALID_BACKUP", r.raw.slice(0, 160));
  r = await j("POST", "/api/admin/backups/import", { format: "archcore-backup", version: 99, stores: { links: [] } }, owner);
  check("backup import: unsupported version → 400 UNSUPPORTED_BACKUP_VERSION", r.status === 400 && r.data.error === "UNSUPPORTED_BACKUP_VERSION", r.raw.slice(0, 160));
  r = await j("POST", "/api/admin/backups/import", { format: "archcore-backup", version: 1, stores: { settings: { ai: { apiKey: "x" } } } }, owner);
  check("backup import: settings store is forbidden → 400 BACKUP_STORE_FORBIDDEN", r.status === 400 && r.data.error === "BACKUP_STORE_FORBIDDEN", r.raw.slice(0, 160));
  r = await j("POST", "/api/admin/backups/import", { format: "archcore-backup", version: 1, stores: { "../secret": [] } }, owner);
  check("backup import: bad store name → 400 INVALID_BACKUP", r.status === 400 && r.data.error === "INVALID_BACKUP", r.raw.slice(0, 160));
  r = await j("POST", "/api/admin/backups/import", { format: "archcore-backup", version: 1, stores: { links: "nope" } }, owner);
  check("backup import: non-object store value → 400 INVALID_BACKUP", r.status === 400 && r.data.error === "INVALID_BACKUP", r.raw.slice(0, 160));

  r = await j("POST", "/api/admin/backups/import", { format: "archcore-backup", version: 1, stores: { custom_cases: [], credit_grants: [] } }, owner);
  check("backup import: synthetic bundle restores stores and flags restartRequired", r.status === 200 && r.data.success === true &&
    Array.isArray(r.data.restored) && r.data.restored.includes("custom_cases") && r.data.restored.includes("credit_grants") &&
    r.data.restartRequired === true && typeof r.data.safetyBackupId === "string" && r.data.items.length === 3, r.raw.slice(0, 260));

  r = await j("POST", "/api/admin/backups/import", bundle, owner);
  check("backup import: uploading the downloaded bundle restores it again", r.status === 200 && r.data.success === true &&
    r.data.restored.includes("users") && r.data.restored.includes("links") &&
    r.data.restartRequired === expectRestart && r.data.items.length === 4, r.raw.slice(0, 260));
  r = await j("GET", "/api/links");
  check("backup import: the uploaded bundle brings the link back", r.status === 200 && r.data.items.some((l) => l.id === bkLinkId), r.raw.slice(0, 200));

  r = await j("DELETE", `/api/admin/backups/${bk1.id}`, null, owner);
  check("backup: delete removes the snapshot", r.status === 200 && r.data.success === true && r.data.id === bk1.id &&
    !r.data.items.some((b) => b.id === bk1.id), r.raw.slice(0, 200));
  r = await j("DELETE", `/api/admin/backups/${bk1.id}`, null, owner);
  check("backup: deleting again → 404 BACKUP_NOT_FOUND", r.status === 404 && r.data.error === "BACKUP_NOT_FOUND", r.raw.slice(0, 160));
  r = await j("GET", "/api/admin/backups/nope/download", null, owner);
  check("backup: malformed id → 400 INVALID_BACKUP_ID", r.status === 400 && r.data.error === "INVALID_BACKUP_ID", r.raw.slice(0, 160));
  r = await j("GET", "/api/admin/backups/backup-00000000000000-zzzz/download", null, owner);
  check("backup: unknown id → 404 BACKUP_NOT_FOUND", r.status === 404 && r.data.error === "BACKUP_NOT_FOUND", r.raw.slice(0, 160));
  r = await j("GET", "/api/admin/backups/..%2Fsettings/download", null, owner);
  check("backup: path-traversal id is rejected → 400 INVALID_BACKUP_ID", r.status === 400 && r.data.error === "INVALID_BACKUP_ID", r.raw.slice(0, 160));

  await stopServer(srv);
  srv = null;
} catch (err) {
  failed += 1;
  console.error("TEST CRASH:", err);
} finally {
  if (srv) await stopServer(srv);
  await new Promise((resolve) => mockServer.close(() => resolve()));
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch { /* best effort */ }
}

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll admin console checks passed");
process.exit(failed ? 1 : 0);
