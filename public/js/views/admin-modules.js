// Admin panel: registered admin modules — overview of every module the server exposes
// through GET /api/admin/modules and a short guide for adding future modules.

import { addDict, t, getLang } from "../i18n.js";
import { h } from "../ui.js";
import { get } from "../api.js";

addDict({
  zh: {
    "ad.mod.title": "功能模組",
    "ad.mod.desc": "後台由可擴充的模組註冊機制組成：每個模組可自帶 API 路由與前端面板，未來新增功能只需新增一個模組檔案並登記即可，後台會自動出現對應分頁。",
    "ad.mod.count": "已註冊 {n} 個模組",
    "ad.mod.active": "啟用中",
    "ad.mod.routesYes": "含 API 路由",
    "ad.mod.routesNo": "無 API 路由",
    "ad.mod.guideTitle": "如何新增後台功能",
    "ad.mod.step1": "在 lib/admin-modules/ 新增 <名稱>-module.mjs，匯出 id、雙語 title 與 description，以及選用的 register(router) 來掛載 /api/admin/… 路由（路由內以 requireOwner 保護）。",
    "ad.mod.step2": "在 lib/admin-modules/index.mjs 的模組清單中加入它；後端會自動註冊路由，並透過 GET /api/admin/modules 回傳給後台。",
    "ad.mod.step3": "若要專屬介面，在 public/js/views/ 新增面板檔並登錄到 admin.js 的 PANELS 對應表；未登錄的新模組會自動顯示通用資訊分頁，仍可正常使用其 API。",
    "ad.mod.snippetTitle": "範例：lib/admin-modules/reports-module.mjs",
    "ad.mod.generic": "此模組已在後端註冊，但尚未提供專屬前端面板。你可以在 public/js/views/admin.js 的 PANELS 對應表中加入它的面板。",
    "ad.mod.backendNote": "前端的通用分頁清單（modules）僅供檢視註冊狀況與開發指引，不會出現在後端模組清單中。"
  },
  en: {
    "ad.mod.title": "Feature modules",
    "ad.mod.desc": "The admin console is built from an extensible module registry: each module can ship its own API routes and front-end panel. To add a future feature, create one module file and register it — a matching tab appears in the dashboard automatically.",
    "ad.mod.count": "{n} module|modules registered",
    "ad.mod.active": "Active",
    "ad.mod.routesYes": "Has API routes",
    "ad.mod.routesNo": "No API routes",
    "ad.mod.guideTitle": "How to add a dashboard feature",
    "ad.mod.step1": "Create <name>-module.mjs in lib/admin-modules/ exporting id, a bilingual title and description, and an optional register(router) that mounts /api/admin/… routes (guard each with requireOwner).",
    "ad.mod.step2": "Add it to the module list in lib/admin-modules/index.mjs. The server registers its routes automatically and returns it from GET /api/admin/modules.",
    "ad.mod.step3": "For a dedicated UI, add a panel file in public/js/views/ and map it in the PANELS table of admin.js. Modules without a mapped panel still get a generic tab and their API keeps working.",
    "ad.mod.snippetTitle": "Example: lib/admin-modules/reports-module.mjs",
    "ad.mod.generic": "This module is registered on the server but has no dedicated front-end panel yet. Add one to the PANELS table in public/js/views/admin.js.",
    "ad.mod.backendNote": "The built-in “modules” tab is front-end only (registry overview and developer guide); it is not part of the server module list."
  }
});

const SNIPPET = [
  "// lib/admin-modules/reports-module.mjs",
  'import { requireOwner } from "../auth.mjs";',
  'import { readJson } from "../http.mjs";',
  "",
  "export const reportsModule = {",
  '  id: "reports",',
  '  title: { zh: "報表", en: "Reports" },',
  '  description: { zh: "自訂報表。", en: "Custom reports." },',
  "  register(router) {",
  '    router.get("/api/admin/reports", (ctx) => {',
  "      requireOwner(ctx.req);",
  "      return { success: true, items: [] };",
  "    });",
  '    router.post("/api/admin/reports", async (ctx) => {',
  "      requireOwner(ctx.req);",
  "      const body = await readJson(ctx.req);",
  "      return { success: true, received: body };",
  "    });",
  "  }",
  "};",
  "",
  "// Then add `reportsModule` to the list in lib/admin-modules/index.mjs."
].join("\n");

export function loadModules(st) {
  return get("/api/admin/modules").then((d) => { st.modules = d.modules || []; });
}

export function createModulesPanel(ctx) {
  const { st } = ctx;
  const en = getLang() === "en";

  function renderModuleCard(m) {
    const title = en ? m.title.en : m.title.zh;
    const desc = en ? m.description.en : m.description.zh;
    return h("article", { class: "module-card" },
      h("div", { class: "module-card-head" },
        h("h3", null, title),
        h("span", { class: "badge badge-ok" }, t("ad.mod.active"))),
      h("span", { class: "mono tiny muted" }, m.id),
      h("p", { class: "module-desc" }, desc),
      h("div", { class: "module-badges" },
        h("span", { class: `badge ${m.hasRoutes ? "badge-info" : ""}` }, t(m.hasRoutes ? "ad.mod.routesYes" : "ad.mod.routesNo"))));
  }

  return {
    render() {
      const mods = st.modules || [];
      return h("div", { class: "admin-stack" },
        h("section", { class: "card card-pad" },
          h("div", { class: "auto-head" },
            h("div", null,
              h("h2", { class: "panel-title mb-0" }, t("ad.mod.title")),
              h("p", { class: "tiny muted auto-desc" }, t("ad.mod.desc"))),
            h("span", { class: "badge badge-info" }, t("ad.mod.count", { n: mods.length }))),
          h("div", { class: "module-grid" }, mods.map(renderModuleCard)),
          h("p", { class: "tiny muted auto-every" }, t("ad.mod.backendNote"))),
        h("section", { class: "card card-pad" },
          h("h2", { class: "panel-title" }, t("ad.mod.guideTitle")),
          h("ol", { class: "about-list" },
            h("li", null, t("ad.mod.step1")),
            h("li", null, t("ad.mod.step2")),
            h("li", null, t("ad.mod.step3"))),
          h("h3", { class: "auto-sub" }, t("ad.mod.snippetTitle")),
          h("pre", { class: "admin-code", tabindex: "0" }, h("code", null, SNIPPET))));
    }
  };
}
