// Web search provider layer for the admin console.
// The owner picks a provider and (optionally) stores an API key from the dashboard;
// environment variables remain a fallback. The key is write-only: status responses
// report only whether one is configured, never its value.
//
// Supported providers (plain REST):
//   tavily     – https://api.tavily.com              (POST /search, key)
//   brave      – https://api.search.brave.com/res/v1 (GET /web/search, key)
//   serper     – https://google.serper.dev           (POST /search, key)
//   bing       – https://api.bing.microsoft.com/v7.0 (GET /search, key)
//   duckduckgo – https://html.duckduckgo.com         (GET /html/?q=…, keyless)
//   wikipedia  – https://zh.wikipedia.org            (GET /w/api.php, keyless)
//
// Keyless providers need no API key and are used automatically when no keyed
// provider is configured (DuckDuckGo is the default; Wikipedia is the fallback).

import { HttpError } from "./util.mjs";
import { readSection, writeSection, validateApiKey, validateBaseUrl } from "./runtime-settings.mjs";

const SECTION = "search";
const MAX_RESULTS = 6;
const DEFAULT_TIMEOUT_MS = 15000;
const BROWSER_UA = "Mozilla/5.0 (compatible; ArchCoreSearch/1.0)";

export const SEARCH_PROVIDERS = Object.freeze({
  tavily: {
    label: "Tavily",
    defaultBase: "https://api.tavily.com",
    envKeys: ["TAVILY_API_KEY"]
  },
  brave: {
    label: "Brave Search",
    defaultBase: "https://api.search.brave.com/res/v1",
    envKeys: ["BRAVE_SEARCH_API_KEY", "BRAVE_API_KEY"]
  },
  serper: {
    label: "Serper",
    defaultBase: "https://google.serper.dev",
    envKeys: ["SERPER_API_KEY"]
  },
  bing: {
    label: "Bing Web Search",
    defaultBase: "https://api.bing.microsoft.com/v7.0",
    envKeys: ["BING_SEARCH_V7_SUBSCRIPTION_KEY", "BING_API_KEY"]
  },
  duckduckgo: {
    label: "DuckDuckGo",
    defaultBase: "https://html.duckduckgo.com",
    envKeys: [],
    keyless: true
  },
  wikipedia: {
    label: "Wikipedia",
    defaultBase: "https://zh.wikipedia.org",
    envKeys: [],
    keyless: true
  }
});

export const SEARCH_PROVIDER_KEYS = Object.freeze(Object.keys(SEARCH_PROVIDERS));

function envFirst(names) {
  for (const name of names) {
    const v = process.env[name];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

function envBaseUrl() {
  const raw = (process.env.ARCHCORE_SEARCH_BASE_URL || process.env.SEARCH_BASE_URL || "").trim();
  if (!raw) return "";
  try { return validateBaseUrl(raw); } catch { return ""; }
}

function envProvider() {
  const raw = (process.env.ARCHCORE_SEARCH_PROVIDER || process.env.SEARCH_PROVIDER || "").trim().toLowerCase();
  if (SEARCH_PROVIDERS[raw]) return raw;
  // No explicit provider: use the first provider with an env key.
  for (const key of SEARCH_PROVIDER_KEYS) {
    if (SEARCH_PROVIDERS[key].envKeys.length && envFirst(SEARCH_PROVIDERS[key].envKeys)) return key;
  }
  // Still nothing: fall back to the first keyless provider (works with no key at all).
  return SEARCH_PROVIDER_KEYS.find((key) => SEARCH_PROVIDERS[key].keyless) || "";
}

function timeoutMs() {
  const n = Number(process.env.ARCHCORE_SEARCH_TIMEOUT_MS || process.env.SEARCH_TIMEOUT_MS || DEFAULT_TIMEOUT_MS);
  return Number.isFinite(n) ? Math.min(60000, Math.max(2000, Math.trunc(n))) : DEFAULT_TIMEOUT_MS;
}

// Effective provider configuration (never return this object from an endpoint).
export function searchConfig() {
  const saved = readSection(SECTION);
  const savedProvider = SEARCH_PROVIDERS[saved.provider] ? saved.provider : "";
  const provider = savedProvider || envProvider();
  if (!provider) {
    return { provider: "", apiKey: "", baseUrl: "", keySource: "none", keyless: false, enabled: false, timeoutMs: timeoutMs() };
  }
  const meta = SEARCH_PROVIDERS[provider];
  const keyless = Boolean(meta.keyless);
  const adminKey = !keyless && typeof saved.apiKey === "string" && savedProvider ? saved.apiKey : "";
  const key = keyless ? "" : adminKey || envFirst(meta.envKeys);
  const base = (typeof saved.baseUrl === "string" && savedProvider ? saved.baseUrl : "") || envBaseUrl() || meta.defaultBase;
  return {
    provider,
    apiKey: key,
    baseUrl: base.replace(/\/+$/, ""),
    keySource: keyless ? "keyless" : adminKey ? "admin" : key ? "env" : "none",
    keyless,
    enabled: keyless || Boolean(key),
    timeoutMs: timeoutMs()
  };
}

export function searchStatus() {
  const cfg = searchConfig();
  const saved = readSection(SECTION);
  const updatedAt = typeof saved.updatedAt === "string" ? saved.updatedAt : "";
  const updatedBy = typeof saved.updatedBy === "string" ? saved.updatedBy : "";
  return {
    enabled: cfg.enabled,
    provider: cfg.provider,
    providerLabel: cfg.provider ? SEARCH_PROVIDERS[cfg.provider].label : "",
    baseUrl: cfg.baseUrl,
    keySource: cfg.keySource,
    keyless: Boolean(cfg.keyless),
    providers: SEARCH_PROVIDER_KEYS.map((id) => ({ id, label: SEARCH_PROVIDERS[id].label, keyless: Boolean(SEARCH_PROVIDERS[id].keyless) })),
    maxResults: MAX_RESULTS,
    updatedAt,
    updatedBy,
    // Dashboard overrides only (no key) so the form can show what is stored.
    saved: {
      provider: SEARCH_PROVIDERS[saved.provider] ? saved.provider : "",
      baseUrl: typeof saved.baseUrl === "string" ? saved.baseUrl : "",
      updatedAt,
      updatedBy
    }
  };
}

// Apply a dashboard patch. Accepted fields:
//   provider: "tavily" | "brave" | "serper" | "bing" | "duckduckgo" | "wikipedia" | "" ("" keeps the env default)
//   apiKey: "…"            set a new provider key (keyed providers only; ignored for keyless providers)
//   clearApiKey: true      remove the dashboard key (env key applies again)
//   baseUrl: "https://…"   override the endpoint ("" resets to the provider default)
export function updateSearchSettings(body = {}, by = "owner") {
  const cur = readSection(SECTION);
  const next = {
    provider: SEARCH_PROVIDERS[cur.provider] ? cur.provider : "",
    apiKey: typeof cur.apiKey === "string" ? cur.apiKey : "",
    baseUrl: typeof cur.baseUrl === "string" ? cur.baseUrl : ""
  };
  if (body.provider !== undefined) {
    const p = String(body.provider || "").trim().toLowerCase();
    if (p && !SEARCH_PROVIDERS[p]) {
      throw new HttpError(400, "INVALID_PROVIDER", `Unknown search provider. Choose one of: ${SEARCH_PROVIDER_KEYS.join(", ")}.`);
    }
    next.provider = p;
  }
  const keylessSelected = next.provider && SEARCH_PROVIDERS[next.provider].keyless;
  if (body.clearApiKey === true) {
    next.apiKey = "";
  } else if (body.apiKey !== undefined && !keylessSelected) {
    next.apiKey = validateApiKey(body.apiKey);
  }
  if (body.baseUrl !== undefined) next.baseUrl = validateBaseUrl(body.baseUrl);
  const saved = {
    ...next,
    updatedAt: new Date().toISOString(),
    updatedBy: String(by || "owner").slice(0, 40)
  };
  writeSection(SECTION, saved);
  return searchStatus();
}

function plain(raw, max) {
  return String(raw || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function normalizeUrl(raw) {
  try {
    const u = new URL(String(raw || ""));
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : "";
  } catch {
    return "";
  }
}

function finishRows(rows, count) {
  return rows
    .map((r) => ({
      title: plain(r.title, 200),
      url: normalizeUrl(r.url),
      snippet: plain(r.snippet, 1200)
    }))
    .filter((r) => r.url && r.title)
    .slice(0, count);
}

function normalize(provider, data, count) {
  const rows = [];
  if (provider === "tavily") {
    for (const r of data.results || []) rows.push({ title: r.title, url: r.url, snippet: r.content || r.snippet });
  } else if (provider === "brave") {
    const web = data.web && Array.isArray(data.web.results) ? data.web.results : [];
    for (const r of web) rows.push({ title: r.title, url: r.url, snippet: r.description });
  } else if (provider === "serper") {
    for (const r of data.organic || []) rows.push({ title: r.title, url: r.link, snippet: r.snippet });
  } else if (provider === "bing") {
    const pages = data.webPages && Array.isArray(data.webPages.value) ? data.webPages.value : [];
    for (const r of pages) rows.push({ title: r.name, url: r.url, snippet: r.snippet });
  }
  return finishRows(rows, count);
}

// DuckDuckGo HTML results wrap outbound links as //duckduckgo.com/l/?uddg=<target>.
function unwrapDuckDuckGo(raw) {
  let s = String(raw || "").replace(/&amp;/g, "&").trim();
  if (!s) return "";
  if (s.startsWith("//")) s = "https:" + s;
  try {
    const u = new URL(s, "https://duckduckgo.com");
    if (/(^|\.)duckduckgo\.com$/i.test(u.hostname) && /^\/l\/?/i.test(u.pathname)) {
      const target = u.searchParams.get("uddg");
      if (target) return target;
    }
    return u.toString();
  } catch {
    return "";
  }
}

// Parse the keyless DuckDuckGo HTML endpoint (result__a anchors + result__snippet).
function parseDuckDuckGo(html, count) {
  const src = String(html || "");
  const out = [];
  const anchors = [];
  const anchorRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = anchorRe.exec(src)) && anchors.length < 80) {
    if (/\bclass="[^"]*\bresult__a\b[^"]*"/i.test(m[1])) anchors.push(m);
  }
  for (let i = 0; i < anchors.length && out.length < count; i++) {
    const a = anchors[i];
    const href = /href="([^"]*)"/i.exec(a[1]);
    if (!href) continue;
    const start = (a.index || 0) + a[0].length;
    const end = i + 1 < anchors.length ? anchors[i + 1].index : Math.min(src.length, start + 4000);
    const tail = src.slice(start, end);
    const sn = /class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|span)>/i.exec(tail);
    out.push({ title: a[2], url: unwrapDuckDuckGo(href[1]), snippet: sn ? sn[1] : "" });
  }
  return finishRows(out, count);
}

function parseWikipedia(data, base, count) {
  const list = data && data.query && Array.isArray(data.query.search) ? data.query.search : [];
  const rows = list.map((r) => {
    const title = String(r.title || "").trim();
    return {
      title,
      url: title ? `${base}/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}` : "",
      snippet: r.snippet
    };
  });
  return finishRows(rows, count);
}

async function callProvider(cfg, query, count) {
  const base = cfg.baseUrl;
  const signal = AbortSignal.timeout(cfg.timeoutMs);
  const headers = { Accept: "application/json" };
  let res;
  if (cfg.provider === "duckduckgo") {
    const u = new URL(`${base}/html/`);
    u.searchParams.set("q", query);
    u.searchParams.set("kl", "wt-wt");
    res = await fetch(u, { headers: { Accept: "text/html", "User-Agent": BROWSER_UA }, signal });
    if (!res.ok) throw new HttpError(502, "SEARCH_FAILED", `Search provider ${cfg.provider} returned HTTP ${res.status}.`);
    return parseDuckDuckGo(await res.text(), count);
  }
  if (cfg.provider === "wikipedia") {
    const u = new URL(`${base}/w/api.php`);
    u.searchParams.set("action", "query");
    u.searchParams.set("list", "search");
    u.searchParams.set("srsearch", query);
    u.searchParams.set("srlimit", String(count));
    u.searchParams.set("format", "json");
    u.searchParams.set("utf8", "1");
    res = await fetch(u, { headers: { Accept: "application/json", "User-Agent": BROWSER_UA }, signal });
    if (!res.ok) throw new HttpError(502, "SEARCH_FAILED", `Search provider ${cfg.provider} returned HTTP ${res.status}.`);
    let data;
    try { data = await res.json(); } catch {
      throw new HttpError(502, "SEARCH_FAILED", `Search provider ${cfg.provider} returned an unreadable response.`);
    }
    return parseWikipedia(data, base, count);
  }
  if (cfg.provider === "tavily") {
    res = await fetch(`${base}/search`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({ api_key: cfg.apiKey, query, max_results: count, search_depth: "basic", include_answer: false }),
      signal
    });
  } else if (cfg.provider === "brave") {
    const u = new URL(`${base}/web/search`);
    u.searchParams.set("q", query);
    u.searchParams.set("count", String(count));
    res = await fetch(u, { headers: { ...headers, "X-Subscription-Token": cfg.apiKey }, signal });
  } else if (cfg.provider === "serper") {
    res = await fetch(`${base}/search`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json", "X-API-KEY": cfg.apiKey },
      body: JSON.stringify({ q: query, num: count }),
      signal
    });
  } else {
    const u = new URL(`${base}/search`);
    u.searchParams.set("q", query);
    u.searchParams.set("count", String(count));
    res = await fetch(u, { headers: { ...headers, "Ocp-Apim-Subscription-Key": cfg.apiKey }, signal });
  }
  if (!res.ok) {
    throw new HttpError(502, "SEARCH_FAILED", `Search provider ${cfg.provider} returned HTTP ${res.status}.`);
  }
  let data;
  try {
    data = await res.json();
  } catch {
    throw new HttpError(502, "SEARCH_FAILED", `Search provider ${cfg.provider} returned an unreadable response.`);
  }
  return normalize(cfg.provider, data || {}, count);
}

// Search the web. Throws HttpError with a stable code on any failure so routes can
// surface a precise message without leaking provider internals or the key.
export async function searchWeb(rawQuery, opts = {}) {
  const query = typeof rawQuery === "string" ? rawQuery.trim().slice(0, 300) : "";
  if (!query) throw new HttpError(400, "EMPTY_QUERY", "Enter a search query first.");
  const cfg = searchConfig();
  if (!cfg.enabled) {
    throw new HttpError(400, "SEARCH_NOT_CONFIGURED", "No web search provider is configured. Choose a keyless provider (DuckDuckGo or Wikipedia) or add a provider key in the admin console.");
  }
  const count = Math.min(MAX_RESULTS, Math.max(1, Number(opts.count) || MAX_RESULTS));
  const started = Date.now();
  let results;
  try {
    results = await callProvider(cfg, query, count);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (err && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new HttpError(504, "SEARCH_TIMEOUT", `Search timed out after ${cfg.timeoutMs} ms.`);
    }
    throw new HttpError(502, "SEARCH_FAILED", `Could not reach the search provider (${cfg.provider}).`);
  }
  if (!results.length) {
    throw new HttpError(502, "SEARCH_NO_RESULTS", `The search provider (${cfg.provider}) returned no results for this query.`);
  }
  return { provider: cfg.provider, query, results, tookMs: Date.now() - started };
}

export async function testSearch(rawQuery) {
  const started = Date.now();
  try {
    const out = await searchWeb(rawQuery || "architecture design", { count: 3 });
    return { ok: true, tookMs: out.tookMs, provider: out.provider, results: out.results };
  } catch (err) {
    return {
      ok: false,
      tookMs: Date.now() - started,
      code: err instanceof HttpError ? err.code : "SEARCH_FAILED",
      message: err instanceof HttpError ? err.message : "Search test failed."
    };
  }
}
