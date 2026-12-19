// MCP (Model Context Protocol) skills plug-in registry.
// A skill is a named set of tools an AI agent can call. Two built-in skills run
// in-process against the platform's own data (FCU School of Architecture catalog
// and the architecture case library). Owners can also plug in external MCP
// servers that speak JSON-RPC 2.0 over HTTP (methods tools/list and tools/call).
// There is no stdio transport and no shell execution.

import { load, set } from "./store.mjs";
import { readMcpSkillsState, saveMcpSkillsState, assertPostgresMcpSkillsReady, exportMcpSkillsState } from "./mcp-skills-storage-runtime.mjs";
import { HttpError, uid } from "./util.mjs";
import { PROGRAMMES, INTROS, FACULTY, effectiveCourses, programmeDetail, findProgramme } from "./fcu.mjs";
import { LIBRARY_BY_ID, searchText } from "./library.mjs";
import net from "node:net";
import { postMcpJsonRpc, isBlockedIpAddress } from "./mcp-http.mjs";

const STORE_KEY = "mcp_skills";
const MAX_CUSTOM = 50;
const MAX_TOOLS = 40;
const RPC_TIMEOUT_MS = 15000;
const SKILL_ID_RE = /^[a-z][a-z0-9_-]{1,40}$/;
const TOOL_NAME_RE = /^[A-Za-z0-9_.-]{1,64}$/;
const MAX_NAME = 80;
const MAX_DESC = 400;
let postgresSkills = null;
let mutationTail = Promise.resolve();
const isPostgres = () => String(process.env.ARCHCORE_STORAGE_DRIVER || "json").trim().toLowerCase() === "postgres";
function withMutationLock(work) { const current = mutationTail.then(work, work); mutationTail = current.then(() => undefined, () => undefined); return current; }
async function writeCustomSkills(items) {
  if (isPostgres()) { await saveMcpSkillsState(items); postgresSkills = items; }
  else set(STORE_KEY, items);
}

export const MCP_LIMITS = Object.freeze({
  maxSkills: MAX_CUSTOM,
  maxTools: MAX_TOOLS,
  timeoutMs: RPC_TIMEOUT_MS,
  idPattern: "^[a-z][a-z0-9_-]{1,40}$"
});

const clip = (v, n) => String(v || "").slice(0, n);
const norm = (v) => String(v || "").toLowerCase().trim();

// ── built-in tools (in-process, read-only over platform data) ───────
function toolSearchCourses(args) {
  const query = norm(args.query);
  const pid = String(args.programme || "").trim();
  let programmes = PROGRAMMES;
  if (pid) {
    const p = findProgramme(pid);
    if (!p) throw new HttpError(404, "PROGRAMME_NOT_FOUND", "Unknown programme. Use p01 to p05 or a programme slug.");
    programmes = [p];
  }
  const out = [];
  for (const p of programmes) {
    for (const c of effectiveCourses(p.id)) {
      if (query) {
        const hay = norm([c.name, c.en, c.code, c.teacher, c.desc, c.descEn, c.category, c.type].join(" "));
        if (!hay.includes(query)) continue;
      }
      out.push({
        id: c.id, programme: p.id, code: c.code, name: c.name, nameEn: c.en,
        credits: c.credits, year: c.year, term: c.term, nature: c.nature, category: c.category
      });
      if (out.length >= 20) break;
    }
    if (out.length >= 20) break;
  }
  return { count: out.length, courses: out };
}

function toolSearchFaculty(args) {
  const query = norm(args.query);
  if (!query) throw new HttpError(400, "EMPTY_QUERY", "Provide a query (name, job title, expertise or skill).");
  const terms = query.split(/\s+/).filter(Boolean);
  const out = [];
  for (const f of FACULTY) {
    const hay = norm([f.name, f.job, f.jobEn, f.listExpertise, f.skills, f.listEducation].join(" "));
    if (!terms.every((t) => hay.includes(t))) continue;
    out.push({ id: f.id, name: f.name, job: f.job, jobEn: f.jobEn, fullTime: f.fullTime, expertise: f.listExpertise });
    if (out.length >= 20) break;
  }
  return { count: out.length, faculty: out };
}

function toolGetProgramme(args) {
  const id = String(args.programme || args.id || "").trim();
  if (!id) throw new HttpError(400, "MISSING_PROGRAMME", "Provide a programme id or slug (p01 to p05).");
  const d = programmeDetail(id);
  return {
    id: d.id, slug: d.slug, name: d.name, nameEn: d.nameEn, degree: d.degree,
    years: d.years, summary: d.summary, creditRules: d.creditRules,
    tracks: d.tracks, courseCount: d.courseCount
  };
}

function toolListIntros(args) {
  const cat = norm(args.category);
  const rows = INTROS
    .filter((i) => !cat || norm([i.category, i.categoryZh, i.categoryEn].join(" ")).includes(cat))
    .map((i) => ({ slug: i.slug, title: i.title, titleEn: i.titleEn, category: i.categoryZh || i.category, categoryEn: i.categoryEn }));
  return { count: rows.length, intros: rows };
}

function toolSearchCases(args) {
  const query = typeof args.query === "string" ? args.query.trim().slice(0, 200) : "";
  if (!query) throw new HttpError(400, "EMPTY_QUERY", "Provide a query.");
  const topK = Math.max(1, Math.min(10, Number.parseInt(args.topK ?? args.top_k, 10) || 5));
  const { results } = searchText({ query, filters: {}, topK });
  return {
    count: results.length,
    cases: results.map((r) => ({
      id: r.project_id, name: r.project_name, nameEn: r.project_name_en, architect: r.architect,
      year: r.year_label, type: r.type, materials: r.materials, similarity: r.similarity
    }))
  };
}

function toolGetCase(args) {
  const id = String(args.id || "").trim().toUpperCase();
  const it = LIBRARY_BY_ID.get(id);
  if (!it) throw new HttpError(404, "CASE_NOT_FOUND", "Case not found.");
  return {
    id: it.id, name: it.title, nameEn: it.titleEn, architect: it.architect, architectEn: it.architectEn,
    year: it.yearLabel, yearEn: it.yearLabelEn, location: it.location, locationEn: it.locationEn,
    type: it.type, materials: it.materials, tags: it.tags, desc: it.desc, descEn: it.descEn
  };
}

const BUILTIN_SKILLS = [
  {
    id: "archcore-fcu",
    name: "逢甲大學建築專業學院資料",
    nameEn: "FCU School of Architecture data",
    description: "查詢逢甲大學建築專業學院五個學程的課程、師資與學院介紹（114 學年度官方資料）。",
    descriptionEn: "Search the five programmes, courses, faculty and college introductions of the Feng Chia University School of Architecture (official AY114 data).",
    tools: [
      { name: "search_courses", description: "Search courses by keyword and/or programme id (p01 to p05); returns up to 20 matches.", run: toolSearchCourses },
      { name: "search_faculty", description: "Search the 145 faculty members by name, job title, expertise or skills; returns up to 20 cards.", run: toolSearchFaculty },
      { name: "get_programme", description: "Get a programme profile, credit rules, tracks and course count for a programme id or slug (p01 to p05).", run: toolGetProgramme },
      { name: "list_intros", description: "List the official college introduction pages, optionally filtered by category.", run: toolListIntros }
    ]
  },
  {
    id: "archcore-cases",
    name: "建築案例庫檢索",
    nameEn: "Architecture case library",
    description: "以關鍵字檢索平台收錄的建築案例（類型、材料、年代、建築師）。",
    descriptionEn: "Search the platform's architecture case library by keyword (type, materials, era, architect).",
    tools: [
      { name: "search_cases", description: "Search architecture cases by text query; returns up to 10 matches with similarity and metadata.", run: toolSearchCases },
      { name: "get_case", description: "Get one case by project id (for example W007).", run: toolGetCase }
    ]
  }
];

// ── external MCP skills (custom, stored under mcp_skills) ───────────
function customSkills() {
  const s = isPostgres() ? (postgresSkills || []) : load(STORE_KEY, []);
  return Array.isArray(s) ? s.filter((x) => x && typeof x.id === "string" && SKILL_ID_RE.test(x.id) && typeof x.endpoint === "string") : [];
}

function allowPrivate() {
  const v = String(process.env.ARCHCORE_MCP_ALLOW_PRIVATE || "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

function isPrivateHost(hostRaw) {
  const host = String(hostRaw || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") ||
      host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".test") ||
      host.endsWith(".invalid") || host.endsWith(".example")) return true;
  return net.isIP(host) ? isBlockedIpAddress(host) : false;
}

function validateEndpoint(raw) {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s || s.length > 500) throw new HttpError(400, "INVALID_MCP_ENDPOINT", "Endpoint must be an http:// or https:// URL (max 500 characters).");
  let u;
  try { u = new URL(s); } catch { throw new HttpError(400, "INVALID_MCP_ENDPOINT", "Endpoint must be an http:// or https:// URL."); }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new HttpError(400, "INVALID_MCP_ENDPOINT", "Endpoint must use http or https.");
  if (u.username || u.password) throw new HttpError(400, "INVALID_MCP_ENDPOINT", "Endpoint must not contain credentials.");
  if (!allowPrivate() && isPrivateHost(u.hostname)) {
    throw new HttpError(400, "INVALID_MCP_ENDPOINT", "Endpoint must be a public host; loopback and private addresses are blocked.");
  }
  return u.toString();
}

function cleanText(v, max, field) {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) throw new HttpError(400, "INVALID_MCP_SKILL", `${field} is required.`);
  if (s.length > max) throw new HttpError(400, "INVALID_MCP_SKILL", `${field} must be at most ${max} characters.`);
  return s;
}

function optionalText(v, max) {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function normTools(raw) {
  if (raw === undefined) return [];
  let list = raw;
  if (typeof raw === "string") list = raw.split(/[\n,]/).map((s) => s.trim()).filter(Boolean).map((name) => ({ name }));
  if (!Array.isArray(list)) throw new HttpError(400, "INVALID_MCP_SKILL", "tools must be an array of tool names or { name, description } objects.");
  if (list.length > MAX_TOOLS) throw new HttpError(400, "INVALID_MCP_SKILL", `A skill may declare at most ${MAX_TOOLS} tools.`);
  const out = [];
  for (const entry of list) {
    const t = typeof entry === "string" ? { name: entry } : entry;
    if (!t || typeof t !== "object") throw new HttpError(400, "INVALID_MCP_SKILL", "Each tool needs a name.");
    const name = typeof t.name === "string" ? t.name.trim() : "";
    if (!TOOL_NAME_RE.test(name)) throw new HttpError(400, "INVALID_MCP_SKILL", "Tool names may contain letters, digits and . _ - (1 to 64 characters).");
    if (out.some((x) => x.name === name)) throw new HttpError(400, "INVALID_MCP_SKILL", `Duplicate tool name "${name}".`);
    out.push({ name, description: optionalText(t.description, 200) });
  }
  return out;
}

async function createMcpSkillInternal(body = {}, by = "owner") {
  const id = typeof body.id === "string" ? body.id.trim().toLowerCase() : "";
  if (!SKILL_ID_RE.test(id)) {
    throw new HttpError(400, "INVALID_MCP_SKILL", "Skill id must start with a lowercase letter and use lowercase letters, digits, _ or - (2 to 41 characters).");
  }
  if (BUILTIN_SKILLS.some((s) => s.id === id) || customSkills().some((s) => s.id === id)) {
    throw new HttpError(409, "MCP_SKILL_EXISTS", "A skill with this id already exists.");
  }
  if (customSkills().length >= MAX_CUSTOM) throw new HttpError(400, "MCP_SKILL_LIMIT", `At most ${MAX_CUSTOM} custom skills can be registered.`);
  const now = new Date().toISOString();
  const skill = {
    id,
    name: cleanText(body.name, MAX_NAME, "name"),
    nameEn: optionalText(body.nameEn, MAX_NAME),
    description: optionalText(body.description, MAX_DESC),
    descriptionEn: optionalText(body.descriptionEn, MAX_DESC),
    endpoint: validateEndpoint(body.endpoint),
    tools: normTools(body.tools),
    enabled: body.enabled !== false,
    createdAt: now,
    updatedAt: now,
    by: clip(by || "owner", 40)
  };
  await writeCustomSkills([...customSkills(), skill]);
  return skill;
}

async function updateMcpSkillInternal(id, body = {}, by = "owner") {
  const cur = customSkills().find((s) => s.id === id);
  if (!cur) throw new HttpError(404, "MCP_SKILL_NOT_FOUND", "MCP skill not found (built-in skills cannot be edited).");
  const next = { ...cur };
  if (body.name !== undefined) next.name = cleanText(body.name, MAX_NAME, "name");
  if (body.nameEn !== undefined) next.nameEn = optionalText(body.nameEn, MAX_NAME);
  if (body.description !== undefined) next.description = optionalText(body.description, MAX_DESC);
  if (body.descriptionEn !== undefined) next.descriptionEn = optionalText(body.descriptionEn, MAX_DESC);
  if (body.endpoint !== undefined) next.endpoint = validateEndpoint(body.endpoint);
  if (body.tools !== undefined) next.tools = normTools(body.tools);
  if (body.enabled !== undefined) next.enabled = Boolean(body.enabled);
  next.updatedAt = new Date().toISOString();
  next.by = clip(by || "owner", 40);
  await writeCustomSkills(customSkills().map((s) => (s.id === id ? next : s)));
  return next;
}

async function deleteMcpSkillInternal(id) {
  const cur = customSkills().find((s) => s.id === id);
  if (!cur) throw new HttpError(404, "MCP_SKILL_NOT_FOUND", "MCP skill not found (built-in skills cannot be deleted).");
  await writeCustomSkills(customSkills().filter((s) => s.id !== id));
  return { id };
}

// ── views ───────────────────────────────────────────────────────────
function publicTool(t) {
  return { name: t.name, description: t.description || "" };
}

function builtinView(def) {
  return {
    id: def.id, name: def.name, nameEn: def.nameEn, description: def.description, descriptionEn: def.descriptionEn,
    transport: "builtin", builtin: true, enabled: true, tools: def.tools.map(publicTool), endpointHost: ""
  };
}

function hostOf(endpoint) {
  try { return new URL(endpoint).host; } catch { return ""; }
}

function customPublic(s) {
  return {
    id: s.id, name: s.name, nameEn: s.nameEn || "", description: s.description || "", descriptionEn: s.descriptionEn || "",
    transport: "http", builtin: false, enabled: s.enabled !== false, tools: (s.tools || []).map(publicTool), endpointHost: hostOf(s.endpoint)
  };
}

export function publicMcpSkills() {
  return [...BUILTIN_SKILLS.map(builtinView), ...customSkills().filter((s) => s.enabled !== false).map(customPublic)];
}

// Owner view: includes the full endpoint URL and bookkeeping (no secrets are stored).
export function adminMcpSkills() {
  return [
    ...BUILTIN_SKILLS.map(builtinView),
    ...customSkills().map((s) => ({ ...s, tools: (s.tools || []).map(publicTool), transport: "http", builtin: false, enabled: s.enabled !== false }))
  ];
}

export function mcpStats() {
  const custom = customSkills();
  const all = adminMcpSkills();
  return {
    total: all.length,
    builtin: BUILTIN_SKILLS.length,
    custom: custom.length,
    enabled: all.filter((s) => s.enabled !== false).length,
    tools: all.reduce((n, s) => n + (s.tools ? s.tools.length : 0), 0)
  };
}

export async function initMcpSkills() {
  if (isPostgres()) {
    await assertPostgresMcpSkillsReady();
    postgresSkills = await readMcpSkillsState();
  }
  return { ...mcpStats() };
}

// ── JSON-RPC 2.0 over HTTP (external skills) ────────────────────────
async function rpcCall(endpoint, method, params, timeoutMs = RPC_TIMEOUT_MS) {
  let response;
  try {
    response = await postMcpJsonRpc(endpoint, {
      jsonrpc: "2.0", id: uid("rpc"), method, params: params || {}
    }, timeoutMs);
  } catch (err) {
    if (err && (err.code === "MCP_TIMEOUT" || err.code === "MCP_DNS_TIMEOUT")) {
      throw new HttpError(504, "MCP_TIMEOUT", `The MCP skill did not respond within ${Math.round(timeoutMs / 1000)} s.`);
    }
    if (err && err.code === "MCP_BLOCKED_ADDRESS") {
      throw new HttpError(502, "MCP_BLOCKED_ADDRESS", "The MCP endpoint resolves to a private or reserved network address.");
    }
    if (err && err.code === "MCP_RESPONSE_TOO_LARGE") {
      throw new HttpError(502, "MCP_FAILED", "The MCP skill response exceeded the 1 MB limit.");
    }
    if (err && String(err.code || "").startsWith("MCP_REDIRECT")) {
      throw new HttpError(502, "MCP_REDIRECT_BLOCKED", "The MCP skill returned an unsafe or unsupported redirect.");
    }
    throw new HttpError(502, "MCP_UNREACHABLE", "Could not safely reach the MCP skill endpoint.");
  }
  if (response.status === 401 || response.status === 403) {
    throw new HttpError(502, "MCP_FAILED", "The MCP skill rejected the request (authentication required).");
  }
  if (response.status < 200 || response.status >= 300) {
    throw new HttpError(502, "MCP_FAILED", `The MCP skill endpoint returned HTTP ${response.status}.`);
  }
  let data;
  try { data = JSON.parse(response.body); }
  catch { throw new HttpError(502, "MCP_FAILED", "The MCP skill returned an unreadable response."); }
  if (data && data.error) throw new HttpError(502, "MCP_ERROR", clip(data.error.message || "MCP tool call failed.", 300));
  return data ? data.result : null;
}

// Invoke one tool of a skill. Built-in tools run in-process; external skills
// receive a JSON-RPC tools/call request. Returns { skill, tool, result }.
export async function invokeTool(skillId, toolName, rawArgs) {
  const id = String(skillId || "");
  const name = String(toolName || "");
  if (!TOOL_NAME_RE.test(name)) throw new HttpError(400, "INVALID_TOOL_NAME", "Invalid tool name.");
  const args = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs) ? rawArgs : {};
  const builtin = BUILTIN_SKILLS.find((s) => s.id === id);
  if (builtin) {
    const tool = builtin.tools.find((t) => t.name === name);
    if (!tool) throw new HttpError(404, "MCP_TOOL_NOT_FOUND", `Unknown tool "${name}" for skill ${id}.`);
    const result = await tool.run(args);
    return { skill: id, tool: name, result, tookMs: 0 };
  }
  const s = customSkills().find((x) => x.id === id);
  if (!s) throw new HttpError(404, "MCP_SKILL_NOT_FOUND", "MCP skill not found.");
  if (s.enabled === false) throw new HttpError(403, "MCP_SKILL_DISABLED", "This MCP skill is disabled.");
  const declared = Array.isArray(s.tools) ? s.tools : [];
  if (declared.length && !declared.some((t) => t.name === name)) {
    throw new HttpError(404, "MCP_TOOL_NOT_FOUND", `Unknown tool "${name}" for skill ${id}.`);
  }
  const started = Date.now();
  const result = await rpcCall(s.endpoint, "tools/call", { name, arguments: args });
  return { skill: id, tool: name, result, tookMs: Date.now() - started };
}

// Owner "test" action: built-ins report their declared tools; external skills
// answer JSON-RPC tools/list and the discovered tools refresh the stored list.
export async function testMcpSkill(id) {
  const builtin = BUILTIN_SKILLS.find((s) => s.id === id);
  if (builtin) return { ok: true, tookMs: 0, tools: builtin.tools.map(publicTool) };
  const s = customSkills().find((x) => x.id === id);
  if (!s) throw new HttpError(404, "MCP_SKILL_NOT_FOUND", "MCP skill not found.");
  const started = Date.now();
  try {
    const result = await rpcCall(s.endpoint, "tools/list", {});
    const raw = result && Array.isArray(result.tools) ? result.tools : [];
    const tools = raw
      .filter((t) => t && TOOL_NAME_RE.test(String(t.name || "")))
      .slice(0, MAX_TOOLS)
      .map((t) => ({ name: String(t.name), description: optionalText(t.description, 200) }));
    if (tools.length) {
      await withMutationLock(() => writeCustomSkills(customSkills().map((x) => (x.id === s.id ? { ...x, tools } : x))));
    }
    return { ok: true, tookMs: Date.now() - started, tools, message: `Endpoint reachable; ${tools.length} tool(s) discovered.` };
  } catch (err) {
    return {
      ok: false,
      tookMs: Date.now() - started,
      code: err instanceof HttpError ? err.code : "MCP_FAILED",
      message: err instanceof Error ? err.message : "MCP skill test failed."
    };
  }
}


export const createMcpSkill = (...args) => withMutationLock(() => createMcpSkillInternal(...args));
export const updateMcpSkill = (...args) => withMutationLock(() => updateMcpSkillInternal(...args));
export const deleteMcpSkill = (...args) => withMutationLock(() => deleteMcpSkillInternal(...args));

export function exportMcpSkillsSnapshot() {
  return exportMcpSkillsState(customSkills());
}

export async function restoreMcpSkillsSnapshot(snapshot) {
  if (!Array.isArray(snapshot)) throw new HttpError(400, "INVALID_MCP_BACKUP", "MCP skills backup must be an array.");
  await withMutationLock(() => writeCustomSkills(snapshot));
  return { count: snapshot.length };
}
