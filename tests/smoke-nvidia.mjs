// Self-contained integration test for the optional NVIDIA NIM model integration.
// Spins up a mock OpenAI-compatible NVIDIA endpoint plus isolated ArchCore servers
// (own port + temp data dir) — no real NVIDIA_API_KEY is needed and the real
// data/runtime directory is untouched.
// Usage: node tests/smoke-nvidia.mjs

import http from "node:http";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.ARCHCORE_TEST_PORT || 4189);
const MOCK_PORT = Number(process.env.ARCHCORE_TEST_MOCK_PORT || 4191);
const B = `http://127.0.0.1:${PORT}`;
const MOCK_BASE = `http://127.0.0.1:${MOCK_PORT}/v1`;
const KEY = "test-nvidia-key-123";
const MODEL = "mock/model-70b";
const THINK_MODEL = "qwen/qwen4-35b-a3b";
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "archcore-nvidia-"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = 0;
const check = (label, cond, extra = "") => {
  if (cond) console.log("  ok  ", label);
  else { failed += 1; console.log("  FAIL", label, extra); }
};

// ── Mock NVIDIA endpoint ────────────────────────────────────────────
const mock = { fail: false, failMode: "500", requests: [] };

function splitForStream(text, size) {
  const out = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}

function mockReply(system, user) {
  if (user.includes("Reply with the single word: ok")) return "ok";
  if (system.includes("ChronoArch")) return "### 模型回答\n\nNVIDIA-MOCK-HISTORY 依據本地知識圖譜檢索結果整理：穹頂與石構的運用見於多個案例，可對照萬神殿等實例。";
  if (system.includes("ArchWeave")) return "### 模型回答\n\nNVIDIA-MOCK-COURSE 建築設計(三) 的先修課程為建築設計(二)，建議先完成先修要求再選修。";
  if (system.includes("search assistant")) return "NVIDIA-MOCK-SUMMARY 這是一段由 NVIDIA 模型生成的檢索總結，先點出最相關的案例，再說明各案例為何符合需求與相似度。";
  if (system.includes("planning assistant")) {
    if (/Follow-up question|追問/.test(user)) {
      return "### 回覆：如何節能？\n\nNVIDIA-MOCK-REPLY 建議優先採用被動式節能策略：良好的自然採光、可開啟通風窗與外遮陽，並參考策劃書中的案例手法。";
    }
    return [
      "# 概念策劃書", "",
      "> NVIDIA-MOCK-DOC 本文件由模型依設計要點與已核實案例資料生成。", "",
      "# 1. 設計要點分析", "",
      "本專案以自然採光、社區共享與彈性使用為核心，回應場地條件與功能需求，並提出具體的空間策略與材料建議。", "",
      "# 2. 關鍵詞", "", "- `圖書館`", "- `自然採光`", "",
      "# 3. 參考案例連結", "", "- [案例1] **示範案例**（Demo Case）— 某地 · 相似度 80% · 對應關鍵詞：自然採光、圖書館", "",
      "# 4. 相關案例詳情", "",
      "### [案例1] 示範案例（Demo Case）", "",
      "- **年代／建築師／地點**：2000 · 某建築師 · 某地",
      "- **類型／材料**：文化建築 · 混凝土",
      "- **設計特徵**：自然採光、中庭",
      "- **可借鑑之處**：以中庭引入天光。",
      "- **縮圖**：![示範案例](/api/legacy/cases/demo/image/0)", "",
      "# 5. 項目企劃", "",
      "## 5.1 項目定位與願景", "", "NVIDIA-MOCK-DOC 專案定位為社區學習與交流的公共客廳。", "",
      "## 5.2 場地策略", "", "主要入口面向人流來向，設置前場緩衝。", "",
      "## 5.3 功能策劃與面積建議", "", "| 功能分區 | 建議比例 |", "| --- | --- |", "| 閱覽空間 | 60% |", "| 共享空間 | 25% |", "| 後勤服務 | 15% |", "",
      "## 5.4 空間與形式策略", "", "以中央閱覽大廳為核心，環繞彈性學習空間。", "",
      "## 5.5 材料、構造與永續設計", "", "優先採用當地基準材料與可回收材料，並設置外遮陽。", "",
      "## 5.6 實施步驟與風險管理", "", "- 前期調研（2–4 週）", "- 概念與方案（4–6 週）", "",
      "# 6. 案例圖片集", "", "![案例1 · 示範案例](/api/legacy/cases/demo/image/0)", ""
    ].join("\n");
  }
  return "NVIDIA-MOCK-DEFAULT";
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
    mock.requests.push({ method: req.method, path: url.pathname, auth, body });
    const send = (status, obj) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
    if (auth !== `Bearer ${KEY}`) return send(401, { error: { message: "Invalid API key" } });
    if (mock.fail) {
      if (mock.failMode === "echo-key") return send(401, { error: { message: `Invalid credentials for key ${KEY}` } });
      return send(500, { error: { message: "mock upstream failure" } });
    }
    if (req.method === "GET" && url.pathname === "/v1/models") {
      return send(200, { data: [{ id: "meta/llama-3.3-70b-instruct" }, { id: MODEL }] });
    }
    if (req.method === "POST" && url.pathname === "/v1/chat/completions") {
      const msgs = Array.isArray(body.messages) ? body.messages : [];
      const system = (msgs.find((m) => m.role === "system") || {}).content || "";
      const user = ([...msgs].reverse().find((m) => m.role === "user") || {}).content || "";
      const text = mockReply(system, user);
      const thinkDisabled = Boolean(body.chat_template_kwargs && body.chat_template_kwargs.enable_thinking === false);
      if (/^qwen\/qwen[34]-/.test(String(body.model || "")) && !thinkDisabled) {
        // Hybrid-thinking model with thinking on: reasoning only, empty content (reproduces the live bug).
        if (body.stream) {
          res.writeHead(200, { "Content-Type": "text/event-stream" });
          res.write(`data: ${JSON.stringify({ id: "mock", model: body.model, choices: [{ index: 0, delta: { reasoning_content: "Thinking about the request..." }, finish_reason: null }] })}\n\n`);
          res.write(`data: ${JSON.stringify({ id: "mock", model: body.model, choices: [{ index: 0, delta: {}, finish_reason: "length" }] })}\n\n`);
          res.write("data: [DONE]\n\n");
          return res.end();
        }
        return send(200, {
          id: "mock", model: body.model,
          choices: [{ index: 0, message: { role: "assistant", content: "", reasoning_content: "Thinking about the request before answering..." }, finish_reason: "length" }],
          usage: { prompt_tokens: 10, completion_tokens: body.max_tokens || 16, total_tokens: 30 }
        });
      }
      if (body.stream) {
        res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
        (async () => {
          for (const part of splitForStream(text, 48)) {
            if (res.writableEnded || res.destroyed) return;
            res.write(`data: ${JSON.stringify({ id: "mock", model: body.model, choices: [{ index: 0, delta: { content: part }, finish_reason: null }] })}\n\n`);
            await sleep(4);
          }
          if (!res.writableEnded && !res.destroyed) {
            res.write(`data: ${JSON.stringify({ id: "mock", model: body.model, choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\n`);
            res.write("data: [DONE]\n\n");
            res.end();
          }
        })();
        return;
      }
      return send(200, {
        id: "mock", model: body.model,
        choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }],
        usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 }
      });
    }
    send(404, { error: { message: "not found" } });
  });
});

await new Promise((resolve) => mockServer.listen(MOCK_PORT, "127.0.0.1", resolve));

// ── ArchCore helpers ────────────────────────────────────────────────
const j = async (method, urlPath, body, token) => {
  const r = await fetch(B + urlPath, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const ct = r.headers.get("content-type") || "";
  const data = ct.includes("json") ? await r.json() : await r.text();
  return { status: r.status, data, raw: typeof data === "string" ? data : "" };
};

const streamPlan = async (body, token) => {
  const r = await fetch(B + "/api/legacy/planning/generate_stream", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify(body)
  });
  const text = await r.text();
  const events = text.split("\n").filter((l) => l.trim()).map((l) => { try { return JSON.parse(l); } catch { return { event: "_bad", raw: l }; } });
  return { status: r.status, events };
};

function startServer(extraEnv) {
  const child = spawn(process.execPath, ["server.mjs"], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(PORT), HOST: "127.0.0.1",
      ARCHCORE_DATA_DIR: DATA_DIR, ARCHCORE_OWNER_PASSWORD: "test-owner-pass",
      ARCHCORE_AUTO_CASES: "off", NVIDIA_API_KEY: "", NVIDIA_BASE_URL: "", ARCHCORE_NVIDIA_MODEL: "", ARCHCORE_AI_ENABLED: "", ARCHCORE_NVIDIA_THINKING: "",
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

console.log("NVIDIA integration smoke test on", B, "mock:", MOCK_BASE, "data:", DATA_DIR);

let srv = null;
try {
  // ═══ Part A — NVIDIA enabled ═══════════════════════════════════
  srv = startServer({ NVIDIA_API_KEY: KEY, NVIDIA_BASE_URL: MOCK_BASE, ARCHCORE_NVIDIA_MODEL: MODEL });
  await waitUp(srv.child);

  let r = await j("GET", "/api/ai/status");
  check("public AI status: nvidia enabled", r.status === 200 && r.data.success && r.data.enabled === true && r.data.engine === "nvidia" && r.data.model === MODEL && r.data.provider === "nvidia", JSON.stringify(r.data));
  check("public AI status leaks nothing", !r.raw.includes(KEY) && !("baseUrl" in r.data) && !("apiKey" in r.data) && !r.raw.includes(String(MOCK_PORT)), r.raw);
  check("startup log names the NVIDIA model", /AI:\s+NVIDIA NIM model "mock\/model-70b" via 127\.0\.0\.1/.test(srv.log()), srv.log().split("\n").slice(-12).join(" | "));
  check("startup log does not print the key", !srv.log().includes(KEY));

  const owner = await ownerLogin();
  check("owner login", Boolean(owner));

  const uname = "tester_" + Math.random().toString(36).slice(2, 8);
  r = await j("POST", "/api/legacy/auth/register", { username: uname, password: "secret123" });
  const user = r.data && r.data.token;
  check("user register", Boolean(user));

  r = await j("GET", "/api/admin/ai/status");
  check("admin AI status requires auth (401)", r.status === 401);
  r = await j("GET", "/api/admin/ai/status", null, user);
  check("admin AI status forbids non-owner (403)", r.status === 403);
  r = await j("GET", "/api/admin/ai/status", null, owner);
  const ast = r.data.status || {};
  check("admin AI status: enabled + model + base", r.status === 200 && ast.enabled === true && ast.model === MODEL && ast.baseUrl === MOCK_BASE && ast.apiKeyConfigured === true && ast.reason === "ok", JSON.stringify(ast));
  check("admin AI status never returns the key", !r.raw.includes(KEY), r.raw.slice(0, 200));

  r = await j("GET", "/api/admin/ai/models", null, owner);
  check("admin AI models lists endpoint models", r.status === 200 && r.data.ok === true && r.data.models.includes(MODEL) && r.data.models.includes("meta/llama-3.3-70b-instruct"), JSON.stringify(r.data).slice(0, 200));

  r = await j("POST", "/api/admin/ai/test", {}, owner);
  check("admin AI test ok", r.status === 200 && r.data.result && r.data.result.ok === true && r.data.result.model === MODEL && r.data.result.sample === "ok" && Number.isFinite(r.data.result.latencyMs), JSON.stringify(r.data).slice(0, 200));
  const lastReq = () => mock.requests[mock.requests.length - 1];

  // Search summary
  let before = mock.requests.length;
  r = await j("POST", "/api/legacy/summarize", { query: "混凝土 懸挑", lang: "zh" }, user);
  check("summarize uses NVIDIA", r.status === 200 && r.data.engine === "nvidia" && r.data.model === MODEL && r.data.summary.includes("NVIDIA-MOCK-SUMMARY") && r.data.summary.includes(`NVIDIA 模型（${MODEL}）`) && r.data.cost === 2 && r.data.credits === 198, JSON.stringify(r.data).slice(0, 240));
  check("summarize sent model + auth + context", mock.requests.length === before + 1 && lastReq().body.model === MODEL && lastReq().auth === `Bearer ${KEY}` && lastReq().body.stream === false && JSON.stringify(lastReq().body.messages).includes("混凝土 懸挑"));
  r = await j("POST", "/api/legacy/summarize", { query: "concrete cantilever", lang: "en" }, user);
  check("summarize en uses NVIDIA + English disclaimer", r.status === 200 && r.data.engine === "nvidia" && r.data.summary.includes("NVIDIA-MOCK-SUMMARY") && r.data.summary.includes("Generated by the NVIDIA model"), JSON.stringify(r.data).slice(0, 240));

  // History Q&A (/api/rag/search and legacy /api/history/qa)
  r = await j("POST", "/api/rag/search", { question: "哪些伊斯蘭建築使用穹頂？", lang: "zh" }, user);
  check("history Q&A uses NVIDIA", r.status === 200 && r.data.success && r.data.engine === "nvidia" && r.data.model === MODEL && r.data.answer.includes("NVIDIA-MOCK-HISTORY") && r.data.answer.includes("以上內容由 NVIDIA 模型"), JSON.stringify(r.data).slice(0, 240));
  check("history Q&A keeps local cases + node_ids", Array.isArray(r.data.cases) && r.data.cases.length > 0 && Array.isArray(r.data.node_ids) && r.data.node_ids.length > 0, JSON.stringify({ cases: (r.data.cases || []).length, nodes: (r.data.node_ids || []).length }));
  r = await j("POST", "/api/history/qa", { question: "Which buildings use both domes and stone?", lang: "en" }, user);
  check("history legacy Q&A en uses NVIDIA", r.status === 200 && r.data.engine === "nvidia" && r.data.answer.includes("NVIDIA-MOCK-HISTORY") && r.data.answer.includes("Generated by the NVIDIA model"), JSON.stringify(r.data).slice(0, 200));

  // Curriculum Q&A
  r = await j("POST", "/api/zhizhu/qa", { question: "建築設計(三) 的先修課程是什麼？", lang: "zh", role: "student" }, user);
  check("course Q&A uses NVIDIA", r.status === 200 && r.data.success && r.data.engine === "nvidia" && r.data.model === MODEL && r.data.role === "student" && r.data.answer.includes("NVIDIA-MOCK-COURSE") && r.data.answer.includes("以上內容由 NVIDIA 模型"), JSON.stringify(r.data).slice(0, 240));
  check("course Q&A keeps local related nodes", Array.isArray(r.data.related) && r.data.related.length > 0);

  // Planning — new (streamed document)
  const planPrompt = "社區圖書館 1200 平方公尺 自然採光";
  before = mock.requests.length;
  let s = await streamPlan({ mode: "new", lang: "zh", prompt: planPrompt }, user);
  let names = s.events.map((e) => e.event);
  const startEv = s.events.find((e) => e.event === "start") || {};
  const docEv = s.events.find((e) => e.event === "document") || {};
  const doneEv = s.events.at(-1) || {};
  const deltas = s.events.filter((e) => e.event === "document_delta");
  check("planning new: status 200", s.status === 200, String(s.status));
  check("planning new: start announces NVIDIA", startEv.engine === "nvidia" && startEv.model === MODEL, JSON.stringify(startEv));
  check("planning new: event sequence intact", names[0] === "start" && names.includes("design_points") && names.includes("keywords") && names.includes("cases") && names.includes("document") && names.includes("gallery") && names.at(-1) === "done", names.join(","));
  check("planning new: document streamed from NVIDIA", docEv.engine === "nvidia" && String(docEv.markdown).includes("NVIDIA-MOCK-DOC") && String(docEv.markdown).startsWith("# 概念策劃書") && deltas.length >= 2, JSON.stringify({ engine: docEv.engine, deltas: deltas.length }));
  check("planning new: assembled deltas match the final doc minus section 7", deltas.map((d) => d.delta).join("").trim() === String(docEv.markdown).trim().split(/\n# 7\./)[0].trim());
  check("planning new: nvidia called with stream + plan token budget", mock.requests.length === before + 1 && lastReq().body.stream === true && lastReq().body.model === MODEL && lastReq().body.max_tokens === 4096 && JSON.stringify(lastReq().body.messages).includes(planPrompt), JSON.stringify({ n: mock.requests.length - before, max: lastReq().body.max_tokens }));
  check("planning new: done reports nvidia engine", doneEv.event === "done" && doneEv.engine === "nvidia" && doneEv.model === MODEL && Array.isArray(doneEv.cases) && doneEv.cases.length > 0, JSON.stringify(doneEv).slice(0, 200));

  const previous = { prompt: planPrompt, keywords: doneEv.keywords || [], cases: doneEv.cases || [], document: docEv.markdown || "" };

  // Planning — ask (streamed reply)
  s = await streamPlan({ mode: "ask", lang: "zh", instruction: "如何節能？", previous }, user);
  const replyEv = s.events.find((e) => e.event === "reply") || {};
  const askDone = s.events.at(-1) || {};
  const replyDeltas = s.events.filter((e) => e.event === "reply_delta");
  check("planning ask: reply streamed from NVIDIA", s.status === 200 && replyEv.engine === "nvidia" && String(replyEv.markdown).includes("NVIDIA-MOCK-REPLY") && replyDeltas.length >= 2 && askDone.engine === "nvidia" && askDone.model === MODEL, JSON.stringify({ engine: replyEv.engine, deltas: replyDeltas.length, done: askDone.engine }));
  check("planning ask: previous document preserved", s.events.some((e) => e.event === "document" && String(e.markdown).includes("NVIDIA-MOCK-DOC")));
  check("planning ask: reply deltas match final reply", replyDeltas.map((d) => d.delta).join("").trim().startsWith("### 回覆：如何節能？") && String(replyEv.markdown).includes("NVIDIA 模型"));

  // Planning — refine still works with NVIDIA
  s = await streamPlan({ mode: "refine", lang: "zh", instruction: "加入無障礙設計", previous }, user);
  check("planning refine: NVIDIA document includes revision focus", s.status === 200 && s.events.at(-1).engine === "nvidia" && String((s.events.find((e) => e.event === "document") || {}).markdown).includes("NVIDIA-MOCK-DOC") && JSON.stringify(mock.requests[mock.requests.length - 1].body.messages).includes("加入無障礙設計"));

  // ═══ Part B — upstream failures fall back to the local engines ═══
  mock.fail = true;
  mock.failMode = "500";

  r = await j("POST", "/api/legacy/summarize", { query: "混凝土 懸挑", lang: "zh" }, user);
  check("fallback summarize → local", r.status === 200 && r.data.engine === "local" && r.data.model === null && !r.data.summary.includes("NVIDIA-MOCK-SUMMARY") && r.data.summary.includes("以上摘要由本地檢索結果自動整理"), JSON.stringify(r.data).slice(0, 200));

  r = await j("POST", "/api/rag/search", { question: "哪些伊斯蘭建築使用穹頂？", lang: "zh" }, user);
  check("fallback history Q&A → local", r.status === 200 && r.data.success && r.data.engine === "local" && r.data.model === null && !r.data.answer.includes("NVIDIA-MOCK-HISTORY") && r.data.answer.includes("穹頂") && r.data.cases.length > 0, JSON.stringify(r.data).slice(0, 200));

  r = await j("POST", "/api/zhizhu/qa", { question: "建築設計(三) 的先修課程是什麼？", lang: "zh" }, user);
  check("fallback course Q&A → local", r.status === 200 && r.data.success && r.data.engine === "local" && r.data.model === null && !r.data.answer.includes("NVIDIA-MOCK-COURSE") && r.data.answer.includes("先修"), JSON.stringify(r.data).slice(0, 200));

  s = await streamPlan({ mode: "new", lang: "zh", prompt: planPrompt }, user);
  names = s.events.map((e) => e.event);
  const docFail = s.events.find((e) => e.event === "document") || {};
  const doneFail = s.events.at(-1) || {};
  check("fallback planning new → local document, stream completes", s.status === 200 && names.at(-1) === "done" && docFail.engine === "local" && !String(docFail.markdown).includes("NVIDIA-MOCK-DOC") && String(docFail.markdown).includes("# 1. 設計要點分析") && String(docFail.markdown).includes("# 6. 案例圖片集") && doneFail.engine === "local" && doneFail.model === null, JSON.stringify({ last: names.at(-1), docEngine: docFail.engine, done: doneFail.engine }).slice(0, 240));
  check("fallback planning new: local deltas streamed", s.events.filter((e) => e.event === "document_delta").length >= 1 && s.events.filter((e) => e.event === "document_delta").map((d) => d.delta).join("").trim() === String(docFail.markdown).trim().split(/\n# 7\./)[0].trim());

  s = await streamPlan({ mode: "ask", lang: "zh", instruction: "如何節能？", previous }, user);
  const replyFail = s.events.find((e) => e.event === "reply") || {};
  const askDoneFail = s.events.at(-1) || {};
  check("fallback planning ask → local reply", s.status === 200 && replyFail.engine === "local" && String(replyFail.markdown).includes("### 回覆") && !String(replyFail.markdown).includes("NVIDIA-MOCK-REPLY") && askDoneFail.engine === "local" && askDoneFail.model === null, JSON.stringify({ engine: replyFail.engine, done: askDoneFail.engine }).slice(0, 200));

  r = await j("POST", "/api/admin/ai/test", {}, owner);
  check("admin AI test reports upstream failure", r.status === 200 && r.data.result && r.data.result.ok === false && r.data.result.code === "NVIDIA_HTTP" && String(r.data.result.message).includes("mock upstream failure"), JSON.stringify(r.data).slice(0, 220));

  // Key redaction if the upstream echoes the key back in an error.
  mock.failMode = "echo-key";
  r = await j("POST", "/api/admin/ai/test", {}, owner);
  check("upstream error message redacts the API key", r.status === 200 && r.data.result && r.data.result.ok === false && r.data.result.code === "NVIDIA_AUTH" && !JSON.stringify(r.data).includes(KEY) && String(r.data.result.message).includes("***"), JSON.stringify(r.data).slice(0, 220));
  mock.fail = false;

  r = await j("GET", "/api/ai/status");
  check("config stays enabled after fallbacks", r.data.enabled === true && r.data.engine === "nvidia");
  await stopServer(srv);
  srv = null;

  // ═══ Part C — no NVIDIA_API_KEY → local engines, no outbound calls ═══
  mock.requests = [];
  srv = startServer({});
  await waitUp(srv.child);
  r = await j("GET", "/api/ai/status");
  check("no key: public status reports local", r.data.enabled === false && r.data.engine === "local" && r.data.model === null, JSON.stringify(r.data));
  check("no key: startup log reports local engines", /AI:\s+local deterministic engines \(set NVIDIA_API_KEY/.test(srv.log()), srv.log().split("\n").slice(-12).join(" | "));
  const owner2 = await ownerLogin();
  r = await j("GET", "/api/admin/ai/status", null, owner2);
  check("no key: admin status reason missing_api_key", r.data.status.enabled === false && r.data.status.reason === "missing_api_key" && r.data.status.apiKeyConfigured === false && r.data.status.model === "meta/llama-3.3-70b-instruct", JSON.stringify(r.data.status));
  r = await j("POST", "/api/admin/ai/test", {}, owner2);
  check("no key: admin test reports disabled (no upstream call)", r.status === 200 && r.data.result.ok === false && r.data.result.code === "NVIDIA_DISABLED" && mock.requests.length === 0, JSON.stringify(r.data.result));
  r = await j("GET", "/api/admin/ai/models", null, owner2);
  check("no key: models reports disabled", r.status === 200 && r.data.ok === false && r.data.code === "NVIDIA_DISABLED" && Array.isArray(r.data.models) && r.data.models.length === 0);
  r = await j("POST", "/api/legacy/auth/register", { username: "tester_" + Math.random().toString(36).slice(2, 8), password: "secret123" });
  const user2 = r.data.token;
  r = await j("POST", "/api/legacy/summarize", { query: "混凝土 懸挑", lang: "zh" }, user2);
  check("no key: summarize local + engine field", r.status === 200 && r.data.engine === "local" && r.data.model === null && !r.data.summary.includes("NVIDIA-MOCK"), JSON.stringify(r.data).slice(0, 160));
  s = await streamPlan({ mode: "new", lang: "zh", prompt: planPrompt }, user2);
  check("no key: planning starts and finishes on local", s.events[0].engine === "local" && s.events[0].model === null && s.events.at(-1).event === "done" && s.events.at(-1).engine === "local" && String((s.events.find((e) => e.event === "document") || {}).markdown).includes("# 1. 設計要點分析"), JSON.stringify(s.events[0]));
  check("no key: zero requests reached the NVIDIA endpoint", mock.requests.length === 0, String(mock.requests.length));
  await stopServer(srv);
  srv = null;

  // ═══ Part D — key present but ARCHCORE_AI_ENABLED=off ═══
  srv = startServer({ NVIDIA_API_KEY: KEY, NVIDIA_BASE_URL: MOCK_BASE, ARCHCORE_NVIDIA_MODEL: MODEL, ARCHCORE_AI_ENABLED: "off" });
  await waitUp(srv.child);
  r = await j("GET", "/api/ai/status");
  check("AI off: public status reports local", r.data.enabled === false && r.data.engine === "local" && r.data.model === null, JSON.stringify(r.data));
  const owner3 = await ownerLogin();
  r = await j("GET", "/api/admin/ai/status", null, owner3);
  check("AI off: admin status reason disabled_by_config", r.data.status.enabled === false && r.data.status.reason === "disabled_by_config" && r.data.status.apiKeyConfigured === true, JSON.stringify(r.data.status));
  r = await j("POST", "/api/legacy/auth/register", { username: "tester_" + Math.random().toString(36).slice(2, 8), password: "secret123" });
  const user3 = r.data.token;
  r = await j("POST", "/api/legacy/summarize", { query: "混凝土 懸挑", lang: "zh" }, user3);
  check("AI off: summarize local, no upstream call", r.status === 200 && r.data.engine === "local" && mock.requests.length === 0, JSON.stringify(r.data).slice(0, 160));
  await stopServer(srv);
  srv = null;

  // ═══ Part E — hybrid-thinking model (qwen/qwen4-35b-a3b): thinking is turned off by default ═══
  srv = startServer({ NVIDIA_API_KEY: KEY, NVIDIA_BASE_URL: MOCK_BASE, ARCHCORE_NVIDIA_MODEL: THINK_MODEL });
  await waitUp(srv.child);
  const owner4 = await ownerLogin();
  r = await j("POST", "/api/admin/ai/test", {}, owner4);
  check("thinking model: test connection succeeds with thinking off", r.status === 200 && r.data.result && r.data.result.ok === true && r.data.result.sample === "ok" && !r.data.result.reasoningOnly, JSON.stringify(r.data).slice(0, 240));
  check("thinking model: probe sends enable_thinking=false + 64-token budget", lastReq().body.model === THINK_MODEL && lastReq().body.chat_template_kwargs && lastReq().body.chat_template_kwargs.enable_thinking === false && lastReq().body.max_tokens === 64, JSON.stringify(lastReq().body));
  r = await j("POST", "/api/legacy/auth/register", { username: "tester_" + Math.random().toString(36).slice(2, 8), password: "secret123" });
  const user4 = r.data.token;
  r = await j("POST", "/api/legacy/summarize", { query: "混凝土 懸挑", lang: "zh" }, user4);
  check("thinking model: summarize returns model content, not empty", r.status === 200 && r.data.engine === "nvidia" && r.data.summary.includes("NVIDIA-MOCK-SUMMARY") && lastReq().body.chat_template_kwargs && lastReq().body.chat_template_kwargs.enable_thinking === false, JSON.stringify(r.data).slice(0, 200));
  s = await streamPlan({ mode: "new", lang: "zh", prompt: planPrompt }, user4);
  check("thinking model: planning stream sends enable_thinking=false and uses nvidia", s.events.at(-1).event === "done" && s.events.at(-1).engine === "nvidia" && lastReq().body.stream === true && lastReq().body.chat_template_kwargs && lastReq().body.chat_template_kwargs.enable_thinking === false, JSON.stringify(s.events.at(-1)).slice(0, 200));
  await stopServer(srv);
  srv = null;

  // ═══ Part F — ARCHCORE_NVIDIA_THINKING=on keeps the model default; reasoning-only is reported ═══
  srv = startServer({ NVIDIA_API_KEY: KEY, NVIDIA_BASE_URL: MOCK_BASE, ARCHCORE_NVIDIA_MODEL: THINK_MODEL, ARCHCORE_NVIDIA_THINKING: "on" });
  await waitUp(srv.child);
  const owner5 = await ownerLogin();
  r = await j("POST", "/api/admin/ai/test", {}, owner5);
  check("thinking=on: probe omits chat_template_kwargs", lastReq().body.chat_template_kwargs === undefined && lastReq().body.model === THINK_MODEL, JSON.stringify(lastReq().body));
  check("thinking=on: reasoning-only reply still reports OK with reasoningOnly", r.status === 200 && r.data.result && r.data.result.ok === true && r.data.result.reasoningOnly === true && r.data.result.sample === "" && String(r.data.result.message).includes("empty completion") && String(r.data.result.message).includes("reasoning_content"), JSON.stringify(r.data.result).slice(0, 280));
  r = await j("POST", "/api/legacy/auth/register", { username: "tester_" + Math.random().toString(36).slice(2, 8), password: "secret123" });
  const user5 = r.data.token;
  r = await j("POST", "/api/legacy/summarize", { query: "混凝土 懸挑", lang: "zh" }, user5);
  check("thinking=on: empty completion falls back to local engines", r.status === 200 && r.data.engine === "local" && r.data.summary.includes("以上摘要由本地檢索結果自動整理"), JSON.stringify(r.data).slice(0, 200));
  r = await j("PATCH", "/api/admin/ai/settings", { model: "meta/llama-3.3-70b-instruct" }, owner5);
  check("thinking=on: switching to a non-hybrid model via dashboard works", r.status === 200 && r.data.saved && r.data.saved.model === "meta/llama-3.3-70b-instruct", JSON.stringify(r.data || {}).slice(0, 200));
  r = await j("POST", "/api/admin/ai/test", {}, owner5);
  check("non-hybrid model: no chat_template_kwargs sent, test ok", lastReq().body.chat_template_kwargs === undefined && r.data.result && r.data.result.ok === true && r.data.result.sample === "ok", JSON.stringify({ body: lastReq().body, res: r.data.result }).slice(0, 240));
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

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll NVIDIA integration checks passed");
process.exit(failed ? 1 : 0);
