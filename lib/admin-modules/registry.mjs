// Admin console module registry.
// Each module describes one section of the owner dashboard and may register its own
// API routes. To add a future admin feature, create lib/admin-modules/<name>-module.mjs
// exporting { id, title:{zh,en}, description:{zh,en}, register(router) } and list it in
// ./index.mjs — the dashboard discovers it through GET /api/admin/modules.

import { requireOwnerRuntime } from "../auth-runtime.mjs";

const modules = [];
const ID_RE = /^[a-z][a-z0-9_-]{1,31}$/;

export function registerAdminModule(def) {
  if (!def || typeof def !== "object") throw new Error("Admin module definition must be an object.");
  if (typeof def.id !== "string" || !ID_RE.test(def.id)) throw new Error(`Invalid admin module id: ${def && def.id}`);
  if (!def.title || !def.title.zh || !def.title.en || !def.description || !def.description.zh || !def.description.en) {
    throw new Error(`Admin module "${def.id}" needs a bilingual title and description.`);
  }
  if (modules.some((m) => m.id === def.id)) throw new Error(`Duplicate admin module id: ${def.id}`);
  const mod = Object.freeze({ state: "active", ...def });
  modules.push(mod);
  return mod;
}

export function listAdminModules() {
  return modules.map((m, i) => ({
    id: m.id,
    order: i,
    title: m.title,
    description: m.description,
    state: m.state,
    hasRoutes: typeof m.register === "function"
  }));
}

export function registerAdminModuleRoutes(router) {
  for (const m of modules) {
    if (typeof m.register === "function") m.register(router);
  }
  router.get("/api/admin/modules", async (ctx) => {
    await requireOwnerRuntime(ctx.req);
    return { success: true, modules: listAdminModules() };
  });
}
