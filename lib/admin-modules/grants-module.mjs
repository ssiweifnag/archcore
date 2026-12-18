// Admin module: credit grants. A grant adds real credits to a user's balance
// immediately; deleting a grant record reverses the same amount.

import { readJson } from "../http.mjs";
import { HttpError } from "../util.mjs";
import {
  requireOwnerRuntime, findUserByUsernameRuntime, listGrantsRuntime,
  createGrantRuntime, deleteGrantRuntime
} from "../auth-runtime.mjs";
import { GRANT_LIMITS } from "../credit-grants.mjs";
import { log } from "../log.mjs";

export const grantsModule = {
  id: "grants",
  title: { zh: "積分發放", en: "Credit grants" },
  description: {
    zh: "發放積分給指定使用者：發放後立即計入餘額並記錄於清單（對象、數量、備註、操作者）；刪除紀錄會扣回同額積分。",
    en: "Grant credits to a chosen user: the amount is added to their balance immediately and recorded in the list (recipient, amount, note, operator); deleting a record reverses the same amount."
  },
  register(router) {
    router.get("/api/admin/credits/grants", async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      return { success: true, ...await listGrantsRuntime(ctx.query.get("limit") || 100), limits: GRANT_LIMITS };
    });

    router.post("/api/admin/credits/grants", async async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const body = await readJson(ctx.req);
      const user = await findUserByUsernameRuntime(body.username);
      if (!user) throw new HttpError(404, "USER_NOT_FOUND", "User not found.");
      const item = await createGrantRuntime(body, { by: owner.username, user });
      log.info("audit", `credit grant applied: ${item.username} +${item.amount} (balance ${item.balanceAfter})`, { by: owner.username, id: item.id });
      return { success: true, item, balance: item.balanceAfter, ...await listGrantsRuntime(), limits: GRANT_LIMITS };
    });

    router.delete("/api/admin/credits/grants/:id", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const result = await deleteGrantRuntime(ctx.params.id, { by: owner.username });
      log.info("audit", `credit grant removed by ${owner.username}`, { id: result.id, balance: result.balance });
      return { success: true, id: result.id, balance: result.balance, ...await listGrantsRuntime(), limits: GRANT_LIMITS };
    });
  }
};
