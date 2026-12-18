// Admin panel: credit grants.
// A grant adds real credits to the user's balance immediately; deleting a grant
// record reverses the same amount.

import { addDict, t, getLang, errText } from "../i18n.js";
import { h, toast, fmtDate, fmtNum, confirmDialog } from "../ui.js";
import { get, post, del } from "../api.js";

addDict({
  zh: {
    "ad.grants.title": "積分發放",
    "ad.grants.desc": "發放積分給指定使用者（例如活動獎勵、補償），發放後立即計入餘額，可查詢與刪除紀錄。",
    "ad.grants.balanceNote": "發放會立即增加使用者的積分餘額；刪除發放紀錄時會扣回相同數量（餘額最低為 0）。新註冊帳號另贈 200 積分。",
    "ad.grants.formTitle": "新增發放",
    "ad.grants.username": "使用者名稱 *",
    "ad.grants.usernamePh": "輸入或選擇使用者名稱",
    "ad.grants.amount": "發放數量（整數 1–100000）*",
    "ad.grants.amountHint": "發放後立即計入使用者餘額。",
    "ad.grants.note": "備註（選填，最多 200 字）",
    "ad.grants.notePh": "例如：開幕活動獎勵",
    "ad.grants.submit": "發放積分",
    "ad.grants.added": "已發放：{name} +{amount}（餘額 {balance}）",
    "ad.grants.deleted": "已刪除發放紀錄並扣回積分",
    "ad.grants.userRequired": "請填寫使用者名稱",
    "ad.grants.userNotFound": "找不到該使用者",
    "ad.grants.amountInvalid": "數量必須是 1 到 100000 之間的整數",
    "ad.grants.listTitle": "發放紀錄（{n}）",
    "ad.grants.totalLabel": "累計記錄 {n} 筆 · 合計 {amount} 點",
    "ad.grants.empty": "尚未有任何發放紀錄",
    "ad.grants.col.time": "時間",
    "ad.grants.col.user": "使用者",
    "ad.grants.col.amount": "數量",
    "ad.grants.col.note": "備註",
    "ad.grants.col.by": "經辦人",
    "ad.grants.col.actions": "操作",
    "ad.grants.del": "刪除",
    "ad.grants.deleteConfirm": "確定要刪除「{name}」的 {amount} 點發放紀錄嗎？刪除後會從該使用者的餘額扣回相同點數。",
    "ad.grants.none": "—"
  },
  en: {
    "ad.grants.title": "Credit grants",
    "ad.grants.desc": "Grant credits to a chosen user (campaign rewards, compensation …); the amount is added to their balance immediately and records can be browsed and deleted.",
    "ad.grants.balanceNote": "A grant adds credits to the user's balance right away; deleting a grant record reverses the same amount (the balance never drops below 0). New accounts also receive 200 credits on registration.",
    "ad.grants.formTitle": "New grant",
    "ad.grants.username": "Username *",
    "ad.grants.usernamePh": "Type or pick a username",
    "ad.grants.amount": "Amount (integer 1–100000) *",
    "ad.grants.amountHint": "Added to the user's balance immediately.",
    "ad.grants.note": "Note (optional, up to 200 characters)",
    "ad.grants.notePh": "e.g. launch campaign reward",
    "ad.grants.submit": "Grant credits",
    "ad.grants.added": "Granted: {name} +{amount} (balance {balance})",
    "ad.grants.deleted": "Grant record deleted and credits reversed",
    "ad.grants.userRequired": "Enter a username",
    "ad.grants.userNotFound": "No such user",
    "ad.grants.amountInvalid": "Amount must be an integer between 1 and 100000",
    "ad.grants.listTitle": "Grant records ({n})",
    "ad.grants.totalLabel": "{n} record|records · {amount} point|points total",
    "ad.grants.empty": "No grant records yet",
    "ad.grants.col.time": "Time",
    "ad.grants.col.user": "User",
    "ad.grants.col.amount": "Amount",
    "ad.grants.col.note": "Note",
    "ad.grants.col.by": "Recorded by",
    "ad.grants.col.actions": "Actions",
    "ad.grants.del": "Delete",
    "ad.grants.deleteConfirm": "Delete the {amount}-point grant record for “{name}”? The same amount will be deducted from the user's balance.",    "ad.grants.none": "—"
  }
});

function emptyDraft() {
  return { username: "", amount: "", note: "" };
}

export function loadGrants(st) {
  if (!st.grantDraft) st.grantDraft = emptyDraft();
  return get("/api/admin/credits/grants").then((d) => {
    st.grants = d.items || [];
    st.grantsMeta = {
      total: d.total || 0,
      totalAmount: d.totalAmount || 0,
      limits: d.limits || {}
    };
  });
}

export function createGrantsPanel(ctx) {
  const { st } = ctx;
  const setDraft = (key, value) => { st.grantDraft = { ...st.grantDraft, [key]: value }; };

  async function submit(ev) {
    ev.preventDefault();
    if (st.grantBusy) return;
    const draft = st.grantDraft || emptyDraft();
    const username = draft.username.trim();
    const amount = Number(draft.amount);
    if (!username) { toast(t("ad.grants.userRequired"), "err", 2600); return; }
    if (!Number.isInteger(amount) || amount < 1 || amount > 100000) { toast(t("ad.grants.amountInvalid"), "err", 3000); return; }
    st.grantBusy = true;
    ctx.rerender();
    try {
      const res = await post("/api/admin/credits/grants", { username, amount, note: draft.note.trim() });
      if (ctx.isDisposed()) return;
      st.grants = res.items || [];
      st.grantsMeta = { total: res.total || 0, totalAmount: res.totalAmount || 0, limits: res.limits || {} };
      toast(t("ad.grants.added", { name: res.item.username, amount: fmtNum(res.item.amount), balance: fmtNum(res.balance ?? res.item.balanceAfter ?? 0) }), "ok", 2600);
      st.grantDraft = emptyDraft();
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3600);
    } finally {
      st.grantBusy = false;
      ctx.rerender();
    }
  }

  async function remove(item) {
    const ok = await confirmDialog({
      title: t("ad.grants.del"),
      message: t("ad.grants.deleteConfirm", { name: item.username, amount: fmtNum(item.amount) }),
      okLabel: t("ad.grants.del"), cancelLabel: t("common.cancel"), danger: true
    });
    if (!ok || ctx.isDisposed()) return;
    try {
      const res = await del(`/api/admin/credits/grants/${encodeURIComponent(item.id)}`);
      if (ctx.isDisposed()) return;
      st.grants = res.items || [];
      st.grantsMeta = { total: res.total || 0, totalAmount: res.totalAmount || 0, limits: res.limits || {} };
      toast(t("ad.grants.deleted"), "ok", 2000);
      ctx.rerender();
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3400);
    }
  }

  function renderForm() {
    const draft = st.grantDraft || emptyDraft();
    const userNames = (st.users || []).map((u) => u.username);
    return h("section", { class: "card card-pad" },
      h("div", { class: "auto-head" },
        h("div", null,
          h("h2", { class: "panel-title mb-0" }, t("ad.grants.title")),
          h("p", { class: "tiny muted auto-desc" }, t("ad.grants.desc"))),
        h("span", { class: "badge badge-info" }, t("ad.grants.formTitle"))),
      h("div", { class: "alert alert-info", role: "note" }, t("ad.grants.balanceNote")),
      h("form", { class: "admin-form", onSubmit: submit, novalidate: true },
        h("div", { class: "admin-form-grid" },
          h("label", { class: "field" },
            h("span", { class: "label" }, t("ad.grants.username")),
            h("input", {
              class: "input", type: "text", list: "grant-users", autocomplete: "off", maxlength: "40",
              placeholder: t("ad.grants.usernamePh"), value: draft.username,
              onInput: (e) => setDraft("username", e.target.value)
            }),
            h("datalist", { id: "grant-users" }, userNames.map((n) => h("option", { value: n })))),
          h("label", { class: "field" },
            h("span", { class: "label" }, t("ad.grants.amount")),
            h("input", {
              class: "input", type: "number", min: "1", max: "100000", step: "1", value: draft.amount,
              onInput: (e) => setDraft("amount", e.target.value)
            }),
            h("span", { class: "hint" }, t("ad.grants.amountHint"))),
          h("label", { class: "field" },
            h("span", { class: "label" }, t("ad.grants.note")),
            h("input", {
              class: "input", type: "text", maxlength: "200", placeholder: t("ad.grants.notePh"), value: draft.note,
              onInput: (e) => setDraft("note", e.target.value)
            }))),
        h("div", { class: "admin-form-actions" },
          h("button", { type: "submit", class: "btn btn-primary", disabled: Boolean(st.grantBusy) }, t("ad.grants.submit")))));
  }

  function renderRow(item) {
    return h("tr", null,
      h("td", { class: "tiny muted mono" }, fmtDate(item.createdAt, getLang())),
      h("td", null, h("b", null, item.username)),
      h("td", { class: "mono" }, `+${fmtNum(item.amount)}`),
      h("td", null, item.note || h("span", { class: "tiny muted" }, t("ad.grants.none"))),
      h("td", { class: "tiny muted" }, item.by || t("ad.grants.none")),
      h("td", null, h("div", { class: "link-actions" },
        h("button", { type: "button", class: "btn btn-sm btn-danger-soft", onClick: () => remove(item) }, t("ad.grants.del")))));
  }

  return {
    render() {
      const items = st.grants || [];
      const meta = st.grantsMeta || {};
      return h("div", { class: "admin-stack" },
        renderForm(),
        h("section", { class: "card card-pad" },
          h("div", { class: "auto-head" },
            h("h2", { class: "panel-title mb-0" }, t("ad.grants.listTitle", { n: fmtNum(items.length) })),
            h("span", { class: "tiny muted" }, t("ad.grants.totalLabel", { n: fmtNum(meta.total || items.length), amount: fmtNum(meta.totalAmount || 0) }))),
          items.length
            ? h("div", { class: "table-wrap" },
              h("table", { class: "data" },
                h("thead", null, h("tr", null,
                  ["time", "user", "amount", "note", "by", "actions"].map((k) => h("th", null, t(`ad.grants.col.${k}`))))),
                h("tbody", null, items.map(renderRow))))
            : h("div", { class: "empty-soft" }, t("ad.grants.empty"))));
    }
  };
}
