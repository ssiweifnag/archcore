// 繪真見築 · 案例檢索 (/search): text / image / sketch / combined retrieval,
// filters, AI summary, search history and side-by-side comparison.

import { addDict, t, pick, getLang, errText, parens } from "../i18n.js";
import { h, svgIcon, ICONS, toast, openModal, lightbox, loadingRow, errorBox, fmtDate, fmtNum, debounce, engineChip } from "../ui.js";
import { get, post, del, createIdempotencyKey } from "../api.js";
import { setCredits } from "../state.js";
import { route } from "../router.js";
import { featuresFromImage, featuresFromSketch, loadImageFile, loadImageUrl } from "../lib/features.js";
import { buildSketchpad } from "../components/sketchpad.js";

addDict({
  zh: {
    "sr.title": "案例檢索",
    "sr.kicker": "ARCHVISTA · 繪真見築",
    "sr.h1": "案例檢索",
    "sr.lead": "以文字、圖片、手繪草圖或綜合條件，在本地示範案例庫中檢索相似建築案例；可依類型、材料、媒體與年代篩選，並一鍵生成 AI 總結。",
    "sr.tab.text": "文字檢索",
    "sr.tab.image": "以圖搜圖",
    "sr.tab.sketch": "草圖檢索",
    "sr.tab.combined": "綜合檢索",
    "sr.text.label": "檢索關鍵詞",
    "sr.text.ph": "輸入名稱、類型、特徵或地點，例如：穹頂 教堂",
    "sr.text.go": "檢索",
    "sr.suggest": "試試看：",
    "sr.image.upload": "上傳圖片",
    "sr.image.drop": "或將圖片拖曳到此處（JPG / PNG / WebP，≤ 8MB）",
    "sr.image.samples": "或使用範例圖：",
    "sr.image.target": "比對媒體類型",
    "sr.image.go": "以圖搜圖",
    "sr.feature.ready": "已擷取圖片特徵：{src}",
    "sr.feature.clear": "移除圖片",
    "sr.image.tip": "圖片只會在您的瀏覽器中轉換為 15 維視覺特徵向量，不會上傳原始檔案。",
    "sr.sketch.canvas": "草圖畫布",
    "sr.sketch.brush": "筆刷大小",
    "sr.sketch.undo": "復原",
    "sr.sketch.clear": "清除",
    "sr.sketch.go": "以草圖檢索",
    "sr.sketch.tip": "在畫布上勾勒建築輪廓、屋頂與立面線條；線條方向（水平、垂直、斜線）、密度與畫面重心會影響匹配結果。",
    "sr.combo.query": "文字條件",
    "sr.combo.ph": "可留空，只比對圖片",
    "sr.combo.weight": "文字權重",
    "sr.combo.imgweight": "圖片權重",
    "sr.combo.go": "綜合檢索",
    "sr.media.MediaPicture": "照片",
    "sr.media.MediaPlan": "圖紙",
    "sr.media.MediaRender": "渲染",
    "sr.media.all": "全部媒體",
    "sr.filter.title": "篩選條件",
    "sr.filter.types": "建築類型",
    "sr.filter.materials": "材料",
    "sr.filter.media": "媒體類型",
    "sr.filter.year": "年代範圍",
    "sr.filter.yearMin": "起始年（負數為西元前）",
    "sr.filter.yearMax": "結束年",
    "sr.filter.exclude": "排除關鍵詞",
    "sr.filter.exclude.ph": "以空格分隔，例如：教堂 塔",
    "sr.filter.reset": "重設篩選",
    "sr.results.title": "檢索結果",
    "sr.results.count": "找到 {n} 筆（共 {total} 筆符合）",
    "sr.results.none": "沒有符合條件的案例，請嘗試放寬關鍵詞或篩選條件。",
    "sr.results.initial": "輸入條件後開始檢索，結果會顯示在這裡。",
    "sr.results.tokens": "檢索詞：",
    "sr.results.summarize": "AI 總結（免費）",
    "sr.results.summarizing": "正在整理摘要…",
    "sr.summary.title": "AI 檢索總結",
    "sr.err.emptyQuery": "請輸入檢索關鍵詞。",
    "sr.err.emptySketch": "請先在畫布上繪製草圖。",
    "sr.err.noImage": "請先上傳或選擇一張圖片。",
    "sr.err.emptyCombined": "請輸入文字或選擇圖片。",
    "sr.err.notImage": "請選擇圖片檔案。",
    "sr.err.tooLarge": "圖片不可超過 8MB。",
    "sr.err.decode": "無法讀取此圖片（格式可能不支援）。",
    "sr.hist.title": "檢索歷史",
    "sr.hist.clear": "清空",
    "sr.hist.empty": "尚無檢索紀錄",
    "sr.hist.sketch": "草圖檢索",
    "sr.hist.image": "圖片檢索",
    "sr.hist.text": "文字",
    "sr.hist.imageShort": "圖片",
    "sr.hist.combined": "綜合",
    "sr.hist.restore": "重新檢索",
    "sr.hist.needInput": "這筆紀錄需要重新上傳圖片或重畫草圖。",
    "sr.compare.max": "最多可同時比較 4 個案例。",
    "sr.compare.title": "案例比較",
    "sr.compare.add": "加入比較",
    "sr.compare.remove": "移出比較",
    "sr.compare.go": "比較（{n}）",
    "sr.compare.clear": "清空",
    "sr.case.year": "年代",
    "sr.case.location": "地點",
    "sr.case.architect": "建築師",
    "sr.case.type": "類型",
    "sr.case.materials": "材料",
    "sr.case.tags": "特徵",
    "sr.case.sim": "相似度",
    "sr.case.desc": "簡介",
    "sr.case.ask": "在時空鑑築提問",
    "sr.case.ask.q": "介紹{x}",
    "sr.busy": "檢索中…"
  },
  en: {
    "sr.title": "Case search",
    "sr.kicker": "ARCHVISTA · Case atlas",
    "sr.h1": "Case search",
    "sr.lead": "Search the local sample library by text, image, hand-drawn sketch or a weighted combination; filter by type, material, media and date, then generate an AI summary in one click.",
    "sr.tab.text": "Text",
    "sr.tab.image": "Image",
    "sr.tab.sketch": "Sketch",
    "sr.tab.combined": "Combined",
    "sr.text.label": "Search keywords",
    "sr.text.ph": "Name, type, feature or place — e.g. dome cathedral",
    "sr.text.go": "Search",
    "sr.suggest": "Try:",
    "sr.image.upload": "Upload image",
    "sr.image.drop": "or drop an image here (JPG / PNG / WebP, ≤ 8MB)",
    "sr.image.samples": "or use a sample image:",
    "sr.image.target": "Compare against media type",
    "sr.image.go": "Search by image",
    "sr.feature.ready": "Image features extracted: {src}",
    "sr.feature.clear": "Remove image",
    "sr.image.tip": "The image is converted to a 15-dim visual feature vector inside your browser; the original file is never uploaded.",
    "sr.sketch.canvas": "Sketch canvas",
    "sr.sketch.brush": "Brush size",
    "sr.sketch.undo": "Undo",
    "sr.sketch.clear": "Clear",
    "sr.sketch.go": "Search by sketch",
    "sr.sketch.tip": "Sketch building outlines, roofs and façade lines; stroke orientation (horizontal, vertical, diagonal), density and visual centre drive the match.",
    "sr.combo.query": "Text criteria",
    "sr.combo.ph": "Leave empty to match by image only",
    "sr.combo.weight": "Text weight",
    "sr.combo.imgweight": "Image weight",
    "sr.combo.go": "Combined search",
    "sr.media.MediaPicture": "Photo",
    "sr.media.MediaPlan": "Drawing",
    "sr.media.MediaRender": "Render",
    "sr.media.all": "All media",
    "sr.filter.title": "Filters",
    "sr.filter.types": "Building type",
    "sr.filter.materials": "Materials",
    "sr.filter.media": "Media type",
    "sr.filter.year": "Date range",
    "sr.filter.yearMin": "From (negative = BCE)",
    "sr.filter.yearMax": "To",
    "sr.filter.exclude": "Exclude keywords",
    "sr.filter.exclude.ph": "Space separated, e.g. church tower",
    "sr.filter.reset": "Reset filters",
    "sr.results.title": "Results",
    "sr.results.count": "{n} shown ({total} matching)",
    "sr.results.none": "No cases match. Try broader keywords or remove some filters.",
    "sr.results.initial": "Enter your criteria to start searching; results will appear here.",
    "sr.results.tokens": "Query terms: ",
    "sr.results.summarize": "AI summary (free)",
    "sr.results.summarizing": "Summarising…",
    "sr.summary.title": "AI search summary",
    "sr.err.emptyQuery": "Please enter search keywords.",
    "sr.err.emptySketch": "Draw a sketch on the canvas first.",
    "sr.err.noImage": "Upload or pick an image first.",
    "sr.err.emptyCombined": "Enter text or pick an image.",
    "sr.err.notImage": "Please choose an image file.",
    "sr.err.tooLarge": "The image must not exceed 8MB.",
    "sr.err.decode": "This image could not be read (format may be unsupported).",
    "sr.hist.title": "Search history",
    "sr.hist.clear": "Clear",
    "sr.hist.empty": "No searches yet",
    "sr.hist.sketch": "Sketch search",
    "sr.hist.image": "Image search",
    "sr.hist.text": "Text",
    "sr.hist.imageShort": "Image",
    "sr.hist.combined": "Combined",
    "sr.hist.restore": "Search again",
    "sr.hist.needInput": "This record needs a new image upload or sketch.",
    "sr.compare.max": "You can compare up to 4 cases at once.",
    "sr.compare.title": "Compare cases",
    "sr.compare.add": "Add to compare",
    "sr.compare.remove": "Remove",
    "sr.compare.go": "Compare ({n})",
    "sr.compare.clear": "Clear",
    "sr.case.year": "Date",
    "sr.case.location": "Location",
    "sr.case.architect": "Architect",
    "sr.case.type": "Type",
    "sr.case.materials": "Materials",
    "sr.case.tags": "Features",
    "sr.case.sim": "Similarity",
    "sr.case.desc": "Description",
    "sr.case.ask": "Ask ChronoArch",
    "sr.case.ask.q": "Tell me about {x}",
    "sr.busy": "Searching…"
  }
});

const MODES = ["text", "image", "sketch", "combined"];
const MAX_COMPARE = 4;
const SUGGEST_ZH = ["穹頂", "木構架", "園林", "摩天大樓", "石砌 教堂", "自然採光"];
const SUGGEST_EN = ["dome", "timber frame", "garden", "skyscraper", "stone cathedral", "daylight"];
const MEDIA_KEYS = ["MediaPicture", "MediaPlan", "MediaRender"];

function renderSearch(mount, query) {
  let disposed = false;
  let pad = null;
  let sketchEl = null;
  let meta = null;
  const samples = [];

  const st = {
    mode: MODES.includes(query.get("mode")) ? query.get("mode") : "text",
    query: query.get("q") || "",
    features: null,
    featurePreview: "",
    featureSource: "",
    featureIsBlob: false,
    weights: { text: 0.6, image: 0.4 },
    targetMedia: "all",
    filters: { types: [], materials: [], mediaTypes: [], yearMin: "", yearMax: "", exclude: "" },
    results: [],
    total: 0,
    tokens: [],
    searched: false,
    label: "",
    summary: "",
    summaryMeta: null,
    busy: false,
    summarizing: false,
    compare: [],
    history: []
  };

  const root = h("div", { class: "container-wide page sr-page" });
  root.appendChild(h("div", { class: "page-head" },
    h("span", { class: "kicker" }, t("sr.kicker")),
    h("h1", null, t("sr.h1")),
    h("p", { class: "lead" }, t("sr.lead"))
  ));
  const panelSlot = h("div", { class: "sr-panel-slot" });
  const filterSlot = h("div", { class: "sr-filter-slot" });
  const resultsBody = h("div", { class: "sr-results-body" }, h("div", { class: "empty-soft" }, t("sr.results.initial")));
  const resultsHead = h("div", { class: "sr-results-head" });
  const summarySlot = h("div", { class: "sr-summary-slot" });
  const histSlot = h("div", { class: "sr-hist-list" });
  const compareSlot = h("div", { class: "sr-compare-slot" });

  const tabs = h("div", { class: "sr-tabs", role: "tablist" }, MODES.map((m) => {
    const b = h("button", { type: "button", role: "tab", class: "sr-tab", dataset: { mode: m }, onClick: () => setMode(m) },
      svgIcon(m === "text" ? ICONS.search : m === "image" ? ICONS.image : m === "sketch" ? ICONS.pen : ICONS.spark, 16), h("span", null, t(`sr.tab.${m}`)));
    return b;
  }));

  const resultsCard = h("section", { class: "card sr-results" }, resultsHead, summarySlot, resultsBody);
  const histCard = h("aside", { class: "card card-pad sr-hist" },
    h("div", { class: "card-head" },
      h("h2", { class: "panel-title" }, t("sr.hist.title")),
      h("button", { type: "button", class: "btn btn-sm btn-ghost", onClick: clearHistory }, t("sr.hist.clear"))),
    histSlot);

  root.append(
    h("div", { class: "sr-controls card" }, tabs, panelSlot),
    compareSlot,
    h("div", { class: "sr-layout" }, h("div", { class: "sr-main" }, filterSlot, resultsCard), histCard)
  );
  mount.replaceChildren(root);

  // ── data loading ───────────────────────────────────────────────
  get("/api/legacy/cases/meta").then((m) => { if (!disposed) { meta = m; renderFilters(); } }).catch(() => { /* filters stay minimal */ });
  get("/api/legacy/cases").then((d) => {
    if (disposed) return;
    const list = d.results || [];
    [0, 16, 33, 50].forEach((i) => { if (list[i]) samples.push(list[i]); });
    if (st.mode === "image" || st.mode === "combined") renderPanel();
  }).catch(() => { /* samples optional */ });
  loadHistory();

  // ── mode tabs / panels ─────────────────────────────────────────
  function setMode(m) {
    if (st.mode === m) return;
    st.mode = m;
    tabs.querySelectorAll(".sr-tab").forEach((b) => b.classList.toggle("on", b.dataset.mode === m));
    renderPanel();
  }

  function renderPanel() {
    tabs.querySelectorAll(".sr-tab").forEach((b) => {
      const on = b.dataset.mode === st.mode;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", String(on));
    });
    if (st.mode === "text") panelSlot.replaceChildren(buildTextPanel());
    else if (st.mode === "image") panelSlot.replaceChildren(buildImagePanel());
    else if (st.mode === "sketch") panelSlot.replaceChildren(buildSketchPanel());
    else panelSlot.replaceChildren(buildCombinedPanel());
  }

  function suggestRow(list, apply) {
    return h("div", { class: "sr-suggest" }, h("span", { class: "tiny muted" }, t("sr.suggest")),
      list.map((q) => h("button", { type: "button", class: "chip chip-btn", onClick: () => apply(q) }, q)));
  }

  function buildTextPanel() {
    const input = h("input", { class: "input sr-text-input", type: "search", value: st.query, placeholder: t("sr.text.ph"), "aria-label": t("sr.text.label"), maxlength: "500" });
    input.addEventListener("input", () => { st.query = input.value; });
    const form = h("form", { class: "sr-text-form", onSubmit: (e) => { e.preventDefault(); st.query = input.value; runSearch(); } },
      h("label", { class: "tiny muted sr-field-label" }, t("sr.text.label")),
      h("div", { class: "input-group" }, input, h("button", { type: "submit", class: "btn btn-primary" }, svgIcon(ICONS.search, 16), " ", t("sr.text.go"))));
    const list = getLang() === "en" ? SUGGEST_EN : SUGGEST_ZH;
    return h("div", { class: "sr-panel" }, form, suggestRow(list, (q) => { st.query = q; input.value = q; runSearch(); }));
  }

  function featureBox() {
    const box = h("div", { class: "sr-feature" });
    const refresh = () => {
      if (!st.features) {
        box.replaceChildren(h("span", { class: "tiny muted" }, pick("尚未選擇圖片", "No image selected")));
        return;
      }
      const img = h("img", { class: "sr-feature-thumb", src: st.featurePreview, alt: st.featureSource || "query" });
      box.replaceChildren(img,
        h("div", { class: "sr-feature-info" },
          h("span", { class: "badge badge-ok" }, t("sr.feature.ready", { src: st.featureSource || "image" })),
          h("span", { class: "tiny muted mono" }, `[${st.features.slice(0, 5).map((x) => x.toFixed(2)).join(", ")}…]`)),
        h("button", { type: "button", class: "btn btn-sm btn-ghost", onClick: clearFeature }, t("sr.feature.clear")));
    };
    box._refresh = refresh;
    refresh();
    return box;
  }

  function updateFeatureUI() {
    if (boxA && boxA._refresh) boxA._refresh();
    if (boxB && boxB._refresh) boxB._refresh();
  }

  function clearFeature() {
    if (st.featureIsBlob && st.featurePreview) URL.revokeObjectURL(st.featurePreview);
    st.features = null; st.featurePreview = ""; st.featureSource = ""; st.featureIsBlob = false;
    updateFeatureUI();
  }

  async function handleFile(file) {
    try {
      const { img, url } = await loadImageFile(file);
      let feats;
      try { feats = featuresFromImage(img); } catch { URL.revokeObjectURL(url); throw new Error("DECODE_FAILED"); }
      if (disposed) { URL.revokeObjectURL(url); return; }
      if (st.featureIsBlob && st.featurePreview) URL.revokeObjectURL(st.featurePreview);
      st.features = feats; st.featurePreview = url; st.featureSource = file.name || "image"; st.featureIsBlob = true;
      updateFeatureUI();
    } catch (err) {
      const code = err && err.message;
      toast(code === "NOT_IMAGE" ? t("sr.err.notImage") : code === "TOO_LARGE" ? t("sr.err.tooLarge") : t("sr.err.decode"), "err");
    }
  }

  async function useSample(r) {
    try {
      const url = `/api/legacy/cases/${r.project_id}/image/0`;
      const img = await loadImageUrl(url);
      if (disposed) return;
      st.features = featuresFromImage(img);
      if (st.featureIsBlob && st.featurePreview) URL.revokeObjectURL(st.featurePreview);
      st.featurePreview = url; st.featureSource = pick(r.project_name, r.project_name_en); st.featureIsBlob = false;
      updateFeatureUI();
    } catch { toast(t("sr.err.decode"), "err"); }
  }

  function uploadArea() {
    const fileInput = h("input", { type: "file", accept: "image/*", class: "sr-file", style: "display:none", onChange: (e) => { const f = e.target.files && e.target.files[0]; if (f) handleFile(f); e.target.value = ""; } });
    const drop = h("div", { class: "sr-drop", onClick: () => fileInput.click(),
      onDragover: (e) => { e.preventDefault(); drop.classList.add("drag"); },
      onDragleave: () => drop.classList.remove("drag"),
      onDrop: (e) => { e.preventDefault(); drop.classList.remove("drag"); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) handleFile(f); } },
      svgIcon(ICONS.image, 22),
      h("span", { class: "sr-drop-main" }, t("sr.image.upload")),
      h("span", { class: "tiny muted" }, t("sr.image.drop")),
      fileInput);
    const sampleRow = samples.length
      ? h("div", { class: "sr-samples" }, h("span", { class: "tiny muted" }, t("sr.image.samples")),
        samples.map((r) => {
          const im = h("img", { src: r.thumb_url, alt: pick(r.project_name, r.project_name_en), title: pick(r.project_name, r.project_name_en) });
          return h("button", { type: "button", class: "sr-sample", title: pick(r.project_name, r.project_name_en), onClick: () => useSample(r) }, im);
        }))
      : null;
    return h("div", { class: "sr-upload-wrap" }, drop, sampleRow);
  }

  let boxA = null;
  let boxB = null;

  function targetSelect() {
    const sel = h("select", { class: "select", "aria-label": t("sr.image.target"), onChange: () => { st.targetMedia = sel.value; } },
      h("option", { value: "all" }, t("sr.media.all")),
      MEDIA_KEYS.map((m) => h("option", { value: m }, t(`sr.media.${m}`))));
    sel.value = st.targetMedia;
    return h("label", { class: "sr-inline-field" }, h("span", { class: "tiny muted" }, t("sr.image.target")), sel);
  }

  function buildImagePanel() {
    boxA = featureBox();
    return h("div", { class: "sr-panel sr-panel-image" },
      uploadArea(),
      h("div", { class: "sr-image-side" },
        boxA,
        h("div", { class: "row gap-md wrap" }, targetSelect(),
          h("button", { type: "button", class: "btn btn-primary", onClick: () => runSearch() }, svgIcon(ICONS.search, 16), " ", t("sr.image.go"))),
        h("p", { class: "tiny muted mb-0" }, t("sr.image.tip"))));
  }

  function buildSketchPanel() {
    if (!pad) {
      const built = buildSketchpad(t, () => { /* ink state is queried on submit */ });
      pad = built.pad; sketchEl = built.el;
    }
    return h("div", { class: "sr-panel sr-panel-sketch" },
      h("div", { class: "sr-sketch-box" }, sketchEl),
      h("div", { class: "sr-sketch-side" },
        h("p", { class: "mb-0" }, t("sr.sketch.tip")),
        h("div", null, h("button", { type: "button", class: "btn btn-primary", onClick: () => runSearch() }, svgIcon(ICONS.pen, 16), " ", t("sr.sketch.go")))));
  }

  function buildCombinedPanel() {
    const input = h("input", { class: "input", type: "search", value: st.query, placeholder: t("sr.combo.ph"), "aria-label": t("sr.combo.query"), maxlength: "500" });
    input.addEventListener("input", () => { st.query = input.value; });
    boxB = featureBox();
    const wText = h("input", { type: "range", min: "0", max: "100", step: "5", value: String(Math.round(st.weights.text * 100)), class: "sr-weight", "aria-label": t("sr.combo.weight") });
    const wLabel = h("span", { class: "mono tiny" }, `${Math.round(st.weights.text * 100)} / ${Math.round(st.weights.image * 100)}`);
    wText.addEventListener("input", () => {
      const v = Number(wText.value) / 100;
      st.weights = { text: v, image: Math.round((1 - v) * 100) / 100 };
      wLabel.textContent = `${Math.round(st.weights.text * 100)} / ${Math.round(st.weights.image * 100)}`;
    });
    const form = h("form", { class: "sr-combo-form", onSubmit: (e) => { e.preventDefault(); st.query = input.value; runSearch(); } },
      h("label", { class: "tiny muted sr-field-label" }, t("sr.combo.query")),
      h("div", { class: "input-group" }, input, h("button", { type: "submit", class: "btn btn-primary" }, svgIcon(ICONS.spark, 16), " ", t("sr.combo.go"))),
      h("div", { class: "sr-weight-row" },
        h("span", { class: "tiny muted" }, t("sr.combo.weight")), wText, wLabel, h("span", { class: "tiny muted" }, t("sr.combo.imgweight"))));
    return h("div", { class: "sr-panel sr-panel-combined" },
      h("div", { class: "sr-combo-left" }, form, suggestRow(getLang() === "en" ? SUGGEST_EN : SUGGEST_ZH, (q) => { st.query = q; input.value = q; runSearch(); })),
      h("div", { class: "sr-combo-right" }, uploadArea(), boxB));
  }

  // ── filters ────────────────────────────────────────────────────
  const filterRefs = { types: new Map(), materials: new Map(), media: new Map(), yearMin: null, yearMax: null, exclude: null };

  function chipToggle(kind, value, label, count) {
    const b = h("button", { type: "button", class: "chip chip-btn", "aria-pressed": "false", onClick: () => {
      const list = st.filters[kind];
      const idx = list.indexOf(value);
      st.filters[kind] = idx >= 0 ? list.filter((x) => x !== value) : [...list, value];
      b.classList.toggle("on", st.filters[kind].includes(value));
      b.setAttribute("aria-pressed", String(st.filters[kind].includes(value)));
      onFiltersChanged();
    } }, label, count !== undefined ? h("b", { class: "mono fchip-count" }, String(count)) : null);
    return b;
  }

  function renderFilters() {
    if (!meta) { filterSlot.replaceChildren(); return; }
    filterRefs.types.clear(); filterRefs.materials.clear(); filterRefs.media.clear();
    const en = getLang() === "en";
    const typeChips = meta.types.map((x) => { const b = chipToggle("types", x.name, en ? x.nameEn : x.name, x.count); filterRefs.types.set(x.name, b); return b; });
    const matChips = meta.materials.map((x) => { const b = chipToggle("materials", x.name, en ? x.nameEn : x.name, x.count); filterRefs.materials.set(x.name, b); return b; });
    const mediaChips = MEDIA_KEYS.map((m) => { const b = chipToggle("mediaTypes", m, t(`sr.media.${m}`)); filterRefs.media.set(m, b); return b; });
    const yMin = h("input", { class: "input input-sm", type: "number", placeholder: `${t("sr.filter.yearMin")} (${meta.yearRange.min})`, "aria-label": t("sr.filter.yearMin"), onInput: () => { st.filters.yearMin = yMin.value; onFiltersChanged(); } });
    const yMax = h("input", { class: "input input-sm", type: "number", placeholder: `${t("sr.filter.yearMax")} (${meta.yearRange.max})`, "aria-label": t("sr.filter.yearMax"), onInput: () => { st.filters.yearMax = yMax.value; onFiltersChanged(); } });
    const excl = h("input", { class: "input input-sm", type: "text", placeholder: t("sr.filter.exclude.ph"), "aria-label": t("sr.filter.exclude"), maxlength: "200", onInput: () => { st.filters.exclude = excl.value; onFiltersChanged(); } });
    filterRefs.yearMin = yMin; filterRefs.yearMax = yMax; filterRefs.exclude = excl;
    filterSlot.replaceChildren(h("section", { class: "card card-pad sr-filters" },
      h("div", { class: "card-head" },
        h("h2", { class: "panel-title" }, t("sr.filter.title")),
        h("button", { type: "button", class: "btn btn-sm btn-ghost", onClick: resetFilters }, t("sr.filter.reset"))),
      h("div", { class: "sr-filter-row" }, h("span", { class: "sr-filter-label tiny muted" }, t("sr.filter.types")), h("div", { class: "sr-chipwrap" }, typeChips)),
      h("div", { class: "sr-filter-row" }, h("span", { class: "sr-filter-label tiny muted" }, t("sr.filter.materials")), h("div", { class: "sr-chipwrap" }, matChips)),
      h("div", { class: "sr-filter-row" }, h("span", { class: "sr-filter-label tiny muted" }, t("sr.filter.media")), h("div", { class: "sr-chipwrap" }, mediaChips)),
      h("div", { class: "sr-filter-row" }, h("span", { class: "sr-filter-label tiny muted" }, t("sr.filter.year")), h("div", { class: "sr-yearrow" }, yMin, h("span", { class: "muted" }, "–"), yMax)),
      h("div", { class: "sr-filter-row" }, h("span", { class: "sr-filter-label tiny muted" }, t("sr.filter.exclude")), excl)
    ));
  }

  function resetFilters() {
    st.filters = { types: [], materials: [], mediaTypes: [], yearMin: "", yearMax: "", exclude: "" };
    filterRefs.types.forEach((b) => { b.classList.remove("on"); b.setAttribute("aria-pressed", "false"); });
    filterRefs.materials.forEach((b) => { b.classList.remove("on"); b.setAttribute("aria-pressed", "false"); });
    filterRefs.media.forEach((b) => { b.classList.remove("on"); b.setAttribute("aria-pressed", "false"); });
    if (filterRefs.yearMin) filterRefs.yearMin.value = "";
    if (filterRefs.yearMax) filterRefs.yearMax.value = "";
    if (filterRefs.exclude) filterRefs.exclude.value = "";
    onFiltersChanged();
  }

  function applyFiltersToUI(f) {
    st.filters = {
      types: Array.isArray(f.types) ? [...f.types] : [],
      materials: Array.isArray(f.materials) ? [...f.materials] : [],
      mediaTypes: Array.isArray(f.mediaTypes) ? [...f.mediaTypes] : [],
      yearMin: f.yearMin !== undefined && f.yearMin !== null ? String(f.yearMin) : "",
      yearMax: f.yearMax !== undefined && f.yearMax !== null ? String(f.yearMax) : "",
      exclude: f.exclude || ""
    };
    const mark = (map, list) => map.forEach((b, key) => { const on = list.includes(key); b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    mark(filterRefs.types, st.filters.types);
    mark(filterRefs.materials, st.filters.materials);
    mark(filterRefs.media, st.filters.mediaTypes);
    if (filterRefs.yearMin) filterRefs.yearMin.value = st.filters.yearMin;
    if (filterRefs.yearMax) filterRefs.yearMax.value = st.filters.yearMax;
    if (filterRefs.exclude) filterRefs.exclude.value = st.filters.exclude;
  }

  function filtersPayload() {
    const f = st.filters;
    const out = { types: f.types, materials: f.materials, exclude: (f.exclude || "").trim() };
    const media = [...f.mediaTypes];
    if (st.targetMedia !== "all" && !media.length) media.push(st.targetMedia);
    if (media.length) out.mediaTypes = media;
    const yMin = Number.parseFloat(f.yearMin), yMax = Number.parseFloat(f.yearMax);
    if (Number.isFinite(yMin)) out.yearMin = yMin;
    if (Number.isFinite(yMax)) out.yearMax = yMax;
    return out;
  }

  const onFiltersChanged = debounce(() => { if (st.searched && !st.busy) runSearch(); }, 350);

  // ── search execution ───────────────────────────────────────────
  function requireText() {
    const q = st.query.trim();
    if (!q) { toast(t("sr.err.emptyQuery"), "info"); return null; }
    return q;
  }

  async function runSearch() {
    if (st.busy || disposed) return;
    const filters = filtersPayload();
    const lang = getLang();
    let path, body, type, label;
    if (st.mode === "text") {
      const q = requireText(); if (q === null) return;
      path = "/api/legacy/search/text"; body = { query: q, filters, topK: 24 }; type = "text"; label = q;
    } else if (st.mode === "image") {
      if (!st.features) { toast(t("sr.err.noImage"), "info"); return; }
      path = "/api/legacy/search/image"; body = { features: st.features, filters, mode: "photo", topK: 24 }; type = "image"; label = st.featureSource || t("sr.hist.image");
    } else if (st.mode === "sketch") {
      if (!pad || pad.isEmpty()) { toast(t("sr.err.emptySketch"), "info"); return; }
      const features = featuresFromSketch(pad.getCanvas());
      path = "/api/legacy/sketchoff/search/sketch/image"; body = { features, filters, topK: 24 }; type = "image"; label = t("sr.hist.sketch");
    } else {
      const q = st.query.trim();
      if (!q && !st.features) { toast(t("sr.err.emptyCombined"), "info"); return; }
      path = "/api/legacy/search/combined"; body = { query: q, features: st.features || null, weights: st.weights, filters, mode: "photo", topK: 24 };
      type = "combined"; label = q || (st.featureSource || t("sr.hist.image"));
    }
    st.busy = true;
    renderResultsHead();
    resultsBody.replaceChildren(loadingRow(t("sr.busy")));
    try {
      const res = await post(path, body);
      if (disposed) return;
      st.results = res.results || [];
      st.total = res.total ?? st.results.length;
      st.tokens = res.tokens || [];
      st.searched = true;
      st.summary = "";
      st.summaryMeta = null;
      st.label = label;
      renderSummary();
      renderResults();
      saveHistory({ type, query: label, filters: body.filters, count: st.total, lang });
    } catch (err) {
      if (disposed) return;
      toast(errText(err), "err");
      resultsBody.replaceChildren(errorBox(errText(err), () => runSearch()));
    } finally {
      st.busy = false;
      if (!disposed) renderResultsHead();
    }
  }

  async function saveHistory(payload) {
    try {
      const hr = await post("/api/legacy/history/search", payload);
      if (disposed || !hr || !hr.item) return;
      const item = hr.item;
      st.history = [item, ...st.history.filter((x) => x.id !== item.id && !(item.type === "text" && x.type === "text" && x.query === item.query))].slice(0, 20);
      renderHistory();
    } catch { /* history is best-effort */ }
  }

  // ── results rendering ──────────────────────────────────────────
  function renderResultsHead() {
    const en = getLang() === "en";
    const children = [h("h2", { class: "panel-title" }, t("sr.results.title"))];
    if (st.searched) {
      children.push(h("span", { class: "tiny muted" }, t("sr.results.count", { n: st.results.length, total: st.total })));
      if (st.tokens.length) children.push(h("span", { class: "sr-tokens tiny muted" }, t("sr.results.tokens"), st.tokens.slice(0, 8).map((x) => h("span", { class: "chip chip-sm" }, x))));
    }
    children.push(h("span", { class: "grow" }));
    if (st.searched && st.results.length) {
      const btn = h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: st.summarizing || st.busy, onClick: summarize },
        svgIcon(ICONS.spark, 14), " ", st.summarizing ? t("sr.results.summarizing") : t("sr.results.summarize"));
      children.push(btn);
    }
    void en;
    resultsHead.replaceChildren(...children);
  }

  function renderSummary() {
    if (!st.summary) { summarySlot.replaceChildren(); return; }
    summarySlot.replaceChildren(h("div", { class: "sr-summary" },
      h("div", { class: "sr-summary-head" }, svgIcon(ICONS.spark, 16), h("b", null, t("sr.summary.title")),
        h("span", { class: "grow" }),
        st.summaryMeta ? engineChip(st.summaryMeta.engine, st.summaryMeta.model) : null),
      h("div", { class: "md", html: summaryToHtml(st.summary) })));
  }

  async function summarize() {
    if (st.summarizing || !st.results.length) return;
    st.summarizing = true;
    renderResultsHead();
    try {
      const res = await post("/api/legacy/summarize", { query: st.query.trim() || st.label, results: st.results.slice(0, 10), lang: getLang() }, { idempotencyKey: createIdempotencyKey() });
      if (disposed) return;
      if (typeof res.credits === "number" || typeof res.credits === "string") setCredits(res.credits);
      st.summary = res.summary || "";
      st.summaryMeta = { engine: res.engine || "local", model: res.model || null };
      renderSummary();
    } catch (err) {
      if (!disposed) toast(errText(err), "err");
    } finally {
      st.summarizing = false;
      if (!disposed) renderResultsHead();
    }
  }

  function renderResults() {
    renderResultsHead();
    if (!st.searched) { resultsBody.replaceChildren(h("div", { class: "empty-soft" }, t("sr.results.initial"))); return; }
    if (!st.results.length) { resultsBody.replaceChildren(h("div", { class: "empty-soft" }, t("sr.results.none"))); return; }
    resultsBody.replaceChildren(h("div", { class: "sr-grid" }, st.results.map(resultCard)));
  }

  function resultCard(r) {
    const en = getLang() === "en";
    const name = en ? r.project_name_en : r.project_name;
    const alt = en ? r.project_name : r.project_name_en;
    const inCmp = st.compare.some((c) => c.project_id === r.project_id);
    return h("article", { class: "sr-card" },
      h("div", { class: "sr-card-media" },
        h("img", { src: r.image_url || r.thumb_url, alt: name, loading: "lazy", onClick: () => lightbox(r.image_url || r.thumb_url, name) }),
        h("span", { class: "sr-sim", title: t("sr.case.sim") }, `${r.similarity}%`),
        h("span", { class: "sr-media-type" }, t(`sr.media.${r.media_type}`))),
      h("div", { class: "sr-card-body" },
        h("h3", { class: "sr-card-name" }, name),
        h("div", { class: "tiny muted" }, alt),
        h("div", { class: "sr-card-meta" }, `${en ? r.year_label_en : r.year_label} · ${en ? r.location_en : r.location}`),
        h("div", { class: "sr-card-meta tiny muted" }, en ? r.architect_en : r.architect),
        h("div", { class: "sr-card-chips" },
          h("span", { class: "badge badge-gold" }, en ? r.type_en : r.type),
          (en ? r.tags_en : r.tags).slice(0, 4).map((x) => h("span", { class: "chip chip-sm" }, x))),
        h("div", { class: "sr-card-actions" },
          h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => openResult(r) }, t("common.viewDetail")),
          h("button", { type: "button", class: `btn btn-sm ${inCmp ? "btn-soft" : "btn-ghost"}`, onClick: () => toggleCompare(r) }, svgIcon(ICONS.compare, 13), " ", inCmp ? t("sr.compare.remove") : t("sr.compare.add"))))
    );
  }

  function openResult(r) {
    const en = getLang() === "en";
    const name = en ? r.project_name_en : r.project_name;
    const imgs = [0, 1, 2].map((i) => `/api/legacy/cases/${r.project_id}/image/${i}`);
    const main = h("img", { class: "sr-modal-main", src: imgs[0], alt: name });
    main.addEventListener("click", () => lightbox(imgs[0], name));
    const thumbs = h("div", { class: "sr-modal-thumbs" }, imgs.map((u, i) => { const im = h("img", { src: u, alt: `${name} ${i + 1}`, loading: "lazy" }); im.addEventListener("click", () => lightbox(u, `${name} · ${i + 1}/3`)); return im; }));
    const kv = (k, v) => h("div", { class: "kv-row" }, h("div", { class: "kv-k" }, k), h("div", { class: "kv-v" }, v));
    const askQ = t("sr.case.ask.q").replace("{x}", name);
    const body = h("div", { class: "sr-modal" },
      h("div", { class: "sr-modal-grid" },
        h("div", null, main, thumbs),
        h("div", null,
          h("h3", { class: "sr-modal-name" }, name),
          h("div", { class: "tiny muted" }, en ? r.project_name : r.project_name_en),
          h("div", { class: "row gap-sm mt-2 wrap" }, h("span", { class: "badge badge-gold" }, t("sr.case.sim") + " " + r.similarity + "%"), h("span", { class: "badge badge-info" }, t(`sr.media.${r.media_type}`))),
          h("p", { class: "sr-modal-desc" }, en ? r.desc_en : r.desc),
          h("div", { class: "kv" },
            kv(t("sr.case.year"), en ? r.year_label_en : r.year_label),
            kv(t("sr.case.location"), en ? r.location_en : r.location),
            kv(t("sr.case.architect"), en ? r.architect_en : r.architect),
            kv(t("sr.case.type"), en ? r.type_en : r.type),
            kv(t("sr.case.materials"), h("div", { class: "row gap-sm wrap" }, (en ? r.materials_en : r.materials).map((x) => h("span", { class: "chip chip-sm" }, x)))),
            kv(t("sr.case.tags"), h("div", { class: "row gap-sm wrap" }, (en ? r.tags_en : r.tags).map((x) => h("span", { class: "chip chip-sm" }, x)))))))
    );
    const cmpBtn = h("button", {
      type: "button", class: "btn btn-ghost",
      onClick: () => { toggleCompare(r); if (!disposed) cmpBtn.textContent = inCompare(r.project_id) ? t("sr.compare.remove") : t("sr.compare.add"); }
    }, inCompare(r.project_id) ? t("sr.compare.remove") : t("sr.compare.add"));
    const footer = [
      cmpBtn,
      h("a", { class: "btn btn-outline", href: "#/history?q=" + encodeURIComponent(askQ) }, t("sr.case.ask")),
      h("button", { type: "button", class: "btn btn-primary", onClick: () => { modal.close(); } }, t("common.close"))
    ];
    const modal = openModal({ title: name, body, footer, xwide: true });
  }

  // ── compare ────────────────────────────────────────────────────
  function inCompare(id) { return st.compare.some((c) => c.project_id === id); }

  function toggleCompare(r) {
    if (inCompare(r.project_id)) st.compare = st.compare.filter((c) => c.project_id !== r.project_id);
    else if (st.compare.length >= MAX_COMPARE) { toast(t("sr.compare.max"), "info"); return; }
    else st.compare = [...st.compare, r];
    renderCompareBar();
    renderResults();
  }

  function renderCompareBar() {
    if (!st.compare.length) { compareSlot.replaceChildren(); return; }
    const en = getLang() === "en";
    compareSlot.replaceChildren(h("div", { class: "sr-comparebar card" },
      h("div", { class: "sr-compare-chips" }, st.compare.map((r) => h("span", { class: "tray-chip" },
        h("img", { src: r.thumb_url, alt: "" }),
        h("span", { class: "tray-name" }, en ? r.project_name_en : r.project_name),
        h("button", { type: "button", class: "tray-x", "aria-label": t("sr.compare.remove"), onClick: () => toggleCompare(r) }, "×")))),
      h("div", { class: "tray-actions" },
        h("button", { type: "button", class: "btn btn-sm btn-ghost", onClick: () => { st.compare = []; renderCompareBar(); renderResults(); } }, t("sr.compare.clear")),
        h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: st.compare.length < 2, onClick: openCompare }, t("sr.compare.go", { n: st.compare.length })))));
  }

  function openCompare() {
    if (st.compare.length < 2) return;
    const en = getLang() === "en";
    const items = st.compare;
    const chips = (zhArr, enArr) => h("div", { class: "cmp-chips" }, (en ? enArr : zhArr).map((x) => h("span", { class: "chip chip-sm" }, x)));
    const rows = [
      { k: "", render: (r) => h("img", { class: "cmp-img", src: r.image_url, alt: "" }) },
      { k: "", render: (r) => h("b", { class: "cmp-name" }, en ? r.project_name_en : r.project_name) },
      { k: t("sr.case.sim"), render: (r) => `${r.similarity}%` },
      { k: t("sr.case.year"), render: (r) => (en ? r.year_label_en : r.year_label) },
      { k: t("sr.case.location"), render: (r) => (en ? r.location_en : r.location) },
      { k: t("sr.case.architect"), render: (r) => (en ? r.architect_en : r.architect) },
      { k: t("sr.case.type"), render: (r) => (en ? r.type_en : r.type) },
      { k: t("sr.case.materials"), render: (r) => chips(r.materials, r.materials_en) },
      { k: t("sr.case.tags"), render: (r) => chips(r.tags, r.tags_en) },
      { k: t("sr.case.desc"), wide: true, render: (r) => h("p", { class: "cmp-desc" }, en ? r.desc_en : r.desc) }
    ];
    const table = h("div", { class: "table-wrap" }, h("table", { class: "data compare-table" },
      h("thead", null, h("tr", null, h("th", null, ""), items.map((r) => h("th", null, en ? r.project_name_en : r.project_name)))),
      h("tbody", null, rows.map((row) => h("tr", null, h("th", { scope: "row" }, row.k), items.map((r) => h("td", { class: row.wide ? "cmp-wide" : "" }, row.render(r))))))));
    openModal({ title: `${t("sr.compare.title")}${parens(items.length)}`, body: table, xwide: true });
  }

  // ── history ────────────────────────────────────────────────────
  async function loadHistory() {
    try {
      const d = await get("/api/legacy/history/search");
      if (disposed) return;
      st.history = d.items || [];
      renderHistory();
    } catch { /* ignore: history requires auth, route is guarded */ }
  }

  async function clearHistory() {
    if (!st.history.length) return;
    try {
      await del("/api/legacy/history/search");
      if (disposed) return;
      st.history = [];
      renderHistory();
    } catch (err) { if (!disposed) toast(errText(err), "err"); }
  }

  function historyTypeLabel(type) {
    return type === "text" ? t("sr.hist.text") : type === "combined" ? t("sr.hist.combined") : t("sr.hist.imageShort");
  }

  async function restore(item) {
    applyFiltersToUI(item.filters || {});
    if (item.type === "text") {
      st.mode = "text"; st.query = item.query || "";
      renderPanel(); renderFilters(); runSearch();
    } else if (item.type === "combined" && item.query) {
      st.mode = "combined"; st.query = item.query;
      renderPanel(); renderFilters(); runSearch();
    } else {
      toast(t("sr.hist.needInput"), "info");
    }
  }

  function renderHistory() {
    if (!st.history.length) { histSlot.replaceChildren(h("div", { class: "tiny muted" }, t("sr.hist.empty"))); return; }
    histSlot.replaceChildren(...st.history.map((item) => h("div", { class: "sr-hist-item" },
      h("button", { type: "button", class: "sr-hist-main", title: t("sr.hist.restore"), onClick: () => restore(item) },
        h("span", { class: `badge ${item.type === "text" ? "badge-gold" : item.type === "combined" ? "badge-info" : "badge-ok"}` }, historyTypeLabel(item.type)),
        h("span", { class: "sr-hist-q" }, item.query || "—"),
        h("span", { class: "tiny muted" }, `${fmtNum(item.count || 0)} · ${fmtDate(item.createdAt, getLang())}`)),
      h("button", { type: "button", class: "sr-hist-del", "aria-label": t("common.delete"), title: t("common.delete"), onClick: async () => {
        try { await del(`/api/legacy/history/search/${item.id}`); if (disposed) return; st.history = st.history.filter((x) => x.id !== item.id); renderHistory(); }
        catch (err) { if (!disposed) toast(errText(err), "err"); }
      } }, "×"))));
  }

  // ── initial paint ──────────────────────────────────────────────
  renderPanel();
  renderResultsHead();

  return () => {
    disposed = true;
    if (pad) { pad.destroy(); pad = null; }
    if (st.featureIsBlob && st.featurePreview) URL.revokeObjectURL(st.featurePreview);
  };
}

// Lightweight markdown → HTML for the summary block (paragraphs, ordered lists, bold, code spans).
function summaryToHtml(md) {
  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/`([^`]+)`/g, "<code>$1</code>");
  return String(md || "").split(/\n{2,}/).map((block) => {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return "";
    if (lines.every((l) => /^\d+\.\s+/.test(l))) {
      return `<ol>${lines.map((l) => `<li>${inline(l.replace(/^\d+\.\s+/, ""))}</li>`).join("")}</ol>`;
    }
    if (lines.every((l) => /^[-*]\s+/.test(l))) {
      return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^[-*]\s+/, ""))}</li>`).join("")}</ul>`;
    }
    return `<p>${lines.map(inline).join("<br>")}</p>`;
  }).join("");
}

route("/search", (ctx) => renderSearch(ctx.mount, ctx.query), { auth: true, title: { zh: "案例檢索", en: "Case search" } });
