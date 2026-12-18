// Programmes tab of ArchWeave: official profile of each of the five FCU School of Architecture programmes.

import { addDict, t, getLang, errText, colon } from "../i18n.js";
import { h, loadingRow, fmtNum } from "../ui.js";
import { kvRow, labelOf, extLink } from "./zhizhu-detail.js";
import "./zhizhu-i18n.js";

addDict({
  zh: {
    "awp.title": "學程檔案",
    "awp.highlights": "學程亮點",
    "awp.summary": "課程科目摘要",
    "awp.courses": "表列課程",
    "awp.listedCredits": "表列學分",
    "awp.hours": "總學時",
    "awp.practice": "集中實踐",
    "awp.requiredTile": "必修（門 · 學分）",
    "awp.electiveTile": "選修（門 · 學分）",
    "awp.rules": "畢業學分規定",
    "awp.rule.grad": "畢業學分",
    "awp.rule.required": "本系必修",
    "awp.rule.elective": "本系選修",
    "awp.rule.external": "外系選修",
    "awp.rule.geFoundation": "通識基礎必修",
    "awp.rule.geElective": "通識選修",
    "awp.rule.atLeast": "至少 {n} 學分",
    "awp.rule.credits": "{n} 學分",
    "awp.goals": "培養目標",
    "awp.outcomes": "學生核心能力（畢業要求）",
    "awp.tracks": "專業方向",
    "awp.important": "重要課程",
    "awp.footnotes": "修課規定附註",
    "awp.composition": "學分構成",
    "awp.byNature": "按課程性質",
    "awp.byCategory": "按課程類別",
    "awp.viewCourses": "查看本學程課程",
    "awp.viewGraph": "在圖譜中查看",
    "awp.table": "課程科目表",
    "awp.official": "學程官方頁面",
    "awp.note": "資料依逢甲大學建築專業學院官方公告之 114 學年度必選修科目表整理，僅供學習參考，實際修課規定以校方公告為準。",
    "awp.err": "無法載入學程資料"
  },
  en: {
    "awp.title": "Programme profiles",
    "awp.highlights": "Highlights",
    "awp.summary": "Curriculum summary",
    "awp.courses": "Listed courses",
    "awp.listedCredits": "Listed credits",
    "awp.hours": "Contact hours",
    "awp.practice": "Intensive practice",
    "awp.requiredTile": "Required (courses · credits)",
    "awp.electiveTile": "Elective (courses · credits)",
    "awp.rules": "Graduation credit rules",
    "awp.rule.grad": "Graduation credits",
    "awp.rule.required": "Department required",
    "awp.rule.elective": "Department electives",
    "awp.rule.external": "External electives",
    "awp.rule.geFoundation": "General education core",
    "awp.rule.geElective": "General education electives",
    "awp.rule.atLeast": "at least {n} credits",
    "awp.rule.credits": "{n} credit|credits",
    "awp.goals": "Programme goals",
    "awp.outcomes": "Student outcomes",
    "awp.tracks": "Tracks",
    "awp.important": "Key courses",
    "awp.footnotes": "Notes on course rules",
    "awp.composition": "Credit composition",
    "awp.byNature": "By nature",
    "awp.byCategory": "By class",
    "awp.viewCourses": "View programme courses",
    "awp.viewGraph": "View in graph",
    "awp.table": "Curriculum table",
    "awp.official": "Official programme page",
    "awp.note": "Compiled from the AY114 required/elective course tables published by the School of Architecture, Feng Chia University. For study reference only; official announcements prevail.",
    "awp.err": "Could not load the programme"
  }
});

const RULE_ROWS = [
  ["grad", false],
  ["required", false],
  ["elective", true],
  ["external", true],
  ["geFoundation", false],
  ["geElective", false]
];

export function createProgrammesTab(host, api) {
  const local = { pid: null, seq: 0 };
  const wrap = h("div", { class: "awp-wrap" });
  host.replaceChildren(wrap);
  const en = () => getLang() === "en";

  function barRow(label, value, max) {
    return h("li", null,
      h("span", { class: "bar-label" }, label),
      h("span", { class: "bar-track" }, h("span", { class: "bar-fill", style: `width:${Math.max(3, Math.round((value / max) * 100))}%` })),
      h("span", { class: "bar-count mono" }, fmtNum(value)));
  }

  function render(d) {
    const pid = d.id;
    const sum = d.summary || {};
    const rules = d.creditRules || {};
    const ren = en();

    const chips = h("div", { class: "awp-progs", role: "tablist", "aria-label": t("awp.title") }, api.programmes.map((p) =>
      h("button", {
        type: "button",
        role: "tab",
        "aria-selected": String(p.id === pid),
        class: `chip chip-btn awp-prog${p.id === pid ? " on" : ""}`,
        onClick: () => { if (p.id !== pid) api.setProgramme(p.id); }
      }, ren ? p.shortNameEn : p.shortName, " ", h("span", { class: "tiny muted mono" }, p.code))));

    const head = h("header", { class: "awp-head" },
      h("div", null,
        h("h2", { class: "awp-name" }, ren ? d.nameEn : d.name),
        h("div", { class: "tiny muted" }, ren ? d.name : (d.nameEn || "")),
        h("div", { class: "row gap-sm aw-badges" },
          h("span", { class: "badge badge-gold" }, d.code),
          h("span", { class: "badge badge-dark" }, ren ? d.degreeEn : d.degree),
          h("span", { class: "badge badge-info" }, ren ? (d.yearsEn || d.yearsLabel) : d.yearsLabel),
          d.grade ? h("span", { class: "badge badge-ok" }, d.grade) : null
        )
      ),
      h("div", { class: "aw-detail-actions" },
        h("button", { type: "button", class: "btn btn-sm btn-primary", onClick: () => api.openTab("courses", { programme: pid }) }, t("awp.viewCourses")),
        h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => api.openTab("graph", { programme: pid }) }, t("awp.viewGraph")),
        d.pageUrl ? extLink(d.pageUrl, t("awp.official")) : null,
        d.tableUrl ? extLink(d.tableUrl, t("awp.table")) : null
      )
    );

    const intro = h("p", { class: "awp-intro" }, ren ? (d.introEn || d.intro) : d.intro);

    const highlights = (d.highlights || []).length ? h("section", { class: "awp-sec" },
      h("h3", { class: "aw-sub" }, t("awp.highlights")),
      h("ul", { class: "awp-bullets" }, d.highlights.map((x) => h("li", null, x)))
    ) : null;

    const tile = (v, l) => h("div", { class: "awp-stat" }, h("div", { class: "v" }, v), h("div", { class: "l" }, l));
    const reqSum = sum.required || {};
    const eleSum = sum.elective || {};
    const stats = h("div", { class: "awp-stats" },
      tile(fmtNum(sum.courses || 0), t("awp.courses")),
      tile(fmtNum(sum.listedCredits || 0), t("awp.listedCredits")),
      tile(fmtNum(sum.hours || 0), t("awp.hours")),
      tile(`${fmtNum(sum.practiceCredits || 0)} · ${sum.practiceRatio || 0}%`, t("awp.practice")),
      tile(`${fmtNum(reqSum.courses || 0)} · ${fmtNum(reqSum.credits || 0)}`, t("awp.requiredTile")),
      tile(`${fmtNum(eleSum.courses || 0)} · ${fmtNum(eleSum.credits || 0)}`, t("awp.electiveTile"))
    );

    const ruleRows = RULE_ROWS
      .filter(([k]) => rules[k] !== null && rules[k] !== undefined)
      .map(([k, mayBeMin]) => {
        const v = Number(rules[k]) || 0;
        const atLeast = mayBeMin && (k === "elective" ? rules.electiveMin : rules.externalMin) && v > 0;
        return kvRow(t(`awp.rule.${k}`), h("span", { class: "mono" }, atLeast ? t("awp.rule.atLeast", { n: fmtNum(v) }) : t("awp.rule.credits", { n: fmtNum(v) })));
      });
    const ruleBlock = ruleRows.length ? h("div", { class: "kv awp-rules" }, ruleRows) : null;

    const noteText = ren ? (d.creditRulesNoteEn || d.creditRulesNote) : d.creditRulesNote;
    const note = noteText ? h("p", { class: "awp-note" }, noteText) : null;

    const totals = pid === "p01" && api.data.meta ? api.data.meta.totals : null;
    const composition = totals ? h("section", { class: "awp-sec" },
      h("h3", { class: "aw-sub" }, t("awp.byNature")),
      h("ul", { class: "bar-list" }, Object.entries(totals.byNature).map(([k, v]) => barRow(labelOf(api.labels, k), v, Math.max(1, ...Object.values(totals.byNature))))),
      h("h3", { class: "aw-sub mt-2" }, t("awp.byCategory")),
      h("ul", { class: "bar-list" }, Object.entries(totals.byCategory).map(([k, v]) => barRow(labelOf(api.labels, k), v, Math.max(1, ...Object.values(totals.byCategory)))))
    ) : null;

    const goals = (d.goals || []).length ? h("section", { class: "awp-sec" },
      h("h3", { class: "aw-sub" }, t("awp.goals")),
      h("ol", { class: "awp-list" }, d.goals.map((g) => h("li", null,
        h("div", { class: "awp-item-head" }, h("span", { class: "badge badge-gold" }, g.code || ""), h("strong", null, ren ? (g.en || g.name) : g.name)),
        h("p", { class: "tiny muted" }, ren ? (g.descEn || g.desc) : g.desc)
      )))
    ) : null;

    const outcomes = (d.outcomes || []).length ? h("section", { class: "awp-sec" },
      h("h3", { class: "aw-sub" }, t("awp.outcomes")),
      h("ol", { class: "awp-list" }, d.outcomes.map((r) => h("li", null,
        h("div", { class: "awp-item-head" }, h("span", { class: "badge badge-info" }, r.code || ""), h("span", null, ren ? (r.en || r.name) : r.name))
      )))
    ) : null;

    const tracks = (d.tracks || []).length ? h("section", { class: "awp-sec" },
      h("h3", { class: "aw-sub" }, t("awp.tracks")),
      h("div", { class: "row gap-sm aw-chip-row" }, d.tracks.map((x) => h("span", { class: "chip" }, ren ? (x.en || x.name) : x.name)))
    ) : null;

    const important = (d.important || []).length ? h("section", { class: "awp-sec" },
      h("h3", { class: "aw-sub" }, t("awp.important")),
      h("div", { class: "row gap-sm aw-chip-row" }, d.important.map((nm) => h("span", { class: "chip" }, nm)))
    ) : null;

    const footnotes = (d.footnotes || []).length ? h("section", { class: "awp-sec awp-foots-wrap" },
      h("h3", { class: "aw-sub" }, t("awp.footnotes")),
      h("div", { class: "awp-foots" }, d.footnotes.map((f, i) => h("details", { class: "awp-foot", open: i === 0 || null },
        h("summary", null, f.title),
        h("div", { class: "awp-foot-body" }, (f.paragraphs || []).map((p) => h("p", null, p)))
      )))
    ) : null;

    const card = h("article", { class: "awp-card card card-pad" },
      head,
      intro,
      highlights,
      h("h3", { class: "aw-sub" }, t("awp.summary")),
      stats,
      h("div", { class: "awp-grid" },
        h("div", null,
          ruleBlock ? h("section", { class: "awp-sec" }, h("h3", { class: "aw-sub" }, t("awp.rules")), ruleBlock) : null,
          note,
          composition
        ),
        h("div", null, goals, outcomes, tracks, important)
      ),
      footnotes,
      h("p", { class: "tiny muted mt-3" }, t("awp.note"))
    );
    wrap.replaceChildren(chips, card);
  }

  async function show(pid) {
    const seq = ++local.seq;
    local.pid = pid;
    wrap.replaceChildren(loadingRow(t("common.loading")));
    try {
      const d = await api.getProgramme(pid);
      if (seq !== local.seq) return;
      render(d);
    } catch (err) {
      if (seq !== local.seq) return;
      wrap.replaceChildren(h("div", { class: "alert alert-danger" }, `${t("awp.err")}${colon()}${errText(err)}`));
    }
  }

  return {
    activate() {
      const pid = api.state.programme === "all" ? "p01" : (api.state.programme || "p01");
      if (pid !== local.pid) show(pid);
    },
    destroy() {}
  };
}
