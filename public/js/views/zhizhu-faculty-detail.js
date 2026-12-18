// Full faculty profile renderer: the 17 record sections kept by the FCU School of Architecture directory.

import { addDict, t, getLang } from "../i18n.js";
import { h } from "../ui.js";

addDict({
  zh: {
    "awfd.currJob": "現職",
    "awfd.expFcu": "校內經歷",
    "awfd.expOther": "校外經歷",
    "awfd.projects": "研究計畫",
    "awfd.industryProjects": "產學合作計畫",
    "awfd.teachingProjects": "教學計畫",
    "awfd.journal": "期刊論文",
    "awfd.conference": "研討會論文",
    "awfd.books": "專書與報告",
    "awfd.techReports": "技術報告",
    "awfd.patents": "專利",
    "awfd.awards": "獲獎與榮譽",
    "awfd.speeches": "演講",
    "awfd.materials": "刊物文章",
    "awfd.performances": "展演作品",
    "awfd.present": "至今",
    "awfd.more": "顯示全部（{n}）",
    "awfd.less": "收合"
  },
  en: {
    "awfd.currJob": "Current position",
    "awfd.expFcu": "FCU experience",
    "awfd.expOther": "Other experience",
    "awfd.projects": "Research projects",
    "awfd.industryProjects": "Industry collaboration",
    "awfd.teachingProjects": "Teaching projects",
    "awfd.journal": "Journal articles",
    "awfd.conference": "Conference papers",
    "awfd.books": "Books and reports",
    "awfd.techReports": "Technical reports",
    "awfd.patents": "Patents",
    "awfd.awards": "Awards and honors",
    "awfd.speeches": "Invited talks",
    "awfd.materials": "Media articles",
    "awfd.performances": "Exhibitions and works",
    "awfd.present": "Present",
    "awfd.more": "Show all ({n})",
    "awfd.less": "Show less"
  }
});

const COLLAPSE_AFTER = 6;
const OPEN_END = "9999-12-31";

function ym(s) {
  return typeof s === "string" && /^\d{4}/.test(s) ? s.slice(0, 7) : "";
}

function period(from, to, current) {
  const a = ym(from);
  const b = current || to === OPEN_END ? t("awfd.present") : ym(to);
  if (a && b) return `${a} – ${b}`;
  return a || b || "";
}

function metaLine(parts) {
  const list = parts.filter((x) => x !== null && x !== undefined && String(x).trim() !== "");
  if (!list.length) return null;
  return h("div", { class: "awfd-meta tiny muted" }, list.join(" · "));
}

const SECTIONS = [
  { key: "currJob", title: (x) => x.title, meta: (x) => [x.org, x.period] },
  { key: "expFcu", title: (x, en) => (en ? x.titleEn || x.title : x.title), meta: (x, en) => [en ? x.unitEn || x.unit : x.unit, period(x.from, x.to, x.current)] },
  { key: "expOther", title: (x) => x.title, meta: (x, en) => [en && x.orgEn ? x.orgEn : x.org, x.unit, period(x.from, x.to)] },
  { key: "projects", title: (x) => x.name, meta: (x) => [x.role, x.category, x.sponsor, x.statusName, period(x.start, x.end)] },
  { key: "industryProjects", title: (x) => x.name, meta: (x) => [x.role, period(x.start, x.end)] },
  { key: "teachingProjects", title: (x) => x.name, meta: (x) => [x.role, x.category, x.sponsor, x.statusName, period(x.start, x.end)] },
  { key: "journal", title: (x) => x.paper, meta: (x) => [x.journal, x.vol, ym(x.date), x.status, x.authors, x.index, x.country] },
  { key: "conference", title: (x) => x.paper, meta: (x) => [x.name, x.place, x.style, ym(x.start), x.vol, x.authors] },
  { key: "books", title: (x) => x.name, meta: (x) => [x.editor, x.category, x.country, ym(x.date), x.authors, x.pages] },
  { key: "techReports", title: (x) => x.title, meta: (x) => [x.editor, x.org, ym(x.date), x.vol, x.authors, x.memo] },
  { key: "patents", title: (x) => x.name, meta: (x) => [x.status, x.category, x.country, x.docNo, ym(x.start), x.authors] },
  { key: "awards", title: (x) => x.title, meta: (x) => [x.org, x.property, ym(x.date), x.memo] },
  { key: "speeches", title: (x) => x.title, meta: (x) => [x.venue, ym(x.date)] },
  { key: "materials", title: (x) => x.topic, meta: (x) => [x.magazine, x.vol, x.authors] },
  { key: "performances", title: (x) => x.work, meta: (x) => [x.activity, x.place, ym(x.date)] }
];

function sectionBody(section, items) {
  const en = getLang() === "en";
  const head = h("h3", { class: "aw-sub awfd-head" }, t(`awfd.${section.key}`), " ", h("span", { class: "awfd-cnt mono" }, String(items.length)));
  const rows = items.map((x, i) => ({
    i,
    el: h("li", { class: "awfd-item", hidden: i >= COLLAPSE_AFTER || null },
      h("div", { class: "awfd-title" }, String(section.title(x, en) || "")),
      metaLine(section.meta(x, en))
    )
  }));
  let expanded = false;
  const toggle = items.length > COLLAPSE_AFTER ? h("button", {
    type: "button",
    class: "link-btn awfd-toggle",
    onClick: () => {
      expanded = !expanded;
      for (const r of rows) if (r.i >= COLLAPSE_AFTER) r.el.hidden = !expanded;
      toggle.textContent = expanded ? t("awfd.less") : t("awfd.more", { n: items.length });
    }
  }, t("awfd.more", { n: items.length })) : null;
  return h("section", { class: "awfd-sec" }, head, h("ol", { class: "awfd-list" }, rows.map((r) => r.el)), toggle);
}

export function facultyDetailSections(f) {
  const out = [];
  for (const s of SECTIONS) {
    const items = Array.isArray(f[s.key]) ? f[s.key].filter((x) => x && typeof x === "object") : [];
    if (items.length) out.push(sectionBody(s, items));
  }
  return out;
}
