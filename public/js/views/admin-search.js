// Admin panel: web search provider — status, connection test and dashboard-managed
// provider / API key / endpoint settings (key is write-only, never returned).
// Keyless providers (DuckDuckGo, Wikipedia) need no key and are always available.

import { addDict, t, pick, getLang, errText, colon } from "../i18n.js";
import { h, toast, fmtNum, fmtDate, confirmDialog } from "../ui.js";
import { get, post, patch } from "../api.js";
import { field } from "./admin-ui.js";

addDict({
  zh: {
    "ad.se.title": "網路搜尋服務",
    "ad.se.desc": "連接外部搜尋服務，讓「自訂案例」可依名稱自動搜尋網路資料並轉成表單草稿。DuckDuckGo 與 Wikipedia 免金鑰即可使用（預設 DuckDuckGo）；金鑰型服務的金鑰僅儲存在伺服器，任何 API 都不會回傳。",
    "ad.se.on": "搜尋已啟用",
    "ad.se.off": "搜尋未啟用",
    "ad.se.provider": "搜尋服務",
    "ad.se.base": "API 端點",
    "ad.se.keyLabel": "金鑰來源",
    "ad.se.results": "單次結果上限",
    "ad.se.source.admin": "後台設定金鑰",
    "ad.se.source.env": "環境變數金鑰",
    "ad.se.source.keyless": "免金鑰服務",
    "ad.se.source.none": "未設定",
    "ad.se.keylessTag": "免金鑰",
    "ad.se.test": "測試搜尋",
    "ad.se.testing": "測試中…",
    "ad.se.ok": "搜尋成功：{ms} ms · {provider} · {n} 筆結果",
    "ad.se.fail": "搜尋失敗：{msg}",
    "ad.se.modeOff": "搜尋服務未啟用：請在下方選擇服務（DuckDuckGo、Wikipedia 免金鑰；Tavily、Brave、Serper、Bing 需金鑰）並儲存，或在伺服器設定環境變數（TAVILY_API_KEY、BRAVE_SEARCH_API_KEY、SERPER_API_KEY、BING_SEARCH_V7_SUBSCRIPTION_KEY）。未設定時自訂案例仍可手動填寫。",
    "ad.se.settingsTitle": "搜尋服務與金鑰",
    "ad.se.settingsDesc": "儲存後立即生效，不需重啟伺服器；後台設定優先於環境變數。選擇免金鑰服務時不需填寫金鑰。",
    "ad.se.providerInput": "搜尋服務",
    "ad.se.providerNone": "跟隨環境變數／自動偵測",
    "ad.se.providerHint": "選擇服務後，才會套用下方儲存的金鑰與端點；選「跟隨環境變數」時使用伺服器設定（未設定時預設使用免金鑰的 DuckDuckGo）。",
    "ad.se.keyInput": "API 金鑰（免金鑰服務免填）",
    "ad.se.keyPh": "貼上搜尋服務的 API 金鑰",
    "ad.se.keyPhKeyless": "免金鑰服務不需要金鑰",
    "ad.se.keyPhReplace": "已儲存金鑰 — 留空表示不變更，貼上新值可替換",
    "ad.se.keyHint": "金鑰僅寫入伺服器資料目錄的 settings.json，任何 API 都不會回傳金鑰內容。格式：8–300 個可列印 ASCII 字元、不含空白。DuckDuckGo 與 Wikipedia 免金鑰，此欄位會被忽略。",
    "ad.se.baseInput": "API 端點（進階，選填）",
    "ad.se.basePh": "https://api.tavily.com",
    "ad.se.baseHint": "留空使用該服務的預設端點（Tavily：api.tavily.com、Brave：api.search.brave.com、Serper：google.serper.dev、Bing：api.bing.microsoft.com、DuckDuckGo：html.duckduckgo.com、Wikipedia：zh.wikipedia.org）。",
    "ad.se.save": "儲存設定",
    "ad.se.saving": "儲存中…",
    "ad.se.saved": "搜尋設定已儲存並立即生效",
    "ad.se.clear": "清除後台金鑰",
    "ad.se.clearing": "清除中…",
    "ad.se.clearConfirm": "確定要清除後台儲存的搜尋金鑰嗎？清除後將改用伺服器環境變數的金鑰（若有），否則自動搜尋將無法使用。",
    "ad.se.cleared": "已清除後台搜尋金鑰",
    "ad.se.updatedAt": "最後更新",
    "ad.se.neverUpdated": "尚未透過後台更新",
    "ad.se.envNote": "環境變數：TAVILY_API_KEY、BRAVE_SEARCH_API_KEY／BRAVE_API_KEY、SERPER_API_KEY、BING_SEARCH_V7_SUBSCRIPTION_KEY／BING_API_KEY；可用 ARCHCORE_SEARCH_PROVIDER 指定服務（含 duckduckgo、wikipedia）。"
  },
  en: {
    "ad.se.title": "Web search provider",
    "ad.se.desc": "Connects an external search service so custom cases can be researched from the web by name and turned into a form draft. DuckDuckGo and Wikipedia work without an API key (DuckDuckGo is the default); keys for keyed services are stored server-side and never returned by any API.",
    "ad.se.on": "Search enabled",
    "ad.se.off": "Search not enabled",
    "ad.se.provider": "Provider",
    "ad.se.base": "API endpoint",
    "ad.se.keyLabel": "Key source",
    "ad.se.results": "Results per query",
    "ad.se.source.admin": "Dashboard key",
    "ad.se.source.env": "Environment key",
    "ad.se.source.keyless": "Keyless service",
    "ad.se.source.none": "Not set",
    "ad.se.keylessTag": "keyless",
    "ad.se.test": "Test search",
    "ad.se.testing": "Testing…",
    "ad.se.ok": "Search succeeded: {ms} ms · {provider} · {n} result|results",
    "ad.se.fail": "Search failed: {msg}",
    "ad.se.modeOff": "Search is not enabled: pick a provider below and save it (DuckDuckGo and Wikipedia are keyless; Tavily, Brave, Serper and Bing need a key), or set an environment variable on the server (TAVILY_API_KEY, BRAVE_SEARCH_API_KEY, SERPER_API_KEY, BING_SEARCH_V7_SUBSCRIPTION_KEY). Custom cases can still be filled in by hand.",
    "ad.se.settingsTitle": "Provider & key",
    "ad.se.settingsDesc": "Changes take effect immediately — no server restart needed. Dashboard settings take precedence over environment variables. Keyless providers need no key.",
    "ad.se.providerInput": "Search provider",
    "ad.se.providerNone": "Follow environment / auto-detect",
    "ad.se.providerHint": "The key and endpoint saved below apply only once a provider is selected; “follow environment” uses the server configuration (which defaults to the keyless DuckDuckGo provider).",
    "ad.se.keyInput": "API key (not needed for keyless providers)",
    "ad.se.keyPh": "Paste the provider's API key",
    "ad.se.keyPhKeyless": "Keyless providers need no key",
    "ad.se.keyPhReplace": "Key stored — leave blank to keep it, paste a new value to replace",
    "ad.se.keyHint": "The key is written only to settings.json in the server data directory; no API ever returns it. Format: 8–300 printable ASCII characters, no spaces. DuckDuckGo and Wikipedia are keyless, so this field is ignored for them.",
    "ad.se.baseInput": "API endpoint (advanced, optional)",
    "ad.se.basePh": "https://api.tavily.com",
    "ad.se.baseHint": "Leave blank to use the provider default (Tavily: api.tavily.com, Brave: api.search.brave.com, Serper: google.serper.dev, Bing: api.bing.microsoft.com, DuckDuckGo: html.duckduckgo.com, Wikipedia: zh.wikipedia.org).",
    "ad.se.save": "Save settings",
    "ad.se.saving": "Saving…",
    "ad.se.saved": "Search settings saved and applied",
    "ad.se.clear": "Clear dashboard key",
    "ad.se.clearing": "Clearing…",
    "ad.se.clearConfirm": "Clear the search key stored in the dashboard? The server environment key (if any) will be used instead; otherwise web research becomes unavailable.",
    "ad.se.cleared": "Dashboard search key cleared",
    "ad.se.updatedAt": "Last updated",
    "ad.se.neverUpdated": "Not updated from the dashboard yet",
    "ad.se.envNote": "Environment variables: TAVILY_API_KEY, BRAVE_SEARCH_API_KEY / BRAVE_API_KEY, SERPER_API_KEY, BING_SEARCH_V7_SUBSCRIPTION_KEY / BING_API_KEY; ARCHCORE_SEARCH_PROVIDER selects the provider (including duckduckgo and wikipedia)."
  }
});

function hostOf(url) {
  try { return new URL(String(url || "")).host; } catch { return String(url || ""); }
}

// Loader: owner-only search status; initialises the form inputs from saved overrides once.
export function loadSearch(st) {
  return get("/api/admin/search").then((d) => {
    st.search = d.status || null;
    const saved = (st.search && st.search.saved) || {};
    if (st.seProviderInput === undefined) st.seProviderInput = saved.provider || "";
    if (st.seBaseInput === undefined) st.seBaseInput = saved.baseUrl || "";
  });
}

export function createSearchPanel(ctx) {
  const { st } = ctx;

  function isKeylessSelection() {
    const s = st.search;
    return Boolean(s && (s.providers || []).some((p) => p.id === (st.seProviderInput || "") && p.keyless));
  }

  async function testSearchNow() {
    if (st.seBusy) return;
    st.seBusy = true; st.seResult = null;
    ctx.rerender();
    try {
      const res = await post("/api/admin/search/test", {});
      if (ctx.isDisposed()) return;
      const r = res.result || null;
      st.seResult = r;
      if (r && r.ok) {
        toast(t("ad.se.ok", { ms: fmtNum(r.tookMs), provider: r.provider || "", n: (r.results || []).length }), "ok", 3000);
      } else {
        toast(t("ad.se.fail", { msg: (r && r.message) || pick("未知錯誤", "Unknown error") }), "err", 3600);
      }
    } catch (err) {
      if (!ctx.isDisposed()) toast(t("ad.se.fail", { msg: errText(err) }), "err", 3600);
    } finally {
      st.seBusy = false;
      ctx.rerender();
    }
  }

  async function saveSettings(ev) {
    ev.preventDefault();
    if (st.seSaving) return;
    const body = {
      provider: String(st.seProviderInput || "").trim(),
      baseUrl: String(st.seBaseInput || "").trim()
    };
    const keylessSel = isKeylessSelection();
    const key = keylessSel ? "" : String(st.seKeyInput || "").trim();
    if (key) body.apiKey = key;
    st.seSaving = true;
    ctx.rerender();
    try {
      const res = await patch("/api/admin/search/settings", body);
      if (ctx.isDisposed()) return;
      st.search = res.status || st.search;
      st.seKeyInput = "";
      const saved = (st.search && st.search.saved) || {};
      st.seProviderInput = saved.provider || "";
      st.seBaseInput = saved.baseUrl || "";
      st.seResult = null;
      toast(t("ad.se.saved"), "ok", 2600);
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3800);
    } finally {
      st.seSaving = false;
      ctx.rerender();
    }
  }

  async function clearKey() {
    if (st.seClearing) return;
    const ok = await confirmDialog({
      title: t("ad.se.clear"), message: t("ad.se.clearConfirm"),
      okLabel: t("ad.se.clear"), cancelLabel: t("common.cancel"), danger: true
    });
    if (!ok || ctx.isDisposed()) return;
    st.seClearing = true;
    ctx.rerender();
    try {
      const res = await patch("/api/admin/search/settings", { clearApiKey: true });
      if (ctx.isDisposed()) return;
      st.search = res.status || st.search;
      st.seResult = null;
      toast(t("ad.se.cleared"), "ok", 2800);
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3600);
    } finally {
      st.seClearing = false;
      ctx.rerender();
    }
  }

  function renderResultRow(r) {
    if (!r) return null;
    if (!r.ok) {
      return h("div", { class: "ai-result ai-err" },
        h("span", { class: "mono tiny" }, `ERR · ${r.code || "SEARCH_FAILED"}`),
        h("span", null, r.message || ""));
    }
    const rows = (r.results || []).slice(0, 3);
    return h("div", { class: "ai-result ai-ok" },
      h("span", { class: "mono tiny" }, `OK · ${fmtNum(r.tookMs)} ms · ${r.provider || ""}`),
      rows.length
        ? h("div", { class: "se-results" }, rows.map((row) => h("a", {
            class: "se-result", href: row.url, target: "_blank", rel: "noopener noreferrer"
          }, row.title || row.url)))
        : h("span", null, pick("沒有結果", "No results")));
  }

  function renderStatusCard(s) {
    const stat = (label, value) => h("div", { class: "auto-stat" }, h("span", { class: "kpi-label" }, label), h("b", { class: "auto-stat-v" }, value));
    const hint = s.enabled ? `${s.providerLabel || s.provider} · ${s.baseUrl}` : t("ad.se.modeOff");
    return h("section", { class: "card card-pad auto-card ai-card" },
      h("div", { class: "auto-head" },
        h("div", null,
          h("h2", { class: "panel-title mb-0" }, t("ad.se.title")),
          h("p", { class: "tiny muted auto-desc" }, t("ad.se.desc"))),
        h("div", { class: "auto-actions" },
          h("span", { class: `badge ${s.enabled ? "badge-ok" : "badge"}` }, s.enabled ? t("ad.se.on") : t("ad.se.off")),
          h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: st.seBusy || !s.enabled, onClick: () => testSearchNow() }, st.seBusy ? t("ad.se.testing") : t("ad.se.test")))),
      h("div", { class: "auto-stats" },
        stat(t("ad.se.provider"), s.enabled ? (s.providerLabel || s.provider) : "—"),
        stat(t("ad.se.base"), s.enabled ? hostOf(s.baseUrl) : "—"),
        stat(t("ad.se.keyLabel"), t(`ad.se.source.${s.keySource || "none"}`)),
        stat(t("ad.se.results"), `${fmtNum(s.maxResults)}`)),
      h("p", { class: "tiny muted auto-every" }, hint),
      renderResultRow(st.seResult));
  }

  function renderSettingsCard(s) {
    const hasAdminKey = s.keySource === "admin";
    const saved = s.saved || {};
    const busy = st.seSaving || st.seClearing;
    const keylessSel = (s.providers || []).some((p) => p.id === (st.seProviderInput || "") && p.keyless);
    const providerSelect = h("select", {
      class: "select", value: st.seProviderInput || "",
      onChange: (e) => { st.seProviderInput = e.target.value; ctx.rerender(); }
    },
      h("option", { value: "" }, t("ad.se.providerNone")),
      (s.providers || []).map((p) => h("option", { value: p.id }, p.keyless ? `${p.label} · ${t("ad.se.keylessTag")}` : p.label)));
    const keyInput = h("input", {
      class: "input", type: "password", autocomplete: "new-password", spellcheck: "false",
      maxlength: "300", disabled: keylessSel,
      placeholder: keylessSel ? t("ad.se.keyPhKeyless") : (hasAdminKey ? t("ad.se.keyPhReplace") : t("ad.se.keyPh")),
      value: keylessSel ? "" : (st.seKeyInput || ""), onInput: (e) => { st.seKeyInput = e.target.value; }
    });
    const baseInput = h("input", {
      class: "input mono", type: "text", spellcheck: "false", autocomplete: "off", maxlength: "300",
      placeholder: t("ad.se.basePh"), value: st.seBaseInput || "", onInput: (e) => { st.seBaseInput = e.target.value; }
    });
    return h("section", { class: "card card-pad auto-card ai-card" },
      h("div", { class: "auto-head" },
        h("div", null,
          h("h2", { class: "panel-title mb-0" }, t("ad.se.settingsTitle")),
          h("p", { class: "tiny muted auto-desc" }, t("ad.se.settingsDesc"))),
        h("span", { class: "tiny muted" }, `${t("ad.se.updatedAt")}${colon()}${saved.updatedAt ? `${fmtDate(saved.updatedAt, getLang())}${saved.updatedBy ? ` · ${saved.updatedBy}` : ""}` : t("ad.se.neverUpdated")}`)),
      h("form", { class: "admin-form", onSubmit: saveSettings, novalidate: true },
        h("div", { class: "admin-form-grid" },
          field(t("ad.se.providerInput"), providerSelect, t("ad.se.providerHint")),
          field(t("ad.se.keyInput"), keyInput, t("ad.se.keyHint"), "admin-field-wide"),
          field(t("ad.se.baseInput"), baseInput, t("ad.se.baseHint"), "admin-field-wide")),
        h("div", { class: "admin-form-actions" },
          h("button", { type: "submit", class: "btn btn-primary", disabled: busy }, st.seSaving ? t("ad.se.saving") : t("ad.se.save")),
          h("button", { type: "button", class: "btn btn-danger-soft", disabled: busy || !hasAdminKey, onClick: () => clearKey() }, st.seClearing ? t("ad.se.clearing") : t("ad.se.clear"))),
        h("p", { class: "tiny muted auto-every" }, t("ad.se.envNote"))));
  }

  return {
    render() {
      const s = st.search;
      if (!s) return h("div", { class: "empty-soft" }, t("ad.loadErr"));
      return h("div", { class: "admin-stack" }, renderStatusCard(s), renderSettingsCard(s));
    }
  };
}
