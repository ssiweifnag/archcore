// Admin module: system log viewer (ring buffer) — newest entries first.

import { requireOwnerRuntime } from "../auth-runtime.mjs";
import { HttpError } from "../util.mjs";
import { log, LOG_LEVELS, queryLogs, logStats, clearLogs, LOG_CAPACITY } from "../log.mjs";

export const logsModule = {
  id: "logs",
  title: { zh: "系統日誌", en: "System logs" },
  description: {
    zh: "檢視最近的系統日誌（結構化 ring buffer），支援依級別與類別篩選、關鍵字搜尋與清空。記錄永遠不會包含密鑰或金鑰。",
    en: "Browse the recent structured ring buffer, with filtering by level and category, keyword search and clearing. Secrets and keys are never logged."
  },
  register(router) {
    router.get("/api/admin/logs", async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      const level = ctx.query.get("level") || "";
      const category = ctx.query.get("category") || "";
      const q = ctx.query.get("q") || "";
      const limit = Number.parseInt(ctx.query.get("limit") || "200", 10);
      if (level && !LOG_LEVELS.includes(level)) {
        throw new HttpError(400, "INVALID_LOG_LEVEL", `Level must be one of ${LOG_LEVELS.join(", ")}.`);
      }
      const items = queryLogs({ level, category, q, limit });
      return { success: true, items, stats: logStats(), capacity: LOG_CAPACITY, levels: LOG_LEVELS };
    });

    router.post("/api/admin/logs/clear", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const cleared = clearLogs();
      log.info("audit", `logs cleared by ${owner.username}`, { cleared, by: owner.username });
      return { success: true, cleared };
    });
  }
};
