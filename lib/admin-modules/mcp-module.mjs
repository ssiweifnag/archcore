// Admin module: MCP skills plug-in registry (built-in skills + external HTTP MCP endpoints).

import { readJson } from "../http.mjs";
import { requireOwnerRuntime } from "../auth-runtime.mjs";
import {
  adminMcpSkills, publicMcpSkills, createMcpSkill, updateMcpSkill, deleteMcpSkill,
  testMcpSkill, mcpStats, MCP_LIMITS
} from "../mcp-skills.mjs";
import { log } from "../log.mjs";

export const mcpModule = {
  id: "mcp",
  title: { zh: "MCP 技能", en: "MCP skills" },
  description: {
    zh: "外掛 MCP（Model Context Protocol）技能：內建逢甲建築學院資料與案例庫檢索，並可註冊外部 HTTP MCP 端點（JSON-RPC tools/list、tools/call），讓 AI 智能體呼叫更多工具。",
    en: "Plug in MCP (Model Context Protocol) skills: built-in skills cover FCU architecture data and the case library, and external HTTP MCP endpoints (JSON-RPC tools/list, tools/call) can be registered so agents can call more tools."
  },
  register(router) {
    const payload = () => ({ skills: adminMcpSkills(), publicSkills: publicMcpSkills(), stats: mcpStats(), limits: MCP_LIMITS });

    router.get("/api/admin/mcp", async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      return { success: true, ...payload() };
    });

    router.post("/api/admin/mcp/skills", async async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const body = await readJson(ctx.req);
      const created = createMcpSkill(body, owner.username);
      log.info("audit", `mcp skill added: ${created.id}`, { by: owner.username });
      const out = payload();
      return { success: true, item: out.skills.find((s) => s.id === created.id), ...out };
    });

    router.patch("/api/admin/mcp/skills/:id", async async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const body = await readJson(ctx.req);
      const updated = updateMcpSkill(ctx.params.id, body, owner.username);
      log.info("audit", `mcp skill updated: ${updated.id}`, { by: owner.username, enabled: updated.enabled });
      const out = payload();
      return { success: true, item: out.skills.find((s) => s.id === updated.id), ...out };
    });

    router.delete("/api/admin/mcp/skills/:id", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const result = deleteMcpSkill(ctx.params.id);
      log.info("audit", `mcp skill removed: ${result.id}`, { by: owner.username });
      return { success: true, id: result.id, ...payload() };
    });

    router.post("/api/admin/mcp/skills/:id/test", async async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      return { success: true, result: await testMcpSkill(ctx.params.id) };
    });
  }
};
