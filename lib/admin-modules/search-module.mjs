// Admin module: web search provider used by the "research a case" feature.
// Keyless providers (DuckDuckGo, Wikipedia) work with no API key at all.

import { readJson } from "../http.mjs";
import { requireOwnerRuntime } from "../auth-runtime.mjs";
import { searchStatus, updateSearchSettings, testSearch } from "../websearch.mjs";

export const searchModule = {
  id: "search",
  title: { zh: "網路搜尋", en: "Web search" },
  description: {
    zh: "選擇網路搜尋服務：DuckDuckGo 與 Wikipedia 免金鑰即可使用（未設定時預設 DuckDuckGo）；也可改用 Tavily、Brave、Serper 或 Bing 並儲存金鑰（只寫不讀）。",
    en: "Choose the web search provider: DuckDuckGo and Wikipedia work without any key (DuckDuckGo is the default when nothing is configured); or switch to Tavily, Brave, Serper or Bing and store a key (write-only)."
  },
  register(router) {
    router.get("/api/admin/search", async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      return { success: true, status: searchStatus() };
    });

    router.patch("/api/admin/search/settings", async async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const body = await readJson(ctx.req);
      const status = updateSearchSettings(body, owner.username);
      // Never log the key itself — only whether one is stored.
      console.log(`[admin] search settings updated by ${owner.username}: provider=${status.provider || "(none)"}, key=${status.keySource === "admin" ? "set" : status.keySource}, baseUrl=${status.baseUrl ? "custom" : "(default)"}`);
      return { success: true, status };
    });

    router.post("/api/admin/search/test", async async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      let query = "";
      try {
        const body = await readJson(ctx.req);
        query = typeof body.query === "string" ? body.query : "";
      } catch { /* empty body is fine — use the default test query */ }
      return { success: true, result: await testSearch(query) };
    });
  }
};
