// Admin panel: quarterly construction market rates (115 items, owner-editable).
// Edits are stored in <ARCHCORE_DATA_DIR>/cost_rates.json on top of the built-in
// table in data/cost-rates.mjs; the public /estimate page reads the same payload.

import { addDict, t, getLang, errText } from "../i18n.js";
import { h, toast, confirmDialog } from "../ui.js";
import { get, patch, post } from "../api.js";
import { field } from "./admin-ui.js";

addDict({
  zh: {
    "ad.costs.title": "造價行情管理",
    "ad.costs.desc": "維護工程市場行情表：編輯各項本季單價區間與備註、更新季度名稱與資料日期；「開始新季度」會把目前價格滾入上季欄位，之後只需修改有變動的項目。公開估價頁即時引用。",
    "ad.costs.meta.t": "季度資訊",
    "ad.costs.meta.labelZh": "季度名稱（中文）",
    "ad.costs.meta.labelEn": "季度名稱（英文）",
    "ad.costs.meta.published": "資料日期",
    "ad.costs.meta.sourceZh": "資料來源（中文）",
    "ad.costs.meta.sourceEn": "資料來源（英文）",
    "ad.costs.meta.noteZh": "備註（中文）",
    "ad.costs.meta.noteEn": "備註（英文）",
    "ad.costs.meta.save": "儲存季度資訊",
    "ad.costs.meta.saved": "已更新季度資訊",
    "ad.costs.roll.t": "開始新季度",
    "ad.costs.roll.d": "把目前的「本季」價格整批滾入「上季」，本季先沿用相同價格，之後再逐項修改有變動者。",
    "ad.costs.roll.labelZh": "新季度名稱（中文）",
    "ad.costs.roll.labelEn": "新季度名稱（英文）",
    "ad.costs.roll.published": "新資料日期",
    "ad.costs.roll.go": "開始新季度",
    "ad.costs.roll.confirm": "確定要開始新季度「{label}」嗎？目前價格會滾入上季欄位。",
    "ad.costs.rolled": "已開始新季度",
    "ad.costs.reset": "還原內建行情表",
    "ad.costs.resetConfirm": "確定要清除所有編輯並還原內建行情表嗎？此操作無法復原。",
    "ad.costs.resetDone": "已還原內建行情表",
    "ad.costs.items.t": "項目行情",
    "ad.costs.items.count": "顯示 {n} / {total} 項",
    "ad.costs.search.ph": "搜尋項目或備註…",
    "ad.costs.col.no": "項次",
    "ad.costs.col.name": "項目規格",
    "ad.costs.col.unit": "單位",
    "ad.costs.col.prev": "上季（{label}）",
    "ad.costs.col.current": "本季",
    "ad.costs.col.note": "備註",
    "ad.costs.col.actions": "操作",
    "ad.costs.row.save": "儲存",
    "ad.costs.row.saved": "已更新項目",
    "ad.costs.edited": "已編輯",
    "ad.costs.priceHint": "格式：2100-3000、13,000、145-190萬",
    "ad.costs.csv": "匯出 CSV",
    "ad.costs.empty": "沒有符合的項目"
  },
  en: {
    "ad.costs.title": "Construction cost rates",
    "ad.costs.desc": "Maintain the market-rate table: edit each item's current price range and note, update the quarter label and survey date. “Start a new quarter” rolls the current prices into the previous column so only changed items need editing. The public estimate page reads this live.",
    "ad.costs.meta.t": "Quarter metadata",
    "ad.costs.meta.labelZh": "Quarter label (Traditional Chinese)",
    "ad.costs.meta.labelEn": "Quarter label (English)",
    "ad.costs.meta.published": "Survey date",
    "ad.costs.meta.sourceZh": "Source (Traditional Chinese)",
    "ad.costs.meta.sourceEn": "Source (English)",
    "ad.costs.meta.noteZh": "Note (Traditional Chinese)",
    "ad.costs.meta.noteEn": "Note (English)",
    "ad.costs.meta.save": "Save quarter metadata",
    "ad.costs.meta.saved": "Quarter metadata updated",
    "ad.costs.roll.t": "Start a new quarter",
    "ad.costs.roll.d": "Rolls every current price into the previous column and keeps it as the starting price for the new quarter; edit only the items that moved.",
    "ad.costs.roll.labelZh": "New quarter label (Traditional Chinese)",
    "ad.costs.roll.labelEn": "New quarter label (English)",
    "ad.costs.roll.published": "New survey date",
    "ad.costs.roll.go": "Start new quarter",
    "ad.costs.roll.confirm": "Start the new quarter “{label}”? Current prices will roll into the previous column.",
    "ad.costs.rolled": "New quarter started",
    "ad.costs.reset": "Restore built-in table",
    "ad.costs.resetConfirm": "Discard all edits and restore the built-in table? This cannot be undone.",
    "ad.costs.resetDone": "Built-in table restored",
    "ad.costs.items.t": "Rate items",
    "ad.costs.items.count": "Showing {n} / {total} items",
    "ad.costs.search.ph": "Search items or notes…",
    "ad.costs.col.no": "No.",
    "ad.costs.col.name": "Item",
    "ad.costs.col.unit": "Unit",
    "ad.costs.col.prev": "Previous ({label})",
    "ad.costs.col.current": "Current",
    "ad.costs.col.note": "Note",
    "ad.costs.col.actions": "Actions",
    "ad.costs.row.save": "Save",
    "ad.costs.row.saved": "Item updated",
    "ad.costs.edited": "edited",
    "ad.costs.priceHint": "Format: a range like 2100-3000 or a unit price like 13,000; ranges may carry the 10k suffix used by the source table.",
    "ad.costs.csv": "Export CSV",
    "ad.costs.empty": "No matching items"
  }
});

const emptyPayload = () => ({ meta: {}, sections: [], stats: { sections: 0, items: 0, edited: 0 } });

export function loadCosts(st) {
  if (!st.costsSection) st.costsSection = "structural";
  if (!st.costsQuery) st.costsQuery = "";
  return get("/api/admin/costs").then((d) => { st.costs = d; });
}

export function createCostsPanel(ctx) {
  const { st } = ctx;
  const en = getLang() === "en";
  const data = st.costs || emptyPayload();
  const meta = data.meta || {};
  const sections = data.sections || [];
  const L = (pair) => (pair && (en ? pair.en : pair.zh)) || "";
  const metaText = (zhKey, enKey) => (en ? meta[enKey] : meta[zhKey]) || meta[zhKey] || "";

  const setCosts = (d) => { st.costs = d; st.costsDraft = {}; };

  // ── quarter metadata editor ─────────────────────────────────────
  const metaDraft = () => {
    if (!st.costsMetaDraft) {
      st.costsMetaDraft = {
        labelZh: meta.labelZh || "", labelEn: meta.labelEn || "", published: meta.published || "",
        sourceZh: meta.sourceZh || "", sourceEn: meta.sourceEn || "", noteZh: meta.noteZh || "", noteEn: meta.noteEn || ""
      };
    }
    return st.costsMetaDraft;
  };
  const metaInput = (key, labelKey) => {
    const draft = metaDraft();
    return field(t(labelKey), h("input", {
      class: "input", type: "text", value: draft[key],
      onInput: (e) => { draft[key] = e.target.value; }
    }));
  };
  const saveMeta = async (ev) => {
    ev.preventDefault();
    if (st.costsBusy) return;
    st.costsBusy = true;
    try {
      const d = await patch("/api/admin/costs/meta", metaDraft());
      if (ctx.isDisposed()) return;
      setCosts(d); st.costsMetaDraft = null;
      toast(t("ad.costs.meta.saved"), "ok", 2200);
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3600);
    } finally {
      st.costsBusy = false;
      ctx.rerender();
    }
  };

  // ── roll into a new quarter ─────────────────────────────────────
  const rollDraft = () => {
    if (!st.costsRollDraft) st.costsRollDraft = { labelZh: "", labelEn: "", published: "" };
    return st.costsRollDraft;
  };
  const rollInput = (key, labelKey) => {
    const draft = rollDraft();
    return field(t(labelKey), h("input", {
      class: "input", type: "text", value: draft[key],
      onInput: (e) => { draft[key] = e.target.value; }
    }));
  };
  const doRoll = async (ev) => {
    ev.preventDefault();
    if (st.costsBusy) return;
    const draft = rollDraft();
    if (!draft.labelZh.trim() || !draft.labelEn.trim() || !draft.published.trim()) return;
    const ok = await confirmDialog({
      title: t("ad.costs.roll.t"),
      message: t("ad.costs.roll.confirm", { label: draft.labelZh.trim() }),
      okLabel: t("ad.costs.roll.go")
    });
    if (!ok) return;
    st.costsBusy = true;
    try {
      const d = await post("/api/admin/costs/roll", { labelZh: draft.labelZh, labelEn: draft.labelEn, published: draft.published });
      if (ctx.isDisposed()) return;
      setCosts(d); st.costsRollDraft = null; st.costsMetaDraft = null;
      toast(t("ad.costs.rolled"), "ok", 2200);
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3600);
    } finally {
      st.costsBusy = false;
      ctx.rerender();
    }
  };

  const doReset = async () => {
    if (st.costsBusy) return;
    const ok = await confirmDialog({
      title: t("ad.costs.reset"),
      message: t("ad.costs.resetConfirm"),
      okLabel: t("ad.costs.reset"),
      danger: true
    });
    if (!ok) return;
    st.costsBusy = true;
    try {
      const d = await post("/api/admin/costs/reset", {});
      if (ctx.isDisposed()) return;
      setCosts(d); st.costsMetaDraft = null; st.costsRollDraft = null;
      toast(t("ad.costs.resetDone"), "ok", 2200);
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3600);
    } finally {
      st.costsBusy = false;
      ctx.rerender();
    }
  };

  // ── item rows ───────────────────────────────────────────────────
  const draftOf = (item) => {
    const drafts = st.costsDraft || {};
    return drafts[item.id] || { current: item.current, note: item.note || "" };
  };
  const setDraft = (item, patchObj) => {
    st.costsDraft = { ...(st.costsDraft || {}), [item.id]: { ...draftOf(item), ...patchObj } };
  };
  const saveRow = async (item) => {
    if (st.costsBusy) return;
    const draft = draftOf(item);
    st.costsBusy = true;
    try {
      const d = await patch(`/api/admin/costs/items/${encodeURIComponent(item.id)}`, { current: draft.current, note: draft.note });
      if (ctx.isDisposed()) return;
      setCosts(d);
      toast(t("ad.costs.row.saved"), "ok", 1600);
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3600);
    } finally {
      st.costsBusy = false;
      ctx.rerender();
    }
  };

  const regionPills = h("div", { class: "row gap-sm wrap" }, sections.map((s) =>
    h("button", {
      type: "button", class: `chip chip-btn${st.costsSection === s.id ? " on" : ""}`,
      onClick: () => { st.costsSection = s.id; ctx.rerender(); }
    }, L(s))
  ));
  const searchInput = h("input", {
    class: "input input-sm", type: "search", value: st.costsQuery || "", placeholder: t("ad.costs.search.ph"),
    onInput: (e) => { st.costsQuery = e.target.value; ctx.rerender(); }
  });

  const section = sections.find((s) => s.id === st.costsSection) || sections[0] || { items: [], zh: "", en: "" };
  const q = (st.costsQuery || "").trim().toLowerCase();
  const rows = (section.items || []).filter((it) => !q || `${it.name} ${it.note || ""}`.toLowerCase().includes(q));
  const total = (data.stats && data.stats.items) || 0;

  const itemRows = rows.map((item) => {
    const draft = draftOf(item);
    const isDirty = () => {
      const d = draftOf(item);
      return d.current !== item.current || (d.note || "") !== (item.note || "");
    };
    const saveBtn = h("button", {
      type: "button", class: "btn btn-sm btn-outline",
      onClick: () => saveRow(item)
    }, t("ad.costs.row.save"));
    saveBtn.disabled = !isDirty();
    const onEdit = (patchObj) => { setDraft(item, patchObj); saveBtn.disabled = !isDirty(); };
    return h("tr", null,
      h("td", { class: "mono" }, String(item.no)),
      h("td", null, item.name, item.edited ? h("span", { class: "badge badge-info ad-costs-edited" }, t("ad.costs.edited")) : null),
      h("td", null, item.unit),
      h("td", { class: "num mono muted" }, item.previous),
      h("td", null, h("input", {
        class: "input input-sm ad-costs-price", type: "text", value: draft.current,
        onInput: (e) => onEdit({ current: e.target.value })
      })),
      h("td", null, h("input", {
        class: "input input-sm ad-costs-note", type: "text", value: draft.note || "",
        onInput: (e) => onEdit({ note: e.target.value })
      })),
      h("td", null, saveBtn)
    );
  });

  return {
    render() {
      return h("div", { class: "ad-costs" },
        h("section", { class: "card card-pad" },
          h("div", { class: "card-head" },
            h("h2", { class: "panel-title" }, t("ad.costs.title")),
            h("span", { class: "tiny muted" }, `${metaText("labelZh", "labelEn")} · ${meta.published || ""}`)
          ),
          h("p", { class: "muted" }, t("ad.costs.desc")),
          h("p", { class: "tiny muted" }, `${metaText("sourceZh", "sourceEn")} · ${t("ad.costs.items.count", { n: total, total })}`)
        ),
        h("form", { class: "card card-pad", onSubmit: saveMeta },
          h("h3", { class: "ad-costs-h" }, t("ad.costs.meta.t")),
          h("div", { class: "admin-form-grid" },
            metaInput("labelZh", "ad.costs.meta.labelZh"),
            metaInput("labelEn", "ad.costs.meta.labelEn"),
            metaInput("published", "ad.costs.meta.published"),
            metaInput("sourceZh", "ad.costs.meta.sourceZh"),
            metaInput("sourceEn", "ad.costs.meta.sourceEn"),
            metaInput("noteZh", "ad.costs.meta.noteZh"),
            metaInput("noteEn", "ad.costs.meta.noteEn")
          ),
          h("div", { class: "row gap-sm mt-2" },
            h("button", { type: "submit", class: "btn btn-primary btn-sm", disabled: Boolean(st.costsBusy) }, t("ad.costs.meta.save")),
            h("button", { type: "button", class: "btn btn-outline btn-sm", disabled: Boolean(st.costsBusy), onClick: doReset }, t("ad.costs.reset"))
          )
        ),
        h("form", { class: "card card-pad", onSubmit: doRoll },
          h("h3", { class: "ad-costs-h" }, t("ad.costs.roll.t")),
          h("p", { class: "muted" }, t("ad.costs.roll.d")),
          h("div", { class: "admin-form-grid" },
            rollInput("labelZh", "ad.costs.roll.labelZh"),
            rollInput("labelEn", "ad.costs.roll.labelEn"),
            rollInput("published", "ad.costs.roll.published")
          ),
          h("button", { type: "submit", class: "btn btn-primary btn-sm mt-2", disabled: Boolean(st.costsBusy) }, t("ad.costs.roll.go"))
        ),
        h("section", { class: "card card-pad" },
          h("div", { class: "card-head" },
            h("h2", { class: "panel-title" }, t("ad.costs.items.t")),
            h("div", { class: "row gap-sm" },
              h("span", { class: "tiny muted" }, t("ad.costs.items.count", { n: rows.length, total })),
              h("a", { class: "btn btn-sm btn-outline", href: "/api/costs/rates.csv", download: "" }, t("ad.costs.csv"))
            )
          ),
          h("div", { class: "ad-costs-tools" }, regionPills, searchInput),
          h("p", { class: "tiny muted" }, t("ad.costs.priceHint")),
          h("div", { class: "table-wrap" },
            h("table", { class: "data ad-costs-table" },
              h("thead", null, h("tr", null,
                h("th", null, t("ad.costs.col.no")),
                h("th", null, t("ad.costs.col.name")),
                h("th", null, t("ad.costs.col.unit")),
                h("th", { class: "num" }, t("ad.costs.col.prev", { label: en ? meta.prevLabelEn : meta.prevLabelZh })),
                h("th", null, t("ad.costs.col.current")),
                h("th", null, t("ad.costs.col.note")),
                h("th", null, t("ad.costs.col.actions"))
              )),
              h("tbody", null, itemRows.length ? itemRows : h("tr", null, h("td", { colspan: "7", class: "muted" }, t("ad.costs.empty"))))
            )
          )
        )
      );
    }
  };
}
