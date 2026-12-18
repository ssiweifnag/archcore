// Admin panel: credit pricing — the live per-action prices.
// Each AI action deducts its price from the user's balance; 0 means free.
// New accounts receive SIGNUP_BONUS (200) credits on registration.

import { addDict, t, getLang, errText, colon } from "../i18n.js";
import { h, toast, fmtDate, confirmDialog } from "../ui.js";
import { get, patch, post } from "../api.js";
import { field } from "./admin-ui.js";

addDict({
  zh: {
    "ad.cr.title": "積分定價",
    "ad.cr.desc": "設定各項 AI 操作的積分價格（0–999）。每次使用時依價格實際扣減，設為 0 表示免費；新註冊帳號贈送 200 積分。儲存後立即生效，各頁面會同步顯示新價格。",
    "ad.cr.on": "即時生效",
    "ad.cr.settingsTitle": "調整各項積分",
    "ad.cr.settingsDesc": "數值必須是 0–999 的整數。設為 0 表示該功能免費；其餘數值為每次操作實際扣減的積分，餘額不足時系統會提示。",
    "ad.cr.groupPlanning": "智能策劃",
    "ad.cr.groupOther": "其他 AI 功能",
    "ad.cr.updatedAt": "最後更新",
    "ad.cr.neverUpdated": "尚未透過後台調整",
    "ad.cr.default": "預設 {n}",
    "ad.cr.save": "儲存積分價格",
    "ad.cr.saving": "儲存中…",
    "ad.cr.saved": "積分價格已儲存並立即生效",
    "ad.cr.reset": "還原預設值",
    "ad.cr.resetting": "還原中…",
    "ad.cr.resetConfirm": "確定要將所有基準價格還原為系統預設值嗎？",
    "ad.cr.resetDone": "已還原為預設基準價格",
    "ad.cr.invalid": "積分必須是 0–999 的整數，請檢查「{name}」。",
    "ad.cr.free": "免費",
    "ad.cr.stat.planning": "策劃類項目",
    "ad.cr.stat.other": "其他項目",
    "ad.cr.stat.total": "目前最高積分價格",
    "ad.cr.name.planning_new": "新建策劃書",
    "ad.cr.name.planning_refine": "深化修訂",
    "ad.cr.name.planning_summarize": "總結策劃書",
    "ad.cr.name.planning_ask": "補充提問",
    "ad.cr.name.summarize": "案例總結",
    "ad.cr.name.history_ask": "時空鑑築・歷史問答",
    "ad.cr.name.course_ask": "知築經緯・培養方案問答"
  },
  en: {
    "ad.cr.title": "Credit pricing",
    "ad.cr.desc": "Set the credit price of each AI action (0–999). Every use deducts the listed amount; 0 makes it free. New accounts receive 200 credits on registration. Changes apply immediately and every page shows the new price.",
    "ad.cr.on": "Applies immediately",
    "ad.cr.settingsTitle": "Adjust credit costs",
    "ad.cr.settingsDesc": "Each value must be a whole number from 0 to 999. 0 makes that action free; any other value is deducted from the user's balance on each use, and the user is told when the balance is too low.",
    "ad.cr.groupPlanning": "AI planning",
    "ad.cr.groupOther": "Other AI features",
    "ad.cr.updatedAt": "Last updated",
    "ad.cr.neverUpdated": "Not adjusted from the dashboard yet",
    "ad.cr.default": "Default {n}",
    "ad.cr.save": "Save credit prices",
    "ad.cr.saving": "Saving…",
    "ad.cr.saved": "Credit prices saved and applied",
    "ad.cr.reset": "Reset to defaults",
    "ad.cr.resetting": "Resetting…",
    "ad.cr.resetConfirm": "Reset every credit price to the shipped defaults?",
    "ad.cr.resetDone": "Credit prices reset to defaults",
    "ad.cr.invalid": "Credits must be whole numbers from 0 to 999 — check “{name}”.",
    "ad.cr.free": "Free",
    "ad.cr.stat.planning": "Planning actions",
    "ad.cr.stat.other": "Other actions",
    "ad.cr.stat.total": "Highest credit price",
    "ad.cr.name.planning_new": "New planning brief",
    "ad.cr.name.planning_refine": "Refine brief",
    "ad.cr.name.planning_summarize": "Summarise brief",
    "ad.cr.name.planning_ask": "Follow-up question",
    "ad.cr.name.summarize": "Case summary",
    "ad.cr.name.history_ask": "History Q&A",
    "ad.cr.name.course_ask": "Curriculum Q&A"
  }
});

const ORDER = ["planning_new", "planning_refine", "planning_summarize", "planning_ask", "summarize", "history_ask", "course_ask"];
const PLANNING = ORDER.slice(0, 4);

// Loader: owner-only current prices; initialises the editable draft once.
export function loadCredits(st) {
  return get("/api/admin/credits").then((d) => {
    st.credits = {
      costs: d.costs || {}, defaults: d.defaults || {}, labels: d.labels || {},
      limits: d.limits || { min: 0, max: 999 }, updatedAt: d.updatedAt || "", updatedBy: d.updatedBy || ""
    };
    if (!st.crDraft) st.crDraft = { ...st.credits.costs };
  });
}

export function createCreditsPanel(ctx) {
  const { st } = ctx;
  const nameOf = (key) => t(`ad.cr.name.${key}`);

  function setCost(key, raw) {
    st.crDraft = { ...(st.crDraft || {}), [key]: raw };
  }

  function draftNumbers() {
    const out = {};
    for (const key of ORDER) {
      const raw = st.crDraft ? st.crDraft[key] : undefined;
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 0 || n > 999) return { error: key };
      out[key] = n;
    }
    return { costs: out };
  }

  async function save(ev) {
    ev.preventDefault();
    if (st.crBusy) return;
    const parsed = draftNumbers();
    if (parsed.error) { toast(t("ad.cr.invalid", { name: nameOf(parsed.error) }), "err", 3600); return; }
    st.crBusy = true;
    ctx.rerender();
    try {
      const res = await patch("/api/admin/credits", { costs: parsed.costs });
      if (ctx.isDisposed()) return;
      st.credits = {
        costs: res.costs || parsed.costs, defaults: res.defaults || {}, labels: res.labels || {},
        limits: res.limits || { min: 0, max: 999 }, updatedAt: res.updatedAt || "", updatedBy: res.updatedBy || ""
      };
      st.crDraft = { ...st.credits.costs };
      toast(t("ad.cr.saved"), "ok", 2600);
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3800);
    } finally {
      st.crBusy = false;
      ctx.rerender();
    }
  }

  async function reset() {
    if (st.crBusy) return;
    const ok = await confirmDialog({
      title: t("ad.cr.reset"), message: t("ad.cr.resetConfirm"),
      okLabel: t("ad.cr.reset"), cancelLabel: t("common.cancel"), danger: true
    });
    if (!ok || ctx.isDisposed()) return;
    st.crBusy = true;
    ctx.rerender();
    try {
      const res = await post("/api/admin/credits/reset", {});
      if (ctx.isDisposed()) return;
      st.credits = {
        costs: res.costs || {}, defaults: res.defaults || {}, labels: res.labels || {},
        limits: res.limits || { min: 0, max: 999 }, updatedAt: res.updatedAt || "", updatedBy: res.updatedBy || ""
      };
      st.crDraft = { ...st.credits.costs };
      toast(t("ad.cr.resetDone"), "ok", 2400);
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3600);
    } finally {
      st.crBusy = false;
      ctx.rerender();
    }
  }

  function costField(key) {
    return field(nameOf(key), h("input", {
      class: "input mono", type: "number", min: "0", max: "999", step: "1",
      value: st.crDraft ? String(st.crDraft[key] ?? "") : "",
      onInput: (e) => setCost(key, e.target.value), "aria-label": nameOf(key)
    }), t("ad.cr.default", { n: (st.credits.defaults && st.credits.defaults[key]) ?? "" }));
  }

  function renderStatusCard(c) {
    const stat = (label, value) => h("div", { class: "auto-stat" }, h("span", { class: "kpi-label" }, label), h("b", { class: "auto-stat-v" }, value));
    const costs = c.costs || {};
    const max = Math.max(0, ...ORDER.map((k) => Number(costs[k]) || 0));
    return h("section", { class: "card card-pad auto-card ai-card" },
      h("div", { class: "auto-head" },
        h("div", null,
          h("h2", { class: "panel-title mb-0" }, t("ad.cr.title")),
          h("p", { class: "tiny muted auto-desc" }, t("ad.cr.desc"))),
        h("div", { class: "auto-actions" }, h("span", { class: "badge badge-ok" }, t("ad.cr.on")))),
      h("div", { class: "auto-stats" },
        stat(t("ad.cr.stat.planning"), String(PLANNING.length)),
        stat(t("ad.cr.stat.other"), String(ORDER.length - PLANNING.length)),
        stat(t("ad.cr.stat.total"), `${max}`)),
      h("p", { class: "tiny muted auto-every" }, `${t("ad.cr.updatedAt")}${colon()}${c.updatedAt ? `${fmtDate(c.updatedAt, getLang())}${c.updatedBy ? ` · ${c.updatedBy}` : ""}` : t("ad.cr.neverUpdated")}`));
  }

  function renderSettingsCard(c) {
    const busy = st.crBusy;
    return h("section", { class: "card card-pad auto-card ai-card" },
      h("div", { class: "auto-head" },
        h("div", null,
          h("h2", { class: "panel-title mb-0" }, t("ad.cr.settingsTitle")),
          h("p", { class: "tiny muted auto-desc" }, t("ad.cr.settingsDesc")))),
      h("form", { class: "admin-form", onSubmit: save, novalidate: true },
        h("fieldset", { class: "admin-fieldset" },
          h("legend", null, t("ad.cr.groupPlanning")),
          h("div", { class: "admin-form-grid" }, PLANNING.map(costField))),
        h("fieldset", { class: "admin-fieldset" },
          h("legend", null, t("ad.cr.groupOther")),
          h("div", { class: "admin-form-grid" }, ORDER.slice(4).map((k) => costField(k)))),
        h("div", { class: "admin-form-actions" },
          h("button", { type: "submit", class: "btn btn-primary", disabled: busy }, st.crBusy ? t("ad.cr.saving") : t("ad.cr.save")),
          h("button", { type: "button", class: "btn btn-outline", disabled: busy, onClick: () => reset() }, t("ad.cr.reset")))));
  }

  return {
    render() {
      const c = st.credits;
      if (!c) return h("div", { class: "empty-soft" }, t("ad.loadErr"));
      if (!st.crDraft) st.crDraft = { ...c.costs };
      return h("div", { class: "admin-stack" }, renderStatusCard(c), renderSettingsCard(c));
    }
  };
}
