// Assembles every API route module onto one router.

import { registerPublic } from "./routes/public.mjs";
import { registerAuth } from "./routes/auth.mjs";
import { registerSearch } from "./routes/search.mjs";
import { registerPlanning } from "./routes/planning.mjs";
import { registerAgents } from "./routes/agents.mjs";
import { registerFcu } from "./routes/fcu.mjs";
import { registerSite } from "./routes/site.mjs";
import { registerMcp } from "./routes/mcp.mjs";
import { registerAdmin } from "./routes/admin.mjs";
import { registerAdminModuleRoutes } from "./admin-modules/index.mjs";

export function registerRoutes(router) {
  registerPublic(router);
  registerAuth(router);
  registerSearch(router);
  registerPlanning(router);
  registerAgents(router);
  registerFcu(router);
  registerSite(router);
  registerMcp(router);
  registerAdmin(router);
  registerAdminModuleRoutes(router);
  return router;
}
