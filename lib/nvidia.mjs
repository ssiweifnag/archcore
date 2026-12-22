// NVIDIA NIM (build.nvidia.com) model provider — OpenAI-compatible chat completions over fetch.
// Optional: when no API key is configured the platform runs on its deterministic local engines.
// The key can come from the NVIDIA_API_KEY environment variable or from the owner dashboard
// (persisted in <ARCHCORE_DATA_DIR>/settings.json via runtime-settings.mjs); the dashboard wins.

import { nvidiaOverrides, nvidiaSavedMeta } from "./runtime-settings.mjs";

const DEFAULT_BASE_URL = "https://integrate.api.nvidia.com/v1";
const DEFAULT_MODEL = "meta/llama-3.3-70b-instruct";
const DEFAULT_TIMEOUT_MS = 15000;
const DEFAULT_MAX_TOKENS = 2048;
const DEFAULT_PLAN_MAX_TOKENS = 4096;
const MIN_TIMEOUT_MS = 2000;
const MAX_TIMEOUT_MS = 180000;
const MIN_TOKENS = 64;
const MAX_TOKENS = 8192;
const OFF_FLAGS = new Set(["off", "0", "false", "no", "disabled"]);
const ON_FLAGS = new Set(["on", "1", "true", "yes", "enabled"]);
// Hybrid-thinking model families (Qwen3 / Qwen4 / QwQ …) think by default: the answer goes to
// `reasoning_content` and `content` stays empty until thinking ends, so a small token budget can
// come back with no content at all (NVIDIA_EMPTY). NIM selects non-thinking mode with
// chat_template_kwargs.enable_thinking=false.
const HYBRID_THINKING_RE = /(^|[^a-z0-9])(qwen[-_]?[34]|qwq)/i;
const TEST_PROBE_MAX_TOKENS = 64;

export class NvidiaError extends Error {
  constructor(message, { status = 0, code = "NVIDIA_ERROR" } = {}) {
    super(message);
    this.name = "NvidiaError";
    this.status = status;
    this.code = code;
  }
}

function intEnv(raw, fallback, min, max) {
  const n = Number.parseInt(String(raw ?? ""), 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function clampInt(n, min, max) {
  const v = Number.parseInt(n, 10);
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min;
}

function hostOf(baseUrl) {
  try { return new URL(baseUrl).host; } catch { return ""; }
}

// ARCHCORE_NVIDIA_THINKING: auto (default — thinking off for hybrid-thinking models) | off (always
// request non-thinking mode) | on (keep the model default).
function wantsThinkingDisabled(modelId) {
  const mode = String(process.env.ARCHCORE_NVIDIA_THINKING || "auto").trim().toLowerCase();
  if (ON_FLAGS.has(mode)) return false;
  if (OFF_FLAGS.has(mode)) return true;
  return HYBRID_THINKING_RE.test(String(modelId || ""));
}

export function nvidiaConfig() {
  const ov = nvidiaOverrides();
  const envKey = String(process.env.NVIDIA_API_KEY || "").trim();
  const apiKey = ov.apiKey || envKey;
  const keySource = ov.apiKey ? "admin" : envKey ? "env" : "none";
  const flag = String(process.env.ARCHCORE_AI_ENABLED || "auto").trim().toLowerCase();
  const forcedOff = OFF_FLAGS.has(flag);
  const baseUrl = String(ov.baseUrl || process.env.NVIDIA_BASE_URL || DEFAULT_BASE_URL).trim().replace(/\/+$/, "");
  const model = String(ov.model || process.env.ARCHCORE_NVIDIA_MODEL || process.env.NVIDIA_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const enabled = !forcedOff && Boolean(apiKey);
  const reason = forcedOff ? "disabled_by_config" : !apiKey ? "missing_api_key" : "ok";
  return {
    enabled,
    provider: "nvidia",
    engine: enabled ? "nvidia" : "local",
    apiKey,
    keySource,
    overrides: { model: ov.model, baseUrl: ov.baseUrl },
    baseUrl,
    model,
    flag,
    reason,
    timeoutMs: intEnv(process.env.ARCHCORE_NVIDIA_TIMEOUT_MS, DEFAULT_TIMEOUT_MS, MIN_TIMEOUT_MS, MAX_TIMEOUT_MS),
    maxTokens: intEnv(process.env.ARCHCORE_NVIDIA_MAX_TOKENS, DEFAULT_MAX_TOKENS, MIN_TOKENS, MAX_TOKENS),
    planMaxTokens: intEnv(process.env.ARCHCORE_NVIDIA_PLAN_MAX_TOKENS, DEFAULT_PLAN_MAX_TOKENS, 512, MAX_TOKENS),
    temperature: 0.35,
    topP: 0.9
  };
}

export function isNvidiaEnabled() {
  return nvidiaConfig().enabled;
}

// Safe to return from public endpoints: no key, no base URL.
export function publicAiStatus() {
  const cfg = nvidiaConfig();
  return {
    provider: cfg.provider,
    enabled: cfg.enabled,
    engine: cfg.engine,
    model: cfg.enabled ? cfg.model : null
  };
}

// Owner-only status: includes the base URL and whether a key is configured (never the key itself).
export function nvidiaStatus() {
  const cfg = nvidiaConfig();
  return {
    provider: cfg.provider,
    enabled: cfg.enabled,
    engine: cfg.engine,
    model: cfg.model,
    baseUrl: cfg.baseUrl,
    baseUrlHost: hostOf(cfg.baseUrl),
    apiKeyConfigured: Boolean(cfg.apiKey),
    keySource: cfg.keySource,
    saved: { model: cfg.overrides.model, baseUrl: cfg.overrides.baseUrl, ...nvidiaSavedMeta() },
    flag: cfg.flag,
    reason: cfg.reason,
    timeoutMs: cfg.timeoutMs,
    maxTokens: cfg.maxTokens,
    planMaxTokens: cfg.planMaxTokens
  };
}

function redact(text, apiKey) {
  let s = String(text || "");
  if (apiKey) s = s.split(apiKey).join("***");
  return s.replace(/(Bearer\s+)[A-Za-z0-9._\-]+/gi, "$1***");
}

function timeoutSignal(ms) {
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") return AbortSignal.timeout(ms);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  if (typeof timer.unref === "function") timer.unref();
  return ctrl.signal;
}

function combineSignals(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (typeof AbortSignal.any === "function") return AbortSignal.any([a, b]);
  const ctrl = new AbortController();
  if (a.aborted || b.aborted) ctrl.abort();
  else {
    const onAbort = () => ctrl.abort();
    a.addEventListener("abort", onAbort, { once: true });
    b.addEventListener("abort", onAbort, { once: true });
  }
  return ctrl.signal;
}

function partsToText(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((p) => (typeof p === "string" ? p : (p && p.text) || "")).join("");
  return "";
}

function extractText(data) {
  const choice = data && Array.isArray(data.choices) ? data.choices[0] : null;
  if (!choice) return "";
  const content = choice.message ? choice.message.content : null;
  if (content != null) return partsToText(content);
  if (typeof choice.text === "string") return choice.text;
  return "";
}

// Thinking models return their chain of thought in a separate field; used only for diagnostics.
function extractReasoning(data) {
  const choice = data && Array.isArray(data.choices) ? data.choices[0] : null;
  const msg = choice && choice.message ? choice.message : null;
  if (!msg) return "";
  const reasoning = msg.reasoning_content != null ? msg.reasoning_content : msg.reasoning;
  return reasoning == null ? "" : partsToText(reasoning);
}

function emptyCompletionMessage({ reasoning, finishReason, maxTokens }) {
  const base = "NVIDIA API returned an empty completion.";
  const detail = finishReason ? ` (finish_reason=${finishReason}, max_tokens=${maxTokens})` : "";
  if (reasoning) {
    return `${base}${detail} The model returned reasoning_content but no final answer — it is a thinking model and its reasoning used the whole budget. Raise ARCHCORE_NVIDIA_MAX_TOKENS or turn thinking off (ARCHCORE_NVIDIA_THINKING=off).`;
  }
  return `${base}${detail}`;
}

async function nvidiaRequest(cfg, pathname, { method = "POST", body, signal } = {}) {
  if (!cfg.enabled) {
    throw new NvidiaError("NVIDIA model is not configured. Set NVIDIA_API_KEY on the server.", { code: "NVIDIA_DISABLED" });
  }
  let url;
  try {
    url = new URL(cfg.baseUrl + pathname);
  } catch {
    throw new NvidiaError("NVIDIA_BASE_URL is not a valid URL.", { code: "NVIDIA_BAD_URL" });
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new NvidiaError("NVIDIA_BASE_URL must use http or https.", { code: "NVIDIA_BAD_URL" });
  }
  const timeout = timeoutSignal(cfg.timeoutMs);
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        Accept: body && body.stream ? "text/event-stream" : "application/json",
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: combineSignals(signal, timeout)
    });
  } catch (err) {
    if (signal && signal.aborted) throw new NvidiaError("NVIDIA request was cancelled.", { code: "NVIDIA_ABORTED" });
    if (timeout.aborted) throw new NvidiaError(`NVIDIA request timed out after ${cfg.timeoutMs} ms. Falling back to local engine.`, { code: "NVIDIA_TIMEOUT" });
    const detail = (err && err.cause && err.cause.code) || (err && err.message) || "network error";
    throw new NvidiaError(`Could not reach the NVIDIA API: ${redact(detail, cfg.apiKey)}`, { code: "NVIDIA_UNREACHABLE" });
  }
  if (!res.ok) {
    const raw = await res.text().catch(() => "");
    let detail = "";
    try {
      const j = JSON.parse(raw);
      detail = (j && j.error && j.error.message) || (j && j.message) || JSON.stringify(j).slice(0, 200);
    } catch {
      detail = raw;
    }
    const code = res.status === 401 || res.status === 403 ? "NVIDIA_AUTH"
      : res.status === 429 ? "NVIDIA_RATE_LIMIT"
      : res.status === 404 ? "NVIDIA_NOT_FOUND" : "NVIDIA_HTTP";
    throw new NvidiaError(
      redact(`NVIDIA API ${res.status}: ${String(detail || res.statusText || "request failed").slice(0, 300)}`, cfg.apiKey),
      { status: res.status, code }
    );
  }
  return res;
}

function buildPayload(cfg, { messages, maxTokens, temperature, topP, model, stream }) {
  const modelId = model || cfg.model;
  const payload = {
    model: modelId,
    messages: Array.isArray(messages) ? messages : [],
    max_tokens: clampInt(maxTokens ?? cfg.maxTokens, 1, MAX_TOKENS),
    temperature: typeof temperature === "number" ? temperature : cfg.temperature,
    top_p: typeof topP === "number" ? topP : cfg.topP,
    stream: Boolean(stream)
  };
  if (wantsThinkingDisabled(modelId)) payload.chat_template_kwargs = { enable_thinking: false };
  return payload;
}

// Non-streaming chat completion. Returns { text, model, usage }.
export async function chat({ messages, maxTokens, temperature, topP, model, signal } = {}) {
  const cfg = nvidiaConfig();
  const payload = buildPayload(cfg, { messages, maxTokens, temperature, topP, model, stream: false });
  const res = await nvidiaRequest(cfg, "/chat/completions", { body: payload, signal });
  let data;
  try {
    data = await res.json();
  } catch {
    throw new NvidiaError("NVIDIA API returned a non-JSON response.", { code: "NVIDIA_BAD_RESPONSE" });
  }
  const choice = data && Array.isArray(data.choices) ? data.choices[0] : null;
  const text = extractText(data).trim();
  if (!text) {
    const reasoning = extractReasoning(data).trim();
    const finishReason = choice && choice.finish_reason ? String(choice.finish_reason) : "";
    const err = new NvidiaError(emptyCompletionMessage({ reasoning, finishReason, maxTokens: payload.max_tokens }), { code: "NVIDIA_EMPTY" });
    err.reasoning = reasoning;
    err.finishReason = finishReason;
    throw err;
  }
  return { text, model: (data && data.model) || payload.model, usage: (data && data.usage) || null };
}

// Streaming chat completion (SSE). Yields text deltas. Falls back to a single chunk if the server
// answers with plain JSON instead of an event stream.
export async function* chatStream({ messages, maxTokens, temperature, topP, model, signal } = {}) {
  const cfg = nvidiaConfig();
  const payload = buildPayload(cfg, { messages, maxTokens, temperature, topP, model, stream: true });
  const res = await nvidiaRequest(cfg, "/chat/completions", { body: payload, signal });
  const ctype = String(res.headers.get("content-type") || "");
  if (!ctype.includes("text/event-stream")) {
    let data;
    try {
      data = await res.json();
    } catch {
      throw new NvidiaError("NVIDIA API returned an unreadable response.", { code: "NVIDIA_BAD_RESPONSE" });
    }
    const text = extractText(data);
    if (text) yield text;
    return;
  }
  if (!res.body) throw new NvidiaError("NVIDIA API returned no stream body.", { code: "NVIDIA_BAD_RESPONSE" });
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for await (const chunk of res.body) {
      buffer += decoder.decode(chunk, { stream: true });
      let nl;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).replace(/\r$/, "");
        buffer = buffer.slice(nl + 1);
        if (!line.startsWith("data:")) continue;
        const raw = line.slice(5).trim();
        if (!raw) continue;
        if (raw === "[DONE]") return;
        let json;
        try { json = JSON.parse(raw); } catch { continue; }
        if (json && json.error) {
          throw new NvidiaError(redact(json.error.message || "NVIDIA stream error", cfg.apiKey), { code: "NVIDIA_STREAM" });
        }
        const choice = json && Array.isArray(json.choices) ? json.choices[0] : null;
        const delta = choice && choice.delta ? choice.delta.content : null;
        const piece = delta != null ? partsToText(delta) : (choice && typeof choice.text === "string" ? choice.text : "");
        if (piece) yield piece;
      }
    }
  } catch (err) {
    if (err instanceof NvidiaError) throw err;
    if (signal && signal.aborted) throw new NvidiaError("NVIDIA request was cancelled.", { code: "NVIDIA_ABORTED" });
    throw new NvidiaError(redact(`NVIDIA stream interrupted: ${(err && err.message) || "network error"}`, cfg.apiKey), { code: "NVIDIA_STREAM" });
  }
}

// Small round-trip used by the owner dashboard "Test connection" button.
export async function testNvidiaConnection() {
  const cfg = nvidiaConfig();
  if (!cfg.enabled) {
    return {
      ok: false,
      code: "NVIDIA_DISABLED",
      model: cfg.model,
      baseUrlHost: hostOf(cfg.baseUrl),
      message: cfg.reason === "disabled_by_config"
        ? "NVIDIA models are turned off by ARCHCORE_AI_ENABLED."
        : "No NVIDIA API key is configured. Set NVIDIA_API_KEY or save a key in the dashboard."
    };
  }
  const started = Date.now();
  try {
    const r = await chat({
      messages: [{ role: "user", content: "Reply with the single word: ok" }],
      maxTokens: TEST_PROBE_MAX_TOKENS,
      temperature: 0
    });
    return { ok: true, latencyMs: Date.now() - started, model: r.model, sample: r.text.slice(0, 80) };
  } catch (err) {
    // A thinking model that cannot disable thinking may spend the probe budget on
    // reasoning_content. The endpoint, key and model are still reachable — report that separately.
    if (err instanceof NvidiaError && err.code === "NVIDIA_EMPTY" && err.reasoning) {
      return {
        ok: true,
        reasoningOnly: true,
        latencyMs: Date.now() - started,
        model: cfg.model,
        sample: "",
        message: err.message
      };
    }
    return {
      ok: false,
      latencyMs: Date.now() - started,
      code: err.code || "NVIDIA_ERROR",
      message: err.message,
      model: cfg.model
    };
  }
}

// Lists model ids exposed by the configured endpoint (GET /models).
export async function listNvidiaModels() {
  const cfg = nvidiaConfig();
  if (!cfg.enabled) {
    return { ok: false, code: "NVIDIA_DISABLED", message: "No NVIDIA API key is configured. Set NVIDIA_API_KEY or save a key in the dashboard.", models: [], model: cfg.model };
  }
  try {
    const res = await nvidiaRequest(cfg, "/models", { method: "GET" });
    const data = await res.json();
    const arr = Array.isArray(data && data.data) ? data.data : Array.isArray(data && data.models) ? data.models : [];
    const models = [...new Set(arr.map((m) => (typeof m === "string" ? m : m && m.id)).filter(Boolean))].sort();
    return { ok: true, models, model: cfg.model };
  } catch (err) {
    return { ok: false, code: err.code || "NVIDIA_ERROR", message: err.message, models: [], model: cfg.model };
  }
}
