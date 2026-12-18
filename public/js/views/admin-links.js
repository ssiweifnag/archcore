// Admin panel: external links shown on the public About page (add / edit / toggle / delete).

import { addDict, t, getLang, errText } from "../i18n.js";
import { h, toast, confirmDialog } from "../ui.js";
import { get, post, patch, del } from "../api.js";
import { field } from "./admin-ui.js";

addDict({
  zh: {
    "ad.links.title": "外部連結管理",
    "ad.links.desc": "管理顯示於「關於平台」頁面的外部資源：新增、編輯、啟用／停用、排序與刪除。僅接受 http:// 或 https:// 網址。",
    "ad.links.publicNote": "啟用中的連結會顯示在「關於平台」頁面的「外部資源」區塊，依排序值由小到大排列。",
    "ad.links.formAdd": "新增連結",
    "ad.links.formEdit": "編輯連結",
    "ad.links.titleZh": "中文標題",
    "ad.links.titleEn": "英文標題",
    "ad.links.titleHint": "中英文標題至少填寫一項。",
    "ad.links.url": "網址 *",
    "ad.links.urlPh": "https://example.com/",
    "ad.links.descZh": "中文說明（選填）",
    "ad.links.descEn": "英文說明（選填）",
    "ad.links.order": "排序（0–9999）",
    "ad.links.orderHint": "數字越小越前面，預設 100。",
    "ad.links.enabled": "啟用（顯示於公開頁面）",
    "ad.links.add": "新增連結",
    "ad.links.save": "儲存變更",
    "ad.links.cancel": "取消編輯",
    "ad.links.added": "已新增連結",
    "ad.links.updated": "已更新連結",
    "ad.links.deleted": "已刪除連結",
    "ad.links.toggled": "已更新連結狀態",
    "ad.links.listTitle": "連結清單（{n}）",
    "ad.links.empty": "尚未建立任何外部連結",
    "ad.links.on": "啟用中",
    "ad.links.off": "已停用",
    "ad.links.orderShort": "排序 {n}",
    "ad.links.enable": "啟用",
    "ad.links.disable": "停用",
    "ad.links.edit": "編輯",
    "ad.links.del": "刪除",
    "ad.links.deleteConfirm": "確定要刪除連結「{title}」嗎？此操作無法復原。"
  },
  en: {
    "ad.links.title": "External links",
    "ad.links.desc": "Manage the external resources shown on the About page: add, edit, enable/disable, reorder and delete links. Only http:// and https:// URLs are accepted.",
    "ad.links.publicNote": "Enabled links appear in the “External resources” section of the About page, sorted by their order value (ascending).",
    "ad.links.formAdd": "Add link",
    "ad.links.formEdit": "Edit link",
    "ad.links.titleZh": "Title (Traditional Chinese)",
    "ad.links.titleEn": "Title (English)",
    "ad.links.titleHint": "Fill in at least one of the two titles.",
    "ad.links.url": "URL *",
    "ad.links.urlPh": "https://example.com/",
    "ad.links.descZh": "Description (Traditional Chinese, optional)",
    "ad.links.descEn": "Description (English, optional)",
    "ad.links.order": "Order (0–9999)",
    "ad.links.orderHint": "Lower numbers come first; default 100.",
    "ad.links.enabled": "Enabled (visible on the public page)",
    "ad.links.add": "Add link",
    "ad.links.save": "Save changes",
    "ad.links.cancel": "Cancel editing",
    "ad.links.added": "Link added",
    "ad.links.updated": "Link updated",
    "ad.links.deleted": "Link deleted",
    "ad.links.toggled": "Link status updated",
    "ad.links.listTitle": "Links ({n})",
    "ad.links.empty": "No external links yet",
    "ad.links.on": "Enabled",
    "ad.links.off": "Disabled",
    "ad.links.orderShort": "order {n}",
    "ad.links.enable": "Enable",
    "ad.links.disable": "Disable",
    "ad.links.edit": "Edit",
    "ad.links.del": "Delete",
    "ad.links.deleteConfirm": "Delete the link “{title}”? This cannot be undone."
  }
});

function defaultDraft() {
  return { titleZh: "", titleEn: "", url: "", descZh: "", descEn: "", order: "100", enabled: true };
}

export function loadLinks(st) {
  if (!st.linkDraft) st.linkDraft = defaultDraft();
  return get("/api/admin/links").then((d) => { st.links = d.items || []; });
}

function buildPayload(d) {
  const order = String(d.order).trim() === "" ? 100 : Number(d.order);
  return {
    titleZh: d.titleZh.trim(), titleEn: d.titleEn.trim(), url: d.url.trim(),
    descZh: d.descZh.trim(), descEn: d.descEn.trim(),
    order: Number.isFinite(order) ? order : 100,
    enabled: Boolean(d.enabled)
  };
}

export function createLinksPanel(ctx) {
  const { st } = ctx;
  const en = getLang() === "en";
  const setDraft = (key, value) => { st.linkDraft = { ...st.linkDraft, [key]: value }; };

  function textInput(key, attrs = {}) {
    const { hint, ...rest } = attrs;
    return field(t(`ad.links.${key}`), h("input", {
      class: "input", type: "text", value: st.linkDraft[key],
      onInput: (e) => setDraft(key, e.target.value), ...rest
    }), hint || null);
  }

  async function save(ev) {
    ev.preventDefault();
    if (st.linkBusy) return;
    st.linkBusy = true;
    ctx.rerender();
    const editingId = st.linkEditing;
    try {
      const body = buildPayload(st.linkDraft);
      const res = editingId
        ? await patch(`/api/admin/links/${encodeURIComponent(editingId)}`, body)
        : await post("/api/admin/links", body);
      if (ctx.isDisposed()) return;
      st.links = res.items || [];
      toast(t(editingId ? "ad.links.updated" : "ad.links.added"), "ok", 2200);
      st.linkDraft = defaultDraft();
      st.linkEditing = null;
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3600);
    } finally {
      st.linkBusy = false;
      ctx.rerender();
    }
  }

  function cancelEdit() {
    st.linkEditing = null;
    st.linkDraft = defaultDraft();
    ctx.rerender();
  }

  function startEdit(item) {
    st.linkDraft = {
      titleZh: item.titleZh || "", titleEn: item.titleEn || "", url: item.url || "",
      descZh: item.descZh || "", descEn: item.descEn || "",
      order: String(item.order ?? 100), enabled: item.enabled !== false
    };
    st.linkEditing = item.id;
    ctx.rerender();
    const formCard = document.getElementById("link-form-card");
    if (formCard && typeof formCard.scrollIntoView === "function") formCard.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function toggle(item) {
    try {
      const res = await patch(`/api/admin/links/${encodeURIComponent(item.id)}`, { enabled: !(item.enabled !== false) });
      if (ctx.isDisposed()) return;
      st.links = res.items || [];
      toast(t("ad.links.toggled"), "ok", 1800);
      ctx.rerender();
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3400);
    }
  }

  async function remove(item) {
    const title = en ? (item.titleEn || item.titleZh) : (item.titleZh || item.titleEn);
    const ok = await confirmDialog({
      title: t("ad.links.del"), message: t("ad.links.deleteConfirm", { title }),
      okLabel: t("ad.links.del"), cancelLabel: t("common.cancel"), danger: true
    });
    if (!ok || ctx.isDisposed()) return;
    try {
      const res = await del(`/api/admin/links/${encodeURIComponent(item.id)}`);
      if (ctx.isDisposed()) return;
      st.links = res.items || [];
      if (st.linkEditing === item.id) { st.linkEditing = null; st.linkDraft = defaultDraft(); }
      toast(t("ad.links.deleted"), "ok", 2000);
      ctx.rerender();
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3400);
    }
  }

  function renderForm() {
    const editing = Boolean(st.linkEditing);
    return h("section", { class: "card card-pad", id: "link-form-card" },
      h("div", { class: "auto-head" },
        h("div", null,
          h("h2", { class: "panel-title mb-0" }, t("ad.links.title")),
          h("p", { class: "tiny muted auto-desc" }, t("ad.links.desc"))),
        h("span", { class: `badge ${editing ? "badge-warn" : "badge-info"}` }, t(editing ? "ad.links.formEdit" : "ad.links.formAdd"))),
      h("form", { class: "admin-form", onSubmit: save, novalidate: true },
        h("div", { class: "admin-form-grid" },
          textInput("titleZh", { maxlength: "120", hint: t("ad.links.titleHint") }),
          textInput("titleEn", { maxlength: "120", spellcheck: "false" }),
          textInput("url", { maxlength: "500", spellcheck: "false", placeholder: t("ad.links.urlPh"), autocomplete: "off" }),
          textInput("descZh", { maxlength: "300" }),
          textInput("descEn", { maxlength: "300", spellcheck: "false" }),
          field(t("ad.links.order"), h("input", {
            class: "input", type: "number", min: "0", max: "9999", step: "1", value: st.linkDraft.order,
            onInput: (e) => setDraft("order", e.target.value)
          }), t("ad.links.orderHint"))),
        h("label", { class: "admin-check" },
          h("input", { type: "checkbox", checked: st.linkDraft.enabled, onChange: (e) => setDraft("enabled", e.target.checked) }),
          h("span", null, t("ad.links.enabled"))),
        h("div", { class: "admin-form-actions" },
          h("button", { type: "submit", class: "btn btn-primary", disabled: st.linkBusy }, editing ? t("ad.links.save") : t("ad.links.add")),
          editing ? h("button", { type: "button", class: "btn btn-outline", disabled: st.linkBusy, onClick: cancelEdit }, t("ad.links.cancel")) : null)),
      h("p", { class: "tiny muted auto-every" }, t("ad.links.publicNote")));
  }

  function renderItem(item) {
    const on = item.enabled !== false;
    const title = en ? (item.titleEn || item.titleZh) : (item.titleZh || item.titleEn);
    const desc = en ? (item.descEn || item.descZh) : (item.descZh || item.descEn);
    return h("li", { class: `link-item${on ? "" : " off"}` },
      h("div", { class: "link-main" },
        h("div", { class: "link-head" },
          h("span", { class: `badge ${on ? "badge-ok" : "badge"}` }, t(on ? "ad.links.on" : "ad.links.off")),
          h("b", { class: "link-title" }, title),
          h("span", { class: "tiny muted mono" }, t("ad.links.orderShort", { n: item.order }))),
        h("div", { class: "link-url mono tiny" }, item.url),
        desc ? h("p", { class: "tiny muted link-desc" }, desc) : null),
      h("div", { class: "link-actions" },
        h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => toggle(item) }, t(on ? "ad.links.disable" : "ad.links.enable")),
        h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => startEdit(item) }, t("ad.links.edit")),
        h("button", { type: "button", class: "btn btn-sm btn-danger-soft", onClick: () => remove(item) }, t("ad.links.del"))));
  }

  return {
    render() {
      const items = st.links || [];
      return h("div", { class: "admin-stack" },
        renderForm(),
        h("section", { class: "card card-pad" },
          h("h2", { class: "panel-title" }, t("ad.links.listTitle", { n: items.length })),
          items.length
            ? h("ul", { class: "link-list" }, items.map(renderItem))
            : h("div", { class: "empty-soft" }, t("ad.links.empty"))));
    }
  };
}
