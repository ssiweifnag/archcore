// MCP skills routes: public catalog of enabled skills and authenticated tool invocation.

import { readJson, clientIp } from "../http.mjs";
import { HttpError } from "../util.mjs";
import { rateLimit } from "../ratelimit.mjs";
import { requireUserRuntime } from "../auth-runtime.mjs";
import { publicMcpSkills, invokeTool } from "../mcp-skills.mjs";

export function registerMcp(router) {
  router.get("/api/mcp/skills", () => ({ success: true, skills: publicMcpSkills() }));

  router.post("/api/mcp/skills/:id/tools/:tool/invoke", async (ctx) => {
    await requireUserRuntime(ctx.req);
    if (!rateLimit(clientIp(ctx.req), "mcp_invoke", 60, 60 * 1000)) {
      throw new HttpError(429, "RATE_LIMITED", "Too many MCP tool calls. Please slow down.");
    }
    let body = {};
    try { body = await readJson(ctx.req); } catch { body = {}; }
    const rawArgs = body && typeof body === "object" ? (body.arguments !== undefined ? body.arguments : body.args) : {};
    const out = await invokeTool(ctx.params.id, ctx.params.tool, rawArgs);
    return { success: true, ...out };
  });
}
