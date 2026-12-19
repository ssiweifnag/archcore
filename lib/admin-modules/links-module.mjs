// Admin module: external links shown on the public About page.

import { readJson } from "../http.mjs";
import { requireOwnerRuntime } from "../auth-runtime.mjs";
import { listLinks, createLink, updateLink, deleteLink } from "../links.mjs";

export const linksModule = {
  id: "links",
  title: { zh: "外部連結", en: "External links" },
  description: {
    zh: "管理顯示於「關於平台」頁面的外部資源連結：新增、編輯、啟用／停用、排序與刪除（僅接受 http/https 網址）。",
    en: "Manage the external resources shown on the About page: add, edit, enable/disable, reorder and delete links (http/https URLs only)."
  },
  register(router) {
    router.get("/api/admin/links", async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      return { success: true, items: listLinks() };
    });

    router.post("/api/admin/links", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const body = await readJson(ctx.req);
      const item = await createLink(body, { by: owner.username });
      return { success: true, item, items: listLinks() };
    });

    router.patch("/api/admin/links/:id", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const body = await readJson(ctx.req);
      const item = await updateLink(ctx.params.id, body, { by: owner.username });
      return { success: true, item, items: listLinks() };
    });

    router.delete("/api/admin/links/:id", async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      const res = await deleteLink(ctx.params.id);
      return { success: true, id: res.id, items: listLinks() };
    });
  }
};
