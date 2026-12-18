// Node detail renderers shared by the graph panel, the course browser and the programme tabs.
// Every function returns an array of DOM nodes built with h(); API access goes through `api` (see zhizhu.js).

import { t, getLang, parens } from "../i18n.js";
import { h, svgIcon, ICONS, fmtNum } from "../ui.js";
import "./zhizhu-i18n.js";

export const CN_YEAR = { 1: "一", 2: "二", 3: "三", 4: "四", 5: "五" };

export const yearText = (y) => (getLang() === "en" ? `Year ${y}` : t("aw.year.fmt", { y: CN_YEAR[y] || y }));

export const termText = (term) => {
  const key = `aw.term.${term}`;
  const v = t(key);
  return v === key ? term : v;
};

export const courseNodeId = (pid, cid) => (pid === "p01" ? `course:${cid}` : `course:${pid}:${cid}`);

/** Map a raw label value ("設計課") to its English name when the UI language is English. */
export function labelOf(labels, v) {
  if (getLang() !== "en") return v;
  const lab = labels && labels[v];
  return lab ? lab[0] : v;
}

export function kvRow(label, value) {
  return h("div", { class: "kv-row" }, h("div", { class: "kv-k" }, label), h("div", { class: "kv-v" }, value));
}

export function extLink(href, text) {
  return h("a", { class: "link-ext", href, target: "_blank", rel: "noopener" }, text, " ↗");
}

/** Course body: head, badges, key facts, description, prerequisite/follow-up chips and readings. */
export function courseSections(c, { labels, list = [], onPick = null, onFaculty = null }) {
  const en = getLang() === "en";
  const L = (v) => labelOf(labels, v);
  const findById = (id) => list.find((x) => x.id === id);
  const findByName = (nm) => list.find((x) => x.name === nm || x.en === nm);
  const pre = (c.prereq || []).map(findById).filter(Boolean);
  const nextNames = c.next || [];
  const chipOf = (course, fallback) => {
    const label = course ? (en ? course.en : course.name) : fallback;
    if (!course || !onPick) return h("span", { class: "chip" }, label);
    return h("button", { type: "button", class: "chip chip-btn", onClick: () => onPick(course) }, label);
  };
  const teacherLinks = Array.isArray(c.teacherLinks) && c.teacherLinks.length ? c.teacherLinks : null;
  const teacherCell = teacherLinks
    ? h("div", { class: "row gap-sm aw-chip-row" }, teacherLinks.map((tl) => (
      tl.faculty && onFaculty
        ? h("button", { type: "button", class: "chip chip-btn", title: tl.job || "", onClick: () => onFaculty(tl.faculty) }, tl.name)
        : h("span", { class: "chip" }, tl.name)
    )))
    : c.teacher;
  const parts = [
    h("div", { class: "aw-detail-head" },
      h("h3", null, en ? c.en : c.name),
      h("div", { class: "tiny muted" }, en ? c.name : c.en)
    ),
    h("div", { class: "row gap-sm aw-badges" },
      h("span", { class: "badge badge-gold" }, c.code),
      h("span", { class: "badge badge-dark" }, L(c.nature)),
      h("span", { class: "badge badge-info" }, L(c.majorClass)),
      c.direction ? h("span", { class: "badge badge-ok" }, L(c.direction)) : null,
      c.type ? h("span", { class: "badge badge-warn" }, L(c.type)) : null,
      c.core ? h("span", { class: "badge badge-danger" }, t("aw.course.core")) : null
    ),
    h("div", { class: "kv" },
      kvRow(t("aw.course.credits"), `${fmtNum(c.credits)} · ${t("aw.course.hours")} ${fmtNum(c.hours)}${parens(c.weekly)}`),
      kvRow(t("aw.course.term"), `${yearText(c.year)} · ${termText(c.term)}`),
      kvRow(t("aw.course.category"), L(c.category)),
      kvRow(t("aw.course.assessment"), c.assessment),
      kvRow(t("aw.course.teacher"), teacherCell)
    ),
    h("div", { class: "aw-desc" }, h("h4", null, t("aw.course.desc")), h("p", null, en ? (c.descEn || c.desc) : (c.desc || c.descEn)))
  ];
  if ((c.abilities || []).length) {
    parts.push(h("div", { class: "aw-desc" }, h("h4", null, t("aw.course.abilities")),
      h("div", { class: "row gap-sm aw-chip-row" }, c.abilities.map((a) => h("span", { class: "chip" }, a)))));
  }
  parts.push(
    h("div", { class: "aw-desc" }, h("h4", null, t("aw.course.prereq")),
      pre.length ? h("div", { class: "row gap-sm aw-chip-row" }, pre.map((x) => chipOf(x))) : h("span", { class: "muted small" }, t("aw.course.none"))),
    h("div", { class: "aw-desc" }, h("h4", null, t("aw.course.next")),
      nextNames.length ? h("div", { class: "row gap-sm aw-chip-row" }, nextNames.map((nm) => chipOf(findByName(nm), nm))) : h("span", { class: "muted small" }, t("aw.course.none")))
  );
  if ((c.books || []).length) {
    parts.push(h("div", { class: "aw-desc" }, h("h4", null, t("aw.course.books")), h("ul", { class: "aw-books" }, c.books.map((b) => h("li", null, b)))));
  }
  return parts;
}

/** Clickable list of neighbour nodes (courses first). */
export function neighborList(node, api, limit = 40) {
  const list = api.neighbors(node.id);
  if (!list.length) return h("p", { class: "tiny muted" }, t("aw.detail.noNeighbors"));
  const en = getLang() === "en";
  const rank = (n) => (n.kind === "course" ? 0 : 1);
  const sorted = list.slice()
    .sort((a, b) => rank(a) - rank(b) || api.nodeLabel(a).localeCompare(api.nodeLabel(b), en ? "en" : "zh-Hant"))
    .slice(0, limit);
  return h("div", { class: "aw-neighbors" }, sorted.map((nb) => h("button", { type: "button", class: "aw-nb", title: api.kindLabel(nb.kind), onClick: () => api.selectNode(nb.id) },
    h("i", { style: `background:${api.kindColor(nb.kind)}` }),
    h("span", null, api.nodeLabel(nb)))));
}

function head(node, api, extraBadges = []) {
  const en = getLang() === "en";
  const label = api.nodeLabel(node);
  const sub = en ? node.label : (node.labelEn || "");
  return [
    h("div", { class: "aw-detail-head" },
      h("h3", null, label),
      sub && sub !== label ? h("div", { class: "tiny muted" }, sub) : null
    ),
    h("div", { class: "row gap-sm aw-badges" },
      h("span", { class: "badge badge-gold" }, api.kindLabel(node.kind)),
      ...extraBadges
    )
  ];
}

const programmeName = (api, pid) => {
  const p = api.programme(pid);
  if (!p) return pid || "";
  return getLang() === "en" ? p.nameEn : p.name;
};

async function courseDetail(node, api) {
  const pid = node.programme || "p01";
  const cid = node.id.split(":").pop();
  const detail = await api.getProgramme(pid);
  const list = detail.courses || [];
  const c = list.find((x) => x.id === cid);
  if (!c) return [...head(node, api), h("p", { class: "muted" }, t("aw.detail.noNeighbors"))];
  const parts = courseSections({ ...c, core: node.core }, {
    labels: api.labels,
    list,
    onPick: (x) => api.selectNode(courseNodeId(pid, x.id)),
    onFaculty: (fid) => api.openTab("faculty", { faculty: fid })
  });
  parts.push(h("div", { class: "aw-detail-actions" },
    h("button", { type: "button", class: "btn btn-sm btn-primary", onClick: () => api.askAbout(c) }, svgIcon(ICONS.chat, 14), " ", t("aw.detail.ask")),
    h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => api.openTab("courses", { programme: pid, course: c.id }) }, t("aw.detail.openCourse"))
  ));
  return parts;
}

async function programDetail(node, api) {
  const en = getLang() === "en";
  const pid = (node.meta && node.meta.id) || node.id.slice("program:".length);
  const detail = await api.getProgramme(pid);
  const rules = detail.creditRules || {};
  const sum = detail.summary || {};
  const parts = head(node, api, [h("span", { class: "badge badge-dark" }, en ? detail.degreeEn : detail.degree)]);
  parts.push(h("p", { class: "aw-detail-intro" }, en ? (detail.introEn || detail.intro) : detail.intro));
  parts.push(h("div", { class: "kv" },
    kvRow(t("aw.detail.code"), detail.code),
    kvRow(t("aw.detail.length"), en ? (detail.yearsEn || detail.yearsLabel) : detail.yearsLabel),
    kvRow(t("aw.detail.degreeField"), en ? detail.degreeEn : detail.degree),
    kvRow(t("aw.detail.gradCredits"), fmtNum(rules.grad || 0)),
    kvRow(t("aw.detail.listedCourses"), t("aw.detail.countCourses", { n: fmtNum(detail.courseCount != null ? detail.courseCount : sum.courses) })),
    kvRow(t("aw.detail.hours"), fmtNum(sum.hours || 0)),
    kvRow(t("aw.detail.practiceShare"), `${fmtNum(sum.practiceCredits || 0)} · ${sum.practiceRatio || 0}%`)
  ));
  parts.push(h("div", { class: "aw-detail-actions" },
    h("button", { type: "button", class: "btn btn-sm btn-primary", onClick: () => api.openTab("programmes", { programme: pid }) }, t("aw.detail.openProgramme")),
    detail.pageUrl ? extLink(detail.pageUrl, t("aw.detail.official")) : null
  ));
  return parts;
}

function facultyDetail(node, api) {
  const en = getLang() === "en";
  const m = node.meta || {};
  const parts = head(node, api, [
    h("span", { class: "badge badge-dark" }, en ? (m.jobEn || m.job) : m.job),
    h("span", { class: "badge badge-ok" }, m.fullTime ? t("aw.detail.ft") : t("aw.detail.pt"))
  ]);
  if (m.listExpertise) parts.push(h("div", { class: "aw-desc" }, h("h4", null, t("aw.detail.expertise")), h("p", null, m.listExpertise)));
  if (m.listEducation) parts.push(h("div", { class: "aw-desc" }, h("h4", null, t("aw.detail.education")), h("p", null, m.listEducation)));
  if ((m.skills || []).length) {
    parts.push(h("div", { class: "aw-desc" }, h("h4", null, t("aw.detail.skills")),
      h("div", { class: "row gap-sm aw-chip-row" }, m.skills.map((s) => h("span", { class: "chip" }, s)))));
  }
  parts.push(h("div", { class: "aw-detail-actions" },
    h("button", { type: "button", class: "btn btn-sm btn-primary", onClick: () => api.openTab("faculty", { faculty: m.id }) }, t("aw.detail.openFaculty")),
    m.profileUrl ? extLink(m.profileUrl, t("aw.detail.officialProfile")) : null
  ));
  return parts;
}

function introDetail(node, api) {
  const en = getLang() === "en";
  const m = node.meta || {};
  const parts = head(node, api, [m.categoryZh ? h("span", { class: "badge badge-info" }, en ? (m.categoryEn || m.categoryZh) : m.categoryZh) : null]);
  const it = api.introBySlug(m.slug);
  if (en && m.summaryEn) parts.push(h("p", { class: "aw-detail-intro" }, m.summaryEn));
  if (!en && it && (it.blocks || []).length) {
    const preview = it.blocks.filter((b) => b.length <= 160).slice(0, 4);
    if (preview.length) {
      parts.push(h("div", { class: "aw-desc" }, h("h4", null, t("aw.detail.preview")), h("div", { class: "aw-intro-preview" }, preview.map((b) => h("p", null, b)))));
    }
  }
  if ((m.programmes || []).length) {
    parts.push(h("div", { class: "aw-desc" }, h("h4", null, t("aw.detail.programmes")),
      h("div", { class: "row gap-sm aw-chip-row" }, m.programmes.map((pid) => {
        const p = api.programme(pid);
        return h("span", { class: "chip" }, p ? (en ? p.shortNameEn : p.shortName) : pid);
      }))));
  }
  parts.push(h("div", { class: "aw-detail-actions" },
    h("button", { type: "button", class: "btn btn-sm btn-primary", onClick: () => api.openTab("intros", { intro: m.slug }) }, t("aw.detail.openIntro")),
    m.url ? extLink(m.url, t("aw.detail.official")) : null
  ));
  return parts;
}

function collegeDetail(node, api) {
  const en = getLang() === "en";
  const cl = api.college() || {};
  const s = cl.stats || {};
  const parts = head(node, api, [cl.academicYear ? h("span", { class: "badge badge-dark" }, en ? (cl.academicYearEn || cl.academicYear) : cl.academicYear) : null]);
  if (cl.tagline) parts.push(h("p", { class: "aw-detail-intro" }, en ? (cl.taglineEn || cl.tagline) : cl.tagline));
  parts.push(h("div", { class: "kv" },
    kvRow(t("aw.detail.motto"), en ? (cl.motto || "") : (cl.mottoZh || cl.motto || "")),
    kvRow(t("aw.detail.dean"), cl.dean ? `${cl.dean.name} · ${en ? (cl.dean.titleEn || cl.dean.title) : cl.dean.title}` : ""),
    kvRow(t("aw.detail.since"), en ? (cl.sinceEn || cl.since || "") : (cl.since || "")),
    kvRow(t("aw.detail.pillars"), (cl.pillars || []).map((p) => (en ? `${p.code} ${p.en}` : `${p.code} ${p.zh}`)).join(" · "))
  ));
  parts.push(h("p", { class: "aw-detail-intro" }, t("aw.detail.statsLine", { p: s.programmes || 0, c: s.courseEntries || 0, f: s.faculty || 0, i: s.intros || 0 })));
  if (cl.url) parts.push(h("div", { class: "aw-detail-actions" }, extLink(cl.url, t("aw.detail.official"))));
  return parts;
}

function goalOrReqDetail(node, api) {
  const en = getLang() === "en";
  const m = node.meta || {};
  const parts = head(node, api);
  parts.push(h("div", { class: "kv" },
    kvRow(t("aw.detail.code"), m.code || ""),
    kvRow(t("aw.detail.programme"), programmeName(api, m.programme))
  ));
  const desc = en ? (m.descEn || m.desc) : m.desc;
  if (desc) parts.push(h("p", { class: "aw-detail-intro" }, desc));
  return parts;
}

function groupDetail(node, api) {
  const parts = head(node, api);
  const n = api.neighbors(node.id).length;
  if (node.kind === "important") parts.push(h("p", { class: "aw-detail-intro" }, t("aw.detail.importantNode", { n: fmtNum(n) })));
  else parts.push(h("p", { class: "aw-detail-intro" }, t("aw.detail.groupNode", { name: api.nodeLabel(node), n: fmtNum(n) })));
  return parts;
}

/** Full detail body (without the neighbour list) for any graph node. */
export async function nodeDetail(node, api) {
  switch (node.kind) {
    case "course": return courseDetail(node, api);
    case "program": return programDetail(node, api);
    case "faculty": return facultyDetail(node, api);
    case "intro": return introDetail(node, api);
    case "college": return collegeDetail(node, api);
    case "goal":
    case "req": return goalOrReqDetail(node, api);
    case "track": {
      const parts = head(node, api);
      parts.push(h("div", { class: "kv" }, kvRow(t("aw.detail.programme"), programmeName(api, node.meta && node.meta.programme))));
      return parts;
    }
    case "year": {
      const m = node.meta || {};
      const parts = head(node, api);
      parts.push(h("div", { class: "kv" },
        kvRow(t("aw.detail.programme"), programmeName(api, m.programme)),
        kvRow(t("aw.detail.year"), yearText(m.year))
      ));
      return parts;
    }
    case "nature":
    case "majorClass":
    case "direction":
    case "type":
    case "category":
    case "important":
      return groupDetail(node, api);
    default:
      return head(node, api);
  }
}
