// Admin module: credit prices deducted from user balances on each AI action.

import { readJson } from "../http.mjs";
import { requireOwnerRuntime } from "../auth-runtime.mjs";
import { creditCostsView, updateCreditCosts, resetCreditCosts, SIGNUP_BONUS } from "../credits.mjs";

export const creditsModule = {
  id: "credits",
  title: { zh: "積分定價", en: "Credits" },
  description: {
    zh: `設定各項 AI 操作的積分價格（0–999）：使用者呼叫功能時依價格扣點，0 表示免費；新註冊帳號贈送 ${SIGNUP_BONUS} 積分。免重啟即時生效，並可一鍵還原預設值。`,
    en: `Set the credit price of each AI action (0–999): users are charged that amount when the action runs and 0 means free; new accounts receive ${SIGNUP_BONUS} credits on registration. Changes apply immediately without a restart and can be reset to defaults.`
  },
  register(router) {
    router.get("/api/admin/credits", async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      return { success: true, ...creditCostsView(), signupBonus: SIGNUP_BONUS };
    });

    router.patch("/api/admin/credits", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const body = await readJson(ctx.req);
      const view = await updateCreditCosts(body, owner.username);
      console.log(`[admin] credit costs updated by ${owner.username}`);
      return { success: true, ...view };
    });

    router.post("/api/admin/credits/reset", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const view = await resetCreditCosts(owner.username);
      console.log(`[admin] credit costs reset by ${owner.username}`);
      return { success: true, ...view };
    });
  }
};
