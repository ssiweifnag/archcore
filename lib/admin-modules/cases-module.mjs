// Admin module: case data — automatic growth from the curated pool, owner-added
// custom cases and removal of custom cases.

import { readJson } from "../http.mjs";
import { requireOwnerRuntime } from "../auth-runtime.mjs";
import { LIBRARY } from "../library.mjs";
import { autoCaseStatus, autoAddBatch } from "../case-autogen.mjs";
import { addCustomCase, removeCustomCase, customCaseStatus, caseSchema } from "../custom-cases.mjs";
import { researchCase } from "../case-research.mjs";

export const casesModule = {
  id: "cases",
  title: { zh: "資料管理", en: "Data" },
  description: {
    zh: "從精選擴充池自動或手動新增案例，並可自行新增自訂案例（立即納入檢索、歷史問答與全球圖譜）或移除自訂案例。",
    en: "Grow the library from the curated pool on demand, add your own custom cases (indexed immediately for retrieval, history Q&A and the atlas) and remove custom cases."
  },
  register(router) {
    // Automatic case growth: status + owner-triggered batch add.
    router.get("/api/admin/cases/auto", async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      return { success: true, status: await autoCaseStatus() };
    });

    router.post("/api/admin/cases/auto", async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      const body = await readJson(ctx.req);
      const added = await autoAddBatch(Number(body.count ?? 1));
      return { success: true, added, status: await autoCaseStatus() };
    });

    // Research a case by name: web search + optional AI extraction, returned as a
    // draft for the form above. Nothing is saved until the owner submits.
    router.post("/api/admin/cases/research", async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      const body = await readJson(ctx.req);
      const res = await researchCase(body);
      return { success: true, ...res };
    });

    // Custom (owner-authored) cases.
    router.get("/api/admin/cases/custom", async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      return { success: true, ...await customCaseStatus(), schema: caseSchema() };
    });

    router.post("/api/admin/cases/custom", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const body = await readJson(ctx.req);
      const res = await addCustomCase(body, { by: owner.username });
      return { success: true, id: res.id, total: LIBRARY.length, ...await customCaseStatus() };
    });

    router.delete("/api/admin/cases/custom/:id", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const res = await removeCustomCase(ctx.params.id, { by: owner.username });
      return { success: true, id: res.id, ...await customCaseStatus() };
    });
  }
};
