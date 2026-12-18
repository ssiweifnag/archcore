// Self-contained integration test for:
//   - credits: 200-credit signup bonus, real per-action deduction, 402 INSUFFICIENT_CREDITS,
//     zero-price actions, owner grants (real balance change + reversal + clamp at 0)
//   - keyless web search: DuckDuckGo HTML parsing and Wikipedia JSON parsing against a local mock
//   - MCP skills: built-in tool invocation, external HTTP JSON-RPC skills (create / discover / invoke /
//     disable / delete), private-endpoint blocking when ARCHCORE_MCP_ALLOW_PRIVATE is off
// Uses its own port, temp data dir and a local mock server — the real data/runtime directory and
// any real API key or public host are never touched.
// Usage: node tests/smoke-credits-mcp.mjs

import http from "node:http";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.ARCHCORE_TEST_PORT || 4194);
const MOCK_PORT = Number(process.env.ARCHCORE_TEST_MOCK_PORT || 4195);
let DEAD_PORT = 0; // a closed local port, picked dynamically below
const B = `http://127.0.0.1:${PORT}`;
const MOCK = `http://127.0.0.1:${MOCK_PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "archcore-credits-mcp-"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = 0;
const check = (label, cond, extra = "") => {
  if (cond) console.log("  ok  ", label);
  else { failed += 1; console.log("  FAIL", label, extra); }
};

// ── Mock server: keyless search (DDG HTML + Wikipedia JSON) and an MCP JSON-RPC endpoint ──
const mock = { searchHits: [], rpc: [], mcpMode: "ok" };

function ddgHtml() {
  const rows = [];
  for (let i = 1; i <= 6; i += 1) {
    const target = `https://example.org/fcu-${i}`;
    const href = `//duckduckgo.com/l/?uddg=${encodeURIComponent(target)}&amp;rut=abc`;
    const title = i === 1 ? "逢甲大學建築專業學院 <b>FCU</b>" : `逢甲建築學院 資料 ${i}`;
    const snippet = i === 1
      ? "建於 1961 年的逢甲大學建築專業學院 &amp; 建築系，位於台中。"
      : `第 ${i} 筆搜尋摘要：逢甲大學建築專業學院課程與師資介紹。`;
    rows.push(`<div class="result"><a class="result__a" href="${href}">${title}</a><a class="result__snippet" href="${href}">${snippet}</a></div>`);
  }
  return `<html><body>${rows.join("\n")}</body></html>`;
}

function wikiJson() {
  return {
    query: {
      search: [
        { title: "逢甲大學", snippet: "<span class=\"searchmatch\">逢甲大學</span>建築專業學院位於台中" },
        { title: "Feng Chia University", snippet: "<span class=\"searchmatch\">Feng Chia</span> University architecture" },
        { title: "台中市", snippet: "台中市 <b>建築</b> 地標" }
      ]
    }
  };
}

const mockServer = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const raw = Buffer.concat(chunks).toString("utf8");
    let body = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch { body = {}; }
    const url = new URL(req.url, "http://localhost");
    const send = (status, obj) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
    if (req.method === "GET" && url.pathname === "/html/") {
      mock.searchHits.push({ provider: "ddg", q: url.searchParams.get("q"), ua: req.headers["user-agent"] || "" });
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(ddgHtml());
    }
    if (req.method === "GET" && url.pathname === "/w/api.php") {
      mock.searchHits.push({ provider: "wiki", q: url.searchParams.get("srsearch"), ua: req.headers["user-agent"] || "" });
      return send(200, wikiJson());
    }
    if (req.method === "POST" && url.pathname === "/mcp") {
      mock.rpc.push({ method: body.method, params: body.params, auth: req.headers.authorization || "" });
      if (mock.mcpMode === "http500") return send(500, { error: "boom" });
      if (mock.mcpMode === "garbage") { res.writeHead(200, { "Content-Type": "application/json" }); return res.end("not-json{"); }
      const id = body.id === undefined ? null : body.id;
      if (mock.mcpMode === "rpcerror") return send(200, { jsonrpc: "2.0", id, error: { code: -32000, message: "mock tool exploded" } });
      if (body.method === "tools/list") {
        return send(200, { jsonrpc: "2.0", id, result: { tools: [
          { name: "echo", description: "Echo text back" },
          { name: "add", description: "Add two numbers" }
        ] } });
      }
      if (body.method === "tools/call") {
        const name = body.params && body.params.name;
        const args = (body.params && body.params.arguments) || {};
        if (name === "echo") return send(200, { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "echo:" + String(args.text ?? "") }], echoed: String(args.text ?? "") } });
        if (name === "add") return send(200, { jsonrpc: "2.0", id, result: { sum: Number(args.a) + Number(args.b) } });
        return send(200, { jsonrpc: "2.0", id, error: { code: -32601, message: "Unknown tool" } });
      }
      return send(200, { jsonrpc: "2.0", id, error: { code: -32601, message: "Unknown method" } });
    }
    send(404, { error: "not found" });
  });
});

await new Promise((resolve) => mockServer.listen(MOCK_PORT, "127.0.0.1", resolve));

// Reserve an ephemeral port and immediately release it, so the "unreachable endpoint" test
// gets a connection refused without colliding with any other program on the machine.
DEAD_PORT = await new Promise((resolve, reject) => {
  const probe = http.createServer();
  probe.once("error", reject);
  probe.listen(0, "127.0.0.1", () => {
    const port = probe.address().port;
    probe.close(() => resolve(port));
  });
});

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
      ARCHCORE_MCP_ALLOW_PRIVATE: "", ARCHCORE_METRICS_TOKEN: "", ARCHCORE_OTEL_HEADERS: "",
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
  for (let i = 0; i < 150; i += 1) {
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

const registerUser = async (prefix) => {
  const r = await j("POST", "/api/legacy/auth/register", { username: `${prefix}_${Math.random().toString(36).slice(2, 8)}`, password: "secret123" });
  return { token: r.data && r.data.token, username: r.data && r.data.user && r.data.user.username, raw: r };
};

const streamPlanning = async (tok, body) => {
  const res = await fetch(`${B}/api/legacy/planning/generate_stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok },
    body: JSON.stringify(body)
  });
  const text = await res.text();
  const events = [];
  let json = null;
  for (const line of text.split("\n").filter(Boolean)) {
    try { const o = JSON.parse(line); events.push(o); if (o && o.success === false) json = o; } catch { /* not JSON */ }
  }
  return { status: res.status, events, json };
};

let srv = null;
let owner = null;
console.log("Credits / keyless search / MCP smoke test on", B, "mock:", MOCK, "data:", DATA_DIR);

try {
  // ═══ Part A — strict MCP endpoint validation (ARCHCORE_MCP_ALLOW_PRIVATE off) ═══
  srv = startServer();
  await waitUp(srv.child);
  owner = await ownerLogin();

  let r = await j("GET", "/api/admin/mcp", null, owner);
  const stats0 = r.data.stats || {};
  check("mcp: admin view lists the 2 built-in skills with stats and limits", r.status === 200 && r.data.success === true &&
    Array.isArray(r.data.skills) && r.data.skills.length === 2 && r.data.skills.every((s) => s.builtin === true && s.transport === "builtin" && s.enabled === true) &&
    stats0.total === 2 && stats0.builtin === 2 && stats0.custom === 0 && stats0.enabled === 2 && stats0.tools === 6 &&
    r.data.limits.maxSkills === 50 && r.data.limits.maxTools === 40 && r.data.limits.timeoutMs === 15000, r.raw.slice(0, 260));

  r = await j("GET", "/api/mcp/skills");
  const pub0 = r.data.skills || [];
  const fcu = pub0.find((s) => s.id === "archcore-fcu") || {};
  const cases = pub0.find((s) => s.id === "archcore-cases") || {};
  check("mcp: public catalog lists the two built-in skills without auth", r.status === 200 && r.data.success === true &&
    pub0.length === 2 && pub0.map((s) => s.id).join(",") === "archcore-fcu,archcore-cases" &&
    pub0.every((s) => s.builtin === true && s.transport === "builtin" && s.enabled === true && !("endpoint" in s) && !("by" in s) && !("createdAt" in s)), r.raw.slice(0, 260));
  check("mcp: built-in tool rosters", (fcu.tools || []).map((t) => t.name).join(",") === "search_courses,search_faculty,get_programme,list_intros" &&
    (cases.tools || []).map((t) => t.name).join(",") === "search_cases,get_case" && (fcu.tools || []).every((t) => t.description), JSON.stringify(pub0.map((s) => (s.tools || []).map((t) => t.name))));

  r = await j("POST", "/api/mcp/skills/archcore-fcu/tools/list_intros/invoke", { arguments: {} });
  check("mcp: invoke requires a signed-in user → 401", r.status === 401, `${r.status} ${r.raw.slice(0, 120)}`);

  const privateUrls = [
    "http://127.0.0.1:4195/mcp", "http://localhost:4195/mcp", "http://10.1.2.3/mcp", "http://192.168.1.9/mcp",
    "http://172.20.0.2/mcp", "http://169.254.1.1/mcp", "http://[::1]:4195/mcp", "http://0.0.0.0/mcp",
    "http://svc.localhost/mcp", "http://api.internal/mcp"
  ];
  for (const endpoint of privateUrls) {
    r = await j("POST", "/api/admin/mcp/skills", { id: "priv-test", name: "Private", endpoint }, owner);
    check(`mcp: private endpoint blocked (${endpoint}) → 400 INVALID_MCP_ENDPOINT`, r.status === 400 && r.data.error === "INVALID_MCP_ENDPOINT", `${r.status} ${r.raw.slice(0, 140)}`);
  }
  for (const endpoint of ["ftp://example.com/mcp", "https://u:p@example.com/mcp", "", "example.com/mcp"]) {
    r = await j("POST", "/api/admin/mcp/skills", { id: "bad-ep", name: "Bad", endpoint }, owner);
    check(`mcp: invalid endpoint rejected (${endpoint || "empty"}) → 400 INVALID_MCP_ENDPOINT`, r.status === 400 && r.data.error === "INVALID_MCP_ENDPOINT", `${r.status} ${r.raw.slice(0, 140)}`);
  }

  const PUBLIC_EP = "https://mcp.example.com/rpc";
  const badSkills = [
    [{ id: "x", name: "Short id", endpoint: PUBLIC_EP }, "short id"],
    [{ id: "bad id!", name: "Bad id", endpoint: PUBLIC_EP }, "invalid id"],
    [{ id: "no-name", endpoint: PUBLIC_EP }, "missing name"],
    [{ id: "bad-tool", name: "Bad tool", endpoint: PUBLIC_EP, tools: [{ name: "bad tool!" }] }, "invalid tool name"],
    [{ id: "dup-tool", name: "Dup tool", endpoint: PUBLIC_EP, tools: ["echo", "echo"] }, "duplicate tool"],
    [{ id: "many-tools", name: "Many tools", endpoint: PUBLIC_EP, tools: Array.from({ length: 41 }, (_, i) => `t${i}`).join("\n") }, "41 tools"]
  ];
  for (const [payload, label] of badSkills) {
    r = await j("POST", "/api/admin/mcp/skills", payload, owner);
    check(`mcp: reject ${label} → 400 INVALID_MCP_SKILL`, r.status === 400 && r.data.error === "INVALID_MCP_SKILL", `${r.status} ${r.raw.slice(0, 140)}`);
  }

  r = await j("POST", "/api/admin/mcp/skills", { id: "public-test", name: "Public Test", nameEn: "Public Test", description: "公開主機技能", descriptionEn: "Public host skill", endpoint: PUBLIC_EP, tools: "echo, add", enabled: true }, owner);
  check("mcp: owner registers an external skill on a public host", r.status === 200 && r.data.success === true && r.data.item.id === "public-test" &&
    r.data.item.transport === "http" && r.data.item.builtin === false && r.data.item.endpoint === PUBLIC_EP && r.data.item.tools.length === 2 &&
    r.data.item.tools.map((t) => t.name).join(",") === "echo,add" && r.data.stats.custom === 1 && r.data.stats.total === 3 && r.data.stats.tools === 8, r.raw.slice(0, 280));
  r = await j("POST", "/api/admin/mcp/skills", { id: "public-test", name: "Again", endpoint: PUBLIC_EP }, owner);
  check("mcp: duplicate id → 409 MCP_SKILL_EXISTS", r.status === 409 && r.data.error === "MCP_SKILL_EXISTS", r.raw.slice(0, 140));
  r = await j("POST", "/api/admin/mcp/skills", { id: "archcore-fcu", name: "Shadow", endpoint: PUBLIC_EP }, owner);
  check("mcp: built-in id cannot be reused → 409 MCP_SKILL_EXISTS", r.status === 409 && r.data.error === "MCP_SKILL_EXISTS", r.raw.slice(0, 140));

  r = await j("GET", "/api/mcp/skills");
  const pubTest = (r.data.skills || []).find((s) => s.id === "public-test") || {};
  check("mcp: public catalog shows the external skill with host only (no endpoint URL)", r.status === 200 && (r.data.skills || []).length === 3 &&
    pubTest.transport === "http" && pubTest.builtin === false && pubTest.enabled === true && pubTest.endpointHost === "mcp.example.com" &&
    !("endpoint" in pubTest) && !r.raw.includes(PUBLIC_EP), r.raw.slice(0, 260));

  r = await j("PATCH", "/api/admin/mcp/skills/archcore-fcu", { enabled: false }, owner);
  check("mcp: built-in skills cannot be edited → 404 MCP_SKILL_NOT_FOUND", r.status === 404 && r.data.error === "MCP_SKILL_NOT_FOUND", r.raw.slice(0, 140));
  r = await j("DELETE", "/api/admin/mcp/skills/archcore-fcu", null, owner);
  check("mcp: built-in skills cannot be deleted → 404 MCP_SKILL_NOT_FOUND", r.status === 404 && r.data.error === "MCP_SKILL_NOT_FOUND", r.raw.slice(0, 140));
  r = await j("POST", "/api/admin/mcp/skills/no-such-skill/test", {}, owner);
  check("mcp: testing an unknown skill → 404 MCP_SKILL_NOT_FOUND", r.status === 404 && r.data.error === "MCP_SKILL_NOT_FOUND", r.raw.slice(0, 140));
  r = await j("DELETE", "/api/admin/mcp/skills/public-test", null, owner);
  check("mcp: owner deletes the external skill", r.status === 200 && r.data.success === true && r.data.id === "public-test" && r.data.stats.custom === 0 && r.data.stats.total === 2, r.raw.slice(0, 200));
  r = await j("DELETE", "/api/admin/mcp/skills/public-test", null, owner);
  check("mcp: deleting again → 404 MCP_SKILL_NOT_FOUND", r.status === 404 && r.data.error === "MCP_SKILL_NOT_FOUND", r.raw.slice(0, 140));

  // ═══ Part B — credits: signup bonus, real deduction, 402, grants ═══
  await stopServer(srv);
  srv = startServer({ ARCHCORE_MCP_ALLOW_PRIVATE: "1", ARCHCORE_SEARCH_PROVIDER: "duckduckgo", ARCHCORE_SEARCH_BASE_URL: MOCK });
  await waitUp(srv.child);
  owner = await ownerLogin();

  const userA = await registerUser("cred");
  const tokA = userA.token;
  const nameA = userA.username;
  check("credits: registration grants 200 credits + bonus", userA.raw.status === 200 && userA.raw.data.user.credits === 200 && userA.raw.data.bonus === 200, userA.raw.raw.slice(0, 160));
  r = await j("GET", "/api/legacy/auth/me", null, tokA);
  check("credits: me reports the numeric balance", r.status === 200 && r.data.user.credits === 200, r.raw.slice(0, 140));
  r = await j("GET", "/api/legacy/credits/balance", null, tokA);
  check("credits: balance endpoint reports 200 with no cap", r.status === 200 && r.data.credits === 200 && r.data.max === null && r.data.resetsAt === null, r.raw.slice(0, 140));

  r = await j("PATCH", "/api/admin/credits", { costs: { summarize: 250, course_ask: 250, history_ask: 250, planning_new: 250, planning_refine: 250 } }, owner);
  check("credits prep: owner raises prices above the signup bonus", r.status === 200 && r.data.costs.summarize === 250 && r.data.costs.planning_new === 250, r.raw.slice(0, 200));

  const err402 = async (method, urlPath, body, label) => {
    const rr = await j(method, urlPath, body, tokA);
    check(`credits: ${label} → 402 INSUFFICIENT_CREDITS`, rr.status === 402 && rr.data.error === "INSUFFICIENT_CREDITS", `${rr.status} ${rr.raw.slice(0, 140)}`);
  };
  await err402("POST", "/api/legacy/summarize", { query: "混凝土 懸挑", lang: "zh" }, "summarize");
  await err402("POST", "/api/zhizhu/qa", { question: "畢業需要多少學分？", lang: "zh" }, "course Q&A");
  await err402("POST", "/api/rag/search", { question: "介紹佛光寺東大殿", lang: "zh" }, "history RAG search");
  await err402("POST", "/api/history/qa", { question: "介紹佛光寺東大殿", lang: "zh" }, "history Q&A");
  await err402("POST", "/api/legacy/credits/consume", { action: "summarize" }, "consume");

  let ps = await streamPlanning(tokA, { prompt: "設計一個社區圖書館，強調自然採光", lang: "zh", mode: "new" });
  check("credits: planning new is refused when the balance cannot cover the price → 402", ps.status === 402 && ps.json && ps.json.error === "INSUFFICIENT_CREDITS", `${ps.status} ${JSON.stringify(ps.json || {}).slice(0, 140)}`);
  r = await j("GET", "/api/legacy/credits/balance", null, tokA);
  check("credits: refused actions never change the balance", r.status === 200 && r.data.credits === 200, r.raw.slice(0, 140));

  r = await j("POST", "/api/admin/credits/reset", {}, owner);
  check("credits: owner resets prices to defaults", r.status === 200 && r.data.costs.planning_new === 10 && r.data.costs.summarize === 2 && r.data.costs.history_ask === 1, r.raw.slice(0, 200));

  let bal = 200;
  r = await j("POST", "/api/legacy/credits/consume", { action: "history_ask" }, tokA); bal -= 1;
  check("credits: consume deducts history_ask (1) → 199", r.status === 200 && r.data.cost === 1 && r.data.credits === bal, r.raw.slice(0, 140));
  r = await j("POST", "/api/legacy/summarize", { query: "混凝土 懸挑", lang: "zh" }, tokA); bal -= 2;
  check("credits: summarize deducts 2 → 197", r.status === 200 && r.data.cost === 2 && r.data.credits === bal && r.data.summary.includes("案例"), JSON.stringify({ status: r.status, cost: r.data.cost, credits: r.data.credits }).slice(0, 160));
  r = await j("POST", "/api/zhizhu/qa", { question: "畢業需要多少學分？", lang: "zh" }, tokA); bal -= 1;
  check("credits: course Q&A deducts 1 → 196", r.status === 200 && r.data.cost === 1 && r.data.credits === bal && r.data.answer, JSON.stringify({ status: r.status, cost: r.data.cost, credits: r.data.credits }).slice(0, 160));
  r = await j("POST", "/api/rag/search", { question: "介紹佛光寺東大殿", lang: "zh" }, tokA); bal -= 1;
  check("credits: history RAG search deducts 1 → 195", r.status === 200 && r.data.cost === 1 && r.data.credits === bal, JSON.stringify({ status: r.status, cost: r.data.cost, credits: r.data.credits }).slice(0, 160));
  r = await j("POST", "/api/history/qa", { question: "介紹佛光寺東大殿", lang: "zh" }, tokA); bal -= 1;
  check("credits: history Q&A deducts 1 → 194", r.status === 200 && r.data.cost === 1 && r.data.credits === bal, JSON.stringify({ status: r.status, cost: r.data.cost, credits: r.data.credits }).slice(0, 160));

  ps = await streamPlanning(tokA, { prompt: "設計一個社區圖書館，強調自然採光", lang: "zh", mode: "new" }); bal -= 10;
  const pStart = ps.events.find((e) => e.event === "start") || {};
  const pDone = ps.events.at(-1) || {};
  check("credits: planning new deducts 10 → 184 (start + done events report it)", ps.status === 200 && pDone.event === "done" && pDone.cost === 10 && pDone.credits === bal && pStart.cost === 10 && pStart.credits === bal, JSON.stringify({ status: ps.status, cost: pDone.cost, credits: pDone.credits, start: pStart.credits }));

  r = await j("GET", "/api/legacy/credits/balance", null, tokA);
  check("credits: balance endpoint matches the running total (184)", r.status === 200 && r.data.credits === bal && bal === 184, JSON.stringify(r.data).slice(0, 140));
  r = await j("GET", "/api/legacy/auth/me", null, tokA);
  check("credits: me matches the running total", r.status === 200 && r.data.user.credits === bal, r.raw.slice(0, 140));

  r = await j("POST", "/api/admin/credits/grants", { username: nameA, amount: 66, note: "top up" }, owner);
  const gidA = r.data.item && r.data.item.id;
  check("grants: owner grant tops up the real balance (184 → 250)", r.status === 200 && r.data.item.amount === 66 && r.data.item.balanceAfter === 250 && r.data.balance === 250, r.raw.slice(0, 220));
  r = await j("GET", "/api/legacy/auth/me", null, tokA);
  check("grants: user sees the topped-up balance immediately", r.status === 200 && r.data.user.credits === 250, r.raw.slice(0, 140));
  r = await j("DELETE", `/api/admin/credits/grants/${gidA}`, null, owner);
  check("grants: deleting the grant reverses the balance (250 → 184)", r.status === 200 && r.data.balance === 184 && r.data.total === 0 && r.data.totalAmount === 0, r.raw.slice(0, 200));
  r = await j("GET", "/api/legacy/credits/balance", null, tokA);
  check("grants: user balance back to 184 after the reversal", r.status === 200 && r.data.credits === 184, r.raw.slice(0, 140));

  const userB = await registerUser("clamp");
  const tokB = userB.token;
  const nameB = userB.username;
  r = await j("POST", "/api/admin/credits/grants", { username: nameB, amount: 100 }, owner);
  const gidB = r.data.item && r.data.item.id;
  check("grants: second user tops up 200 → 300", r.status === 200 && r.data.balance === 300, r.raw.slice(0, 160));
  r = await j("PATCH", "/api/admin/credits", { costs: { planning_new: 250 } }, owner);
  check("credits prep: planning_new set to 250 for the clamp test", r.status === 200 && r.data.costs.planning_new === 250, r.raw.slice(0, 160));
  r = await j("POST", "/api/legacy/credits/consume", { action: "planning_new" }, tokB);
  check("credits: consume deducts 250 (300 → 50)", r.status === 200 && r.data.cost === 250 && r.data.credits === 50, r.raw.slice(0, 160));
  r = await j("DELETE", `/api/admin/credits/grants/${gidB}`, null, owner);
  check("grants: reversal clamps the balance at 0 instead of going negative", r.status === 200 && r.data.balance === 0, r.raw.slice(0, 160));
  r = await j("GET", "/api/legacy/credits/balance", null, tokB);
  check("credits: clamped balance is 0", r.status === 200 && r.data.credits === 0, r.raw.slice(0, 140));
  r = await j("POST", "/api/legacy/summarize", { query: "混凝土", lang: "zh" }, tokB);
  check("credits: zero-balance user is refused → 402", r.status === 402 && r.data.error === "INSUFFICIENT_CREDITS", `${r.status} ${r.raw.slice(0, 140)}`);
  r = await j("PATCH", "/api/admin/credits", { costs: { summarize: 0 } }, owner);
  r = await j("POST", "/api/legacy/summarize", { query: "混凝土", lang: "zh" }, tokB);
  check("credits: free action (price 0) works with a zero balance", r.status === 200 && r.data.cost === 0 && r.data.credits === 0, r.raw.slice(0, 160));
  r = await j("POST", "/api/admin/credits/reset", {}, owner);
  check("credits: prices reset to defaults after the clamp test", r.status === 200 && r.data.costs.planning_new === 10 && r.data.costs.summarize === 2, r.raw.slice(0, 160));

  // ═══ Part C — keyless web search (DuckDuckGo HTML + Wikipedia JSON via local mock) ═══
  r = await j("GET", "/api/admin/search", null, owner);
  let sst = r.data.status || {};
  check("search: env keyless provider (duckduckgo) is enabled without any key", r.status === 200 && sst.enabled === true && sst.provider === "duckduckgo" &&
    sst.keySource === "keyless" && sst.keyless === true && sst.baseUrl === MOCK && !("apiKey" in sst) && sst.saved.provider === "", JSON.stringify(sst).slice(0, 260));

  let hits = mock.searchHits.length;
  r = await j("POST", "/api/admin/search/test", {}, owner);
  let sres = r.data.result || {};
  check("search: keyless DuckDuckGo test parses HTML results", r.status === 200 && sres.ok === true && sres.provider === "duckduckgo" && Array.isArray(sres.results) && sres.results.length === 3 &&
    sres.results[0].title === "逢甲大學建築專業學院 FCU" && sres.results[0].url === "https://example.org/fcu-1" && sres.results[0].snippet.includes("&") &&
    sres.results[1].url === "https://example.org/fcu-2" && mock.searchHits.length === hits + 1 && mock.searchHits.at(-1).provider === "ddg" &&
    mock.searchHits.at(-1).q === "architecture design" && /^Mozilla\/5\.0 \(compatible; ArchCoreSearch\/1\.0\)$/.test(mock.searchHits.at(-1).ua), JSON.stringify(sres).slice(0, 320));
  check("search: keyless responses leak no key material", !("apiKey" in sres) && !/apiKey/.test(r.raw), r.raw.slice(0, 200));

  r = await j("POST", "/api/admin/cases/research", { query: "逢甲大學建築專業學院" }, owner);
  check("research: keyless DuckDuckGo feeds the heuristic research draft", r.status === 200 && r.data.success === true && r.data.provider === "duckduckgo" &&
    r.data.engine === "heuristic" && Array.isArray(r.data.sources) && r.data.sources.length === 6 && r.data.draft && typeof r.data.draft.name === "string" && r.data.draft.name.length > 0,
    JSON.stringify({ status: r.status, provider: r.data.provider, engine: r.data.engine, n: (r.data.sources || []).length }).slice(0, 240));

  r = await j("PATCH", "/api/admin/search/settings", { provider: "wikipedia" }, owner);
  sst = r.data.status || {};
  check("search: switching to keyless Wikipedia keeps search enabled with no key", r.status === 200 && sst.enabled === true && sst.provider === "wikipedia" &&
    sst.keyless === true && sst.keySource === "keyless" && sst.baseUrl === MOCK && sst.saved.provider === "wikipedia", JSON.stringify(sst).slice(0, 240));
  hits = mock.searchHits.length;
  r = await j("POST", "/api/admin/search/test", {}, owner);
  sres = r.data.result || {};
  check("search: keyless Wikipedia test parses JSON results", r.status === 200 && sres.ok === true && sres.provider === "wikipedia" && Array.isArray(sres.results) && sres.results.length === 3 &&
    sres.results[0].title === "逢甲大學" && sres.results[0].url === `${MOCK}/wiki/${encodeURIComponent("逢甲大學")}` && sres.results[0].snippet.includes("逢甲大學") &&
    sres.results[1].url === `${MOCK}/wiki/Feng_Chia_University` && !sres.results[0].snippet.includes("<") &&
    mock.searchHits.length === hits + 1 && mock.searchHits.at(-1).provider === "wiki" && mock.searchHits.at(-1).q === "architecture design", JSON.stringify(sres).slice(0, 320));

  r = await j("PATCH", "/api/admin/search/settings", { provider: "tavily" }, owner);
  sst = r.data.status || {};
  check("search: a keyed provider with no key is disabled (keySource none)", r.status === 200 && sst.enabled === false && sst.provider === "tavily" && sst.keyless === false && sst.keySource === "none", JSON.stringify(sst).slice(0, 220));
  r = await j("POST", "/api/admin/search/test", {}, owner);
  check("search: keyed provider without a key reports SEARCH_NOT_CONFIGURED", r.status === 200 && r.data.result && r.data.result.ok === false && r.data.result.code === "SEARCH_NOT_CONFIGURED", r.raw.slice(0, 180));
  r = await j("PATCH", "/api/admin/search/settings", { provider: "" }, owner);
  sst = r.data.status || {};
  check("search: clearing the saved provider returns to the env keyless default", r.status === 200 && sst.enabled === true && sst.provider === "duckduckgo" && sst.keySource === "keyless" && sst.saved.provider === "", JSON.stringify(sst).slice(0, 220));

  // ═══ Part D — built-in MCP tools ═══
  r = await j("POST", "/api/mcp/skills/archcore-fcu/tools/search_courses/invoke", { arguments: {} }, tokA);
  check("mcp builtin: search_courses returns up to 20 courses", r.status === 200 && r.data.success === true && r.data.skill === "archcore-fcu" && r.data.tool === "search_courses" &&
    r.data.result.count === 20 && r.data.result.courses.length === 20 && r.data.result.courses[0].programme === "p01" && r.data.result.courses[0].id && r.data.result.courses[0].code, r.raw.slice(0, 240));
  r = await j("POST", "/api/mcp/skills/archcore-fcu/tools/search_courses/invoke", { arguments: { query: "設計", programme: "p01" } }, tokA);
  check("mcp builtin: search_courses filters by keyword and programme", r.status === 200 && r.data.result.count >= 1 && r.data.result.count <= 20 && r.data.result.courses.every((c) => c.programme === "p01"), r.raw.slice(0, 200));
  r = await j("POST", "/api/mcp/skills/archcore-fcu/tools/search_courses/invoke", { arguments: { programme: "p99" } }, tokA);
  check("mcp builtin: unknown programme → 404 PROGRAMME_NOT_FOUND", r.status === 404 && r.data.error === "PROGRAMME_NOT_FOUND", r.raw.slice(0, 140));
  r = await j("POST", "/api/mcp/skills/archcore-fcu/tools/search_faculty/invoke", { arguments: { query: "建築" } }, tokA);
  check("mcp builtin: search_faculty matches the 145-member roster", r.status === 200 && r.data.result.count === 20 && r.data.result.faculty[0].name && r.data.result.faculty[0].job, r.raw.slice(0, 200));
  r = await j("POST", "/api/mcp/skills/archcore-fcu/tools/search_faculty/invoke", { arguments: {} }, tokA);
  check("mcp builtin: search_faculty requires a query → 400 EMPTY_QUERY", r.status === 400 && r.data.error === "EMPTY_QUERY", r.raw.slice(0, 140));
  r = await j("POST", "/api/mcp/skills/archcore-fcu/tools/get_programme/invoke", { arguments: { programme: "p03" } }, tokA);
  check("mcp builtin: get_programme returns the programme profile", r.status === 200 && r.data.result.id === "p03" && r.data.result.courseCount === 23 && Boolean(r.data.result.name) && Boolean(r.data.result.nameEn) && r.data.result.creditRules, r.raw.slice(0, 220));
  r = await j("POST", "/api/mcp/skills/archcore-fcu/tools/list_intros/invoke", { arguments: {} }, tokA);
  check("mcp builtin: list_intros returns all 26 official introduction pages", r.status === 200 && r.data.result.count === 26 && r.data.result.intros.length === 26 && r.data.result.intros[0].slug && r.data.result.intros[0].title, r.raw.slice(0, 200));
  r = await j("POST", "/api/mcp/skills/archcore-cases/tools/search_cases/invoke", { arguments: { query: "混凝土", topK: 3 } }, tokA);
  const firstCase = (r.data.result && r.data.result.cases && r.data.result.cases[0]) || {};
  check("mcp builtin: search_cases finds library cases", r.status === 200 && r.data.result.count === 3 && firstCase.id === "W007" && Boolean(firstCase.name) && typeof firstCase.similarity === "number", r.raw.slice(0, 200));
  r = await j("POST", "/api/mcp/skills/archcore-cases/tools/get_case/invoke", { arguments: { id: firstCase.id || "W007" } }, tokA);
  check("mcp builtin: get_case returns the full case record", r.status === 200 && r.data.result.id === "W007" && Boolean(r.data.result.name) && Boolean(r.data.result.desc) && Array.isArray(r.data.result.materials), r.raw.slice(0, 200));
  r = await j("POST", "/api/mcp/skills/archcore-cases/tools/get_case/invoke", { arguments: { id: "NOPE" } }, tokA);
  check("mcp builtin: unknown case → 404 CASE_NOT_FOUND", r.status === 404 && r.data.error === "CASE_NOT_FOUND", r.raw.slice(0, 140));
  r = await j("POST", "/api/mcp/skills/archcore-fcu/tools/no_such_tool/invoke", { arguments: {} }, tokA);
  check("mcp builtin: unknown tool → 404 MCP_TOOL_NOT_FOUND", r.status === 404 && r.data.error === "MCP_TOOL_NOT_FOUND", r.raw.slice(0, 140));
  r = await j("POST", "/api/mcp/skills/archcore-fcu/tools/bad!name/invoke", { arguments: {} }, tokA);
  check("mcp: malformed tool name → 400 INVALID_TOOL_NAME", r.status === 400 && r.data.error === "INVALID_TOOL_NAME", r.raw.slice(0, 140));
  r = await j("POST", "/api/mcp/skills/no-such-skill/tools/echo/invoke", { arguments: {} }, tokA);
  check("mcp: unknown skill → 404 MCP_SKILL_NOT_FOUND", r.status === 404 && r.data.error === "MCP_SKILL_NOT_FOUND", r.raw.slice(0, 140));
  r = await j("POST", "/api/admin/mcp/skills/archcore-fcu/test", {}, owner);
  check("mcp builtin: owner test reports the 4 declared tools", r.status === 200 && r.data.result && r.data.result.ok === true && r.data.result.tools.length === 4 && r.data.result.tools[0].name === "search_courses", r.raw.slice(0, 200));

  // ═══ Part E — external HTTP MCP skill (mock JSON-RPC endpoint) ═══
  r = await j("POST", "/api/admin/mcp/skills", { id: "mock-echo", name: "Mock Echo", nameEn: "Mock Echo", description: "測試用外部 MCP 技能", descriptionEn: "External MCP test skill", endpoint: `${MOCK}/mcp`, tools: "", enabled: true }, owner);
  check("mcp: owner registers an external HTTP skill against the local mock", r.status === 200 && r.data.success === true && r.data.item.id === "mock-echo" &&
    r.data.item.transport === "http" && r.data.item.builtin === false && r.data.item.enabled === true && r.data.item.endpoint === `${MOCK}/mcp` &&
    Array.isArray(r.data.item.tools) && r.data.item.tools.length === 0 && r.data.stats.custom === 1 && r.data.stats.total === 3 && r.data.stats.tools === 6, r.raw.slice(0, 280));

  r = await j("GET", "/api/mcp/skills");
  let pub = r.data.skills || [];
  let mePub = pub.find((s) => s.id === "mock-echo") || {};
  check("mcp: public catalog shows the external skill with host only (no endpoint URL)", r.status === 200 && pub.length === 3 && mePub.transport === "http" && mePub.builtin === false &&
    mePub.enabled === true && mePub.endpointHost === `127.0.0.1:${MOCK_PORT}` && !("endpoint" in mePub) && !r.raw.includes(`${MOCK}/mcp`) && !r.raw.includes('"by"'), r.raw.slice(0, 300));

  let rpcBefore = mock.rpc.length;
  r = await j("POST", "/api/mcp/skills/mock-echo/tools/echo/invoke", { arguments: { text: "hello" } }, tokA);
  check("mcp external: tools/call reaches the endpoint and returns its result", r.status === 200 && r.data.success === true && r.data.skill === "mock-echo" && r.data.tool === "echo" &&
    r.data.result.echoed === "hello" && r.data.result.content[0].text === "echo:hello" && mock.rpc.length === rpcBefore + 1 &&
    mock.rpc.at(-1).method === "tools/call" && mock.rpc.at(-1).params.name === "echo" && mock.rpc.at(-1).params.arguments.text === "hello" && mock.rpc.at(-1).auth === "", r.raw.slice(0, 240));
  r = await j("POST", "/api/mcp/skills/mock-echo/tools/add/invoke", { args: { a: 2, b: 3 } }, tokA);
  check("mcp external: args alias works and an undeclared tool list allows any tool", r.status === 200 && r.data.result.sum === 5, r.raw.slice(0, 200));

  r = await j("PATCH", "/api/admin/mcp/skills/mock-echo", { tools: [{ name: "echo", description: "Echo text back" }] }, owner);
  check("mcp external: owner narrows the declared tool list", r.status === 200 && r.data.item.tools.length === 1 && r.data.item.tools[0].name === "echo" && r.data.item.tools[0].description === "Echo text back", r.raw.slice(0, 220));
  r = await j("POST", "/api/mcp/skills/mock-echo/tools/add/invoke", { arguments: { a: 1, b: 1 } }, tokA);
  check("mcp external: undeclared tool → 404 MCP_TOOL_NOT_FOUND", r.status === 404 && r.data.error === "MCP_TOOL_NOT_FOUND", r.raw.slice(0, 140));

  rpcBefore = mock.rpc.length;
  r = await j("POST", "/api/admin/mcp/skills/mock-echo/test", {}, owner);
  check("mcp external: owner test discovers tools via JSON-RPC tools/list", r.status === 200 && r.data.result && r.data.result.ok === true &&
    r.data.result.tools.map((t) => t.name).join(",") === "echo,add" && r.data.result.tools[1].description === "Add two numbers" &&
    mock.rpc.length === rpcBefore + 1 && mock.rpc.at(-1).method === "tools/list", JSON.stringify(r.data.result || {}).slice(0, 240));
  r = await j("GET", "/api/admin/mcp", null, owner);
  const stored = (r.data.skills || []).find((s) => s.id === "mock-echo") || {};
  check("mcp external: discovered tools are saved on the skill", r.status === 200 && (stored.tools || []).map((t) => t.name).join(",") === "echo,add" && stored.enabled === true && Boolean(stored.createdAt) && stored.by === "owner", JSON.stringify(stored.tools || []).slice(0, 200));

  r = await j("PATCH", "/api/admin/mcp/skills/mock-echo", { enabled: false }, owner);
  check("mcp external: owner disables the skill", r.status === 200 && r.data.item.enabled === false && r.data.stats.enabled === 2, r.raw.slice(0, 200));
  r = await j("GET", "/api/mcp/skills");
  pub = r.data.skills || [];
  check("mcp external: disabled skill disappears from the public catalog", r.status === 200 && pub.length === 2 && !pub.some((s) => s.id === "mock-echo"), r.raw.slice(0, 180));
  r = await j("GET", "/api/admin/mcp", null, owner);
  check("mcp external: admin view still lists the disabled skill", r.status === 200 && (r.data.skills || []).some((s) => s.id === "mock-echo" && s.enabled === false) && r.data.stats.custom === 1 && r.data.stats.enabled === 2, r.raw.slice(0, 180));
  r = await j("POST", "/api/mcp/skills/mock-echo/tools/echo/invoke", { arguments: { text: "x" } }, tokA);
  check("mcp external: invoking a disabled skill → 403 MCP_SKILL_DISABLED", r.status === 403 && r.data.error === "MCP_SKILL_DISABLED", r.raw.slice(0, 140));
  r = await j("PATCH", "/api/admin/mcp/skills/mock-echo", { enabled: true }, owner);
  check("mcp external: owner re-enables the skill", r.status === 200 && r.data.item.enabled === true, r.raw.slice(0, 160));

  mock.mcpMode = "rpcerror";
  r = await j("POST", "/api/mcp/skills/mock-echo/tools/echo/invoke", { arguments: { text: "x" } }, tokA);
  check("mcp external: JSON-RPC error → 502 MCP_ERROR with the provider message", r.status === 502 && r.data.error === "MCP_ERROR" && /mock tool exploded/.test(r.data.message || ""), r.raw.slice(0, 180));
  r = await j("POST", "/api/admin/mcp/skills/mock-echo/test", {}, owner);
  check("mcp external: test reports JSON-RPC errors as ok:false MCP_ERROR", r.status === 200 && r.data.result && r.data.result.ok === false && r.data.result.code === "MCP_ERROR", r.raw.slice(0, 200));
  mock.mcpMode = "http500";
  r = await j("POST", "/api/mcp/skills/mock-echo/tools/echo/invoke", { arguments: { text: "x" } }, tokA);
  check("mcp external: HTTP 500 from the endpoint → 502 MCP_FAILED", r.status === 502 && r.data.error === "MCP_FAILED", r.raw.slice(0, 160));
  mock.mcpMode = "garbage";
  r = await j("POST", "/api/mcp/skills/mock-echo/tools/echo/invoke", { arguments: { text: "x" } }, tokA);
  check("mcp external: unreadable endpoint response → 502 MCP_FAILED", r.status === 502 && r.data.error === "MCP_FAILED", r.raw.slice(0, 160));
  mock.mcpMode = "ok";

  // Persistence across a restart.
  check("mcp external: skills are stored under mcp_skills.json in the data dir", fs.existsSync(path.join(DATA_DIR, "mcp_skills.json")), DATA_DIR);
  await stopServer(srv);
  srv = startServer({ ARCHCORE_MCP_ALLOW_PRIVATE: "1", ARCHCORE_SEARCH_PROVIDER: "duckduckgo", ARCHCORE_SEARCH_BASE_URL: MOCK });
  await waitUp(srv.child);
  owner = await ownerLogin();
  r = await j("GET", "/api/admin/mcp", null, owner);
  const persisted = (r.data.skills || []).find((s) => s.id === "mock-echo") || {};
  check("mcp restart: the external skill and its discovered tools persist", r.status === 200 && (r.data.skills || []).length === 3 && persisted.endpoint === `${MOCK}/mcp` &&
    (persisted.tools || []).map((t) => t.name).join(",") === "echo,add" && persisted.enabled === true && r.data.stats.custom === 1, r.raw.slice(0, 240));

  r = await j("PATCH", "/api/admin/mcp/skills/mock-echo", { endpoint: `http://127.0.0.1:${DEAD_PORT}/mcp` }, owner);
  check("mcp prep: endpoint pointed at a closed local port (allow-private on)", r.status === 200 && r.data.item.endpoint === `http://127.0.0.1:${DEAD_PORT}/mcp`, r.raw.slice(0, 180));
  r = await j("POST", "/api/mcp/skills/mock-echo/tools/echo/invoke", { arguments: { text: "x" } }, tokA);
  check("mcp external: unreachable endpoint → 502 MCP_UNREACHABLE", r.status === 502 && r.data.error === "MCP_UNREACHABLE", r.raw.slice(0, 160));
  r = await j("POST", "/api/admin/mcp/skills/mock-echo/test", {}, owner);
  check("mcp external: test reports an unreachable endpoint as ok:false MCP_UNREACHABLE", r.status === 200 && r.data.result && r.data.result.ok === false && r.data.result.code === "MCP_UNREACHABLE", r.raw.slice(0, 200));

  r = await j("DELETE", "/api/admin/mcp/skills/mock-echo", null, owner);
  check("mcp external: owner deletes the skill; catalog returns to the built-ins", r.status === 200 && r.data.success === true && r.data.id === "mock-echo" && r.data.stats.custom === 0 && r.data.stats.total === 2, r.raw.slice(0, 200));
  r = await j("GET", "/api/mcp/skills");
  check("mcp: public catalog back to the 2 built-in skills", r.status === 200 && (r.data.skills || []).length === 2 && r.data.skills.every((s) => s.builtin === true), r.raw.slice(0, 180));
} catch (err) {
  failed += 1;
  console.error("  FAIL unexpected error:", err && err.stack ? err.stack : err);
} finally {
  if (srv) await stopServer(srv);
  mockServer.close();
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch { /* best effort */ }
}

console.log(failed === 0 ? "ALL PASSED" : `\n${failed} check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
