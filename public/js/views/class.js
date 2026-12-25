// CLS — 班級模式 (/class): projection-friendly class page.
// Pick a programme and year to show that class's semester courses, credit
// totals and one-tap shortcuts into the three agents. No sign-in, no
// student data collected — the selection lives only in the URL.

import { addDict, t, getLang, errText } from "../i18n.js";
import { h, fmtNum, errorBox } from "../ui.js";
import { get } from "../api.js";
import { route } from "../router.js";
import { yearsOf, parseYear, coursesForYear, groupByTerm, yearSummary, TERMS } from "../lib/class-plan.js";

addDict({
  zh: {
    "cls.kicker": "CLASS MODE", "cls.h1": "班級模式", "cls.lead": "選擇學程與年級，投影這一個班的學期課程表與三大智能體捷徑。免登入、不收集學生資料。",
    "cls.prog": "學程", "cls.year": "年級", "cls.print": "列印／投影",
    "cls.year1": "一年級", "cls.year2": "二年級", "cls.year3": "三年級", "cls.year4": "四年級", "cls.year5": "五年級",
    "cls.term.上學期": "上學期", "cls.term.下學期": "下學期", "cls.term.其他": "其他",
    "cls.course": "課程", "cls.credits": "學分", "cls.teacher": "授課教師", "cls.nature.required": "必修", "cls.nature.elective": "選修",
    "cls.project.on": "投影模式：開", "cls.project.off": "投影模式：關",
    "cls.total": "共 {n} 門 · {cr} 學分 · {hr} 小時",
    "cls.req": "必修 {n} 門 · {cr} 學分", "cls.ele": "選修 {n} 門 · {cr} 學分",
    "cls.empty": "這個年級沒有課程資料。",
    "cls.agents.title": "課堂捷徑",
    "cls.agents.aw": "知築經緯 · 看課程脈絡", "cls.agents.ca": "時空鑑築 · 問建築史", "cls.agents.av": "繪真見築 · 做設計策劃",
    "cls.privacy": "本頁僅依公開課程資料呈現，不收集、不儲存任何學生個人資料；選擇只寫在網址列，可直接分享給全班。"
  },
  en: {
    "cls.kicker": "CLASS MODE", "cls.h1": "Class mode", "cls.lead": "Pick a programme and year to project this class's semester courses and shortcuts to the three agents. No sign-in, no student data collected.",
    "cls.prog": "Programme", "cls.year": "Year", "cls.print": "Print / project",
    "cls.year1": "Year 1", "cls.year2": "Year 2", "cls.year3": "Year 3", "cls.year4": "Year 4", "cls.year5": "Year 5",
    "cls.term.上學期": "Fall semester", "cls.term.下學期": "Spring semester", "cls.term.其他": "Other",
    "cls.course": "Course", "cls.credits": "Credits", "cls.teacher": "Instructor", "cls.nature.required": "Required", "cls.nature.elective": "Elective",
    "cls.project.on": "Projection: on", "cls.project.off": "Projection: off",
    "cls.total": "{n} courses · {cr} credits · {hr} hours",
    "cls.req": "Required {n} courses · {cr} credits", "cls.ele": "Elective {n} courses · {cr} credits",
    "cls.empty": "No courses are listed for this year.",
    "cls.agents.title": "Classroom shortcuts",
    "cls.agents.aw": "ArchWeave · course threads", "cls.agents.ca": "ChronoArch · ask history", "cls.agents.av": "ArchVista · design planning",
    "cls.privacy": "This page shows only published curriculum data and collects or stores no student personal data; your selection lives in the URL and can be shared with the whole class."
  }
});

const en = () => getLang() === "en";

function courseRow(c) {
  const natureKey = c.nature === "必修" ? "cls.nature.required" : "cls.nature.elective";
  return h("tr", null,
    h("td", null,
      h("b", null, en() ? c.en : c.name),
      en() && c.name ? h("span", { class: "cls-sub" }, c.name) : null
    ),
    h("td", { class: "num" }, String(c.credits)),
    h("td", { class: "cls-nature badge " + (c.nature === "必修" ? "badge-info" : "badge-gold") }, t(natureKey)),
    h("td", null, c.teacher || "—")
  );
}

function renderClass(mount, ctx) {
  const params = ctx.query || new URLSearchParams();
  const state = {
    programmes: [],
    programmeId: params.get("p") || "",
    year: Math.floor(Number(params.get("y")) || 1)
  };

  const progSelect = h("select", { class: "select cls-select", "aria-label": t("cls.prog") });
  const yearSelect = h("select", { class: "select cls-select", "aria-label": t("cls.year") });
  const body = h("div", { class: "cls-body", "aria-live": "polite" }, h("p", { class: "muted" }, "…"));

  const agentsRow = h("div", { class: "cls-agents" },
    h("h2", { class: "cls-h" }, t("cls.agents.title")),
    h("div", { class: "cls-agent-row" },
      h("a", { class: "btn btn-outline", href: "#/zhizhu" }, t("cls.agents.aw")),
      h("a", { class: "btn btn-outline", href: "#/history" }, t("cls.agents.ca")),
      h("a", { class: "btn btn-outline", href: "#/planning" }, t("cls.agents.av"))
    ),
    h("p", { class: "cls-privacy" }, t("cls.privacy"))
  );

  const setProject = (on) => {
    document.documentElement.classList.toggle("cls-project", on);
    projectBtn.textContent = t(on ? "cls.project.on" : "cls.project.off");
    projectBtn.setAttribute("aria-pressed", String(on));
  };
  const projectBtn = h("button", { type: "button", class: "btn btn-outline cls-print-btn no-print", onClick: () => setProject(!document.documentElement.classList.contains("cls-project")) }, t("cls.project.off"));
  projectBtn.setAttribute("aria-pressed", "false");

  const page = h("div", { class: "page cls-page" },
    h("p", { class: "kicker" }, t("cls.kicker")),
    h("h1", null, t("cls.h1")),
    h("p", { class: "lead" }, t("cls.lead")),
    h("div", { class: "cls-controls no-print" },
      h("label", { class: "field" }, h("span", { class: "label" }, t("cls.prog")), progSelect),
      h("label", { class: "field" }, h("span", { class: "label" }, t("cls.year")), yearSelect),
      projectBtn,
      h("button", { type: "button", class: "btn btn-primary cls-print-btn no-print", onClick: () => window.print() }, t("cls.print"))
    ),
    body,
    agentsRow
  );

  const syncUrl = (replace = true) => {
    try {
      const target = `#/class?p=${encodeURIComponent(state.programmeId)}&y=${state.year}`;
      if (location.hash !== target) history.replaceState(null, "", target);
    } catch { /* URL sync is a convenience, never fatal */ }
  };

  const renderFor = () => {
    const prog = state.programmes.find((p) => p.id === state.programmeId);
    if (!prog) { body.replaceChildren(h("p", { class: "muted" }, "…")); return; }
    const years = yearsOf(prog);
    const year = parseYear(state.year, years);
    state.year = year;
    const courses = coursesForYear(prog.courses || [], year);
    const sum = yearSummary(courses);
    const termSections = groupByTerm(courses).map((g) => h("section", { class: "cls-term" },
      h("h2", { class: "cls-h" }, t(`cls.term.${g.term}`)),
      h("table", { class: "data cls-table" },
        h("thead", null, h("tr", null,
          h("th", null, t("cls.course")),
          h("th", { class: "num" }, t("cls.credits")),
          h("th", null, t("cls.nature.required")),
          h("th", null, t("cls.teacher"))
        )),
        h("tbody", null, g.courses.map(courseRow))
      )
    ));
    body.replaceChildren(
      h("div", { class: "cls-summary" },
        h("b", null, en() ? prog.nameEn : prog.name),
        h("span", { class: "badge badge-info" }, t(`cls.year${year}`)),
        h("span", { class: "cls-totals" }, t("cls.total", { n: fmtNum(sum.courses), cr: fmtNum(sum.credits), hr: fmtNum(sum.hours) })),
        h("span", { class: "cls-totals" }, t("cls.req", { n: fmtNum(sum.required.courses), cr: fmtNum(sum.required.credits) })),
        h("span", { class: "cls-totals" }, t("cls.ele", { n: fmtNum(sum.elective.courses), cr: fmtNum(sum.elective.credits) }))
      ),
      ...(courses.length ? termSections : [h("p", { class: "muted" }, t("cls.empty"))])
    );
    syncUrl();
  };

  const fillYears = () => {
    const prog = state.programmes.find((p) => p.id === state.programmeId);
    if (!prog) return;
    const years = yearsOf(prog);
    state.year = parseYear(state.year, years);
    yearSelect.replaceChildren(...years.map((y) => {
      const o = h("option", { value: String(y) }, t(`cls.year${y}`));
      if (y === state.year) o.selected = true;
      return o;
    }));
  };

  progSelect.addEventListener("change", async () => {
    state.programmeId = progSelect.value;
    state.year = 1;
    try {
      const detail = await get(`/api/programmes/${encodeURIComponent(state.programmeId)}`);
      state.programmes = [{ ...detail.programme, courses: detail.programme.courses || [] }];
    } catch (err) {
      body.replaceChildren(errorBox(errText(err)));
      return;
    }
    fillYears();
    renderFor();
  });
  yearSelect.addEventListener("change", () => { state.year = Math.floor(Number(yearSelect.value)) || 1; renderFor(); });

  mount.replaceChildren(page);
  setProject(params.get("project") === "1");
  (async () => {
    try {
      const d = await get("/api/programmes");
      const list = d.programmes || [];
      state.programmes = [];
      progSelect.replaceChildren(...list.map((p) => {
        const o = h("option", { value: p.id }, en() ? p.nameEn : p.name);
        if (p.id === state.programmeId) o.selected = true;
        return o;
      }));
      if (!list.some((p) => p.id === state.programmeId)) state.programmeId = list[0] && list[0].id;
      progSelect.value = state.programmeId;
      // Programme summaries carry no courses; fetch the chosen one's detail.
      const detail = await get(`/api/programmes/${encodeURIComponent(state.programmeId)}`);
      state.programmes = [{ ...detail.programme, courses: detail.programme.courses || [] }];
      fillYears();
      renderFor();
    } catch (err) {
      body.replaceChildren(errorBox(errText(err)));
    }
  })();

  return () => {
    document.documentElement.classList.remove("cls-project");
  };
}

route("/class", (ctx) => renderClass(ctx.mount, ctx), { title: { zh: "班級模式", en: "Class mode" } });
