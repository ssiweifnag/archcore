// Admin panel: editable ArchWeave (知築經緯) curriculum — add / edit / delete courses,
// curate the key-course list and restore the built-in programme. Changes apply to
// /api/courses, the knowledge graph and the curriculum Q&A immediately.

import { addDict, t, pick, getLang, errText } from "../i18n.js";
import { h, toast, confirmDialog, fmtDate } from "../ui.js";
import { get, post, patch, del } from "../api.js";
import { field } from "./admin-ui.js";

addDict({
  zh: {
    "ad.courses.title": "知築經緯課程管理",
    "ad.courses.intro": "編輯知築經緯的課程內容：新增、修改或刪除課程，勾選重要課程，或還原內建培養方案。變更會立即反映在課程總覽、知識圖譜與課程問答。",
    "ad.courses.stats": "共 {total} 門課程 · 內建 {builtin} · 自訂 {added} · 已編輯 {edited} · 已刪除 {deleted} · 重要課程 {important}",
    "ad.courses.updated": "最後更新：{when}（{by}）",
    "ad.courses.reset": "還原內建培養方案",
    "ad.courses.resetConfirm": "確定要還原內建培養方案嗎？所有自訂課程、課程編輯、刪除紀錄與重要課程清單都會被移除，且無法復原。",
    "ad.courses.resetDone": "已還原內建培養方案",
    "ad.courses.formAdd": "新增課程",
    "ad.courses.formEdit": "編輯課程",
    "ad.courses.name": "課程名稱（中文）*",
    "ad.courses.nameHint": "課程名稱用於先修關係連結，建立後不可修改；如需更名請刪除後重新新增。",
    "ad.courses.code": "課程編號 *",
    "ad.courses.en": "英文名稱",
    "ad.courses.enHint": "留空時沿用中文名稱。",
    "ad.courses.credits": "學分（1–30）",
    "ad.courses.hours": "學時（0–400）",
    "ad.courses.year": "年級",
    "ad.courses.term": "學期",
    "ad.courses.nature": "課程性質",
    "ad.courses.majorClass": "課程大類",
    "ad.courses.direction": "課程方向",
    "ad.courses.type": "課程類型",
    "ad.courses.assessment": "考核方式",
    "ad.courses.teacher": "授課教師",
    "ad.courses.series": "課程系列",
    "ad.courses.seriesHint": "同系列課程會在知識圖譜中串接（選填）。",
    "ad.courses.pre": "先修課程",
    "ad.courses.preHint": "以「、」或逗號分隔，須為現有課程名稱（選填）。",
    "ad.courses.core": "標記為核心課程",
    "ad.courses.abilities": "能力培養",
    "ad.courses.abilitiesHint": "以「、」或逗號分隔（選填）。",
    "ad.courses.books": "教材及參考書目",
    "ad.courses.booksHint": "以「、」或逗號分隔（選填）。",
    "ad.courses.desc": "中文簡介",
    "ad.courses.descEn": "英文簡介",
    "ad.courses.add": "新增課程",
    "ad.courses.save": "儲存變更",
    "ad.courses.cancel": "取消編輯",
    "ad.courses.added": "已新增課程",
    "ad.courses.updatedToast": "已更新課程",
    "ad.courses.deleted": "已刪除課程",
    "ad.courses.importantAdded": "已加入重要課程",
    "ad.courses.importantRemoved": "已移出重要課程",
    "ad.courses.listTitle": "課程清單（{n}）",
    "ad.courses.empty": "目前沒有符合條件的課程",
    "ad.courses.filterPh": "搜尋課程名稱、編號或英文名稱…",
    "ad.courses.allYears": "全部年級",
    "ad.courses.yearLabel": "{n} 年級",
    "ad.courses.showing": "顯示 {n} / {total} 門",
    "ad.courses.colCourse": "課程",
    "ad.courses.colTerm": "學年／學期",
    "ad.courses.colCredits": "學分／學時",
    "ad.courses.colClass": "分類",
    "ad.courses.colState": "狀態",
    "ad.courses.colActions": "操作",
    "ad.courses.termLabel": "{year} 年級 · {term}",
    "ad.courses.badgeCustom": "自訂",
    "ad.courses.badgeEdited": "已編輯",
    "ad.courses.badgeImportant": "重要",
    "ad.courses.markImportant": "設為重要課程",
    "ad.courses.unmarkImportant": "取消重要課程",
    "ad.courses.edit": "編輯",
    "ad.courses.del": "刪除",
    "ad.courses.deleteConfirm": "確定要刪除課程「{name}」嗎？此課程會從知築經緯、知識圖譜與課程問答中移除，且無法復原。",
    "ad.courses.importantTitle": "重要課程清單",
    "ad.courses.importantNote": "以清單右側的星號圖示切換重要課程；重要課程會標記在知識圖譜的「重要課程」節點。",
    "ad.courses.transferTitle": "匯入／匯出課程資料",
    "ad.courses.transferDesc": "匯出可備份目前課程；匯入會以 JSON 檔或貼上的內容取代目前所有課程（內建與自訂），建議先匯出備份。",
    "ad.courses.export": "匯出 JSON",
    "ad.courses.exported": "已匯出課程資料",
    "ad.courses.importFile": "選擇 JSON 檔",
    "ad.courses.importFileHint": "支援本頁匯出的格式（courses 陣列，可含 important 清單）。",
    "ad.courses.importJson": "或貼上 JSON",
    "ad.courses.importJsonHint": "選擇檔案後會自動填入；留空時使用檔案內容。",
    "ad.courses.importBtn": "匯入並取代",
    "ad.courses.importConfirm": "確定要以匯入的 {n} 門課程取代目前所有課程嗎？內建課程、既有編輯與重要課程清單都會被取代；可先匯出備份，或事後按「還原內建培養方案」復原。",
    "ad.courses.importDo": "匯入並取代",
    "ad.courses.imported": "已匯入 {n} 門課程",
    "ad.courses.importEmpty": "請先選擇 JSON 檔或貼上課程資料",
    "ad.courses.importShape": "JSON 格式不正確：需要包含 courses 陣列",
    "ad.courses.importParseErr": "無法解析 JSON，請檢查格式"
  },
  en: {
    "ad.courses.title": "ArchWeave curriculum",
    "ad.courses.intro": "Edit the ArchWeave curriculum: add, update or delete courses, star key courses, or restore the built-in programme. Changes apply immediately to the course overview, knowledge graph and curriculum Q&A.",
    "ad.courses.stats": "{total} course|courses · {builtin} built-in · {added} custom · {edited} edited · {deleted} deleted · {important} key course|courses",
    "ad.courses.updated": "Last updated: {when} ({by})",
    "ad.courses.reset": "Restore built-in programme",
    "ad.courses.resetConfirm": "Restore the built-in programme? All custom courses, course edits, deletions and the key-course list will be removed. This cannot be undone.",
    "ad.courses.resetDone": "Built-in programme restored",
    "ad.courses.formAdd": "Add course",
    "ad.courses.formEdit": "Edit course",
    "ad.courses.name": "Course name (Chinese) *",
    "ad.courses.nameHint": "Course names link prerequisites and cannot be changed after creation; delete and re-add the course to rename it.",
    "ad.courses.code": "Course code *",
    "ad.courses.en": "English name",
    "ad.courses.enHint": "Falls back to the Chinese name when empty.",
    "ad.courses.credits": "Credits (1–30)",
    "ad.courses.hours": "Contact hours (0–400)",
    "ad.courses.year": "Year",
    "ad.courses.term": "Term",
    "ad.courses.nature": "Nature",
    "ad.courses.majorClass": "Category",
    "ad.courses.direction": "Direction",
    "ad.courses.type": "Type",
    "ad.courses.assessment": "Assessment",
    "ad.courses.teacher": "Teaching team",
    "ad.courses.series": "Series",
    "ad.courses.seriesHint": "Courses in the same series are chained in the knowledge graph (optional).",
    "ad.courses.pre": "Prerequisites",
    "ad.courses.preHint": "Separate with commas or semicolons; names must match existing courses (optional).",
    "ad.courses.core": "Mark as a core course",
    "ad.courses.abilities": "Abilities",
    "ad.courses.abilitiesHint": "Separate with commas or semicolons (optional).",
    "ad.courses.books": "Readings",
    "ad.courses.booksHint": "Separate with commas or semicolons (optional).",
    "ad.courses.desc": "Description (Traditional Chinese)",
    "ad.courses.descEn": "Description (English)",
    "ad.courses.add": "Add course",
    "ad.courses.save": "Save changes",
    "ad.courses.cancel": "Cancel editing",
    "ad.courses.added": "Course added",
    "ad.courses.updatedToast": "Course updated",
    "ad.courses.deleted": "Course deleted",
    "ad.courses.importantAdded": "Added to key courses",
    "ad.courses.importantRemoved": "Removed from key courses",
    "ad.courses.listTitle": "Courses ({n})",
    "ad.courses.empty": "No courses match the current filters",
    "ad.courses.filterPh": "Search by name, code or English name…",
    "ad.courses.allYears": "All years",
    "ad.courses.yearLabel": "Year {n}",
    "ad.courses.showing": "Showing {n} / {total}",
    "ad.courses.colCourse": "Course",
    "ad.courses.colTerm": "Year / term",
    "ad.courses.colCredits": "Credits / hours",
    "ad.courses.colClass": "Classification",
    "ad.courses.colState": "State",
    "ad.courses.colActions": "Actions",
    "ad.courses.termLabel": "Year {year} · {term}",
    "ad.courses.badgeCustom": "Custom",
    "ad.courses.badgeEdited": "Edited",
    "ad.courses.badgeImportant": "Key",
    "ad.courses.markImportant": "Mark as key course",
    "ad.courses.unmarkImportant": "Remove from key courses",
    "ad.courses.edit": "Edit",
    "ad.courses.del": "Delete",
    "ad.courses.deleteConfirm": "Delete the course “{name}”? It will be removed from ArchWeave, the knowledge graph and the curriculum Q&A. This cannot be undone.",
    "ad.courses.importantTitle": "Key courses",
    "ad.courses.importantNote": "Use the star icon on each row to toggle key courses; they are tagged on the “Key courses” node of the knowledge graph.",
    "ad.courses.transferTitle": "Import / export curriculum",
    "ad.courses.transferDesc": "Export to back up the current curriculum; importing replaces every course (built-in and custom) with the JSON file or pasted content. Export a backup first.",
    "ad.courses.export": "Export JSON",
    "ad.courses.exported": "Curriculum exported",
    "ad.courses.importFile": "Choose a JSON file",
    "ad.courses.importFileHint": "Uses the format exported here (a courses array, optionally with an important list).",
    "ad.courses.importJson": "Or paste JSON",
    "ad.courses.importJsonHint": "Filled automatically after choosing a file; the file content is used when this is empty.",
    "ad.courses.importBtn": "Import and replace",
    "ad.courses.importConfirm": "Replace every current course with the {n} imported course|courses? Built-in courses, existing edits and the key-course list will all be replaced; export a backup first, or use “Restore built-in programme” afterwards.",
    "ad.courses.importDo": "Import and replace",
    "ad.courses.imported": "Imported {n} course|courses",
    "ad.courses.importEmpty": "Choose a JSON file or paste course data first",
    "ad.courses.importShape": "Invalid JSON shape: a courses array is required",
    "ad.courses.importParseErr": "Could not parse the JSON; check the format"
  }
});

function defaultDraft(schema = {}) {
  return {
    name: "", code: "", en: "",
    credits: "3", hours: "48",
    year: String((schema.years && schema.years[0]) || 1),
    term: (schema.terms && schema.terms[0]) || "秋",
    nature: (schema.natures && schema.natures[0]) || "必修課",
    majorClass: (schema.majorClasses && schema.majorClasses[1]) || "理論課",
    direction: (schema.directions && schema.directions[1]) || "人文類",
    type: (schema.types && schema.types[1]) || "理論類",
    assessment: "考查", teacher: "", series: "", pre: "", core: false,
    abilities: "", books: "", desc: "", descEn: ""
  };
}

function draftFromCourse(c) {
  return {
    name: c.name || "", code: c.code || "", en: c.en || "",
    credits: String(c.credits ?? 3), hours: String(c.hours ?? 48),
    year: String(c.year ?? 1), term: c.term || "秋", nature: c.nature || "必修課",
    majorClass: c.majorClass || "理論課", direction: c.direction || "人文類", type: c.type || "理論類",
    assessment: c.assessment || "考查", teacher: c.teacher || "", series: c.series || "",
    pre: (c.pre || []).join("、"), core: Boolean(c.core),
    abilities: (c.abilities || []).join("、"), books: (c.books || []).join("、"),
    desc: c.desc || "", descEn: c.descEn || ""
  };
}

function splitList(v) {
  return String(v || "").split(/[,、;；\n]/).map((s) => s.trim()).filter(Boolean);
}

function buildPayload(d) {
  return {
    name: d.name.trim(), code: d.code.trim(), en: d.en.trim(),
    credits: Number(d.credits), hours: Number(d.hours), year: Number(d.year),
    term: d.term, nature: d.nature, majorClass: d.majorClass, direction: d.direction, type: d.type,
    assessment: d.assessment.trim(), teacher: d.teacher.trim(), series: d.series.trim(),
    pre: splitList(d.pre), core: Boolean(d.core),
    abilities: splitList(d.abilities), books: splitList(d.books),
    desc: d.desc.trim(), descEn: d.descEn.trim()
  };
}

function courseErr(err) {
  const base = errText(err);
  if (err && typeof err.message === "string" && /^(INVALID_COURSE|INVALID_IMPORT|INVALID_IMPORTANT|EMPTY_COURSE_PATCH|COURSE_)/.test(err.code || "")) {
    return `${base} — ${err.message}`;
  }
  return base;
}

export function loadCourses(st) {
  return get("/api/admin/courses").then((d) => {
    st.courses = d;
    if (!st.courseDraft) st.courseDraft = defaultDraft(d.schema || {});
  });
}

export function createCoursesPanel(ctx) {
  const { st } = ctx;
  const en = getLang() === "en";
  const setDraft = (key, value) => { st.courseDraft = { ...st.courseDraft, [key]: value }; };

  function view() {
    return st.courses || { courses: [], important: [], schema: {}, total: 0, builtin: 0, added: 0, edited: 0, deleted: 0 };
  }

  function labelOf(schema, v) {
    const pair = schema.labels && schema.labels[v];
    return pair ? pair[en ? 0 : 1] : v;
  }

  function yearLabel(y) {
    return t("ad.courses.yearLabel", { n: y });
  }

  // ── mutations ───────────────────────────────────────────────────
  async function save(ev) {
    ev.preventDefault();
    if (st.courseBusy) return;
    st.courseBusy = true;
    ctx.rerender();
    const editingId = st.courseEditing;
    try {
      const body = buildPayload(st.courseDraft);
      const res = editingId
        ? await patch(`/api/admin/courses/${encodeURIComponent(editingId)}`, body)
        : await post("/api/admin/courses", body);
      if (ctx.isDisposed()) return;
      st.courses = res.view || st.courses;
      toast(t(editingId ? "ad.courses.updatedToast" : "ad.courses.added"), "ok", 2200);
      st.courseDraft = defaultDraft(view().schema);
      st.courseEditing = null;
    } catch (err) {
      if (!ctx.isDisposed()) toast(courseErr(err), "err", 4200);
    } finally {
      st.courseBusy = false;
      ctx.rerender();
    }
  }

  function cancelEdit() {
    st.courseEditing = null;
    st.courseDraft = defaultDraft(view().schema);
    ctx.rerender();
  }

  function startEdit(course) {
    st.courseDraft = draftFromCourse(course);
    st.courseEditing = course.id;
    ctx.rerender();
    const formCard = document.getElementById("course-form-card");
    if (formCard && typeof formCard.scrollIntoView === "function") formCard.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function toggleImportant(course) {
    const list = view().important || [];
    const has = list.includes(course.name);
    const names = has ? list.filter((n) => n !== course.name) : [...list, course.name];
    try {
      const res = await post("/api/admin/courses/important", { names });
      if (ctx.isDisposed()) return;
      st.courses = res.view || st.courses;
      toast(t(has ? "ad.courses.importantRemoved" : "ad.courses.importantAdded"), "ok", 1600);
      ctx.rerender();
    } catch (err) {
      if (!ctx.isDisposed()) toast(courseErr(err), "err", 3600);
    }
  }

  async function remove(course) {
    const ok = await confirmDialog({
      title: t("ad.courses.del"), message: t("ad.courses.deleteConfirm", { name: course.name }),
      okLabel: t("ad.courses.del"), cancelLabel: t("common.cancel"), danger: true
    });
    if (!ok || ctx.isDisposed()) return;
    try {
      const res = await del(`/api/admin/courses/${encodeURIComponent(course.id)}`);
      if (ctx.isDisposed()) return;
      st.courses = res.view || st.courses;
      if (st.courseEditing === course.id) {
        st.courseEditing = null;
        st.courseDraft = defaultDraft(view().schema);
      }
      toast(t("ad.courses.deleted"), "ok", 2000);
      ctx.rerender();
    } catch (err) {
      if (!ctx.isDisposed()) toast(courseErr(err), "err", 3600);
    }
  }

  async function resetAll() {
    const ok = await confirmDialog({
      title: t("ad.courses.reset"), message: t("ad.courses.resetConfirm"),
      okLabel: t("ad.courses.reset"), cancelLabel: t("common.cancel"), danger: true
    });
    if (!ok || ctx.isDisposed()) return;
    try {
      const res = await post("/api/admin/courses/reset", {});
      if (ctx.isDisposed()) return;
      st.courses = res.view || st.courses;
      st.courseEditing = null;
      st.courseDraft = defaultDraft(view().schema);
      toast(t("ad.courses.resetDone"), "ok", 2200);
      ctx.rerender();
    } catch (err) {
      if (!ctx.isDisposed()) toast(courseErr(err), "err", 3600);
    }
  }

  // ── transfer (export / import-replace) ──────────────────────────
  async function exportAll() {
    try {
      const d = await get("/api/admin/courses/export");
      if (ctx.isDisposed()) return;
      const text = JSON.stringify(d.export, null, 2);
      const blob = new Blob([text], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = h("a", { href: url, download: `archcore-curriculum-${new Date().toISOString().slice(0, 10)}.json` });
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast(t("ad.courses.exported"), "ok", 2000);
    } catch (err) {
      if (!ctx.isDisposed()) toast(courseErr(err), "err", 3600);
    }
  }

  function parseImport(text) {
    let data;
    try { data = JSON.parse(text); } catch { return { error: t("ad.courses.importParseErr") }; }
    if (Array.isArray(data)) data = { courses: data };
    if (!data || typeof data !== "object" || !Array.isArray(data.courses)) return { error: t("ad.courses.importShape") };
    return { payload: data };
  }

  function onImportFile(ev) {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (ctx.isDisposed()) return;
      st.courseImportText = String(reader.result || "");
      ctx.rerender();
    };
    reader.onerror = () => {
      if (!ctx.isDisposed()) toast(t("ad.courses.importParseErr"), "err", 3200);
    };
    reader.readAsText(file);
  }

  async function runImport() {
    if (st.courseImportBusy) return;
    const text = String(st.courseImportText || "").trim();
    if (!text) {
      toast(t("ad.courses.importEmpty"), "err", 2600);
      return;
    }
    const parsed = parseImport(text);
    if (parsed.error) {
      toast(parsed.error, "err", 3800);
      return;
    }
    const n = parsed.payload.courses.length;
    const ok = await confirmDialog({
      title: t("ad.courses.importBtn"), message: t("ad.courses.importConfirm", { n }),
      okLabel: t("ad.courses.importDo"), cancelLabel: t("common.cancel"), danger: true
    });
    if (!ok || ctx.isDisposed()) return;
    st.courseImportBusy = true;
    ctx.rerender();
    try {
      const res = await post("/api/admin/courses/import", parsed.payload);
      if (ctx.isDisposed()) return;
      st.courses = res.view || st.courses;
      st.courseImportText = "";
      st.courseEditing = null;
      st.courseDraft = defaultDraft(view().schema);
      toast(t("ad.courses.imported", { n: res.imported ?? n }), "ok", 2400);
    } catch (err) {
      if (!ctx.isDisposed()) toast(courseErr(err), "err", 4200);
    } finally {
      st.courseImportBusy = false;
      ctx.rerender();
    }
  }

  // ── form ────────────────────────────────────────────────────────
  function textInput(key, attrs = {}) {
    const { hint, ...rest } = attrs;
    return field(t(`ad.courses.${key}`), h("input", {
      class: "input", type: "text", value: st.courseDraft[key],
      onInput: (e) => setDraft(key, e.target.value), ...rest
    }), hint || null);
  }

  function selectInput(key, values, labelFn = (v) => v) {
    return field(t(`ad.courses.${key}`), h("select", {
      class: "input", value: st.courseDraft[key],
      onChange: (e) => setDraft(key, e.target.value)
    }, values.map((v) => h("option", { value: String(v), selected: String(st.courseDraft[key]) === String(v) }, labelFn(v)))));
  }

  function renderForm() {
    const schema = view().schema || {};
    const editing = Boolean(st.courseEditing);
    const nameControl = h("input", {
      class: "input", type: "text", maxlength: "80", value: st.courseDraft.name, disabled: editing,
      onInput: (e) => setDraft("name", e.target.value)
    });
    return h("section", { class: "card card-pad", id: "course-form-card" },
      h("div", { class: "auto-head" },
        h("div", null,
          h("h2", { class: "panel-title mb-0" }, t("ad.courses.title")),
          h("p", { class: "tiny muted auto-desc" }, t("ad.courses.intro"))),
        h("span", { class: `badge ${editing ? "badge-warn" : "badge-info"}` }, t(editing ? "ad.courses.formEdit" : "ad.courses.formAdd"))),
      h("form", { class: "admin-form", onSubmit: save, novalidate: true },
        h("div", { class: "admin-form-grid" },
          field(t("ad.courses.name"), nameControl, editing ? t("ad.courses.nameHint") : null),
          textInput("code", { maxlength: "24", spellcheck: "false" }),
          textInput("en", { maxlength: "120", spellcheck: "false", hint: t("ad.courses.enHint") }),
          field(t("ad.courses.credits"), h("input", {
            class: "input", type: "number", min: "1", max: "30", step: "1", value: st.courseDraft.credits,
            onInput: (e) => setDraft("credits", e.target.value)
          })),
          field(t("ad.courses.hours"), h("input", {
            class: "input", type: "number", min: "0", max: "400", step: "1", value: st.courseDraft.hours,
            onInput: (e) => setDraft("hours", e.target.value)
          })),
          selectInput("year", schema.years || [1, 2, 3, 4, 5], yearLabel),
          selectInput("term", schema.terms || ["秋", "春", "暑期"]),
          selectInput("nature", schema.natures || ["必修課", "限選課", "任選課"]),
          selectInput("majorClass", schema.majorClasses || ["設計課", "理論課", "通識課", "實踐課"], (v) => labelOf(schema, v)),
          selectInput("direction", schema.directions || ["專業設計課", "人文類", "工科類", "通識類", "集中實踐環節"], (v) => labelOf(schema, v)),
          selectInput("type", schema.types || ["設計類", "理論類", "技術類", "人文類", "通識類", "實踐類"], (v) => labelOf(schema, v)),
          textInput("assessment", { maxlength: "40" }),
          textInput("teacher", { maxlength: "80" }),
          textInput("series", { maxlength: "60", hint: t("ad.courses.seriesHint") }),
          textInput("pre", { maxlength: "600", hint: t("ad.courses.preHint") }),
          textInput("abilities", { maxlength: "600", hint: t("ad.courses.abilitiesHint") }),
          textInput("books", { maxlength: "900", hint: t("ad.courses.booksHint") })),
        h("label", { class: "admin-check" },
          h("input", { type: "checkbox", checked: st.courseDraft.core, onChange: (e) => setDraft("core", e.target.checked) }),
          h("span", null, t("ad.courses.core"))),
        h("div", { class: "admin-form-grid" },
          field(t("ad.courses.desc"), h("textarea", {
            class: "input", rows: "3", maxlength: "2000", value: st.courseDraft.desc,
            onInput: (e) => setDraft("desc", e.target.value)
          })),
          field(t("ad.courses.descEn"), h("textarea", {
            class: "input", rows: "3", maxlength: "2000", spellcheck: "false", value: st.courseDraft.descEn,
            onInput: (e) => setDraft("descEn", e.target.value)
          }))),
        h("div", { class: "admin-form-actions" },
          h("button", { type: "submit", class: "btn btn-primary", disabled: st.courseBusy }, editing ? t("ad.courses.save") : t("ad.courses.add")),
          editing ? h("button", { type: "button", class: "btn btn-outline", disabled: st.courseBusy, onClick: cancelEdit }, t("ad.courses.cancel")) : null)),
      h("p", { class: "tiny muted auto-every" }, t("ad.courses.importantNote")));
  }

  // ── list ────────────────────────────────────────────────────────
  function renderRow(course, importantSet, schema) {
    const isImportant = importantSet.has(course.name);
    const hay = `${course.name} ${course.en} ${course.code}`.toLowerCase();
    const badges = [];
    if (course.source === "custom") badges.push(h("span", { class: "badge badge-info" }, t("ad.courses.badgeCustom")));
    if (course.edited) badges.push(h("span", { class: "badge badge-warn" }, t("ad.courses.badgeEdited")));
    if (isImportant) badges.push(h("span", { class: "badge badge-gold" }, t("ad.courses.badgeImportant")));
    return h("tr", { dataset: { search: hay, year: String(course.year) } },
      h("td", null,
        h("b", null, course.name),
        h("div", { class: "tiny muted mono" }, `${course.code} · ${course.en}`)),
      h("td", { class: "tiny" }, t("ad.courses.termLabel", { year: course.year, term: course.term })),
      h("td", { class: "tiny mono" }, `${course.credits} / ${course.hours}`),
      h("td", null,
        h("span", { class: "badge" }, course.nature),
        " ",
        h("span", { class: "badge" }, labelOf(schema, course.majorClass))),
      h("td", null, badges.length ? badges : h("span", { class: "tiny muted" }, "—")),
      h("td", null, h("div", { class: "link-actions" },
        h("button", {
          type: "button", class: `btn btn-sm ${isImportant ? "btn-primary" : "btn-outline"}`,
          title: t(isImportant ? "ad.courses.unmarkImportant" : "ad.courses.markImportant"),
          "aria-label": t(isImportant ? "ad.courses.unmarkImportant" : "ad.courses.markImportant"),
          onClick: () => toggleImportant(course)
        }, isImportant ? "★" : "☆"),
        h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => startEdit(course) }, t("ad.courses.edit")),
        h("button", { type: "button", class: "btn btn-sm btn-danger-soft", onClick: () => remove(course) }, t("ad.courses.del")))));
  }

  function renderList() {
    const v = view();
    const schema = v.schema || {};
    const importantSet = new Set(v.important || []);
    const rows = (v.courses || []).map((c) => renderRow(c, importantSet, schema));
    const countEl = h("span", { class: "tiny muted" });
    const searchInput = h("input", {
      class: "input input-sm", type: "search", placeholder: t("ad.courses.filterPh"),
      value: st.courseFilter || "",
      onInput: (e) => { st.courseFilter = e.target.value; applyFilter(); }
    });
    const yearSelect = h("select", {
      class: "input input-sm",
      onChange: (e) => { st.courseYear = e.target.value; applyFilter(); }
    },
      h("option", { value: "" }, t("ad.courses.allYears")),
      (schema.years || [1, 2, 3, 4, 5]).map((y) => h("option", { value: String(y), selected: String(st.courseYear || "") === String(y) }, yearLabel(y))));

    function applyFilter() {
      const q = String(st.courseFilter || "").trim().toLowerCase();
      const y = String(st.courseYear || "");
      let shown = 0;
      for (const tr of rows) {
        const hit = (!q || tr.dataset.search.includes(q)) && (!y || tr.dataset.year === y);
        tr.hidden = !hit;
        if (hit) shown += 1;
      }
      countEl.textContent = t("ad.courses.showing", { n: shown, total: rows.length });
      emptyEl.hidden = shown !== 0;
    }

    const emptyEl = h("div", { class: "empty-soft" }, t("ad.courses.empty"));
    const table = h("div", { class: "table-wrap" }, h("table", { class: "data" },
      h("thead", null, h("tr", null,
        h("th", null, t("ad.courses.colCourse")),
        h("th", null, t("ad.courses.colTerm")),
        h("th", null, t("ad.courses.colCredits")),
        h("th", null, t("ad.courses.colClass")),
        h("th", null, t("ad.courses.colState")),
        h("th", null, t("ad.courses.colActions")))),
      h("tbody", null, rows)));
    applyFilter();
    return h("section", { class: "card card-pad" },
      h("div", { class: "card-head" },
        h("h2", { class: "panel-title mb-0" }, t("ad.courses.listTitle", { n: rows.length })),
        h("span", { class: "grow" }),
        countEl),
      h("div", { class: "admin-toolbar no-print" }, searchInput, yearSelect),
      emptyEl,
      table);
  }

  function renderHeader() {
    const v = view();
    return h("section", { class: "card card-pad" },
      h("div", { class: "auto-head" },
        h("div", null,
          h("h2", { class: "panel-title mb-0" }, t("ad.courses.importantTitle")),
          h("p", { class: "tiny muted auto-desc" }, t("ad.courses.stats", {
            total: v.total || 0, builtin: v.builtin || 0, added: v.added || 0,
            edited: v.edited || 0, deleted: v.deleted || 0, important: (v.important || []).length
          })),
          v.updatedAt ? h("p", { class: "tiny muted" }, t("ad.courses.updated", { when: fmtDate(v.updatedAt, getLang()), by: v.updatedBy || "owner" })) : null),
        h("button", { type: "button", class: "btn btn-sm btn-danger-soft", onClick: resetAll }, t("ad.courses.reset"))));
  }

  // ── transfer card ───────────────────────────────────────────────
  function renderTransfer() {
    const fileInput = h("input", {
      class: "input", type: "file", accept: ".json,application/json",
      disabled: st.courseImportBusy, onChange: onImportFile
    });
    const textarea = h("textarea", {
      class: "input", rows: "6", maxlength: "400000", spellcheck: "false",
      placeholder: '{"important": [], "courses": [ ... ]}',
      value: st.courseImportText || "",
      onInput: (e) => { st.courseImportText = e.target.value; }
    });
    return h("section", { class: "card card-pad", id: "course-transfer-card" },
      h("div", { class: "auto-head" },
        h("div", null,
          h("h2", { class: "panel-title mb-0" }, t("ad.courses.transferTitle")),
          h("p", { class: "tiny muted auto-desc" }, t("ad.courses.transferDesc"))),
        h("button", { type: "button", class: "btn btn-sm btn-outline", disabled: st.courseImportBusy, onClick: exportAll }, t("ad.courses.export"))),
      h("div", { class: "admin-form-grid" },
        field(t("ad.courses.importFile"), fileInput, t("ad.courses.importFileHint")),
        field(t("ad.courses.importJson"), textarea, t("ad.courses.importJsonHint"))),
      h("div", { class: "admin-form-actions" },
        h("button", { type: "button", class: "btn btn-primary", disabled: st.courseImportBusy, onClick: runImport }, t("ad.courses.importBtn"))));
  }

  return {
    render() {
      return h("div", { class: "admin-stack" }, renderHeader(), renderTransfer(), renderForm(), renderList());
    }
  };
}
