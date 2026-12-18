// Admin module: user management (list, disable/enable, reset password, delete).
// Owner-only; owners cannot disable each other and cannot act on their own account
// through these endpoints. Password resets revoke outstanding sessions by bumping
// tokenVersion (see lib/auth.mjs signToken / verifyToken).

import { readJson } from "../http.mjs";
import { HttpError } from "../util.mjs";
import {
  requireOwnerRuntime, adminListUsersRuntime, adminSetDisabledRuntime,
  adminSetPasswordRuntime, adminDeleteUserRuntime
} from "../auth-runtime.mjs";
import { log } from "../log.mjs";

export const usersModule = {
  id: "users",
  title: { zh: "使用者管理", en: "Users" },
  description: {
    zh: "檢視所有已註冊使用者，停用／啟用帳號、重設密碼或刪除帳號。所有動作皆僅限管理員，並寫入系統日誌。",
    en: "List registered users, disable or enable accounts, reset passwords and delete accounts. Administrator only; every action is logged."
  },
  register(router) {
    router.get("/api/admin/users", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const q = ctx.query.get("q") || "";
      const role = ctx.query.get("role") || "";
      return { success: true, ...await adminListUsersRuntime({ q, role }) };
    });

    router.patch("/api/admin/users/:id/disable", async async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const body = await readJson(ctx.req);
      if (body.disabled === undefined) {
        throw new HttpError(400, "INVALID_USER_PATCH", "Provide { disabled: true | false }.");
      }
      const user = await adminSetDisabledRuntime(ctx.params.id, Boolean(body.disabled), owner);
      log.info("audit", `user ${body.disabled ? "disabled" : "enabled"}: ${user.username}`, { by: owner.username, id: user.id });
      return { success: true, item: user };
    });

    router.patch("/api/admin/users/:id/password", async async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const body = await readJson(ctx.req);
      const result = await adminSetPasswordRuntime(ctx.params.id, body.password, owner);
      log.info("audit", `password reset: ${result.item.username}`, { by: owner.username, id: result.item.id, self: owner.id === ctx.params.id });
      return { success: true, item: result.item, token: result.token };
    });

    router.delete("/api/admin/users/:id", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const result = await adminDeleteUserRuntime(ctx.params.id, owner);
      log.info("audit", `user deleted: ${result.username}`, { by: owner.username, id: result.id });
      return { success: true, id: result.id };
    });
  }
};
