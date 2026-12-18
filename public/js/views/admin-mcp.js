// Admin panel: MCP skills — built-in skills (FCU data, case library) and
// external HTTP MCP endpoints (JSON-RPC 2.0: tools/list, tools/call).

import { addDict, t, pick, getLang, errText, colon } from "../i18n.js";
import { h, toast, fmtNum, confirmDialog } from "../ui.js";
import { get, post, patch, del } from "../api.js";
import { field } from "./admin-ui.js";

addDict({
  zh: {
    "ad.mcp.title": "MCP 技能",
    "ad.mcp.desc": "外掛 MCP（Model Context Protocol）技能：內建逢甲大學建築專業學院資料與案例庫檢索，並可註冊外部 HTTP MCP 端點（JSON-RPC tools/list、tools/call），讓 AI 智能體呼叫更多工具。",
    "ad.mcp.stat.total": "技能總數",
    "ad.mcp.stat.builtin": "內建技能",
    "ad.mcp.stat.custom": "外部技能",
    "ad.mcp.stat.tools": "工具總數",
    "ad.mcp.badge.builtin": "內建",
    "ad.mcp.badge.http": "外部 HTTP",
    "ad.mcp.on": "已啟用",
    "ad.mcp.off": "已停用",
    "ad.mcp.addTitle": "新增外部 MCP 技能",
    "ad.mcp.addDesc": "填入外部 MCP 伺服器的 HTTP 端點；端點必須是公開的 http(s) 位址，私有與本機位址預設會被拒絕。",
    "ad.mcp.id": "技能 ID *",
    "ad.mcp.idHint": "小寫英文字母開頭，可含數字、- 與 _，長度 2–41 字元，例如 fcu-library。",
    "ad.mcp.idPh": "例如 fcu-library",
    "ad.mcp.name": "名稱（中文）*",
    "ad.mcp.namePh": "例如 逢甲圖書館館藏",
    "ad.mcp.nameEn": "名稱（英文，選填）",
    "ad.mcp.nameEnPh": "e.g. FCU library catalogue",
    "ad.mcp.descZh": "說明（中文，選填）",
    "ad.mcp.descEn": "說明（英文，選填）",
    "ad.mcp.endpoint": "HTTP 端點（JSON-RPC 2.0）*",
    "ad.mcp.endpointPh": "https://mcp.example.com/rpc",
    "ad.mcp.endpointHint": "系統會以 POST 傳送 JSON-RPC 2.0 請求（tools/list、tools/call）；超時 15 秒。",
    "ad.mcp.tools": "工具名稱（選填）",
    "ad.mcp.toolsPh": "search_books, get_book",
    "ad.mcp.toolsHint": "以逗號或換行分隔；留空表示接受伺服器宣告的任何工具，也可新增後按「測試連線」自動探索。",
    "ad.mcp.enabled": "建立後立即啟用",
    "ad.mcp.submit": "新增技能",
    "ad.mcp.added": "已新增 MCP 技能：{id}",
    "ad.mcp.invalidId": "技能 ID 格式不符：需以小寫英文字母開頭，僅含小寫英文字母、數字、- 與 _，長度 2–41 字元。",
    "ad.mcp.invalidName": "請填寫技能名稱",
    "ad.mcp.invalidEndpoint": "請填寫以 http:// 或 https:// 開頭的端點",
    "ad.mcp.listTitle": "技能清單（{n}）",
    "ad.mcp.empty": "尚未有任何 MCP 技能",
    "ad.mcp.toolsLabel": "工具",
    "ad.mcp.noTools": "尚未宣告工具，可按「測試連線」自動探索",
    "ad.mcp.endpointLabel": "端點",
    "ad.mcp.updated": "更新於 {at}",
    "ad.mcp.test": "測試連線",
    "ad.mcp.testing": "測試中…",
    "ad.mcp.testOk": "連線成功：{ms} ms · 發現 {n} 個工具",
    "ad.mcp.testFail": "連線失敗：{msg}",
    "ad.mcp.enable": "啟用",
    "ad.mcp.disable": "停用",
    "ad.mcp.enabledToast": "已啟用技能：{id}",
    "ad.mcp.disabledToast": "已停用技能：{id}",
    "ad.mcp.del": "刪除",
    "ad.mcp.deleteConfirm": "確定要刪除外部 MCP 技能「{name}」嗎？刪除後其工具將無法再被呼叫。",
    "ad.mcp.deleted": "已刪除 MCP 技能",
    "ad.mcp.updatedToast": "已更新 MCP 技能",
    "ad.mcp.limitNote": "最多 {skills} 個外部技能，每個技能最多 {tools} 個工具。"
  },
  en: {
    "ad.mcp.title": "MCP skills",
    "ad.mcp.desc": "Plug in MCP (Model Context Protocol) skills: built-in skills cover Feng Chia University School of Architecture data and the case library, and external HTTP MCP endpoints (JSON-RPC tools/list, tools/call) can be registered so AI agents can call more tools.",
    "ad.mcp.stat.total": "Total skills",
    "ad.mcp.stat.builtin": "Built-in",
    "ad.mcp.stat.custom": "External",
    "ad.mcp.stat.tools": "Total tools",
    "ad.mcp.badge.builtin": "Built-in",
    "ad.mcp.badge.http": "External HTTP",
    "ad.mcp.on": "Enabled",
    "ad.mcp.off": "Disabled",
    "ad.mcp.addTitle": "Add external MCP skill",
    "ad.mcp.addDesc": "Enter the HTTP endpoint of an external MCP server; it must be a public http(s) address — private and loopback addresses are rejected by default.",
    "ad.mcp.id": "Skill ID *",
    "ad.mcp.idHint": "Starts with a lowercase letter, then lowercase letters, digits, - or _; 2–41 characters, e.g. fcu-library.",
    "ad.mcp.idPh": "e.g. fcu-library",
    "ad.mcp.name": "Name (Chinese) *",
    "ad.mcp.namePh": "e.g. FCU library catalogue",
    "ad.mcp.nameEn": "Name (English, optional)",
    "ad.mcp.nameEnPh": "e.g. FCU library catalogue",
    "ad.mcp.descZh": "Description (Chinese, optional)",
    "ad.mcp.descEn": "Description (English, optional)",
    "ad.mcp.endpoint": "HTTP endpoint (JSON-RPC 2.0) *",
    "ad.mcp.endpointPh": "https://mcp.example.com/rpc",
    "ad.mcp.endpointHint": "The server sends JSON-RPC 2.0 POST requests (tools/list, tools/call) with a 15 second timeout.",
    "ad.mcp.tools": "Tool names (optional)",
    "ad.mcp.toolsPh": "search_books, get_book",
    "ad.mcp.toolsHint": "Separate by commas or new lines; leave blank to accept any tool the server declares, or use “Test connection” after adding to discover them.",
    "ad.mcp.enabled": "Enable right after creating",
    "ad.mcp.submit": "Add skill",
    "ad.mcp.added": "MCP skill added: {id}",
    "ad.mcp.invalidId": "Invalid skill ID: start with a lowercase letter, use only lowercase letters, digits, - and _, length 2–41.",
    "ad.mcp.invalidName": "Enter a skill name",
    "ad.mcp.invalidEndpoint": "Enter an endpoint starting with http:// or https://",
    "ad.mcp.listTitle": "Skills ({n})",
    "ad.mcp.empty": "No MCP skills yet",
    "ad.mcp.toolsLabel": "Tools",
    "ad.mcp.noTools": "No tools declared yet — use “Test connection” to discover them",
    "ad.mcp.endpointLabel": "Endpoint",
    "ad.mcp.updated": "Updated {at}",
    "ad.mcp.test": "Test connection",
    "ad.mcp.testing": "Testing…",
    "ad.mcp.testOk": "Connected: {ms} ms · {n} tool|tools discovered",
    "ad.mcp.testFail": "Connection failed: {msg}",
    "ad.mcp.enable": "Enable",
    "ad.mcp.disable": "Disable",
    "ad.mcp.enabledToast": "Skill enabled: {id}",
    "ad.mcp.disabledToast": "Skill disabled: {id}",
    "ad.mcp.del": "Delete",
    "ad.mcp.deleteConfirm": "Delete the external MCP skill “{name}”? Its tools will no longer be callable.",
    "ad.mcp.deleted": "MCP skill deleted",
    "ad.mcp.updatedToast": "MCP skill updated",
    "ad.mcp.limitNote": "Up to {skills} external skills, each with at most {tools} tools."
  }
});

const ID_PATTERN = /^[a-z][a-z0-9_-]{1,40}$/;

function emptyDraft() {
  return { id: "", name: "", nameEn: "", description: "", descriptionEn: "", endpoint: "", tools: "", enabled: true };
}

// Loader: owner-only MCP registry; initialises the editable draft once.
export function loadMcp(st) {
  return get("/api/admin/mcp").then((d) => {
    st.mcp = { skills: d.skills || [], stats: d.stats || {}, limits: d.limits || {} };
  });
}

export function createMcpPanel(ctx) {
  const { st } = ctx;
  const applyPayload = (res) => {
    st.mcp = {
      skills: res.skills || [],
      stats: res.stats || (st.mcp && st.mcp.stats) || {},
      limits: res.limits || (st.mcp && st.mcp.limits) || {}
    };
  };
  const setDraft = (key, value) => { st.mcpDraft = { ...(st.mcpDraft || emptyDraft()), [key]: value }; };
  const tests = () => st.mcpTests || {};

  async function submit(ev) {
    ev.preventDefault();
    if (st.mcpBusy) return;
    const draft = st.mcpDraft || emptyDraft();
    const id = draft.id.trim().toLowerCase();
    const name = draft.name.trim();
    const endpoint = draft.endpoint.trim();
    if (!ID_PATTERN.test(id)) { toast(t("ad.mcp.invalidId"), "err", 3600); return; }
    if (!name) { toast(t("ad.mcp.invalidName"), "err", 2600); return; }
    if (!/^https?:\/\//i.test(endpoint)) { toast(t("ad.mcp.invalidEndpoint"), "err", 3200); return; }
    st.mcpBusy = true;
    ctx.rerender();
    try {
      const res = await post("/api/admin/mcp/skills", {
        id, name, nameEn: draft.nameEn.trim(), description: draft.description.trim(),
        descriptionEn: draft.descriptionEn.trim(), endpoint, tools: draft.tools, enabled: draft.enabled !== false
      });
      if (ctx.isDisposed()) return;
      applyPayload(res);
      toast(t("ad.mcp.added", { id }), "ok", 2600);
      st.mcpDraft = emptyDraft();
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3800);
    } finally {
      st.mcpBusy = false;
      ctx.rerender();
    }
  }

  async function toggle(skill) {
    if (st.mcpBusy) return;
    const next = !(skill.enabled !== false);
    st.mcpBusy = true;
    ctx.rerender();
    try {
      const res = await patch(`/api/admin/mcp/skills/${encodeURIComponent(skill.id)}`, { enabled: next });
      if (ctx.isDisposed()) return;
      applyPayload(res);
      toast(t(next ? "ad.mcp.enabledToast" : "ad.mcp.disabledToast", { id: skill.id }), "ok", 2200);
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3600);
    } finally {
      st.mcpBusy = false;
      ctx.rerender();
    }
  }

  async function test(skill) {
    if (st.mcpBusy) return;
    st.mcpBusy = true;
    st.mcpTesting = skill.id;
    ctx.rerender();
    try {
      const res = await post(`/api/admin/mcp/skills/${encodeURIComponent(skill.id)}/test`, {});
      if (ctx.isDisposed()) return;
      const r = res.result || { ok: false, code: "MCP_FAILED", message: "" };
      st.mcpTests = { ...tests(), [skill.id]: r };
      if (r.ok) toast(t("ad.mcp.testOk", { ms: fmtNum(r.tookMs || 0), n: (r.tools || []).length }), "ok", 2800);
      else toast(t("ad.mcp.testFail", { msg: r.message || pick("未知錯誤", "Unknown error") }), "err", 3600);
      if (!skill.builtin) {
        const fresh = await get("/api/admin/mcp");
        if (!ctx.isDisposed()) applyPayload(fresh);
      }
    } catch (err) {
      if (!ctx.isDisposed()) toast(t("ad.mcp.testFail", { msg: errText(err) }), "err", 3600);
    } finally {
      st.mcpBusy = false;
      st.mcpTesting = "";
      ctx.rerender();
    }
  }

  async function remove(skill) {
    const label = pick(skill.name, skill.nameEn || skill.name);
    const ok = await confirmDialog({
      title: t("ad.mcp.del"), message: t("ad.mcp.deleteConfirm", { name: label }),
      okLabel: t("ad.mcp.del"), cancelLabel: t("common.cancel"), danger: true
    });
    if (!ok || ctx.isDisposed()) return;
    try {
      const res = await del(`/api/admin/mcp/skills/${encodeURIComponent(skill.id)}`);
      if (ctx.isDisposed()) return;
      applyPayload(res);
      toast(t("ad.mcp.deleted"), "ok", 2200);
      ctx.rerender();
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3400);
    }
  }

  function renderStats(s, limits) {
    const stat = (label, value) => h("div", { class: "auto-stat" }, h("span", { class: "kpi-label" }, label), h("b", { class: "auto-stat-v" }, value));
    return h("section", { class: "card card-pad auto-card ai-card" },
      h("div", { class: "auto-head" },
        h("div", null,
          h("h2", { class: "panel-title mb-0" }, t("ad.mcp.title")),
          h("p", { class: "tiny muted auto-desc" }, t("ad.mcp.desc"))),
        h("div", { class: "auto-actions" }, h("span", { class: "badge badge-ok" }, `${fmtNum(s.enabled || 0)} / ${fmtNum(s.total || 0)}`))),
      h("div", { class: "auto-stats" },
        stat(t("ad.mcp.stat.total"), fmtNum(s.total || 0)),
        stat(t("ad.mcp.stat.builtin"), fmtNum(s.builtin || 0)),
        stat(t("ad.mcp.stat.custom"), fmtNum(s.custom || 0)),
        stat(t("ad.mcp.stat.tools"), fmtNum(s.tools || 0))),
      h("p", { class: "tiny muted auto-every" }, t("ad.mcp.limitNote", { skills: limits.maxSkills || "", tools: limits.maxTools || "" })));
  }

  function renderForm(draft, limits) {
    const busy = Boolean(st.mcpBusy);
    const text = (key, label, ph, hint, max, cls = "") => field(label, h("input", {
      class: cls ? `input ${cls}` : "input", type: "text", maxlength: String(max), placeholder: ph || "", value: draft[key] || "",
      onInput: (e) => setDraft(key, e.target.value)
    }), hint, "");
    return h("section", { class: "card card-pad" },
      h("div", { class: "auto-head" },
        h("div", null,
          h("h2", { class: "panel-title mb-0" }, t("ad.mcp.addTitle")),
          h("p", { class: "tiny muted auto-desc" }, t("ad.mcp.addDesc"))),
        h("span", { class: "badge badge-info" }, t("ad.mcp.limitNote", { skills: limits.maxSkills || "", tools: limits.maxTools || "" }))),
      h("form", { class: "admin-form", onSubmit: submit, novalidate: true },
        h("div", { class: "admin-form-grid" },
          text("id", t("ad.mcp.id"), t("ad.mcp.idPh"), t("ad.mcp.idHint"), 41, "mono"),
          text("name", t("ad.mcp.name"), t("ad.mcp.namePh"), "", 80),
          text("nameEn", t("ad.mcp.nameEn"), t("ad.mcp.nameEnPh"), "", 80),
          text("endpoint", t("ad.mcp.endpoint"), t("ad.mcp.endpointPh"), t("ad.mcp.endpointHint"), 500, "mono"),
          text("description", t("ad.mcp.descZh"), "", "", 400),
          text("descriptionEn", t("ad.mcp.descEn"), "", "", 400),
          field(t("ad.mcp.tools"), h("textarea", {
            class: "textarea mono", rows: "2", maxlength: "2000", placeholder: t("ad.mcp.toolsPh"), value: draft.tools || "",
            onInput: (e) => setDraft("tools", e.target.value)
          }), t("ad.mcp.toolsHint"), "admin-field-wide")),
        h("label", { class: "check" },
          h("input", { type: "checkbox", checked: draft.enabled !== false, onChange: (e) => setDraft("enabled", e.target.checked) }),
          h("span", null, t("ad.mcp.enabled"))),
        h("div", { class: "admin-form-actions" },
          h("button", { type: "submit", class: "btn btn-primary", disabled: busy }, t("ad.mcp.submit")))));
  }

  function renderToolChips(tools) {
    if (!tools || !tools.length) return h("span", { class: "tiny muted" }, t("ad.mcp.noTools"));
    return h("div", { class: "graph-chips" }, tools.map((tool) => h("span", { class: "chip mono", title: tool.description || "" }, tool.name)));
  }

  function renderCard(skill) {
    const label = pick(skill.name, skill.nameEn || skill.name);
    const enabled = skill.enabled !== false;
    const busy = Boolean(st.mcpBusy);
    const testing = st.mcpTesting === skill.id;
    const result = tests()[skill.id] || null;
    const actions = [];
    actions.push(h("button", { type: "button", class: "btn btn-sm btn-outline", disabled: busy, onClick: () => test(skill) }, testing ? t("ad.mcp.testing") : t("ad.mcp.test")));
    if (!skill.builtin) {
      actions.push(h("button", { type: "button", class: "btn btn-sm btn-outline", disabled: busy, onClick: () => toggle(skill) }, t(enabled ? "ad.mcp.disable" : "ad.mcp.enable")));
      actions.push(h("button", { type: "button", class: "btn btn-sm btn-danger-soft", disabled: busy, onClick: () => remove(skill) }, t("ad.mcp.del")));
    }
    return h("article", { class: `card card-pad mcp-card${enabled ? "" : " is-off"}` },
      h("div", { class: "auto-head" },
        h("div", null,
          h("h3", { class: "panel-title mb-0" }, label, " ", h("span", { class: "mono tiny muted" }, skill.id)),
          skill.description ? h("p", { class: "tiny muted auto-desc" }, pick(skill.description, skill.descriptionEn || skill.description)) : null),
        h("div", { class: "auto-actions" },
          h("span", { class: `badge ${skill.builtin ? "badge-info" : "badge-ok"}` }, t(skill.builtin ? "ad.mcp.badge.builtin" : "ad.mcp.badge.http")),
          h("span", { class: `badge ${enabled ? "badge-ok" : "badge"}` }, t(enabled ? "ad.mcp.on" : "ad.mcp.off")))),
      h("div", { class: "kv" },
        h("div", { class: "kv-row" },
          h("span", { class: "kv-k" }, t("ad.mcp.toolsLabel")),
          h("div", { class: "kv-v" }, renderToolChips(skill.tools))),
        skill.builtin ? null : h("div", { class: "kv-row" },
          h("span", { class: "kv-k" }, t("ad.mcp.endpointLabel")),
          h("span", { class: "kv-v mono tiny" }, skill.endpoint || "")),
        skill.updatedAt ? h("div", { class: "kv-row" },
          h("span", { class: "kv-k" }, " "),
          h("span", { class: "kv-v tiny muted" }, `${t("ad.mcp.updated", { at: fmtDate(skill.updatedAt, getLang()) })}${skill.updatedBy ? ` · ${skill.updatedBy}` : ""}`)) : null),
      result ? h("div", { class: `ai-result ${result.ok ? "ai-ok" : "ai-err"}` },
        h("span", { class: "mono tiny" }, result.ok ? `OK · ${fmtNum(result.tookMs || 0)} ms` : `ERR · ${result.code || "MCP_FAILED"}`),
        h("span", null, result.ok ? t("ad.mcp.testOk", { ms: fmtNum(result.tookMs || 0), n: (result.tools || []).length }) : (result.message || ""))) : null,
      h("div", { class: "link-actions" }, actions));
  }

  return {
    render() {
      const m = st.mcp;
      if (!m) return h("div", { class: "empty-soft" }, t("ad.loadErr"));
      const limit = m.limits || {};
      if (!st.mcpDraft) st.mcpDraft = emptyDraft();
      const skills = m.skills || [];
      return h("div", { class: "admin-stack" },
        renderStats(m.stats || {}, limit),
        renderForm(st.mcpDraft, limit),
        h("section", { class: "card card-pad" },
          h("div", { class: "auto-head" },
            h("h2", { class: "panel-title mb-0" }, t("ad.mcp.listTitle", { n: fmtNum(skills.length) }))),
          skills.length
            ? h("div", { class: "mcp-list" }, skills.map(renderCard))
            : h("div", { class: "empty-soft" }, t("ad.mcp.empty"))));
    }
  };
}
