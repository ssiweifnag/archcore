// Admin module: NVIDIA model integration — status, connectivity test, model list
// and dashboard-managed API key / model / endpoint settings.

import { readJson } from "../http.mjs";
import { requireOwnerRuntime } from "../auth-runtime.mjs";
import { nvidiaStatus, testNvidiaConnection, listNvidiaModels } from "../nvidia.mjs";
import { updateNvidiaSettings } from "../runtime-settings.mjs";

export const nvidiaModule = {
  id: "nvidia",
  title: { zh: "NVIDIA 模型", en: "NVIDIA model" },
  description: {
    zh: "在後台直接設定 NVIDIA API 金鑰、模型與端點（覆寫環境變數、免重啟），並可測試連線與取得可用模型清單；未設定或失敗時自動改用本地引擎。",
    en: "Set the NVIDIA API key, model and endpoint directly in the dashboard (overrides environment variables, no restart) and test the connection or list available models; falls back to the local engines when unset or failing."
  },
  register(router) {
    router.get("/api/admin/ai/status", async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      return { success: true, status: nvidiaStatus() };
    });

    router.post("/api/admin/ai/test", async async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      await readJson(ctx.req);
      return { success: true, result: await testNvidiaConnection() };
    });

    router.get("/api/admin/ai/models", async async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      return { success: true, ...(await listNvidiaModels()) };
    });

    router.patch("/api/admin/ai/settings", async async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const body = await readJson(ctx.req);
      const saved = updateNvidiaSettings(body, owner.username);
      // Never log the key itself — only whether one is stored.
      console.log(`[admin] NVIDIA settings updated by ${owner.username}: key=${saved.hasAdminKey ? "set" : "cleared"}, model=${saved.model || "(default)"}, baseUrl=${saved.baseUrl ? "custom" : "(default)"}`);
      return { success: true, status: nvidiaStatus(), saved };
    });
  }
};
