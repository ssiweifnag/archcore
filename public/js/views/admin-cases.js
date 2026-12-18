// Admin panel: data management — automatic case growth from the curated pool plus
// owner-authored custom cases (add / list / remove). Custom cases are stored on the
// server (custom_cases.json) and become searchable immediately.

import { addDict, t, pick, getLang, errText, colon } from "../i18n.js";
import { h, toast, fmtDate, fmtNum, confirmDialog } from "../ui.js";
import { get, post, del } from "../api.js";
import { field, adminErr } from "./admin-ui.js";

addDict({
  zh: {
    "ad.auto.title": "案例自動擴充",
    "ad.auto.desc": "系統依排程從精選擴充池自動加入新案例；加入後立即納入檢索、歷史問答與全球圖譜。",
    "ad.auto.state": "排程狀態",
    "ad.auto.on": "運作中",
    "ad.auto.off": "排程已停用（ARCHCORE_AUTO_CASES=off）",
    "ad.auto.idle": "擴充池已用盡",
    "ad.auto.pool": "擴充池剩餘／總數",
    "ad.auto.added": "已自動新增",
    "ad.auto.total": "目前案例總數",
    "ad.auto.every": "每 {n} 分鐘加入 1 筆",
    "ad.auto.next": "下次執行",
    "ad.auto.last": "上次執行",
    "ad.auto.never": "尚未執行",
    "ad.auto.add1": "立即新增 1 筆",
    "ad.auto.add3": "立即新增 3 筆",
    "ad.auto.adding": "新增中…",
    "ad.auto.ok": "已新增 {n} 筆：{names}",
    "ad.auto.recent": "最近自動新增的案例",
    "ad.auto.empty": "尚無自動新增紀錄",
    "ad.cases.custom.title": "自訂案例",
    "ad.cases.custom.desc": "自行新增建築案例，儲存後立即納入檢索、歷史問答、全球圖譜與統計；此處新增的案例可隨時移除，內建與自動擴充的案例不受影響。",
    "ad.cases.count": "自訂 {n} 筆 · 案例庫共 {total} 筆",
    "ad.cases.sec.basic": "基本資料",
    "ad.cases.sec.place": "區位與團隊",
    "ad.cases.sec.class": "分類與特徵",
    "ad.cases.sec.text": "描述",
    "ad.cases.id": "案例編號（選填）",
    "ad.cases.idPh": "留空自動配號（C001 起）",
    "ad.cases.idHint": "大寫字母 + 3 位數字，例如 C012；留空由系統自動配號。",
    "ad.cases.name": "中文名稱 *",
    "ad.cases.en": "英文名稱 *",
    "ad.cases.type": "類型 *",
    "ad.cases.scale": "尺度 *",
    "ad.cases.chapter": "章節 *",
    "ad.cases.period": "時期 *",
    "ad.cases.rec": "認知層級 *",
    "ad.cases.year": "年份標籤（選填）",
    "ad.cases.yearPh": "例如 1420–1436年",
    "ad.cases.yearHint": "留空則依起訖年自動產生。",
    "ad.cases.y0": "起始年 *",
    "ad.cases.y1": "結束年 *",
    "ad.cases.yearHint2": "西元年，公元前請填負數（例如 -2560）。",
    "ad.cases.country": "國家／地區（中文）*",
    "ad.cases.countryEn": "國家／地區（英文）",
    "ad.cases.place": "地點（中文）*",
    "ad.cases.placeEn": "地點（英文）",
    "ad.cases.arch": "建築師／團隊（中文）*",
    "ad.cases.archEn": "建築師／團隊（英文）",
    "ad.cases.lat": "緯度 *",
    "ad.cases.lon": "經度 *",
    "ad.cases.latLonHint": "十進位度數，例如 41.8902 / 12.4922。",
    "ad.cases.mat": "主要材料 *（可多選）",
    "ad.cases.feat": "建築特徵 *（至少 2 項，可多選）",
    "ad.cases.part": "建築部位 *（可多選）",
    "ad.cases.multiHint": "勾選即可多選；清單可捲動。",
    "ad.cases.featHint": "至少勾選 2 項；清單可捲動。",
    "ad.cases.desc": "中文描述 *",
    "ad.cases.descEn": "英文描述 *",
    "ad.cases.choose": "請選擇…",
    "ad.cases.submit": "新增案例",
    "ad.cases.saving": "新增中…",
    "ad.cases.ok": "已新增案例 {id}：{name}",
    "ad.cases.reset": "清空表單",
    "ad.cases.listTitle": "已新增的自訂案例",
    "ad.cases.listEmpty": "尚未新增任何自訂案例",
    "ad.cases.col.id": "編號",
    "ad.cases.col.name": "名稱",
    "ad.cases.col.type": "類型",
    "ad.cases.col.year": "年份",
    "ad.cases.col.addedAt": "新增時間",
    "ad.cases.col.addedBy": "新增者",
    "ad.cases.remove": "移除",
    "ad.cases.removeConfirm": "確定要移除自訂案例 {id}（{name}）嗎？移除後將立即從檢索、問答與圖譜中消失，且無法復原。",
    "ad.cases.removed": "已移除案例 {id}",
    "ad.research.title": "網路搜尋自動填入",
    "ad.research.desc": "輸入案例名稱後，系統會搜尋網路資料並轉成表單草稿；草稿不會自動儲存，請確認內容後再新增。",
    "ad.research.placeholder": "輸入案例名稱，例如：雪梨歌劇院",
    "ad.research.btn": "搜尋並填入",
    "ad.research.busy": "搜尋中…",
    "ad.research.overwrite": "覆蓋已填欄位",
    "ad.research.needQuery": "請先輸入案例名稱",
    "ad.research.ok": "已套用 {n} 個欄位（{engine}）",
    "ad.research.kept": "保留 {m} 個已填欄位",
    "ad.research.engine.ai": "NVIDIA 解析",
    "ad.research.engine.rules": "規則解析",
    "ad.research.sources": "資料來源",
    "ad.research.noSources": "未取得來源",
    "ad.research.aiSkipped": "NVIDIA 未設定或逾時，已改用規則解析",
    "ad.research.error": "搜尋失敗：{msg}",
    "ad.research.note": "搜尋結果僅套用到表單，不會自動儲存；請確認各欄位內容後再按「新增案例」。"
  },
  en: {
    "ad.auto.title": "Automatic case growth",
    "ad.auto.desc": "New cases are added from a curated expansion pool on a schedule and are immediately available to retrieval, history Q&A and the global atlas.",
    "ad.auto.state": "Scheduler",
    "ad.auto.on": "Running",
    "ad.auto.off": "Scheduler disabled (ARCHCORE_AUTO_CASES=off)",
    "ad.auto.idle": "Pool exhausted",
    "ad.auto.pool": "Pool remaining / total",
    "ad.auto.added": "Auto-added",
    "ad.auto.total": "Cases in library",
    "ad.auto.every": "Adds 1 case every {n} min",
    "ad.auto.next": "Next run",
    "ad.auto.last": "Last run",
    "ad.auto.never": "Not yet",
    "ad.auto.add1": "Add 1 now",
    "ad.auto.add3": "Add 3 now",
    "ad.auto.adding": "Adding…",
    "ad.auto.ok": "Added {n}: {names}",
    "ad.auto.recent": "Recently auto-added cases",
    "ad.auto.empty": "No auto-added cases yet",
    "ad.cases.custom.title": "Custom cases",
    "ad.cases.custom.desc": "Add your own building cases — they are indexed immediately for retrieval, history Q&A, the atlas and statistics. Cases added here can be removed at any time; built-in and auto-added cases stay untouched.",
    "ad.cases.count": "{n} custom · {total} case|cases in library",
    "ad.cases.sec.basic": "Basics",
    "ad.cases.sec.place": "Location & team",
    "ad.cases.sec.class": "Classification & features",
    "ad.cases.sec.text": "Description",
    "ad.cases.id": "Case id (optional)",
    "ad.cases.idPh": "Leave blank to auto-number (from C001)",
    "ad.cases.idHint": "Uppercase letter + 3 digits, e.g. C012; leave blank to let the server assign one.",
    "ad.cases.name": "Name (Traditional Chinese) *",
    "ad.cases.en": "Name (English) *",
    "ad.cases.type": "Type *",
    "ad.cases.scale": "Scale *",
    "ad.cases.chapter": "Chapter *",
    "ad.cases.period": "Period *",
    "ad.cases.rec": "Cognitive level *",
    "ad.cases.year": "Year label (optional)",
    "ad.cases.yearPh": "e.g. 1420–1436",
    "ad.cases.yearHint": "Leave blank to derive it from the start and end years.",
    "ad.cases.y0": "Start year *",
    "ad.cases.y1": "End year *",
    "ad.cases.yearHint2": "CE years; use negative numbers for BCE (e.g. -2560).",
    "ad.cases.country": "Country / region (Chinese) *",
    "ad.cases.countryEn": "Country / region (English)",
    "ad.cases.place": "Place (Chinese) *",
    "ad.cases.placeEn": "Place (English)",
    "ad.cases.arch": "Architect / practice (Chinese) *",
    "ad.cases.archEn": "Architect / practice (English)",
    "ad.cases.lat": "Latitude *",
    "ad.cases.lon": "Longitude *",
    "ad.cases.latLonHint": "Decimal degrees, e.g. 41.8902 / 12.4922.",
    "ad.cases.mat": "Main materials * (multi-select)",
    "ad.cases.feat": "Architectural features * (at least 2, multi-select)",
    "ad.cases.part": "Building parts * (multi-select)",
    "ad.cases.multiHint": "Tick all that apply; the list scrolls.",
    "ad.cases.featHint": "Tick at least 2; the list scrolls.",
    "ad.cases.desc": "Description (Traditional Chinese) *",
    "ad.cases.descEn": "Description (English) *",
    "ad.cases.choose": "Choose…",
    "ad.cases.submit": "Add case",
    "ad.cases.saving": "Adding…",
    "ad.cases.ok": "Case added: {id} — {name}",
    "ad.cases.reset": "Clear form",
    "ad.cases.listTitle": "Custom cases added",
    "ad.cases.listEmpty": "No custom cases yet",
    "ad.cases.col.id": "ID",
    "ad.cases.col.name": "Name",
    "ad.cases.col.type": "Type",
    "ad.cases.col.year": "Year",
    "ad.cases.col.addedAt": "Added",
    "ad.cases.col.addedBy": "By",
    "ad.cases.remove": "Remove",
    "ad.cases.removeConfirm": "Remove custom case {id} ({name})? It will disappear from retrieval, Q&A and the atlas immediately and cannot be restored.",
    "ad.cases.removed": "Removed case {id}",
    "ad.research.title": "Research from the web",
    "ad.research.desc": "Enter a case name and the platform searches the web and turns the results into a form draft; nothing is saved until you add the case.",
    "ad.research.placeholder": "Case name, e.g. Sydney Opera House",
    "ad.research.btn": "Search & fill form",
    "ad.research.busy": "Searching…",
    "ad.research.overwrite": "Overwrite filled fields",
    "ad.research.needQuery": "Enter a case name first",
    "ad.research.ok": "Applied {n} field|fields ({engine})",
    "ad.research.kept": "kept {m} filled fields",
    "ad.research.engine.ai": "NVIDIA extraction",
    "ad.research.engine.rules": "rule-based extraction",
    "ad.research.sources": "Sources",
    "ad.research.noSources": "No sources returned",
    "ad.research.aiSkipped": "NVIDIA was not configured or timed out — rule-based extraction was used",
    "ad.research.error": "Research failed: {msg}",
    "ad.research.note": "Search results only fill the form and are never saved automatically; review each field before clicking “Add case”."
  }
});

function defaultDraft() {
  return {
    id: "", name: "", en: "", type: "", scale: "", chapter: "", period: "", rec: "",
    year: "", y0: "", y1: "", country: "", countryEn: "", place: "", placeEn: "",
    arch: "", archEn: "", lat: "", lon: "", mat: [], feat: [], part: [], desc: "", descEn: ""
  };
}

// Loader: scheduler status + custom case list and taxonomy schema.
export function loadCases(st) {
  if (!st.caseDraft) st.caseDraft = defaultDraft();
  if (st.researchQuery === undefined) st.researchQuery = "";
  if (st.researchOverwrite === undefined) st.researchOverwrite = false;
  return Promise.all([
    get("/api/admin/cases/auto").then((d) => { st.auto = d.status || null; }),
    get("/api/admin/cases/custom").then((d) => {
      st.custom = { items: d.items || [], count: d.count || 0, total: d.total || 0, schema: d.schema || null };
    })
  ]);
}

const numOrEmpty = (v) => (String(v ?? "").trim() === "" ? "" : Number(v));

function buildPayload(d) {
  return {
    id: d.id.trim(), name: d.name.trim(), en: d.en.trim(),
    type: d.type, scale: d.scale, chapter: d.chapter, period: d.period, rec: d.rec,
    year: d.year.trim(), y0: numOrEmpty(d.y0), y1: numOrEmpty(d.y1),
    country: d.country.trim(), countryEn: d.countryEn.trim(),
    place: d.place.trim(), placeEn: d.placeEn.trim(),
    arch: d.arch.trim(), archEn: d.archEn.trim(),
    lat: numOrEmpty(d.lat), lon: numOrEmpty(d.lon),
    mat: [...d.mat], feat: [...d.feat], part: [...d.part],
    desc: d.desc.trim(), descEn: d.descEn.trim()
  };
}

export function createCasesPanel(ctx) {
  const { st } = ctx;
  const en = getLang() === "en";

  const setDraft = (fieldName, value) => { st.caseDraft = { ...st.caseDraft, [fieldName]: value }; };

  function textInput(key, attrs = {}) {
    const { hint, ...rest } = attrs;
    return field(t(`ad.cases.${key}`), h("input", {
      class: "input", type: "text", value: st.caseDraft[key],
      onInput: (e) => setDraft(key, e.target.value), ...rest
    }), hint || null);
  }

  function numberInput(key, attrs = {}, hint = null) {
    return field(t(`ad.cases.${key}`), h("input", {
      class: "input", type: "number", step: "any", value: st.caseDraft[key],
      onInput: (e) => setDraft(key, e.target.value), ...attrs
    }), hint);
  }

  function selectInput(key, options) {
    return field(t(`ad.cases.${key}`), h("select", { class: "select", value: st.caseDraft[key], onChange: (e) => setDraft(key, e.target.value) },
      h("option", { value: "" }, t("ad.cases.choose")),
      (options || []).map((o) => h("option", { value: o.key }, en ? o.en : o.key))));
  }

  // Scrollable checkbox group (clearer than a native multi-select, which needs Ctrl-click).
  function multiInput(key, options, hint) {
    const chosen = st.caseDraft[key] || [];
    const label = t(`ad.cases.${key}`);
    return h("div", { class: "field admin-field-wide" },
      h("span", { class: "label", id: `case-${key}-label` }, label),
      h("div", { class: "admin-checks", role: "group", "aria-labelledby": `case-${key}-label` },
        (options || []).map((o) => h("label", { class: `admin-check${chosen.includes(o.key) ? " on" : ""}` },
          h("input", {
            type: "checkbox", checked: chosen.includes(o.key),
            onChange: (e) => {
              const cur = st.caseDraft[key] || [];
              setDraft(key, e.target.checked ? [...cur, o.key] : cur.filter((k) => k !== o.key));
              e.target.closest(".admin-check").classList.toggle("on", e.target.checked);
            }
          }),
          h("span", null, en ? `${o.en} · ${o.key}` : `${o.key} · ${o.en}`)))),
      hint ? h("span", { class: "hint" }, hint) : null);
  }

  function textArea(key, rows) {
    return field(t(`ad.cases.${key}`), h("textarea", {
      class: "textarea", rows: String(rows), maxlength: "2000", value: st.caseDraft[key],
      onInput: (e) => setDraft(key, e.target.value)
    }), null, "admin-field-wide");
  }

  async function submitCase(ev) {
    ev.preventDefault();
    if (st.caseBusy) return;
    st.caseBusy = true;
    ctx.rerender();
    try {
      const res = await post("/api/admin/cases/custom", buildPayload(st.caseDraft));
      if (ctx.isDisposed()) return;
      st.custom = { ...(st.custom || {}), items: res.items || [], count: res.count || 0, total: res.total || 0 };
      st.caseDraft = defaultDraft();
      const added = (res.items || []).find((x) => x.id === res.id);
      toast(t("ad.cases.ok", { id: res.id, name: added ? (en ? added.en : added.name) : "" }), "ok", 3000);
      await ctx.refresh(false);
    } catch (err) {
      if (!ctx.isDisposed()) toast(adminErr(err), "err", 4600);
    } finally {
      st.caseBusy = false;
      ctx.rerender();
    }
  }

  async function removeCase(id, name) {
    const ok = await confirmDialog({
      title: t("ad.cases.remove"),
      message: t("ad.cases.removeConfirm", { id, name }),
      okLabel: t("ad.cases.remove"),
      cancelLabel: t("common.cancel"),
      danger: true
    });
    if (!ok || ctx.isDisposed()) return;
    try {
      const res = await del(`/api/admin/cases/custom/${encodeURIComponent(id)}`);
      if (ctx.isDisposed()) return;
      st.custom = { ...(st.custom || {}), items: res.items || [], count: res.count || 0, total: res.total || 0 };
      toast(t("ad.cases.removed", { id }), "ok", 2200);
      await ctx.refresh(false);
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3600);
    }
  }

  async function addAutoCases(n) {
    if (st.autoBusy) return;
    st.autoBusy = true;
    ctx.rerender();
    try {
      const res = await post("/api/admin/cases/auto", { count: n });
      if (ctx.isDisposed()) return;
      st.auto = res.status || st.auto;
      const names = (res.added || []).map((x) => (en ? x.titleEn : x.title)).join(pick("、", ", "));
      toast(t("ad.auto.ok", { n: (res.added || []).length, names }), "ok", 2800);
      await ctx.refresh(false);
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 2800);
    } finally {
      st.autoBusy = false;
      ctx.rerender();
    }
  }

  // Research a case name on the web and merge the returned draft into the form.
  // Only empty fields are filled unless the owner ticks "overwrite filled fields".
  async function researchCase() {
    const query = String(st.researchQuery || "").trim();
    if (st.researchBusy) return;
    if (!query) { toast(t("ad.research.needQuery"), "info", 2200); return; }
    st.researchBusy = true;
    st.researchResult = null;
    ctx.rerender();
    try {
      const res = await post("/api/admin/cases/research", { query });
      if (ctx.isDisposed()) return;
      const next = { ...st.caseDraft };
      let applied = 0;
      let kept = 0;
      for (const [key, value] of Object.entries(res.draft || {})) {
        if (key === "id" || !(key in next)) continue;
        if (value === "" || value === null || value === undefined) continue;
        if (Array.isArray(value) && value.length === 0) continue;
        const cur = next[key];
        const hasValue = Array.isArray(cur) ? cur.length > 0 : String(cur ?? "").trim() !== "";
        if (hasValue && !st.researchOverwrite) { kept += 1; continue; }
        next[key] = value;
        applied += 1;
      }
      st.caseDraft = next;
      st.researchResult = res;
      const engine = res.engine === "nvidia" ? t("ad.research.engine.ai") : t("ad.research.engine.rules");
      const extra = kept ? ` · ${t("ad.research.kept", { m: kept })}` : "";
      toast(`${t("ad.research.ok", { n: applied, engine })}${extra}`, applied ? "ok" : "info", 3400);
    } catch (err) {
      if (ctx.isDisposed()) return;
      const msg = adminErr(err);
      st.researchResult = { error: true, message: msg };
      toast(t("ad.research.error", { msg }), "err", 4600);
    } finally {
      st.researchBusy = false;
      ctx.rerender();
    }
  }

  function renderResearch() {
    const r = st.researchResult;
    let resultRow = null;
    if (r && r.error) {
      resultRow = h("div", { class: "ai-result ai-err" },
        h("span", { class: "mono tiny" }, "ERR"),
        h("span", null, r.message || ""));
    } else if (r) {
      const engine = r.engine === "nvidia" ? t("ad.research.engine.ai") : t("ad.research.engine.rules");
      const sources = (r.sources || []).slice(0, 6);
      resultRow = h("div", { class: "ai-result ai-ok research-result" },
        h("span", { class: "mono tiny" }, `${engine}${r.tookMs ? ` · ${fmtNum(r.tookMs)} ms` : ""}${r.provider ? ` · ${r.provider}` : ""}`),
        h("div", { class: "research-sources" },
          h("span", { class: "tiny muted" }, `${t("ad.research.sources")}${colon()}`),
          sources.length
            ? sources.map((s) => h("a", { class: "se-result", href: s.url, target: "_blank", rel: "noopener noreferrer" }, s.title || s.url))
            : h("span", { class: "tiny muted" }, t("ad.research.noSources"))),
        r.aiSkipped ? h("span", { class: "tiny muted" }, t("ad.research.aiSkipped")) : null);
    }
    return h("div", { class: "research-bar" },
      h("div", { class: "research-head" },
        h("h3", { class: "research-title" }, t("ad.research.title")),
        h("p", { class: "tiny muted" }, t("ad.research.desc"))),
      h("div", { class: "research-row" },
        h("input", {
          class: "input", type: "text", maxlength: "160", spellcheck: "false", autocomplete: "off",
          placeholder: t("ad.research.placeholder"), value: st.researchQuery || "",
          onInput: (e) => { st.researchQuery = e.target.value; },
          onKeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); researchCase(); } }
        }),
        h("button", { type: "button", class: "btn btn-primary", disabled: st.researchBusy, onClick: () => researchCase() },
          st.researchBusy ? t("ad.research.busy") : t("ad.research.btn"))),
      h("label", { class: "checkline research-overwrite" },
        h("input", { type: "checkbox", checked: Boolean(st.researchOverwrite), onChange: (e) => { st.researchOverwrite = e.target.checked; } }),
        h("span", null, t("ad.research.overwrite"))),
      resultRow,
      h("p", { class: "tiny muted research-note" }, t("ad.research.note")));
  }

  function renderAutoCard() {
    const a = st.auto;
    if (!a) return null;
    const idle = a.remaining === 0;
    const stateLabel = idle ? t("ad.auto.idle") : a.running ? t("ad.auto.on") : a.enabled ? t("ad.auto.on") : t("ad.auto.off");
    const stat = (label, value) => h("div", { class: "auto-stat" }, h("span", { class: "kpi-label" }, label), h("b", { class: "auto-stat-v" }, value));
    const fmtTime = (iso) => (iso ? fmtDate(iso, getLang()) : t("ad.auto.never"));
    const recent = (a.added || []).slice(-6).reverse();
    return h("section", { class: "card card-pad auto-card" },
      h("div", { class: "auto-head" },
        h("div", null,
          h("h2", { class: "panel-title mb-0" }, t("ad.auto.title")),
          h("p", { class: "tiny muted auto-desc" }, t("ad.auto.desc"))),
        h("div", { class: "auto-actions" },
          h("span", { class: `badge ${idle ? "badge-warn" : a.running ? "badge-ok" : "badge"}` }, stateLabel),
          h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: st.autoBusy || idle, onClick: () => addAutoCases(1) }, st.autoBusy ? t("ad.auto.adding") : t("ad.auto.add1")),
          h("button", { type: "button", class: "btn btn-sm btn-outline", disabled: st.autoBusy || idle, onClick: () => addAutoCases(3) }, t("ad.auto.add3")))),
      h("div", { class: "auto-stats" },
        stat(t("ad.auto.total"), fmtNum(a.totalCases)),
        stat(t("ad.auto.pool"), `${fmtNum(a.remaining)} / ${fmtNum(a.poolSize)}`),
        stat(t("ad.auto.added"), fmtNum(a.addedCount)),
        stat(t("ad.auto.next"), idle ? t("ad.auto.never") : fmtTime(a.nextRunAt)),
        stat(t("ad.auto.last"), fmtTime(a.lastRunAt))),
      h("p", { class: "tiny muted auto-every" }, t("ad.auto.every", { n: a.intervalMin })),
      h("h3", { class: "auto-sub" }, t("ad.auto.recent")),
      recent.length
        ? h("ul", { class: "auto-recent" }, recent.map((x) => h("li", null,
          h("span", { class: "mono tiny muted" }, x.id),
          h("span", null, en ? x.titleEn : x.title),
          h("span", { class: "tiny muted" }, x.titleEn && !en ? x.titleEn : x.title),
          h("span", { class: "grow" }),
          h("span", { class: "tiny muted" }, fmtDate(x.addedAt, getLang())))))
        : h("div", { class: "tiny muted" }, t("ad.auto.empty")));
  }

  function renderForm(sc) {
    return h("form", { class: "admin-form", onSubmit: submitCase, novalidate: true },
      h("fieldset", { class: "admin-fieldset" },
        h("legend", null, t("ad.cases.sec.basic")),
        h("div", { class: "admin-form-grid" },
          textInput("id", { placeholder: t("ad.cases.idPh"), maxlength: "4", spellcheck: "false", autocomplete: "off", hint: t("ad.cases.idHint") }),
          textInput("name", { maxlength: "120" }),
          textInput("en", { maxlength: "160", spellcheck: "false" }),
          selectInput("type", sc.types),
          selectInput("scale", sc.scales),
          selectInput("chapter", sc.chapters),
          selectInput("period", sc.periods),
          selectInput("rec", sc.recs),
          textInput("year", { maxlength: "80", placeholder: t("ad.cases.yearPh"), hint: t("ad.cases.yearHint") }),
          numberInput("y0", { step: "1", placeholder: "-2560" }),
          numberInput("y1", { step: "1", placeholder: "2024" }, t("ad.cases.yearHint2")))),
      h("fieldset", { class: "admin-fieldset" },
        h("legend", null, t("ad.cases.sec.place")),
        h("div", { class: "admin-form-grid" },
          textInput("country", { maxlength: "80" }),
          textInput("countryEn", { maxlength: "80", spellcheck: "false" }),
          textInput("place", { maxlength: "80" }),
          textInput("placeEn", { maxlength: "80", spellcheck: "false" }),
          textInput("arch", { maxlength: "120" }),
          textInput("archEn", { maxlength: "120", spellcheck: "false" }),
          numberInput("lat", { placeholder: "41.8902" }),
          numberInput("lon", { placeholder: "12.4922" }, t("ad.cases.latLonHint")))),
      h("fieldset", { class: "admin-fieldset" },
        h("legend", null, t("ad.cases.sec.class")),
        h("div", { class: "admin-form-grid" },
          multiInput("mat", sc.materials),
          multiInput("feat", sc.features, t("ad.cases.featHint")),
          multiInput("part", sc.parts))),
      h("fieldset", { class: "admin-fieldset" },
        h("legend", null, t("ad.cases.sec.text")),
        h("div", { class: "admin-form-grid" }, textArea("desc", 4), textArea("descEn", 4))),
      h("div", { class: "admin-form-actions" },
        h("button", { type: "submit", class: "btn btn-primary", disabled: st.caseBusy }, st.caseBusy ? t("ad.cases.saving") : t("ad.cases.submit")),
        h("button", { type: "button", class: "btn btn-outline", disabled: st.caseBusy, onClick: () => { st.caseDraft = defaultDraft(); st.researchResult = null; st.researchQuery = ""; ctx.rerender(); } }, t("ad.cases.reset"))));
  }

  function renderList(items) {
    const cols = ["id", "name", "type", "year", "addedAt", "addedBy"];
    return h("section", { class: "card card-pad" },
      h("h2", { class: "panel-title" }, t("ad.cases.listTitle")),
      items.length
        ? h("div", { class: "table-wrap" }, h("table", { class: "data" },
          h("thead", null, h("tr", null, cols.map((c) => h("th", null, t(`ad.cases.col.${c}`))), h("th", null, ""))),
          h("tbody", null, items.map((it) => h("tr", null,
            h("td", { class: "mono tiny" }, it.id),
            h("td", null, en ? it.en : it.name, it.en && !en ? h("span", { class: "tiny muted" }, ` · ${it.en}`) : null),
            h("td", null, it.type),
            h("td", null, it.year),
            h("td", { class: "tiny muted" }, it.addedAt ? fmtDate(it.addedAt, getLang()) : "—"),
            h("td", { class: "tiny" }, it.addedBy || "—"),
            h("td", null, h("button", { type: "button", class: "btn btn-sm btn-danger-soft", onClick: () => removeCase(it.id, en ? it.en : it.name) }, t("ad.cases.remove"))))))))
        : h("div", { class: "empty-soft" }, t("ad.cases.listEmpty")));
  }

  return {
    render() {
      const c = st.custom || { items: [], count: 0, total: 0, schema: null };
      const autoCard = renderAutoCard();
      const formCard = h("section", { class: "card card-pad" },
        h("div", { class: "auto-head" },
          h("div", null,
            h("h2", { class: "panel-title mb-0" }, t("ad.cases.custom.title")),
            h("p", { class: "tiny muted auto-desc" }, t("ad.cases.custom.desc"))),
          h("span", { class: "badge badge-info" }, t("ad.cases.count", { n: fmtNum(c.count), total: fmtNum(c.total) }))),
        c.schema ? renderResearch() : null,
        c.schema ? renderForm(c.schema) : h("div", { class: "empty-soft" }, t("ad.loadErr")));
      return h("div", { class: "admin-stack" }, autoCard, formCard, renderList(c.items || []));
    }
  };
}
