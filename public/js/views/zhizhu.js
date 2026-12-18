// 知築經緯 · ArchWeave (/zhizhu): workspace shell for the FCU School of Architecture knowledge base.
// Tabs: knowledge graph + Q&A, curriculum tables, programme profiles, faculty directory, college introductions.

import { t, getLang, errText, colon } from "../i18n.js";
import { h, svgIcon, ICONS, loadingRow, errorBox, fmtNum } from "../ui.js";
import { get } from "../api.js";
import { buildHash, route } from "../router.js";
import { createGraphTab } from "./zhizhu-graph.js";
import { createCoursesTab } from "./zhizhu-courses.js";
import { createProgrammesTab } from "./zhizhu-programmes.js";
import { createFacultyTab } from "./zhizhu-faculty.js";
import { createIntrosTab } from "./zhizhu-intros.js";
import "./zhizhu-i18n.js";

const TAB_DEFS = [
  { id: "graph", icon: "graph", create: createGraphTab },
  { id: "courses", icon: "book", create: createCoursesTab },
  { id: "programmes", icon: "cube", create: createProgrammesTab },
  { id: "faculty", icon: "doc", create: createFacultyTab },
  { id: "intros", icon: "globe", create: createIntrosTab }
];
const TAB_IDS = new Set(TAB_DEFS.map((x) => x.id));
const ID_RE = /^[A-Za-z0-9_-]+$/;

function renderZhizhu(mount, query) {
  let disposed = false;
  let graphCtrl = null;
  const ctrls = {};
  const panels = new Map();
  const tabBtns = new Map();
  let api = null;
  let state = null;

  const root = h("div", { class: "container-wide page aw-page" }, loadingRow(t("common.loading")));
  mount.replaceChildren(root);

  Promise.all([
    get("/api/courses"),
    get("/api/college"),
    get("/api/programmes/p01").then((res) => (res && res.programme) || null).catch(() => null)
  ]).then(([data, collegeData, p01Programme]) => {
    if (disposed) return;
    try {
      build(data, collegeData, p01Programme);
    } catch (err) {
      console.error("[zhizhu] build failed:", err);
      root.replaceChildren(errorBox(`${t("aw.err.load")}${colon()}${errText(err)}`));
    }
  }).catch((err) => {
    if (disposed) return;
    root.replaceChildren(errorBox(`${t("aw.err.load")}${colon()}${errText(err)}`));
  });

  function build(data, collegeData, p01Programme) {
    const g = data.graph;
    const courses = data.courses || [];
    const byId = new Map(g.nodes.map((n) => [n.id, n]));
    const courseById = new Map(courses.map((c) => [c.id, c]));
    const adj = new Map();
    for (const e of g.edges) {
      if (!adj.has(e.source)) adj.set(e.source, []);
      if (!adj.has(e.target)) adj.set(e.target, []);
      adj.get(e.source).push(e.target);
      adj.get(e.target).push(e.source);
    }
    const groupByKind = {};
    for (const gr of g.groups) groupByKind[gr.kind] = gr;
    const labels = (data.meta && data.meta.labels) || {};
    const programmes = data.programmes || [];
    const progById = new Map(programmes.map((p) => [p.id, p]));
    const intros = collegeData.intros || [];
    const categories = collegeData.categories || [];
    const introBySlug = new Map(intros.map((i) => [i.slug, i]));
    const college = collegeData.college || data.college || {};
    const stats = collegeData.stats || college.stats || {};
    const en = () => getLang() === "en";

    const progCache = new Map();
    if (p01Programme) progCache.set("p01", Promise.resolve(p01Programme));
    function getProgramme(pid) {
      if (!progCache.has(pid)) {
        const p = get(`/api/programmes/${encodeURIComponent(pid)}`)
          .then((res) => res.programme)
          .catch((err) => { progCache.delete(pid); throw err; });
        progCache.set(pid, p);
      }
      return progCache.get(pid);
    }

    // ── URL state (?tab=&programme=&node=&course=&faculty=&intro=) ──
    const getParam = (k) => (query && typeof query.get === "function" ? query.get(k) : null);
    const rawTab = getParam("tab");
    const rawProg = getParam("programme");
    const rawNode = getParam("node");
    const rawCourse = getParam("course");
    const rawFaculty = getParam("faculty");
    const rawIntro = getParam("intro");
    const tab0 = TAB_IDS.has(rawTab) ? rawTab : "graph";
    // "all" is a graph-only scope; data tabs must always get a concrete programme,
    // otherwise api.getProgramme("all") 404s and the tab shows an error alert.
    const prog0 = rawProg === "all"
      ? (tab0 === "graph" ? "all" : "p01")
      : (progById.has(rawProg) ? rawProg : "p01");
    state = {
      tab: tab0,
      programme: prog0,
      node: rawNode && byId.has(rawNode) ? rawNode : null,
      course: rawCourse && ID_RE.test(rawCourse) ? rawCourse : null,
      faculty: rawFaculty && ID_RE.test(rawFaculty) ? rawFaculty : null,
      intro: rawIntro && introBySlug.has(rawIntro) ? rawIntro : null
    };

    function syncHash() {
      const q = { tab: state.tab, programme: state.programme };
      if (state.tab === "graph" && state.node) q.node = state.node;
      if (state.tab === "courses" && state.course) q.course = state.course;
      if (state.tab === "faculty" && state.faculty) q.faculty = state.faculty;
      if (state.tab === "intros" && state.intro) q.intro = state.intro;
      const target = "#" + buildHash("/zhizhu", q);
      if (location.hash !== target) history.replaceState(null, "", target);
    }

    // ── shared API handed to each tab module ───────────────────────
    api = {
      data, labels, graph: g, state,
      programmes,
      college: () => college,
      categories: () => categories,
      intros: () => intros,
      get en() { return en(); },
      programme: (id) => progById.get(id) || null,
      getProgramme,
      byId,
      neighbors(id) {
        const ids = adj.get(id) || [];
        const out = [];
        for (const nid of ids) { const n = byId.get(nid); if (n) out.push(n); }
        return out;
      },
      kindLabel(k) { const gr = groupByKind[k]; return gr ? (en() ? gr.labelEn : gr.label) : k; },
      kindColor(k) { const gr = groupByKind[k]; return gr ? gr.color : "#8a8f98"; },
      nodeLabel(n) {
        if (!n) return "";
        if (n.kind === "course") {
          const c = courseById.get(n.id);
          if (c) return en() ? c.en : c.name;
        }
        return en() ? (n.labelEn || n.label) : n.label;
      },
      introBySlug: (slug) => introBySlug.get(slug) || null,
      selectNode(id, opts) {
        goTab("graph");
        graphCtrl?.selectNode(id, { focus: !(opts && opts.focus === false) });
      },
      openTab(tab, params = {}) {
        if (!TAB_IDS.has(tab)) return;
        applyParams(tab, params);
        goTab(tab);
        if (tab === "graph" && state.node) graphCtrl?.selectNode(state.node, { focus: true });
      },
      setProgramme(pid) {
        const next = pid === "all" || progById.has(pid) ? pid : "p01";
        const changed = state.programme !== next;
        state.programme = next;
        if (changed && graphCtrl) graphCtrl.setScope(next);
        ctrls[state.tab]?.activate?.();
        syncHash();
      },
      setNodeParam(id) { state.node = id && byId.has(id) ? id : null; if (state.tab === "graph") syncHash(); },
      setCourseParam(cid) { state.course = cid || null; if (state.tab === "courses") syncHash(); },
      setFacultyParam(id) { state.faculty = id || null; if (state.tab === "faculty") syncHash(); },
      setIntroParam(slug) { state.intro = slug || null; if (state.tab === "intros") syncHash(); },
      askAbout(course) { goTab("graph"); graphCtrl?.askAbout(course); }
    };

    function applyParams(tab, params) {
      if (!params) return;
      if (params.programme !== undefined) {
        const next = params.programme === "all" && tab === "graph" ? "all" : (progById.has(params.programme) ? params.programme : "p01");
        if (next !== state.programme) { state.programme = next; if (graphCtrl) graphCtrl.setScope(next); }
      }
      if ("node" in params) state.node = params.node && byId.has(params.node) ? params.node : null;
      else if (tab === "graph") state.node = null;
      if ("course" in params) state.course = params.course || null;
      else if (tab === "courses") state.course = null;
      if ("faculty" in params) state.faculty = params.faculty || null;
      if ("intro" in params) state.intro = params.intro || null;
    }

    // ── header + stat tiles ────────────────────────────────────────
    const tile = (label, value, sub) => h("div", { class: "aw-tile" },
      h("div", { class: "v" }, value),
      h("div", { class: "l" }, label),
      sub ? h("div", { class: "s" }, sub) : null
    );
    const tiles = [tile(t("aw.stat.programmes"), fmtNum(stats.programmes ?? programmes.length), t("aw.stat.programmesSub"))];
    if (stats.courseEntries != null) tiles.push(tile(t("aw.stat.entries"), fmtNum(stats.courseEntries), t("aw.stat.entriesSub")));
    if (stats.distinctCourses != null) tiles.push(tile(t("aw.stat.distinct"), fmtNum(stats.distinctCourses), t("aw.stat.distinctSub")));
    if (stats.faculty != null) tiles.push(tile(t("aw.stat.faculty"), fmtNum(stats.faculty), t("aw.stat.facultySub", { a: fmtNum(stats.facultyFullTime ?? 0), b: fmtNum(stats.facultyAdjunct ?? 0) })));
    if (stats.intros != null) tiles.push(tile(t("aw.stat.intros"), fmtNum(stats.intros), t("aw.stat.introsSub")));
    const gradCredits = p01Programme && p01Programme.creditRules ? p01Programme.creditRules.grad : null;
    if (gradCredits != null) tiles.push(tile(t("aw.stat.credits"), fmtNum(gradCredits), t("aw.stat.creditsSub")));

    const head = h("header", { class: "aw-head aw-head-col" },
      h("div", { class: "aw-head-main" },
        h("span", { class: "kicker" }, t("aw.kicker")),
        h("h1", null, t("aw.h1")),
        h("p", { class: "lead" }, t("aw.lead"))
      ),
      h("div", { class: "aw-tiles aw-tiles-strip" }, tiles)
    );

    // ── tabs ───────────────────────────────────────────────────────
    const tabCounts = {
      graph: g.nodes.length,
      courses: stats.courseEntries ?? courses.length,
      programmes: programmes.length,
      faculty: stats.faculty ?? 0,
      intros: intros.length
    };
    const tabList = TAB_DEFS.map((def) => {
      const btn = h("button", {
        type: "button", role: "tab", id: `aw-tab-${def.id}`, class: "tab", "aria-selected": "false", "aria-controls": `aw-panel-${def.id}`, tabindex: "-1",
        onClick: () => { if (state.tab !== def.id) goTab(def.id); },
        onKeydown: (ev) => {
          if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft" && ev.key !== "Home" && ev.key !== "End") return;
          ev.preventDefault();
          const idx = TAB_DEFS.findIndex((d) => d.id === def.id);
          const n = TAB_DEFS.length;
          const nextIdx = ev.key === "Home" ? 0 : ev.key === "End" ? n - 1 : (idx + (ev.key === "ArrowRight" ? 1 : -1) + n) % n;
          const nextId = TAB_DEFS[nextIdx].id;
          goTab(nextId);
          tabBtns.get(nextId)?.focus();
        }
      },
        svgIcon(ICONS[def.icon], 15),
        h("span", null, t(`aw.tab.${def.id}`)),
        h("span", { class: "cnt mono" }, fmtNum(tabCounts[def.id] || 0))
      );
      tabBtns.set(def.id, btn);
      return btn;
    });
    const tabsBar = h("div", { class: "tabs aw-tabs", role: "tablist", "aria-label": t("aw.title") }, tabList);
    const panelHost = h("div", { class: "aw-panels" });

    root.replaceChildren(h("div", { class: "aw-wrap" }, head, tabsBar, panelHost));

    function ensurePanel(tab) {
      if (panels.has(tab)) return ctrls[tab];
      const el = h("section", { class: "aw-panel", role: "tabpanel", id: `aw-panel-${tab}`, "aria-labelledby": `aw-tab-${tab}`, hidden: true });
      panelHost.appendChild(el);
      const def = TAB_DEFS.find((d) => d.id === tab);
      const ctrl = def.create(el, api);
      panels.set(tab, el);
      ctrls[tab] = ctrl;
      if (tab === "graph") graphCtrl = ctrl;
      return ctrl;
    }

    function goTab(tab) {
      const id = TAB_IDS.has(tab) ? tab : "graph";
      state.tab = id;
      for (const [tid, btn] of tabBtns) {
        const on = tid === id;
        btn.classList.toggle("on", on);
        btn.setAttribute("aria-selected", String(on));
        btn.tabIndex = on ? 0 : -1;
      }
      for (const [pid, el] of panels) el.hidden = pid !== id;
      const ctrl = ensurePanel(id);
      panels.get(id).hidden = false;
      ctrl.activate?.();
      syncHash();
    }

    goTab(state.tab);
    if (state.tab === "graph" && state.node) graphCtrl?.selectNode(state.node, { focus: true });
  }

  return () => {
    disposed = true;
    for (const ctrl of Object.values(ctrls)) {
      try { ctrl?.destroy?.(); } catch (err) { console.error("[zhizhu] cleanup failed:", err); }
    }
  };
}

route("/zhizhu", (ctx) => renderZhizhu(ctx.mount, ctx.query), { auth: true, title: { zh: "知築經緯", en: "ArchWeave" } });
