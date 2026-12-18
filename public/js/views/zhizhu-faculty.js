// Faculty tab of ArchWeave: the full FCU School of Architecture directory (145 members, 9 positions).

import { addDict, t, getLang, errText, colon } from "../i18n.js";
import { h, loadingRow, fmtNum } from "../ui.js";
import { get } from "../api.js";
import { extLink } from "./zhizhu-detail.js";
import { facultyDetailSections } from "./zhizhu-faculty-detail.js";
import "./zhizhu-i18n.js";

addDict({
  zh: {
    "awf.title": "師資陣容",
    "awf.count": "共 {n} 位師資",
    "awf.showing": "顯示 {n} / {total} 位",
    "awf.searchPh": "搜尋姓名、職稱、專長、學歷",
    "awf.job": "職稱",
    "awf.allJobs": "全部職稱",
    "awf.type": "聘別",
    "awf.allTypes": "全部",
    "awf.fullTime": "專任",
    "awf.adjunct": "兼任",
    "awf.empty": "找不到符合條件的師資",
    "awf.err": "無法載入師資資料",
    "awf.errDetail": "無法載入師資詳細資料",
    "awf.pick": "從左側選擇一位師資，查看完整經歷。",
    "awf.official": "校方個人頁面",
    "awf.viewGraph": "在圖譜中查看",
    "awf.skills": "專業領域"
  },
  en: {
    "awf.title": "Faculty",
    "awf.count": "{n} faculty member|members",
    "awf.showing": "Showing {n} of {total}",
    "awf.searchPh": "Search name, title, expertise, education",
    "awf.job": "Position",
    "awf.allJobs": "All positions",
    "awf.type": "Appointment",
    "awf.allTypes": "All",
    "awf.fullTime": "Full-time",
    "awf.adjunct": "Adjunct",
    "awf.empty": "No faculty match the filters",
    "awf.err": "Could not load the faculty directory",
    "awf.errDetail": "Could not load the faculty profile",
    "awf.pick": "Pick a faculty member from the list to see the full profile.",
    "awf.official": "Official profile",
    "awf.viewGraph": "View in graph",
    "awf.skills": "Areas of expertise"
  }
});

export function createFacultyTab(host, api) {
  const local = { loaded: false, all: [], jobs: [], q: "", job: "", type: "", id: null, seq: 0 };
  const hayCache = new Map();
  const en = () => getLang() === "en";

  const countEl = h("span", { class: "awf-count tiny muted" });
  const search = h("input", {
    type: "search", class: "input awf-search", placeholder: t("awf.searchPh"), "aria-label": t("awf.searchPh"),
    onInput: () => { local.q = search.value.trim().toLowerCase(); renderList(); }
  });
  const jobSel = h("select", { class: "select awf-job", "aria-label": t("awf.job"), onChange: () => { local.job = jobSel.value; renderList(); } });
  const segBtns = [
    ["", "awf.allTypes"],
    ["ft", "awf.fullTime"],
    ["pt", "awf.adjunct"]
  ].map(([v, k]) => h("button", {
    type: "button", class: "seg-btn", dataset: { v },
    onClick: () => { local.type = v; syncSeg(); renderList(); }
  }, t(k)));
  const seg = h("div", { class: "seg", role: "group", "aria-label": t("awf.type") }, segBtns);
  const bar = h("div", { class: "awf-bar card card-pad" },
    h("div", { class: "awf-bar-row" }, h("strong", null, t("awf.title")), countEl),
    h("div", { class: "awf-controls" }, search, jobSel, seg)
  );
  const listEl = h("div", { class: "awf-list", role: "list", "aria-label": t("awf.title") });
  const detailBody = h("div", { class: "aw-detail-body" });
  const detailPanel = h("aside", { class: "awf-detail card card-pad" }, detailBody);
  const wrap = h("div", { class: "awf-wrap" }, bar, h("div", { class: "awf-layout" }, listEl, detailPanel));
  host.replaceChildren(wrap);

  function syncSeg() {
    for (const b of segBtns) {
      const on = b.dataset.v === local.type;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    }
  }

  function hay(f) {
    let v = hayCache.get(f);
    if (!v) {
      const skills = (f.skills || []).flatMap((s) => [s.zh, s.en]);
      v = [f.name, f.job, f.jobEn, f.listExpertise, f.listEducation, ...skills].filter(Boolean).join(" ").toLowerCase();
      hayCache.set(f, v);
    }
    return v;
  }

  function matches(f) {
    if (local.job && f.job !== local.job) return false;
    if (local.type === "ft" && !f.fullTime) return false;
    if (local.type === "pt" && f.fullTime) return false;
    if (local.q && !hay(f).includes(local.q)) return false;
    return true;
  }

  function card(f) {
    const ren = en();
    return h("button", {
      type: "button", role: "listitem", class: `awf-card${f.id === local.id ? " is-on" : ""}`, dataset: { id: f.id },
      "aria-pressed": String(f.id === local.id),
      onClick: () => selectFaculty(f.id, true)
    },
      h("div", { class: "awf-card-top" },
        h("strong", { class: "awf-name" }, f.name),
        h("span", { class: `chip awf-flag${f.fullTime ? " ft" : ""}` }, f.fullTime ? t("awf.fullTime") : t("awf.adjunct"))
      ),
      h("div", { class: "tiny muted" }, ren ? f.jobEn : f.job),
      f.listExpertise ? h("div", { class: "awf-exp tiny" }, f.listExpertise) : null,
      f.listEducation ? h("div", { class: "awf-edu tiny muted" }, f.listEducation) : null
    );
  }

  function renderList() {
    const shown = local.all.filter(matches);
    countEl.textContent = t("awf.showing", { n: fmtNum(shown.length), total: fmtNum(local.all.length) });
    if (!shown.length) {
      listEl.replaceChildren(h("div", { class: "awf-empty muted small" }, t("awf.empty")));
      return;
    }
    listEl.replaceChildren(...shown.map(card));
  }

  function markActive() {
    for (const el of listEl.querySelectorAll(".awf-card")) {
      const on = el.dataset.id === local.id;
      el.classList.toggle("is-on", on);
      el.setAttribute("aria-pressed", String(on));
    }
  }

  function showPick() {
    detailBody.replaceChildren(h("p", { class: "muted small awf-pick" }, t("awf.pick")));
  }

  function renderDetail(f) {
    const ren = en();
    const skills = (f.skills || []).map((s) => (ren ? s.en || s.zh : s.zh || s.en)).filter(Boolean);
    const head = h("header", { class: "awf-d-head" },
      h("div", null,
        h("h2", { class: "awf-d-name" }, f.name),
        h("div", { class: "tiny muted" }, ren ? f.jobEn : f.job),
        h("div", { class: "row gap-sm aw-badges" },
          h("span", { class: `badge ${f.fullTime ? "badge-ok" : "badge-info"}` }, f.fullTime ? t("awf.fullTime") : t("awf.adjunct")),
          f.listEducation ? h("span", { class: "badge badge-dark" }, f.listEducation) : null
        )
      ),
      h("div", { class: "aw-detail-actions" },
        h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => api.openTab("graph", { programme: "all", node: `faculty:${f.id}` }) }, t("awf.viewGraph")),
        f.profileUrl ? extLink(f.profileUrl, t("awf.official")) : null
      )
    );
    const skillsBlock = skills.length ? h("section", { class: "awf-sec" },
      h("h3", { class: "aw-sub" }, t("awf.skills")),
      h("div", { class: "row gap-sm aw-chip-row" }, skills.map((s) => h("span", { class: "chip" }, s)))
    ) : null;
    const expertise = f.listExpertise ? h("p", { class: "aw-desc" }, f.listExpertise) : null;
    detailBody.replaceChildren(head, expertise, skillsBlock, ...facultyDetailSections(f));
  }

  async function selectFaculty(id, scroll) {
    const seq = ++local.seq;
    local.id = id;
    api.setFacultyParam(id);
    markActive();
    detailBody.replaceChildren(loadingRow(t("common.loading")));
    if (scroll && window.matchMedia("(max-width: 1100px)").matches) {
      detailPanel.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    try {
      const res = await get(`/api/faculty/${encodeURIComponent(id)}`);
      if (seq !== local.seq) return;
      renderDetail(res.faculty);
    } catch (err) {
      if (seq !== local.seq) return;
      detailBody.replaceChildren(h("div", { class: "alert alert-danger" }, `${t("awf.errDetail")}${colon()}${errText(err)}`));
    }
  }

  async function loadList() {
    listEl.replaceChildren(loadingRow(t("common.loading")));
    try {
      const res = await get("/api/faculty");
      local.all = res.faculty || [];
      local.jobs = res.jobs || [];
      local.loaded = true;
      jobSel.replaceChildren(
        h("option", { value: "" }, t("awf.allJobs")),
        ...local.jobs.map((j) => h("option", { value: j.zh }, en() ? j.en || j.zh : j.zh))
      );
      syncSeg();
      renderList();
      if (!local.id) showPick();
    } catch (err) {
      listEl.replaceChildren(h("div", { class: "alert alert-danger" }, `${t("awf.err")}${colon()}${errText(err)}`));
    }
  }

  return {
    activate() {
      if (!local.loaded) loadList();
      const fid = api.state.faculty;
      if (fid && fid !== local.id) selectFaculty(fid, false);
    },
    destroy() {}
  };
}
