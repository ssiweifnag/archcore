// Admin module: quarterly construction market rates (EST reference table).
// The built-in 115-item table ships in data/cost-rates.mjs; the owner edits
// prices and quarter metadata here, persisted in <ARCHCORE_DATA_DIR>/cost_rates.json.

import { readJson } from "../http.mjs";
import { requireOwner } from "../auth.mjs";
import { costRatesPayload, updateCostMeta, updateCostItem, rollCostQuarter, resetCostRates } from "../cost-rates.mjs";

export const costsModule = {
  id: "costs",
  title: { zh: "造價行情", en: "Cost rates" },
  description: {
    zh: "維護工程市場行情表（結構體／裝修／機電共 115 項）：編輯各項單價區間與備註、更新季度名稱與資料日期，並以「開始新季度」把本季價格滾入上季欄位。公開估價頁即時引用。",
    en: "Maintain the construction market-rate table (structural / finishing / MEP, 115 items): edit price ranges and notes, update the quarter label and survey date, and roll the current quarter into the previous column when a new quarter starts. The public estimate page reads it live."
  },
  register(router) {
    router.get("/api/admin/costs", (ctx) => {
      requireOwner(ctx.req);
      return { success: true, ...costRatesPayload() };
    });

    router.patch("/api/admin/costs/meta", async (ctx) => {
      const owner = requireOwner(ctx.req);
      const body = await readJson(ctx.req);
      return { success: true, ...updateCostMeta(body, { by: owner.username }) };
    });

    router.patch("/api/admin/costs/items/:id", async (ctx) => {
      const owner = requireOwner(ctx.req);
      const body = await readJson(ctx.req);
      return { success: true, ...updateCostItem(ctx.params.id, body, { by: owner.username }) };
    });

    router.post("/api/admin/costs/roll", async (ctx) => {
      const owner = requireOwner(ctx.req);
      const body = await readJson(ctx.req);
      return { success: true, ...rollCostQuarter(body, { by: owner.username }) };
    });

    router.post("/api/admin/costs/reset", (ctx) => {
      const owner = requireOwner(ctx.req);
      return { success: true, ...resetCostRates({ by: owner.username }) };
    });
  }
};
