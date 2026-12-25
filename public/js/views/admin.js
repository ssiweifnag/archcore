// 築芯後台 · 營運後台 (/admin/stats): owner-only console shell with module tabs.
// Built-in tabs: overview (traffic KPIs, chart, top lists, recent activity) and feedback
// triage. Module tabs (data management, external links, NVIDIA settings, modules) are
// discovered from GET /api/admin/modules and rendered by panels in ./admin-*.js.

import { addDict, t, pick, getLang, errText, colon, localeCode } from "../i18n.js";
import { h, toast, fmtDate, fmtNum, loadingRow, errorBox } from "../ui.js";
import { get, patch } from "../api.js";
import { route, getCurrent } from "../router.js";
import { loadCases, createCasesPanel } from "./admin-cases.js";
import { loadLinks, createLinksPanel } from "./admin-links.js";
import { loadCosts, createCostsPanel } from "./admin-costs.js";
import { loadCourses, createCoursesPanel } from "./admin-courses.js";
import { loadAi, createAiPanel } from "./admin-ai.js";
import { loadCredits, createCreditsPanel } from "./admin-credits.js";
import { loadSearch, createSearchPanel } from "./admin-search.js";
import { loadMcp, createMcpPanel } from "./admin-mcp.js";
import { loadModules, createModulesPanel } from "./admin-modules.js";
import { loadUsers, createUsersPanel } from "./admin-users.js";
import { loadGrants, createGrantsPanel } from "./admin-grants.js";
import { loadLogs, createLogsPanel } from "./admin-logs.js";
import { loadBackups, createBackupPanel } from "./admin-backup.js";

addDict({
  zh: {
    "ad.title": "營運後台",
    "ad.kicker": "ARCHCORE · 營運後台",
    "ad.h1": "營運後台",
    "ad.lead": "檢視站點流量與意見回饋、新增案例資料（可依名稱自動搜尋網路資料填入）、管理對外連結、設定 NVIDIA API 金鑰與基準價格，並透過模組機制擴充更多後台功能；僅限管理員帳號可見。",
    "ad.tabsLabel": "後台功能分頁",
    "ad.days.7": "近 7 天", "ad.days.14": "近 14 天", "ad.days.30": "近 30 天",
    "ad.refresh": "重新整理",
    "ad.kpi.pv": "期間瀏覽量",
    "ad.kpi.pvToday": "今日瀏覽",
    "ad.kpi.pvAll": "累計瀏覽",
    "ad.kpi.ev": "期間事件數",
    "ad.kpi.evAll": "累計事件數",
    "ad.kpi.users": "註冊用戶",
    "ad.kpi.active": "今日活躍用戶",
    "ad.kpi.fb": "待處理回饋",
    "ad.kpi.fbTotal": "回饋總數 {n}",
    "ad.kpi.ofTotal": "累計 {n}",
    "ad.chart.title": "每日流量趨勢",
    "ad.chart.pv": "瀏覽量",
    "ad.chart.ev": "事件數",
    "ad.chart.empty": "此期間尚無瀏覽資料",
    "ad.topPages.title": "熱門頁面",
    "ad.topPages.empty": "尚無頁面瀏覽紀錄",
    "ad.evTypes.title": "事件類型分布",
    "ad.evTypes.empty": "尚無事件紀錄",
    "ad.topEvents.title": "熱門事件",
    "ad.topEvents.empty": "尚無事件紀錄",
    "ad.fb.title": "意見回饋處理",
    "ad.fb.all": "全部",
    "ad.fb.empty": "目前沒有回饋",
    "ad.fb.contact": "聯絡方式",
    "ad.fb.source": "來源",
    "ad.fb.note": "處理備註",
    "ad.fb.notePh": "輸入處理備註（選填）…",
    "ad.fb.saveNote": "儲存備註",
    "ad.fb.saved": "已更新回饋狀態",
    "ad.fb.none": "—",
    "ad.status.待處理": "待處理",
    "ad.status.已處理": "已處理",
    "ad.status.已忽略": "已忽略",
    "ad.recent.title": "最近動態",
    "ad.recent.empty": "尚無動態",
    "ad.recent.pageview": "瀏覽",
    "ad.recent.event": "事件",
    "ad.loadErr": "無法載入後台資料",
    "ad.retry": "重試",
    "ad.tab.modules.title": "功能模組",
    "ad.tab.modules.desc": "檢視已註冊的後台模組與新增功能的開發指引。",
    "ad.generic.title": "後端模組",
    "ad.generic.note": "此模組已在後端註冊，但尚未提供專屬前端面板。你可以在 public/js/views/admin.js 的 PANELS 對應表中加入它的面板。"
  },
  en: {
    "ad.title": "Admin console",
    "ad.kicker": "ARCHCORE · ADMIN",
    "ad.h1": "Admin console",
    "ad.lead": "Traffic and feedback, case data (with automatic web research by name), external links, NVIDIA API settings, reference pricing and an extensible module registry — visible to administrator accounts only.",
    "ad.tabsLabel": "Dashboard sections",
    "ad.days.7": "Last 7 days", "ad.days.14": "Last 14 days", "ad.days.30": "Last 30 days",
    "ad.refresh": "Refresh",
    "ad.kpi.pv": "Pageviews (period)",
    "ad.kpi.pvToday": "Pageviews today",
    "ad.kpi.pvAll": "All-time pageviews",
    "ad.kpi.ev": "Events (period)",
    "ad.kpi.evAll": "All-time events",
    "ad.kpi.users": "Registered users",
    "ad.kpi.active": "Active users today",
    "ad.kpi.fb": "Pending feedback",
    "ad.kpi.fbTotal": "{n} feedback in total",
    "ad.kpi.ofTotal": "{n} all-time",
    "ad.chart.title": "Daily traffic trend",
    "ad.chart.pv": "Pageviews",
    "ad.chart.ev": "Events",
    "ad.chart.empty": "No traffic recorded in this period yet",
    "ad.topPages.title": "Top pages",
    "ad.topPages.empty": "No pageviews recorded yet",
    "ad.evTypes.title": "Event types",
    "ad.evTypes.empty": "No events recorded yet",
    "ad.topEvents.title": "Top events",
    "ad.topEvents.empty": "No events recorded yet",
    "ad.fb.title": "Feedback triage",
    "ad.fb.all": "All",
    "ad.fb.empty": "No feedback yet",
    "ad.fb.contact": "Contact",
    "ad.fb.source": "Source",
    "ad.fb.note": "Triage note",
    "ad.fb.notePh": "Add a triage note (optional)…",
    "ad.fb.saveNote": "Save note",
    "ad.fb.saved": "Feedback updated",
    "ad.fb.none": "—",
    "ad.status.待處理": "Pending",
    "ad.status.已處理": "Resolved",
    "ad.status.已忽略": "Ignored",
    "ad.recent.title": "Recent activity",
    "ad.recent.empty": "No activity yet",
    "ad.recent.pageview": "Pageview",
    "ad.recent.event": "Event",
    "ad.loadErr": "Could not load dashboard data",
    "ad.retry": "Retry",
    "ad.tab.modules.title": "Feature modules",
    "ad.tab.modules.desc": "Review the registered admin modules and the guide for adding new features.",
    "ad.generic.title": "Server module",
    "ad.generic.note": "This module is registered on the server but has no dedicated front-end panel yet. Add one to the PANELS table in public/js/views/admin.js."
  }
});

const DAY_OPTIONS = [7, 14, 30];
const STATUSES = ["待處理", "已處理", "已忽略"];

// Panel factories for module tabs. Modules without an entry fall back to a generic info panel.
const PANELS = {
  cases: createCasesPanel,
  links: createLinksPanel,
  costs: createCostsPanel,
  nvidia: createAiPanel,
  credits: createCreditsPanel,
  search: createSearchPanel,
  mcp: createMcpPanel,
  courses: createCoursesPanel,
  users: createUsersPanel,
  grants: createGrantsPanel,
  logs: createLogsPanel,
  backup: createBackupPanel,
  modules: createModulesPanel
};

// Front-end-only tab listing the registered modules and the extension guide.
const MODULES_TAB = {
  id: "modules",
  title: { zh: "功能模組", en: "Modules" },
  description: { zh: "檢視已註冊的後台模組與新增功能的開發指引。", en: "Review the registered admin modules and the guide for adding new features." },
  state: "active",
  hasRoutes: false
};

// Chart dates follow the UI language: "17 Dec" in English and "12/17" in Traditional Chinese
// ("17 Dec 2026" / "2026年12月17日" for tooltips). The ISO calendar date is formatted in UTC so the
// label never shifts with the viewer's time zone.
const DAY_FORMATS = new Map();
function dayFormat(style) {
  const loc = localeCode();
  const key = `${loc}|${style}`;
  let fmt = DAY_FORMATS.get(key);
  if (!fmt) {
    const en = loc === "en-GB";
    fmt = style === "short"
      ? new Intl.DateTimeFormat(loc, { month: en ? "short" : "2-digit", day: en ? "numeric" : "2-digit", timeZone: "UTC" })
      : new Intl.DateTimeFormat(loc, { dateStyle: "medium", timeZone: "UTC" });
    DAY_FORMATS.set(key, fmt);
  }
  return fmt;
}
function shortDate(iso, style = "short") {
  if (typeof iso !== "string" || iso.length < 10) return String(iso || "");
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!(y > 0 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return iso.slice(0, 10);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return dayFormat(style).format(date);
}

function renderAdmin(mount) {
  let disposed = false;
  const en = getLang() === "en";
  const cur = getCurrent();
  const initialTab = (cur && cur.query && cur.query.get("tab")) || "overview";
  const st = {
    tab: initialTab, modules: [], days: 7, dash: null, recent: [],
    fbStatus: "", fbItems: [], fbCounts: {}, loading: true, error: null
  };

  const root = h("div", { class: "container-wide page admin-page" });
  root.appendChild(h("div", { class: "page-head" },
    h("span", { class: "kicker" }, t("ad.kicker")),
    h("h1", null, t("ad.h1")),
    h("p", { class: "lead" }, t("ad.lead"))));

  const tabBarEl = h("div", { class: "admin-tabs-wrap no-print" });
  const toolbarEl = h("div", { class: "admin-toolbar no-print" });
  const panelEl = h("div", { class: "admin-body" }, loadingRow(t("common.loading")));
  root.append(tabBarEl, toolbarEl, panelEl);

  const segEl = h("div", { class: "seg", role: "group", "aria-label": pick("統計期間", "Period") });
  const btnDays = DAY_OPTIONS.map((d) => h("button", { type: "button", class: `seg-btn${d === st.days ? " on" : ""}`, dataset: { days: String(d) }, onClick: () => setDays(d) }, t(`ad.days.${d}`)));
  segEl.append(...btnDays);

  // ── data loading ───────────────────────────────────────────────
  async function loadDash(target) {
    const [d, r] = await Promise.all([
      get(`/api/admin/metrics/dashboard?days=${target.days}`),
      get("/api/admin/metrics/recent?limit=50")
    ]);
    target.dash = d; target.recent = r.items || [];
  }
  async function loadFeedback(target) {
    const qs = target.fbStatus ? `?status=${encodeURIComponent(target.fbStatus)}` : "";
    const d = await get(`/api/admin/feedback${qs}`);
    target.fbItems = d.items || []; target.fbCounts = d.counts || {};
  }
  const loaders = () => [
    () => loadDash(st), () => loadFeedback(st), () => loadModules(st),
    () => loadCases(st), () => loadLinks(st), () => loadAi(st),
    () => loadCredits(st), () => loadSearch(st), () => loadMcp(st), () => loadCourses(st), () => loadCosts(st),
    () => loadUsers(st), () => loadGrants(st), () => loadLogs(st), () => loadBackups(st)
  ];

  const ctx = {
    st, en,
    isDisposed: () => disposed,
    rerender: () => { if (!disposed) render(); },
    // Re-fetch everything without wiping the current view; used by panels after a mutation.
    refresh: async (notify = false) => {
      const results = await Promise.allSettled(loaders().map((fn) => fn()));
      if (disposed) return;
      const failed = results.find((r) => r.status === "rejected");
      if (failed) toast(errText(failed.reason), "err");
      else if (notify) toast(pick("已更新", "Updated"), "ok", 1400);
      render();
    }
  };

  async function reloadAll() {
    st.loading = true; st.error = null;
    render();
    try {
      await Promise.all(loaders().map((fn) => fn()));
    } catch (err) {
      if (disposed) return;
      st.error = err;
    }
    st.loading = false;
    if (!disposed) render();
  }

  async function setDays(d) {
    if (st.days === d) return;
    st.days = d;
    btnDays.forEach((b) => b.classList.toggle("on", b.dataset.days === String(d)));
    try {
      st.dash = (await get(`/api/admin/metrics/dashboard?days=${d}`));
      if (!disposed) render();
    } catch (err) { if (!disposed) toast(errText(err), "err"); }
  }

  function setTab(id) {
    if (st.tab === id) return;
    st.tab = id;
    try {
      const hash = "#/admin/stats" + (id === "overview" ? "" : `?tab=${encodeURIComponent(id)}`);
      history.replaceState(null, "", hash);
    } catch { /* history unavailable */ }
    render();
  }

  // ── rendering helpers ──────────────────────────────────────────
  function kpi(label, value, sub) {
    return h("div", { class: "kpi card card-pad" }, h("span", { class: "kpi-label" }, label), h("b", { class: "kpi-value" }, fmtNum(value)), sub ? h("span", { class: "kpi-sub tiny muted" }, sub) : null);
  }

  function renderChart(series) {
    const max = Math.max(1, ...series.map((s) => Math.max(s.pageviews || 0, s.events || 0)));
    const labelEvery = series.length > 16 ? 5 : series.length > 10 ? 3 : 1;
    return h("div", { class: "chart-wrap" },
      h("div", { class: "chart-bars", role: "img", "aria-label": t("ad.chart.title") },
        series.map((s, i) => h("div", { class: "chart-col", title: `${shortDate(s.date, "medium")} · ${t("ad.chart.pv")} ${fmtNum(s.pageviews)} · ${t("ad.chart.ev")} ${fmtNum(s.events)}` },
          h("div", { class: "chart-pair" },
            h("span", { class: "chart-bar pv", style: `height:${Math.round(((s.pageviews || 0) / max) * 100)}%` }),
            h("span", { class: "chart-bar ev", style: `height:${Math.round(((s.events || 0) / max) * 100)}%` })),
          h("span", { class: "chart-x tiny muted" }, i % labelEvery === 0 || i === series.length - 1 ? shortDate(s.date) : "")))),
      h("div", { class: "chart-legend tiny" },
        h("span", null, h("i", { class: "chart-dot pv" }), t("ad.chart.pv")),
        h("span", null, h("i", { class: "chart-dot ev" }), t("ad.chart.ev"))));
  }

  function barList(items, labelOf) {
    const max = Math.max(1, ...items.map((x) => x.count || 0));
    return h("div", { class: "bar-list" }, items.map((x) => h("div", { class: "bar-block" },
      h("div", { class: "bar-title" }, h("span", { class: "bar-label" }, labelOf(x)), h("b", { class: "bar-count mono" }, fmtNum(x.count))),
      h("div", { class: "bar-track" }, h("div", { class: "bar-fill", style: `width:${Math.round(((x.count || 0) / max) * 100)}%` })))));
  }

  function renderTabs(tabs) {
    tabBarEl.replaceChildren(h("div", { class: "seg admin-tabs", role: "tablist", "aria-label": t("ad.tabsLabel") },
      tabs.map((m) => h("button", {
        type: "button", role: "tab", "aria-selected": m.id === st.tab ? "true" : "false",
        class: `seg-btn${m.id === st.tab ? " on" : ""}`, dataset: { tab: m.id },
        onClick: () => setTab(m.id)
      }, en ? m.title.en : m.title.zh))));
  }

  function renderToolbar() {
    const nodes = [];
    if (st.tab === "overview") nodes.push(segEl);
    nodes.push(h("span", { class: "grow" }));
    nodes.push(h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => ctx.refresh(true) }, t("ad.refresh")));
    toolbarEl.replaceChildren(...nodes);
  }

  function renderOverview(d) {
    const pv = d.pageviews || {}, ev = d.events || {}, users = d.users || {}, fbs = d.feedbackSummary || d.feedback || {};
    const series = d.series || [];
    const kpis = h("div", { class: "kpi-grid" },
      kpi(t("ad.kpi.pv"), pv.total || 0, t("ad.kpi.ofTotal", { n: fmtNum(pv.allTime || 0) })),
      kpi(t("ad.kpi.pvToday"), pv.today || 0, ""),
      kpi(t("ad.kpi.users"), users.total || 0, `${t("ad.kpi.active")}${colon()}${fmtNum(users.activeToday || 0)}`),
      kpi(t("ad.kpi.ev"), ev.total || 0, t("ad.kpi.ofTotal", { n: fmtNum(ev.allTime || 0) })),
      kpi(t("ad.kpi.fb"), fbs.pending || 0, t("ad.kpi.fbTotal", { n: fmtNum(fbs.total || 0) })));
    const chartCard = h("section", { class: "card card-pad chart-card" },
      h("h2", { class: "panel-title" }, t("ad.chart.title")),
      series.length ? renderChart(series) : h("div", { class: "empty-soft" }, t("ad.chart.empty")));
    const topPages = d.topPages || [], evTypes = d.eventsByType || [], topEvents = d.topEvents || [];
    const breakdown = h("div", { class: "admin-cols" },
      h("section", { class: "card card-pad" }, h("h2", { class: "panel-title" }, t("ad.topPages.title")), topPages.length ? barList(topPages, (x) => x.path) : h("div", { class: "tiny muted" }, t("ad.topPages.empty"))),
      h("section", { class: "card card-pad" }, h("h2", { class: "panel-title" }, t("ad.evTypes.title")), evTypes.length ? barList(evTypes, (x) => x.type) : h("div", { class: "tiny muted" }, t("ad.evTypes.empty"))),
      h("section", { class: "card card-pad" }, h("h2", { class: "panel-title" }, t("ad.topEvents.title")), topEvents.length ? barList(topEvents, (x) => x.name) : h("div", { class: "tiny muted" }, t("ad.topEvents.empty"))));
    const recentRows = (st.recent || []).map((r) => h("tr", null,
      h("td", { class: "mono tiny" }, fmtDate(r.t, getLang())),
      h("td", null, h("span", { class: `badge ${r.kind === "pageview" ? "badge-info" : "badge-gold"}` }, r.kind === "pageview" ? t("ad.recent.pageview") : t("ad.recent.event"))),
      h("td", null, r.kind === "pageview" ? r.path : h("span", null, h("span", { class: "mono" }, r.type || ""), r.name ? ` · ${r.name}` : "", r.meta ? h("span", { class: "tiny muted" }, ` ${JSON.stringify(r.meta)}`) : null))));
    const recentCard = h("section", { class: "card card-pad" },
      h("h2", { class: "panel-title" }, t("ad.recent.title")),
      recentRows.length
        ? h("div", { class: "table-wrap" }, h("table", { class: "data" }, h("thead", null, h("tr", null, h("th", null, pick("時間", "Time")), h("th", null, pick("類型", "Kind")), h("th", null, pick("內容", "Detail")))), h("tbody", null, recentRows)))
        : h("div", { class: "tiny muted" }, t("ad.recent.empty")));
    return h("div", { class: "admin-stack" }, kpis, chartCard, breakdown, recentCard);
  }

  // ── feedback triage (built-in tab) ─────────────────────────────
  function renderFeedbackItem(item) {
    const noteInput = h("input", { class: "input input-sm", type: "text", maxlength: "300", placeholder: t("ad.fb.notePh"), value: item.note || "" });
    const statusBtns = STATUSES.map((s) => h("button", {
      type: "button", class: `btn btn-sm ${item.status === s ? (s === "已處理" ? "btn-primary" : "btn-soft") : "btn-outline"}`, disabled: item.status === s,
      onClick: () => updateFeedback(item.id, { status: s })
    }, t(`ad.status.${s}`)));
    return h("article", { class: `fb-item fb-${item.status === "待處理" ? "pending" : item.status === "已處理" ? "done" : "ignored"}` },
      h("div", { class: "fb-head" },
        h("span", { class: "badge badge-dark" }, item.type || "feedback"),
        h("span", { class: "badge badge-info" }, (item.lang || "zh").toUpperCase()),
        h("span", { class: "badge badge-gold" }, t(`ad.status.${item.status}`) || item.status),
        h("span", { class: "grow" }),
        h("span", { class: "tiny muted" }, fmtDate(item.createdAt, getLang()))),
      h("p", { class: "fb-content" }, item.content),
      h("div", { class: "fb-meta tiny muted" },
        h("span", null, `${t("ad.fb.contact")}${colon()}${item.contact || t("ad.fb.none")}`),
        h("span", null, `${t("ad.fb.source")}${colon()}${item.source || t("ad.fb.none")}`)),
      h("div", { class: "fb-actions" }, statusBtns),
      h("div", { class: "fb-note-row" }, noteInput, h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => updateFeedback(item.id, { note: noteInput.value.trim() }) }, t("ad.fb.saveNote"))));
  }

  async function updateFeedback(id, patchBody) {
    try {
      const res = await patch(`/api/admin/feedback/${id}`, patchBody);
      if (disposed) return;
      toast(t("ad.fb.saved"), "ok", 1400);
      const updated = res.item;
      st.fbItems = st.fbItems.map((x) => (x.id === id ? updated : x));
      if (patchBody.status && st.fbStatus && updated.status !== st.fbStatus) {
        st.fbItems = st.fbItems.filter((x) => x.id !== id);
      }
      const prev = st.fbCounts;
      if (patchBody.status) {
        // recompute pending count conservatively by refetching
        await loadFeedback(st).catch((err) => { if (!disposed) toast(errText(err), "err"); });
        st.fbCounts = { ...prev, ...st.fbCounts };
      }
      if (!disposed) render();
    } catch (err) { if (!disposed) toast(errText(err), "err"); }
  }

  function setFbStatus(s) {
    st.fbStatus = s;
    loadFeedback(st)
      .then(() => { if (!disposed) render(); })
      .catch((err) => { if (!disposed) toast(errText(err), "err"); });
  }

  function renderFeedbackPanel() {
    const counts = st.fbCounts || {};
    const totalFb = Object.values(counts).reduce((a, b) => a + (b || 0), 0);
    const fbTabs = [["", t("ad.fb.all"), totalFb], ...STATUSES.map((s) => [s, t(`ad.status.${s}`), counts[s] || 0])]
      .map(([val, label, n]) => h("button", { type: "button", class: `seg-btn${st.fbStatus === val ? " on" : ""}`, onClick: () => setFbStatus(val) }, `${label} (${n || 0})`));
    return h("section", { class: "card card-pad fb-card" },
      h("div", { class: "card-head" }, h("h2", { class: "panel-title mb-0" }, t("ad.fb.title")), h("div", { class: "seg" }, fbTabs)),
      st.fbItems.length ? h("div", { class: "fb-list" }, st.fbItems.map(renderFeedbackItem)) : h("div", { class: "empty-soft" }, t("ad.fb.empty")));
  }

  // ── unknown module fallback ────────────────────────────────────
  function renderGeneric(mod) {
    const title = mod ? (en ? mod.title.en : mod.title.zh) : t("ad.generic.title");
    const desc = mod ? (en ? mod.description.en : mod.description.zh) : "";
    return h("section", { class: "card card-pad" },
      h("h2", { class: "panel-title" }, title),
      mod ? h("div", { class: "module-badges mb-2" },
        h("span", { class: "badge badge-dark mono" }, mod.id),
        h("span", { class: "badge badge-ok" }, t("ad.mod.active")),
        h("span", { class: `badge ${mod.hasRoutes ? "badge-info" : ""}` }, t(mod.hasRoutes ? "ad.mod.routesYes" : "ad.mod.routesNo"))) : null,
      desc ? h("p", { class: "tiny muted" }, desc) : null,
      h("p", null, t("ad.generic.note")));
  }

  function buildTabs() {
    const tabs = [...(st.modules || [])];
    if (!tabs.some((m) => m.id === MODULES_TAB.id)) tabs.push(MODULES_TAB);
    return tabs;
  }

  function render() {
    if (st.error) {
      tabBarEl.replaceChildren(); toolbarEl.replaceChildren();
      panelEl.replaceChildren(errorBox(t("ad.loadErr") + colon() + errText(st.error), () => reloadAll()));
      return;
    }
    if (st.loading || !st.dash) {
      tabBarEl.replaceChildren(); toolbarEl.replaceChildren();
      panelEl.replaceChildren(loadingRow(t("common.loading")));
      return;
    }
    const tabs = buildTabs();
    if (!tabs.some((m) => m.id === st.tab)) st.tab = "overview";
    renderTabs(tabs);
    renderToolbar();
    let node;
    if (st.tab === "overview") node = renderOverview(st.dash);
    else if (st.tab === "feedback") node = renderFeedbackPanel();
    else if (PANELS[st.tab]) node = PANELS[st.tab](ctx).render();
    else node = renderGeneric(tabs.find((m) => m.id === st.tab));
    panelEl.replaceChildren(node);
  }

  mount.replaceChildren(root);
  reloadAll();
  return () => { disposed = true; };
}

route("/admin/stats", (ctx) => renderAdmin(ctx.mount), {
  auth: true,
  owner: true,
  title: { zh: "營運後台", en: "Admin console" }
});
