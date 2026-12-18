// Admin panel: structured system log viewer (in-memory ring buffer served by lib/log.mjs).

import { addDict, t, getLang, errText } from "../i18n.js";
import { h, toast, fmtDate, fmtNum, confirmDialog, downloadText } from "../ui.js";
import { get, post } from "../api.js";

addDict({
  zh: {
    "ad.logs.title": "系統日誌",
    "ad.logs.desc": "檢視伺服器最近的結構化執行日誌（API 請求、錯誤與稽核事件）。日誌保存在記憶體環形緩衝區中，重新啟動伺服器後會清空。",
    "ad.logs.level.all": "全部",
    "ad.logs.level.debug": "除錯",
    "ad.logs.level.info": "資訊",
    "ad.logs.level.warn": "警告",
    "ad.logs.level.error": "錯誤",
    "ad.logs.searchPh": "搜尋訊息、分類或中繼資料…",
    "ad.logs.export": "匯出 JSON",
    "ad.logs.exported": "已匯出 {n} 筆日誌",
    "ad.logs.clear": "清空日誌",
    "ad.logs.clearConfirm": "確定要清空記憶體中的所有日誌嗎？此操作無法復原。",
    "ad.logs.cleared": "已清空 {n} 筆日誌",
    "ad.logs.count": "顯示 {shown} / {total} 筆",
    "ad.logs.capacity": "緩衝區容量 {n} 筆",
    "ad.logs.col.time": "時間",
    "ad.logs.col.level": "層級",
    "ad.logs.col.category": "分類",
    "ad.logs.col.message": "訊息",
    "ad.logs.empty": "目前沒有符合的日誌",
    "ad.logs.metaLabel": "中繼資料"
  },
  en: {
    "ad.logs.title": "System logs",
    "ad.logs.desc": "Inspect recent structured server logs (API requests, errors and audit events). Logs are held in an in-memory ring buffer and reset when the server restarts.",
    "ad.logs.level.all": "All",
    "ad.logs.level.debug": "Debug",
    "ad.logs.level.info": "Info",
    "ad.logs.level.warn": "Warn",
    "ad.logs.level.error": "Error",
    "ad.logs.searchPh": "Search message, category or metadata…",
    "ad.logs.export": "Export JSON",
    "ad.logs.exported": "Exported {n} log entry|entries",
    "ad.logs.clear": "Clear logs",
    "ad.logs.clearConfirm": "Clear every log entry from memory? This cannot be undone.",
    "ad.logs.cleared": "Cleared {n} log entry|entries",
    "ad.logs.count": "Showing {shown} / {total}",
    "ad.logs.capacity": "Buffer capacity {n} entry|entries",
    "ad.logs.col.time": "Time",
    "ad.logs.col.level": "Level",
    "ad.logs.col.category": "Category",
    "ad.logs.col.message": "Message",
    "ad.logs.empty": "No matching log entries",
    "ad.logs.metaLabel": "Metadata"
  }
});

const LEVEL_BADGE = { error: "badge-danger", warn: "badge-warn", info: "badge-info", debug: "badge" };

export function loadLogs(st) {
  if (st.logLevel === undefined) st.logLevel = "";
  if (st.logQuery === undefined) st.logQuery = "";
  return get("/api/admin/logs?limit=300").then((d) => {
    st.logs = d.items || [];
    st.logStats = d.stats || {};
    st.logCapacity = d.capacity || 0;
    st.logLevels = d.levels || ["debug", "info", "warn", "error"];
  });
}

function metaText(meta) {
  if (meta === undefined || meta === null) return "";
  try {
    const s = JSON.stringify(meta);
    return s === "{}" ? "" : s;
  } catch {
    return "";
  }
}

export function createLogsPanel(ctx) {
  const { st } = ctx;

  function levelLabel(lv) {
    return t(`ad.logs.level.${lv}`);
  }

  function row(item) {
    const meta = metaText(item.meta);
    const metaShort = meta.length > 320 ? `${meta.slice(0, 320)}…` : meta;
    return h("tr", null,
      h("td", { class: "tiny muted mono", style: "white-space:nowrap" }, fmtDate(item.ts, getLang())),
      h("td", null, h("span", { class: `badge ${LEVEL_BADGE[item.level] || "badge"}` }, levelLabel(item.level))),
      h("td", null, h("span", { class: "mono tiny" }, item.category || "—")),
      h("td", null,
        h("div", null, item.message || ""),
        metaShort ? h("div", { class: "tiny muted mono", title: meta }, metaShort) : null));
  }

  async function clearAll() {
    const ok = await confirmDialog({
      title: t("ad.logs.clear"), message: t("ad.logs.clearConfirm"),
      okLabel: t("ad.logs.clear"), cancelLabel: t("common.cancel"), danger: true
    });
    if (!ok || ctx.isDisposed()) return;
    try {
      const res = await post("/api/admin/logs/clear", {});
      if (ctx.isDisposed()) return;
      toast(t("ad.logs.cleared", { n: fmtNum(res.cleared || 0) }), "ok", 2200);
      await ctx.refresh();
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3600);
    }
  }

  return {
    render() {
      const items = st.logs || [];
      const stats = st.logStats || {};
      const byLevel = stats.byLevel || {};
      const levels = st.logLevels || ["debug", "info", "warn", "error"];
      const tbody = h("tbody", null);
      const countEl = h("span", { class: "tiny muted" });

      function filtered() {
        const q = (st.logQuery || "").trim().toLowerCase();
        return items.filter((it) => {
          if (st.logLevel && it.level !== st.logLevel) return false;
          if (!q) return true;
          return String(it.message || "").toLowerCase().includes(q)
            || String(it.category || "").toLowerCase().includes(q)
            || metaText(it.meta).toLowerCase().includes(q);
        });
      }

      function draw() {
        const list = filtered();
        countEl.textContent = t("ad.logs.count", { shown: fmtNum(list.length), total: fmtNum(items.length) });
        if (list.length) tbody.replaceChildren(...list.map(row));
        else tbody.replaceChildren(h("tr", null, h("td", { colspan: "4", class: "tiny muted" }, t("ad.logs.empty"))));
      }

      function exportJson() {
        const list = filtered();
        const payload = { exportedAt: new Date().toISOString(), count: list.length, entries: list };
        downloadText(`archcore-logs-${payload.exportedAt.slice(0, 10)}.json`, JSON.stringify(payload, null, 2), "application/json;charset=utf-8");
        toast(t("ad.logs.exported", { n: fmtNum(list.length) }), "ok", 1800);
      }

      const levelBtns = [""].concat(levels).map((lv) => h("button", {
        type: "button",
        class: `seg-btn${st.logLevel === lv ? " on" : ""}`,
        onClick: () => { st.logLevel = lv; ctx.rerender(); }
      }, lv === "" ? `${t("ad.logs.level.all")} (${fmtNum(stats.total || 0)})` : `${levelLabel(lv)} (${fmtNum(byLevel[lv] || 0)})`));

      const search = h("input", {
        class: "input input-sm", type: "search", placeholder: t("ad.logs.searchPh"), value: st.logQuery || "",
        onInput: (e) => { st.logQuery = e.target.value; draw(); }
      });

      draw();
      return h("div", { class: "admin-stack" },
        h("section", { class: "card card-pad" },
          h("div", { class: "auto-head" },
            h("div", null,
              h("h2", { class: "panel-title mb-0" }, t("ad.logs.title")),
              h("p", { class: "tiny muted auto-desc" }, t("ad.logs.desc"))),
            h("span", { class: "badge badge-dark" }, t("ad.logs.capacity", { n: fmtNum(st.logCapacity || stats.capacity || 0) }))),
          h("div", { class: "admin-toolbar" },
            h("div", { class: "seg", role: "group" }, levelBtns),
            search,
            h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: exportJson }, t("ad.logs.export")),
            h("button", { type: "button", class: "btn btn-sm btn-danger-soft", disabled: !items.length, onClick: clearAll }, t("ad.logs.clear"))),
          h("div", { class: "admin-toolbar" }, countEl),
          h("div", { class: "table-wrap" },
            h("table", { class: "data" },
              h("thead", null, h("tr", null,
                ["time", "level", "category", "message"].map((k) => h("th", null, t(`ad.logs.col.${k}`))))),
              tbody))));
    }
  };
}
