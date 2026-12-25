// Built-in admin console modules, in dashboard tab order.
// Add new modules here: create ./<name>-module.mjs and append it to the list below.

import { registerAdminModule } from "./registry.mjs";
import { casesModule } from "./cases-module.mjs";
import { linksModule } from "./links-module.mjs";
import { nvidiaModule } from "./nvidia-module.mjs";
import { creditsModule } from "./credits-module.mjs";
import { searchModule } from "./search-module.mjs";
import { mcpModule } from "./mcp-module.mjs";
import { coursesModule } from "./courses-module.mjs";
import { costsModule } from "./costs-module.mjs";
import { usersModule } from "./users-module.mjs";
import { grantsModule } from "./grants-module.mjs";
import { logsModule } from "./logs-module.mjs";
import { backupModule } from "./backup-module.mjs";

const overviewModule = {
  id: "overview",
  title: { zh: "總覽", en: "Overview" },
  description: {
    zh: "站點流量、互動事件、用戶成長與熱門內容的即時總覽。",
    en: "Live overview of traffic, interaction events, user growth and top content."
  }
};

const feedbackModule = {
  id: "feedback",
  title: { zh: "意見回饋", en: "Feedback" },
  description: {
    zh: "檢視、標記與備註使用者回饋（待處理／已處理／已忽略）。",
    en: "Review, triage and annotate user feedback (pending / resolved / ignored)."
  }
};

for (const mod of [overviewModule, casesModule, linksModule, nvidiaModule, creditsModule, searchModule, mcpModule, coursesModule, costsModule, usersModule, grantsModule, logsModule, backupModule, feedbackModule]) {
  registerAdminModule(mod);
}

export { listAdminModules, registerAdminModuleRoutes } from "./registry.mjs";
