// Courses tab of ArchWeave: programme switcher, filterable course table and full course detail card.

import { addDict, t, getLang, errText, colon } from "../i18n.js";
import { h, loadingRow, fmtNum } from "../ui.js";
import { courseSections, courseNodeId, yearText, termText, labelOf } from "./zhizhu-detail.js";
import "./zhizhu-i18n.js";

addDict({
  zh: {
    "awc.title": "課程科目表",
    "awc.programme": "學程",
    "awc.search": "搜尋課程名稱、英文名稱、編號或教師…",
    "awc.year": "學年",
    "awc.nature": "課程性質",
    "awc.majorClass": "課程大類",
    "awc.all": "全部",
    "awc.importantOnly": "僅重要課程",
    "awc.count": "共 {n} 門課程 · {c} 學分",
    "awc.empty": "沒有符合條件的課程。",
    "awc.col.course": "課程",
    "awc.col.code": "編號",
    "awc.col.credits": "學分",
    "awc.col.term": "開課",
    "awc.col.nature": "性質",
    "awc.col.class": "大類",
    "awc.detailTitle": "課程詳情",
    "awc.pick": "點選左側課程，這裡會顯示課程的完整資訊。",
    "awc.viewGraph": "在圖譜中查看",
    "awc.err": "無法載入學程課程資料"
  },
  en: {
    "awc.title": "Curriculum tables",
    "awc.programme": "Programme",
    "awc.search": "Search course name, code or teacher…",
    "awc.year": "Year",
    "awc.nature": "Nature",
    "awc.majorClass": "Category",
    "awc.all": "All",
    "awc.importantOnly": "Key courses only",
    "awc.count": "{n} course|courses · {c} credit|credits",
    "awc.empty": "No courses match the filters.",
    "awc.col.course": "Course",
    "awc.col.code": "Code",
    "awc.col.credits": "Cr.",
    "awc.col.term": "Term",
    "awc.col.nature": "Nature",
    "awc.col.class": "Category",
    "awc.detailTitle": "Course details",
    "awc.pick": "Select a course on the left to see its full details here.",
    "awc.viewGraph": "View in graph",
    "awc.err": "Could not load the programme courses"
  }
});

function fillSelect(sel, items) {
  sel.replaceChildren(...items.map(([value, label]) => h("option", { value }, label)));
  sel.value = "";
}

export function createCoursesTab(host, api) {
  const local = { pid: null, courseId: null, loaded: null, q: "", year: "", nature: "", majorClass: "", importantOnly: false, rows: [] };
  const en = () => getLang() === "en";

  // programme chips
  const progWrap = h("div", { class: "awc-progs" });
  const progChips = api.programmes.map((p) => {
    const btn = h("button", { type: "button", class: "chip chip-btn awc-prog", dataset: { pid: p.id }, onClick: () => api.setProgramme(p.id) },
      h("span", null, en() ? p.shortNameEn : p.shortName), " ", h("b", { class: "mono" }, String(p.summary ? p.summary.courses : "")));
    progWrap.appendChild(btn);
    return btn;
  });

  const countEl = h("span", { class: "tiny muted awc-count" });
  const searchInput = h("input", { class: "input", type: "search", placeholder: t("awc.search"), "aria-label": t("awc.search") });
  const yearSel = h("select", { class: "select", "aria-label": t("awc.year") });
  const natureSel = h("select", { class: "select", "aria-label": t("awc.nature") });
  const classSel = h("select", { class: "select", "aria-label": t("awc.majorClass") });
  const impCheck = h("input", { type: "checkbox", onChange: (ev) => { local.importantOnly = ev.target.checked; renderList(); } });
  searchInput.addEventListener("input", () => { local.q = searchInput.value; renderList(); });
  yearSel.addEventListener("change", () => { local.year = yearSel.value; renderList(); });
  natureSel.addEventListener("change", () => { local.nature = natureSel.value; renderList(); });
  classSel.addEventListener("change", () => { local.majorClass = classSel.value; renderList(); });

  const tableBody = h("tbody");
  const detailBody = h("div", { class: "aw-detail-body" }, h("p", { class: "muted" }, t("awc.pick")));

  const mainPanel = h("section", { class: "card card-pad awc-main" },
    h("div", { class: "card-head" }, h("h2", { class: "panel-title" }, t("awc.title")), countEl),
    progWrap,
    h("div", { class: "aw-list-filters" },
      searchInput, yearSel, natureSel, classSel,
      h("label", { class: "check" }, impCheck, t("awc.importantOnly"))
    ),
    h("div", { class: "table-wrap aw-table-wrap" },
      h("table", { class: "data" },
        h("thead", null, h("tr", null,
          h("th", null, t("awc.col.course")), h("th", null, t("awc.col.code")), h("th", null, t("awc.col.credits")),
          h("th", null, t("awc.col.term")), h("th", null, t("awc.col.nature")), h("th", null, t("awc.col.class")))),
        tableBody
      )
    )
  );
  const detailPanel = h("section", { class: "card card-pad awc-detail" },
    h("h2", { class: "panel-title" }, t("awc.detailTitle")),
    detailBody
  );
  host.replaceChildren(h("div", { class: "awc-layout" }, mainPanel, detailPanel));

  function syncProgChips() {
    progChips.forEach((el) => el.classList.toggle("on", el.dataset.pid === local.pid));
  }

  function buildFilters(detail) {
    const uniq = (arr) => [...new Set(arr.filter(Boolean))];
    const years = uniq(detail.courses.map((c) => c.year)).sort((a, b) => a - b);
    fillSelect(yearSel, [["", `${t("awc.year")}${colon()}${t("awc.all")}`], ...years.map((y) => [String(y), yearText(y)])]);
    fillSelect(natureSel, [["", `${t("awc.nature")}${colon()}${t("awc.all")}`], ...uniq(detail.courses.map((c) => c.nature)).map((v) => [v, labelOf(api.labels, v)])]);
    fillSelect(classSel, [["", `${t("awc.majorClass")}${colon()}${t("awc.all")}`], ...uniq(detail.courses.map((c) => c.majorClass)).map((v) => [v, labelOf(api.labels, v)])]);
  }

  function renderList() {
    const d = local.loaded;
    if (!d) return;
    const impSet = new Set(d.important || []);
    const q = local.q.trim().toLowerCase();
    const rows = d.courses.filter((c) => {
      if (local.year && c.year !== Number(local.year)) return false;
      if (local.nature && c.nature !== local.nature) return false;
      if (local.majorClass && c.majorClass !== local.majorClass) return false;
      if (local.importantOnly && !impSet.has(c.name)) return false;
      if (q) {
        const hay = `${c.name} ${c.en} ${c.code} ${c.teacher}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    local.rows = rows;
    countEl.textContent = t("awc.count", { n: fmtNum(rows.length), c: fmtNum(rows.reduce((s, c) => s + (Number(c.credits) || 0), 0)) });
    if (!rows.length) {
      tableBody.replaceChildren(h("tr", null, h("td", { colspan: "6" }, h("div", { class: "empty" }, t("awc.empty")))));
      return;
    }
    tableBody.replaceChildren(...rows.map((c) => h("tr", {
      class: `clickable${local.courseId === c.id ? " selected" : ""}`,
      tabindex: "0",
      onClick: () => selectCourse(c.id),
      onKeydown: (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); selectCourse(c.id); } }
    },
      h("td", null,
        h("div", { class: "cl-name" }, en() ? c.en : c.name, impSet.has(c.name) ? h("span", { class: "dot-imp", title: t("aw.course.core") }) : null),
        h("div", { class: "tiny muted" }, en() ? c.name : c.en)),
      h("td", { class: "mono" }, c.code),
      h("td", { class: "mono" }, fmtNum(c.credits)),
      h("td", null, `${yearText(c.year)} · ${termText(c.term)}`),
      h("td", null, labelOf(api.labels, c.nature)),
      h("td", null, labelOf(api.labels, c.majorClass))
    )));
  }

  function selectCourse(cid) {
    const d = local.loaded;
    if (!d) return;
    const c = d.courses.find((x) => x.id === cid);
    if (!c) return;
    local.courseId = cid;
    api.setCourseParam(cid);
    Array.from(tableBody.children).forEach((tr, i) => tr.classList && tr.classList.toggle("selected", local.rows[i] && local.rows[i].id === cid));
    const impSet = new Set(d.important || []);
    const parts = courseSections({ ...c, core: impSet.has(c.name) }, {
      labels: api.labels,
      list: d.courses,
      onPick: (x) => selectCourse(x.id),
      onFaculty: (fid) => api.openTab("faculty", { faculty: fid })
    });
    parts.push(h("div", { class: "aw-detail-actions" },
      h("button", { type: "button", class: "btn btn-sm btn-primary", onClick: () => api.openTab("graph", { programme: local.pid, node: courseNodeId(local.pid, cid) }) }, t("awc.viewGraph")),
      h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => api.askAbout(c) }, t("aw.detail.ask"))
    ));
    detailBody.replaceChildren(...parts);
    if (host.offsetParent !== null) detailPanel.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function load(pid) {
    local.pid = pid;
    local.courseId = null;
    local.loaded = null;
    local.rows = [];
    local.year = ""; local.nature = ""; local.majorClass = ""; local.importantOnly = false;
    impCheck.checked = false;
    // Capture the deep-linked course (e.g. #/zhizhu?tab=courses&programme=p02&course=…)
    // BEFORE clearing the URL param, otherwise the target is lost and never selected.
    const wantCourse = api.state.course || null;
    api.setCourseParam(null);
    syncProgChips();
    countEl.textContent = "";
    searchInput.value = "";
    tableBody.replaceChildren(h("tr", null, h("td", { colspan: "6" }, loadingRow(t("common.loading")))));
    detailBody.replaceChildren(h("p", { class: "muted" }, t("awc.pick")));
    api.getProgramme(pid).then((detail) => {
      if (local.pid !== pid) return;
      local.loaded = detail;
      buildFilters(detail);
      renderList();
      if (wantCourse && detail.courses.some((c) => c.id === wantCourse)) selectCourse(wantCourse);
    }).catch((err) => {
      if (local.pid !== pid) return;
      tableBody.replaceChildren(h("tr", null, h("td", { colspan: "6" }, h("div", { class: "alert alert-danger" }, `${t("awc.err")}${colon()}${errText(err)}`))));
    });
  }

  return {
    activate() {
      const pid = api.state.programme === "all" ? "p01" : (api.state.programme || "p01");
      if (!local.pid || local.pid !== pid) { load(pid); return; }
      if (api.state.course && api.state.course !== local.courseId && local.loaded) selectCourse(api.state.course);
    },
    destroy() {}
  };
}
