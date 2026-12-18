// Introductions tab of ArchWeave: all 26 official FCU School of Architecture page introductions, by category.

import { addDict, t, getLang } from "../i18n.js";
import { h } from "../ui.js";
import { extLink } from "./zhizhu-detail.js";
import "./zhizhu-i18n.js";

addDict({
  zh: {
    "awi.title": "學院介紹",
    "awi.all": "全部",
    "awi.count": "共 {n} 篇介紹",
    "awi.official": "官方原文頁面",
    "awi.programmes": "相關學程",
    "awi.blocks": "完整內容",
    "awi.more": "顯示全部（{n}）",
    "awi.less": "收合",
    "awi.err": "無法載入學院介紹",
    "awi.pick": "請選擇一篇介紹"
  },
  en: {
    "awi.title": "College introductions",
    "awi.all": "All",
    "awi.count": "{n} introduction|introductions",
    "awi.official": "Official page",
    "awi.programmes": "Related programmes",
    "awi.blocks": "Full text",
    "awi.more": "Show all ({n})",
    "awi.less": "Show less",
    "awi.err": "Could not load the college introductions",
    "awi.pick": "Pick an introduction"
  }
});

const COLLAPSE_AFTER = 16;

export function createIntrosTab(host, api) {
  const local = { cat: "", slug: null };
  const en = () => getLang() === "en";
  const cats = api.categories();
  const intros = api.intros();

  const countEl = h("span", { class: "awi-count tiny muted" }, t("awi.count", { n: intros.length }));
  const chipBtns = [{ id: "", label: t("awi.all"), n: intros.length }, ...cats.map((c) => ({
    id: c.id, label: en() ? c.en : c.zh, n: intros.filter((i) => i.category === c.id).length
  }))].map((c) => h("button", {
    type: "button", class: "chip chip-btn awi-chip", dataset: { cat: c.id }, "aria-pressed": String(c.id === ""),
    onClick: () => { local.cat = c.id; syncChips(); renderList(); }
  }, c.label, " ", h("span", { class: "tiny muted mono" }, String(c.n))));

  const chips = h("div", { class: "awi-chips", role: "group", "aria-label": t("awi.title") }, chipBtns);
  const bar = h("div", { class: "awi-bar card card-pad" }, h("div", { class: "awf-bar-row" }, h("strong", null, t("awi.title")), countEl), chips);
  const listEl = h("div", { class: "awi-list", role: "list", "aria-label": t("awi.title") });
  const detailBody = h("div", { class: "aw-detail-body" });
  const detailPanel = h("aside", { class: "awi-detail card card-pad" }, detailBody);
  host.replaceChildren(h("div", { class: "awi-wrap" }, bar, h("div", { class: "awi-layout" }, listEl, detailPanel)));

  function syncChips() {
    for (const b of chipBtns) {
      const on = b.dataset.cat === local.cat;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    }
  }

  function item(i) {
    const ren = en();
    return h("button", {
      type: "button", role: "listitem", class: `awi-item${i.slug === local.slug ? " is-on" : ""}`, dataset: { slug: i.slug },
      "aria-pressed": String(i.slug === local.slug),
      onClick: () => selectIntro(i.slug, true)
    },
      h("span", { class: "awi-num mono tiny" }, String(i.order || "").padStart(2, "0")),
      h("span", { class: "awi-item-main" },
        h("strong", { class: "awi-item-title" }, ren ? (i.titleEn || i.title) : i.title),
        h("span", { class: "tiny muted" }, ren ? (i.categoryEn || i.categoryZh) : i.categoryZh)
      )
    );
  }

  function renderList() {
    const shown = intros.filter((i) => !local.cat || i.category === local.cat);
    countEl.textContent = t("awi.count", { n: shown.length });
    listEl.replaceChildren(...shown.map(item));
  }

  function markActive() {
    for (const el of listEl.querySelectorAll(".awi-item")) {
      const on = el.dataset.slug === local.slug;
      el.classList.toggle("is-on", on);
      el.setAttribute("aria-pressed", String(on));
    }
  }

  function renderDetail(i) {
    const ren = en();
    const paras = (i.blocks || []).map((b) => String(b).trim()).filter(Boolean).map((b) => h("p", { class: "awi-p" }, b));
    const rows = paras.map((p, idx) => ({ el: p, idx }));
    let expanded = false;
    const toggle = paras.length > COLLAPSE_AFTER ? h("button", {
      type: "button", class: "link-btn awi-toggle",
      onClick: () => {
        expanded = !expanded;
        for (const r of rows) if (r.idx >= COLLAPSE_AFTER) r.el.hidden = !expanded;
        toggle.textContent = expanded ? t("awi.less") : t("awi.more", { n: paras.length });
      }
    }, t("awi.more", { n: paras.length })) : null;
    for (const r of rows) if (r.idx >= COLLAPSE_AFTER) r.el.hidden = true;

    const progs = (i.programmes || []).map((pid) => api.programme(pid)).filter(Boolean);
    const progBlock = progs.length ? h("section", { class: "awi-sec" },
      h("h3", { class: "aw-sub" }, t("awi.programmes")),
      h("div", { class: "row gap-sm aw-chip-row" }, progs.map((p) => h("button", {
        type: "button", class: "chip chip-btn", onClick: () => api.openTab("programmes", { programme: p.id })
      }, ren ? p.shortNameEn : p.shortName)))
    ) : null;

    const head = h("header", { class: "awf-d-head" },
      h("div", null,
        h("div", { class: "row gap-sm aw-badges" },
          h("span", { class: "badge badge-gold" }, ren ? (i.categoryEn || i.categoryZh) : i.categoryZh),
          i.order ? h("span", { class: "badge badge-dark mono" }, `#${String(i.order).padStart(2, "0")}`) : null
        ),
        h("h2", { class: "awf-d-name" }, ren ? (i.titleEn || i.title) : i.title),
        ren ? h("div", { class: "tiny muted" }, i.title) : (i.titleEn ? h("div", { class: "tiny muted" }, i.titleEn) : null),
        i.sourceTitle && i.sourceTitle !== i.title ? h("div", { class: "tiny muted" }, i.sourceTitle) : null
      ),
      h("div", { class: "aw-detail-actions" },
        i.url ? extLink(i.url, t("awi.official")) : null
      )
    );

    const summary = ren && i.summaryEn ? h("p", { class: "aw-desc" }, i.summaryEn) : null;
    const body = h("section", { class: "awi-sec" },
      h("h3", { class: "aw-sub" }, t("awi.blocks"), " ", h("span", { class: "awfd-cnt mono" }, String(paras.length))),
      h("div", { class: "awi-body" }, rows.map((r) => r.el)),
      toggle
    );
    detailBody.replaceChildren(head, summary, progBlock, body);
  }

  function selectIntro(slug, scroll) {
    const i = intros.find((x) => x.slug === slug);
    if (!i) return;
    local.slug = slug;
    api.setIntroParam(slug);
    markActive();
    renderDetail(i);
    if (scroll && window.matchMedia("(max-width: 1100px)").matches) {
      detailPanel.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function showPick() {
    detailBody.replaceChildren(h("p", { class: "muted small awf-pick" }, t("awi.pick")));
  }

  syncChips();
  renderList();
  showPick();

  return {
    activate() {
      const slug = api.state.intro;
      if (slug) {
        if (slug !== local.slug) selectIntro(slug, false);
      } else if (local.slug) {
        local.slug = null;
        markActive();
        showPick();
      }
    },
    destroy() {}
  };
}
