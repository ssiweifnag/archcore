// Admin panel: NVIDIA model integration — status, connection test, model list and
// dashboard-managed API key / model / endpoint settings (stored server-side, never returned).

import { addDict, t, pick, getLang, errText, colon } from "../i18n.js";
import { h, toast, fmtNum, fmtDate, confirmDialog } from "../ui.js";
import { get, post, patch } from "../api.js";
import { field } from "./admin-ui.js";

addDict({
  zh: {
    "ad.ai.title": "NVIDIA 模型接入",
    "ad.ai.desc": "透過 NVIDIA NIM（OpenAI 相容 API）啟用生成式模型，用於檢索總結、歷史與課程問答、策劃書與追問；未設定或連線失敗時自動改用本地確定性引擎。",
    "ad.ai.on": "已啟用 NVIDIA",
    "ad.ai.off": "本地引擎（未設定 NVIDIA API 金鑰）",
    "ad.ai.disabled": "已停用（ARCHCORE_AI_ENABLED=off）",
    "ad.ai.model": "模型",
    "ad.ai.base": "API 端點",
    "ad.ai.keyLabel": "API 金鑰來源",
    "ad.ai.timeout": "請求逾時",
    "ad.ai.source.admin": "後台設定金鑰",
    "ad.ai.source.env": "環境變數金鑰",
    "ad.ai.source.none": "未設定",
    "ad.ai.test": "測試連線",
    "ad.ai.testing": "測試中…",
    "ad.ai.ok": "連線成功：{ms} ms · {model} · 回應「{sample}」",
    "ad.ai.okReasoning": "已連線：{ms} ms · {model} · 此模型僅回傳推理內容（思考型模型）；正式生成可能逾時或空白，建議提高 token 上限或設 ARCHCORE_NVIDIA_THINKING=off",
    "ad.ai.reasoningOnly": "模型可連線，但僅回傳推理內容、沒有正式回答（思考型模型）",
    "ad.ai.fail": "連線失敗：{msg}",
    "ad.ai.modeOff": "尚未設定 NVIDIA API 金鑰：請在下方「金鑰與模型設定」儲存金鑰，或在伺服器設定 NVIDIA_API_KEY 環境變數。未設定時所有生成式功能由本地引擎提供。",
    "ad.ai.disabledHint": "已由 ARCHCORE_AI_ENABLED=off 停用 NVIDIA 模型，所有生成式功能改用本地引擎；即使儲存金鑰也不會生效，直到移除該設定。",
    "ad.ai.settingsTitle": "金鑰與模型設定",
    "ad.ai.settingsDesc": "儲存後立即生效，不需重啟伺服器；後台設定的優先順序高於環境變數。",
    "ad.ai.keyInput": "NVIDIA API 金鑰",
    "ad.ai.keyPh": "nvapi-…（貼上新的金鑰）",
    "ad.ai.keyPhReplace": "已儲存金鑰 — 留空表示不變更，貼上新值可替換",
    "ad.ai.keyHint": "金鑰僅寫入伺服器資料目錄的 settings.json，任何 API 都不會回傳金鑰內容。格式：8–300 個可列印 ASCII 字元、不含空白。",
    "ad.ai.modelInput": "模型 ID（選填）",
    "ad.ai.modelPh": "meta/llama-3.3-70b-instruct",
    "ad.ai.modelHint": "留空則使用環境變數 ARCHCORE_NVIDIA_MODEL 或預設模型。",
    "ad.ai.baseInput": "API 端點（進階，選填）",
    "ad.ai.basePh": "https://integrate.api.nvidia.com/v1",
    "ad.ai.baseHint": "留空則使用 NVIDIA_BASE_URL 環境變數或預設端點 https://integrate.api.nvidia.com/v1。",
    "ad.ai.save": "儲存設定",
    "ad.ai.saving": "儲存中…",
    "ad.ai.saved": "NVIDIA 設定已儲存並立即生效",
    "ad.ai.clear": "清除後台金鑰",
    "ad.ai.clearing": "清除中…",
    "ad.ai.clearConfirm": "確定要清除後台儲存的 NVIDIA 金鑰嗎？清除後將改用伺服器環境變數的金鑰（若有），否則回到本地引擎。",
    "ad.ai.clearedToEnv": "已清除後台金鑰，改用環境變數金鑰",
    "ad.ai.clearedToLocal": "已清除後台金鑰，目前使用本地引擎",
    "ad.ai.modelsBtn": "取得模型清單",
    "ad.ai.modelsBusy": "取得中…",
    "ad.ai.modelsOk": "已取得 {n} 個可用模型，點選模型欄位即可從清單選取",
    "ad.ai.modelsFail": "取得模型清單失敗：{msg}",
    "ad.ai.modelsHint": "已載入 {n} 個模型，點選模型欄位即可從清單選取。",
    "ad.ai.updatedAt": "最後更新",
    "ad.ai.neverUpdated": "尚未透過後台更新"
  },
  en: {
    "ad.ai.title": "NVIDIA model integration",
    "ad.ai.desc": "Enables a generative model through NVIDIA NIM (OpenAI-compatible API) for search summaries, history and curriculum Q&A, planning briefs and follow-ups. When unset or unreachable, features fall back to the local deterministic engines automatically.",
    "ad.ai.on": "NVIDIA enabled",
    "ad.ai.off": "Local engine (no NVIDIA API key)",
    "ad.ai.disabled": "Disabled (ARCHCORE_AI_ENABLED=off)",
    "ad.ai.model": "Model",
    "ad.ai.base": "API endpoint",
    "ad.ai.keyLabel": "API key source",
    "ad.ai.timeout": "Request timeout",
    "ad.ai.source.admin": "Dashboard key",
    "ad.ai.source.env": "Environment key",
    "ad.ai.source.none": "Not set",
    "ad.ai.test": "Test connection",
    "ad.ai.testing": "Testing…",
    "ad.ai.ok": "Connected: {ms} ms · {model} · replied “{sample}”",
    "ad.ai.okReasoning": "Connected: {ms} ms · {model} · the model returned reasoning only (thinking model); generations may time out or come back blank — raise the token budget or set ARCHCORE_NVIDIA_THINKING=off",
    "ad.ai.reasoningOnly": "Model reachable, but it returned reasoning only with no final answer (thinking model)",
    "ad.ai.fail": "Connection failed: {msg}",
    "ad.ai.modeOff": "No NVIDIA API key is configured yet: save one in “Key & model settings” below, or set the NVIDIA_API_KEY environment variable on the server. Until then every generative feature runs on the local engine.",
    "ad.ai.disabledHint": "NVIDIA models are turned off by ARCHCORE_AI_ENABLED=off, so every generative feature runs on the local engine; saving a key has no effect until that setting is removed.",
    "ad.ai.settingsTitle": "Key & model settings",
    "ad.ai.settingsDesc": "Changes take effect immediately — no server restart needed. Dashboard settings take precedence over environment variables.",
    "ad.ai.keyInput": "NVIDIA API key",
    "ad.ai.keyPh": "nvapi-… (paste a new key)",
    "ad.ai.keyPhReplace": "Key stored — leave blank to keep it, paste a new value to replace",
    "ad.ai.keyHint": "The key is written only to settings.json in the server data directory; no API ever returns it. Format: 8–300 printable ASCII characters, no spaces.",
    "ad.ai.modelInput": "Model id (optional)",
    "ad.ai.modelPh": "meta/llama-3.3-70b-instruct",
    "ad.ai.modelHint": "Leave blank to use the ARCHCORE_NVIDIA_MODEL environment variable or the default model.",
    "ad.ai.baseInput": "API endpoint (advanced, optional)",
    "ad.ai.basePh": "https://integrate.api.nvidia.com/v1",
    "ad.ai.baseHint": "Leave blank to use the NVIDIA_BASE_URL environment variable or the default endpoint https://integrate.api.nvidia.com/v1.",
    "ad.ai.save": "Save settings",
    "ad.ai.saving": "Saving…",
    "ad.ai.saved": "NVIDIA settings saved and applied",
    "ad.ai.clear": "Clear dashboard key",
    "ad.ai.clearing": "Clearing…",
    "ad.ai.clearConfirm": "Clear the NVIDIA key stored in the dashboard? The server environment key (if any) will be used instead, otherwise the local engines.",
    "ad.ai.clearedToEnv": "Dashboard key cleared — using the environment key",
    "ad.ai.clearedToLocal": "Dashboard key cleared — using local engines",
    "ad.ai.modelsBtn": "List models",
    "ad.ai.modelsBusy": "Loading…",
    "ad.ai.modelsOk": "Loaded {n} available model|models — pick one from the model field",
    "ad.ai.modelsFail": "Could not list models: {msg}",
    "ad.ai.modelsHint": "{n} model|models loaded — pick one from the model field.",
    "ad.ai.updatedAt": "Last updated",
    "ad.ai.neverUpdated": "Not updated from the dashboard yet"
  }
});

// Loader: owner-only NVIDIA status; initialises the form inputs from saved overrides once.
export function loadAi(st) {
  return get("/api/admin/ai/status").then((d) => {
    st.ai = d.status || null;
    const saved = (st.ai && st.ai.saved) || {};
    if (st.aiModelInput === undefined) st.aiModelInput = saved.model || "";
    if (st.aiBaseInput === undefined) st.aiBaseInput = saved.baseUrl || "";
  });
}

export function createAiPanel(ctx) {
  const { st } = ctx;
  const en = getLang() === "en";

  async function testAi() {
    if (st.aiBusy) return;
    st.aiBusy = true; st.aiResult = null;
    ctx.rerender();
    try {
      const res = await post("/api/admin/ai/test", {});
      if (ctx.isDisposed()) return;
      const r = res.result || null;
      st.aiResult = r;
      if (r && r.ok) {
        if (r.reasoningOnly) toast(t("ad.ai.okReasoning", { ms: fmtNum(r.latencyMs), model: r.model || "" }), "ok", 5200);
        else toast(t("ad.ai.ok", { ms: fmtNum(r.latencyMs), model: r.model || "", sample: r.sample || "" }), "ok", 3200);
      } else {
        toast(t("ad.ai.fail", { msg: (r && r.message) || pick("未知錯誤", "Unknown error") }), "err", 3600);
      }
      await loadAi(st).catch((err) => { if (!ctx.isDisposed()) toast(errText(err), "err"); });
    } catch (err) {
      if (!ctx.isDisposed()) toast(t("ad.ai.fail", { msg: errText(err) }), "err", 3600);
    } finally {
      st.aiBusy = false;
      ctx.rerender();
    }
  }

  async function saveSettings(ev) {
    ev.preventDefault();
    if (st.aiSaving) return;
    const body = { model: String(st.aiModelInput || "").trim(), baseUrl: String(st.aiBaseInput || "").trim() };
    const key = String(st.aiKeyInput || "").trim();
    if (key) body.apiKey = key;
    st.aiSaving = true;
    ctx.rerender();
    try {
      const res = await patch("/api/admin/ai/settings", body);
      if (ctx.isDisposed()) return;
      st.ai = res.status || st.ai;
      st.aiKeyInput = "";
      st.aiModelInput = (res.saved && res.saved.model) || "";
      st.aiBaseInput = (res.saved && res.saved.baseUrl) || "";
      st.aiResult = null;
      toast(t("ad.ai.saved"), "ok", 2600);
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3800);
    } finally {
      st.aiSaving = false;
      ctx.rerender();
    }
  }

  async function clearKey() {
    if (st.aiClearing) return;
    const ok = await confirmDialog({
      title: t("ad.ai.clear"), message: t("ad.ai.clearConfirm"),
      okLabel: t("ad.ai.clear"), cancelLabel: t("common.cancel"), danger: true
    });
    if (!ok || ctx.isDisposed()) return;
    st.aiClearing = true;
    ctx.rerender();
    try {
      const res = await patch("/api/admin/ai/settings", { clearApiKey: true });
      if (ctx.isDisposed()) return;
      st.ai = res.status || st.ai;
      st.aiResult = null;
      toast(st.ai && st.ai.keySource === "env" ? t("ad.ai.clearedToEnv") : t("ad.ai.clearedToLocal"), "ok", 3000);
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3600);
    } finally {
      st.aiClearing = false;
      ctx.rerender();
    }
  }

  async function loadModels() {
    if (st.aiModelsBusy) return;
    st.aiModelsBusy = true;
    ctx.rerender();
    try {
      const res = await get("/api/admin/ai/models");
      if (ctx.isDisposed()) return;
      st.aiModels = res.ok ? (res.models || []) : [];
      if (res.ok) toast(t("ad.ai.modelsOk", { n: res.models.length }), "ok", 2600);
      else toast(t("ad.ai.modelsFail", { msg: res.message || res.code || "" }), "err", 3600);
    } catch (err) {
      if (!ctx.isDisposed()) toast(t("ad.ai.modelsFail", { msg: errText(err) }), "err", 3600);
    } finally {
      st.aiModelsBusy = false;
      ctx.rerender();
    }
  }

  function renderStatusCard(a) {
    const stat = (label, value) => h("div", { class: "auto-stat" }, h("span", { class: "kpi-label" }, label), h("b", { class: "auto-stat-v" }, value));
    const stateLabel = a.enabled ? t("ad.ai.on") : a.reason === "disabled_by_config" ? t("ad.ai.disabled") : t("ad.ai.off");
    const hint = a.enabled
      ? `${a.baseUrl}${a.model ? ` · ${a.model}` : ""}`
      : a.reason === "disabled_by_config" ? t("ad.ai.disabledHint") : t("ad.ai.modeOff");
    const r = st.aiResult;
    const resultRow = r
      ? h("div", { class: `ai-result ${r.ok ? "ai-ok" : "ai-err"}` },
          h("span", { class: "mono tiny" }, r.ok ? `OK · ${fmtNum(r.latencyMs)} ms` : `ERR · ${r.code || "ERROR"}`),
          h("span", null, r.ok
            ? (r.reasoningOnly ? `${r.model || a.model || ""} — ${t("ad.ai.reasoningOnly")}` : `${r.model || a.model || ""} —「${r.sample || ""}」`)
            : (r.message || "")))
      : null;
    return h("section", { class: "card card-pad auto-card ai-card" },
      h("div", { class: "auto-head" },
        h("div", null,
          h("h2", { class: "panel-title mb-0" }, t("ad.ai.title")),
          h("p", { class: "tiny muted auto-desc" }, t("ad.ai.desc"))),
        h("div", { class: "auto-actions" },
          h("span", { class: `badge ${a.enabled ? "badge-ok" : "badge"}` }, stateLabel),
          h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: st.aiBusy || !a.enabled, onClick: () => testAi() }, st.aiBusy ? t("ad.ai.testing") : t("ad.ai.test")))),
      h("div", { class: "auto-stats" },
        stat(t("ad.ai.model"), a.enabled ? a.model : "—"),
        stat(t("ad.ai.base"), a.enabled ? (a.baseUrlHost || "—") : "—"),
        stat(t("ad.ai.keyLabel"), t(`ad.ai.source.${a.keySource || "none"}`)),
        stat(t("ad.ai.timeout"), `${fmtNum(a.timeoutMs)} ms`)),
      h("p", { class: "tiny muted auto-every" }, hint),
      resultRow);
  }

  function renderSettingsCard(a) {
    const hasAdminKey = a.keySource === "admin";
    const models = st.aiModels || [];
    const updated = a.saved && a.saved.updatedAt;
    const keyInput = h("input", {
      class: "input", type: "password", autocomplete: "new-password", spellcheck: "false",
      maxlength: "300", placeholder: hasAdminKey ? t("ad.ai.keyPhReplace") : t("ad.ai.keyPh"),
      value: st.aiKeyInput || "", onInput: (e) => { st.aiKeyInput = e.target.value; }
    });
    const modelInput = h("input", {
      class: "input mono", type: "text", spellcheck: "false", autocomplete: "off", maxlength: "200",
      placeholder: t("ad.ai.modelPh"), value: st.aiModelInput || "", list: models.length ? "ai-models" : null,
      onInput: (e) => { st.aiModelInput = e.target.value; }
    });
    const baseInput = h("input", {
      class: "input mono", type: "text", spellcheck: "false", autocomplete: "off", maxlength: "300",
      placeholder: t("ad.ai.basePh"), value: st.aiBaseInput || "", onInput: (e) => { st.aiBaseInput = e.target.value; }
    });
    const busy = st.aiSaving || st.aiClearing;
    return h("section", { class: "card card-pad auto-card ai-card" },
      h("div", { class: "auto-head" },
        h("div", null,
          h("h2", { class: "panel-title mb-0" }, t("ad.ai.settingsTitle")),
          h("p", { class: "tiny muted auto-desc" }, t("ad.ai.settingsDesc"))),
        h("span", { class: "tiny muted" }, `${t("ad.ai.updatedAt")}${colon()}${updated ? `${fmtDate(updated, getLang())}${a.saved.updatedBy ? ` · ${a.saved.updatedBy}` : ""}` : t("ad.ai.neverUpdated")}`)),
      a.reason === "disabled_by_config" ? h("div", { class: "admin-note warn" }, t("ad.ai.disabledHint")) : null,
      h("form", { class: "admin-form", onSubmit: saveSettings, novalidate: true },
        h("div", { class: "admin-form-grid" },
          field(t("ad.ai.keyInput"), keyInput, t("ad.ai.keyHint"), "admin-field-wide"),
          field(t("ad.ai.modelInput"), modelInput, t("ad.ai.modelHint")),
          field(t("ad.ai.baseInput"), baseInput, t("ad.ai.baseHint"))),
        models.length ? h("datalist", { id: "ai-models" }, models.map((m) => h("option", { value: m }))) : null,
        h("div", { class: "admin-form-actions" },
          h("button", { type: "submit", class: "btn btn-primary", disabled: busy }, st.aiSaving ? t("ad.ai.saving") : t("ad.ai.save")),
          h("button", { type: "button", class: "btn btn-outline", disabled: busy || st.aiModelsBusy || !a.enabled, onClick: () => loadModels() }, st.aiModelsBusy ? t("ad.ai.modelsBusy") : t("ad.ai.modelsBtn")),
          h("button", { type: "button", class: "btn btn-danger-soft", disabled: busy || !hasAdminKey, onClick: () => clearKey() }, st.aiClearing ? t("ad.ai.clearing") : t("ad.ai.clear"))),
        models.length ? h("p", { class: "tiny muted auto-every" }, t("ad.ai.modelsHint", { n: models.length })) : null));
  }

  return {
    render() {
      const a = st.ai;
      if (!a) return h("div", { class: "empty-soft" }, t("ad.loadErr"));
      return h("div", { class: "admin-stack" }, renderStatusCard(a), renderSettingsCard(a));
    }
  };
}
