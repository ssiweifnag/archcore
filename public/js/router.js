// Hash router: "#/path?query" → matched route handler.

const routes = [];
let notFoundHandler = null;
let renderer = null;
let cleanup = null;
let currentCtx = null;

export function route(pattern, handler, meta = {}) {
  routes.push({ pattern, segs: pattern.split("/").filter(Boolean), handler, meta });
}

// Registers a route whose view module is imported on first visit (code splitting).
// The loaded module is expected to call route(pattern, handler, meta) itself;
// until then `meta` here drives the shell (auth/owner guards, dark mode, title).
export function lazyRoute(pattern, loader, meta = {}) {
  const entry = { pattern, segs: pattern.split("/").filter(Boolean), meta, lazy: true, handler: null };
  entry.handler = async (ctx) => {
    try {
      await loader();
    } catch (err) {
      console.error("[router] lazy view failed to load:", pattern, err);
      throw err;
    }
    const real = routes.find((r) => r !== entry && !r.lazy && r.pattern === pattern);
    if (!real) throw new Error(`lazy route ${pattern} did not register a handler`);
    return real.handler(ctx);
  };
  routes.push(entry);
}

export function setNotFound(handler) { notFoundHandler = handler; }

export function parseHash(hash = location.hash) {
  const raw = String(hash || "").replace(/^#/, "") || "/";
  const qi = raw.indexOf("?");
  const pathPart = qi >= 0 ? raw.slice(0, qi) : raw;
  const queryPart = qi >= 0 ? raw.slice(qi + 1) : "";
  let path = pathPart || "/";
  if (!path.startsWith("/")) path = "/" + path;
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return { path, query: new URLSearchParams(queryPart) };
}

export function buildHash(path, query) {
  const qs = new URLSearchParams();
  if (query instanceof URLSearchParams) {
    query.forEach((v, k) => { if (v !== "" && v !== null && v !== undefined) qs.append(k, v); });
  } else if (query && typeof query === "object") {
    for (const [k, v] of Object.entries(query)) {
      if (v === null || v === undefined || v === "" || v === false) continue;
      if (Array.isArray(v)) { if (v.length) qs.set(k, v.join(",")); } else qs.set(k, String(v));
    }
  }
  const s = qs.toString();
  return s ? `${path}?${s}` : path;
}

export function matchRoute(path) {
  const parts = path.split("/").filter(Boolean);
  for (const r of routes) {
    if (r.segs.length !== parts.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < r.segs.length; i += 1) {
      const seg = r.segs[i];
      if (seg.startsWith(":")) {
        try { params[seg.slice(1)] = decodeURIComponent(parts[i]); } catch { params[seg.slice(1)] = parts[i]; }
      } else if (seg !== parts[i]) { ok = false; break; }
    }
    if (ok) return { route: r, params };
  }
  return null;
}

export function navigate(path, { replace = false } = {}) {
  const target = "#" + path;
  if (location.hash === target) { run(false, true); return; }
  if (replace) {
    history.replaceState(null, "", target);
    run(false, true);
  } else {
    location.hash = target;
  }
}

export function startRouter(render) {
  renderer = render;
  window.addEventListener("hashchange", () => run(false, false));
  run(false, false);
}

export function rerender() { run(false, true); }

export function getCurrent() { return currentCtx; }

export function activePath() { return parseHash().path; }

async function run(_evt, force) {
  const { path, query } = parseHash();
  const matched = matchRoute(path);
  if (cleanup) {
    try { cleanup(); } catch (err) { console.error("[router] cleanup failed:", err); }
    cleanup = null;
  }
  currentCtx = {
    path, query,
    params: matched ? matched.params : {},
    meta: matched ? matched.route.meta : {},
    handler: matched ? matched.route.handler : notFoundHandler
  };
  if (!renderer) return;
  try {
    const c = await renderer(currentCtx, { isRefresh: force });
    cleanup = typeof c === "function" ? c : null;
  } catch (err) {
    console.error("[router] render failed:", err);
  }
}
