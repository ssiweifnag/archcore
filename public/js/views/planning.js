// 繪真見築 · 智能策劃 (/planning): streaming design-brief assistant with
// brief analysis, keywords, case retrieval, document generation, follow-up Q&A,
// revision, summary, PDF export and saved planning history.

import { addDict, t, pick, getLang, errText, colon, localeCode } from "../i18n.js";
import { h, svgIcon, ICONS, toast, openModal, confirmDialog, copyText, fmtDate, fmtNum, engineChip } from "../ui.js";
import { get, post, del, apiStream } from "../api.js";
import { setCredits } from "../state.js";
import { route } from "../router.js";
import { mdToHtml } from "../markdown.js";

addDict({
  zh: {
    "pl.title": "智能策劃",
    "pl.kicker": "ARCHVISTA · 繪真見築 · AI 策劃",
    "pl.h1": "智能策劃",
    "pl.lead": "描述你的項目構想，智能體將依序完成設計要點分析、關鍵詞提取、相關案例檢索、專業策劃書生成、概念圖面與 3D 示意圖繪製，以及案例圖片展示；之後還能補充提問、深化修訂、總結精要版並匯出 PDF。",
    "pl.compose.title": "描述你的項目需求",
    "pl.compose.ph": "例如：設計一座 24 班的小學校園，基地位於城市新區，強調自然採光與共享學習空間……（最多 2000 字）",
    "pl.compose.go": "生成策劃書",
    "pl.compose.regen": "重新生成策劃書",
    "pl.compose.examples": "或從範例開始：",
    "pl.compose.hint": "字數 {n} / 2000",
    "pl.credits.note": "各功能依目前價格扣減積分：策劃書生成 {a} · 修訂 {b} · 總結 {c} · 提問 {d}；註冊即贈 200 積分。",
    "pl.cost.suffix": "（{n} 點）",
    "pl.cost.free": "（免費）",
    "pl.ex1.t": "小學校園", "pl.ex1.d": "設計一座 24 班的小學校園，基地位於城市新區，強調自然採光與共享學習空間。",
    "pl.ex2.t": "市民圖書館", "pl.ex2.d": "在市中心設計一座市民圖書館與文化中心，包含閱覽區、報告廳與展覽空間，注重節能。",
    "pl.ex3.t": "老廠房改造", "pl.ex3.d": "舊紡織廠房改造為創意園區，保留工業遺產並引入展覽、市集與聯合辦公。",
    "pl.ex4.t": "濱水住宅", "pl.ex4.d": "濱水地塊的高層住宅社區，底層架空，強調社區配套與屋頂花園。",
    "pl.ex5.t": "城市美術館", "pl.ex5.d": "設計一座城市美術館，以自然採光中庭串聯展廳，回應無障礙與永續目標。",
    "pl.ex6.t": "訪客中心", "pl.ex6.d": "山地景區的訪客中心與文化展示館，結合地方材料與被動式節能設計。",
    "pl.wf.title": "生成流程",
    "pl.wf.design_points": "設計要點分析",
    "pl.wf.keywords": "關鍵詞提取",
    "pl.wf.search": "相關案例檢索",
    "pl.wf.document": "專業策劃書生成",
    "pl.wf.drawings": "概念圖面與 3D 生成",
    "pl.wf.gallery": "案例圖片展示",
    "pl.wf.idle": "待執行",
    "pl.wf.running": "進行中…",
    "pl.wf.done": "完成",
    "pl.points.title": "設計要點分析",
    "pl.meta.title": "關鍵詞與參考案例",
    "pl.meta.keywords": "關鍵詞",
    "pl.meta.query": "檢索式",
    "pl.meta.cases": "參考案例",
    "pl.meta.sim": "相似度 {n}%",
    "pl.doc.title": "概念策劃書",
    "pl.doc.ask": "補充提問",
    "pl.doc.refine": "深化修訂",
    "pl.doc.summarize": "總結策劃書",
    "pl.doc.pdf": "匯出 PDF",
    "pl.doc.copy": "複製 Markdown",
    "pl.doc.copied": "已複製策劃書 Markdown",
    "pl.doc.printTitle": "概念策劃書",
    "pl.doc.printPrompt": "項目需求",
    "pl.doc.printDate": "生成日期",
    "pl.doc.tokens": "約 {n} tokens",
    "pl.doc.empty": "尚未生成策劃書，請在上方描述項目需求並點擊「生成策劃書」。",
    "pl.gallery.title": "案例圖片集",
    "pl.draw.title": "專案概念圖",
    "pl.draw.hint": "依策劃書生成的總平面、首層平面、剖面、立面、軸測 3D 與 3D 平面圖示意，可點擊開啟原圖。",
    "pl.draw.note": "示意圖面，尺寸與形式將隨設計深化調整。",
    "pl.draw.open": "開啟原圖",
    "pl.chat.title": "補充提問與修訂",
    "pl.chat.ask": "補充提問",
    "pl.chat.refine": "深化修訂",
    "pl.chat.ask.ph": "針對策劃書提出問題，例如：無障礙設計要注意什麼？",
    "pl.chat.refine.ph": "說明修訂方向，例如：加強自然通風與遮陽策略，並補充預算控制建議。",
    "pl.chat.send": "送出",
    "pl.chat.needDoc": "請先生成一份策劃書，再使用補充提問與修訂功能。",
    "pl.chat.you": "你",
    "pl.chat.bot": "策劃智能體",
    "pl.chat.thinking": "思考中…",
    "pl.chat.cases": "相關案例",
    "pl.chat.refined": "已依修訂方向更新策劃書。",
    "pl.chat.summarized": "已生成精要總結版策劃書。",
    "pl.hist.title": "策劃歷史",
    "pl.hist.empty": "尚無策劃紀錄",
    "pl.hist.clear": "清空",
    "pl.hist.delete": "刪除",
    "pl.hist.load": "載入這份策劃",
    "pl.hist.confirmDel": "確定要刪除這筆策劃紀錄嗎？",
    "pl.hist.confirmClear": "確定要清空所有策劃歷史嗎？此操作無法復原。",
    "pl.mode.new": "新策劃",
    "pl.mode.refine": "修訂",
    "pl.mode.summarize": "總結",
    "pl.mode.ask": "提問",
    "pl.err.emptyPrompt": "請先描述您的項目需求（至少 4 個字）。",
    "pl.err.emptyInstruction": "請輸入補充內容或修訂方向。",
    "pl.err.needDoc": "此操作需要既有的策劃書作為上下文，請先產生一份策劃書。",
    "pl.err.stream": "生成過程發生錯誤，請稍後再試。",
    "pl.err.noDocPdf": "尚無可匯出的策劃書。",
    "pl.aborted": "已取消生成。"
  },
  en: {
    "pl.title": "AI planning",
    "pl.kicker": "ARCHVISTA · AI PLANNING",
    "pl.h1": "AI design planning",
    "pl.lead": "Describe your project idea and the agent will work through brief analysis, keyword extraction, case retrieval, a professional concept brief, concept drawings and 3D diagrams, and a case image gallery — then answer follow-ups, revise, summarise and export to PDF.",
    "pl.compose.title": "Describe your project",
    "pl.compose.ph": "e.g. Design a 24-class primary school campus in a new urban district, emphasising daylight and shared learning spaces… (max 2000 characters)",
    "pl.compose.go": "Generate brief",
    "pl.compose.regen": "Generate a new brief",
    "pl.compose.examples": "Or start from an example:",
    "pl.compose.hint": "{n} / 2000 characters",
    "pl.credits.note": "Each action deducts credits at the current price: new brief {a} · revise {b} · summarise {c} · follow-up {d}. Registration includes 200 credits.",
    "pl.cost.suffix": " ({n} credit|credits)",
    "pl.cost.free": " (free)",
    "pl.ex1.t": "Primary school", "pl.ex1.d": "Design a 24-class primary school campus in a new urban district, emphasising daylight and shared learning spaces.",
    "pl.ex2.t": "Civic library", "pl.ex2.d": "A civic library and cultural centre in the city centre with reading rooms, a lecture hall and exhibition space, focused on energy efficiency.",
    "pl.ex3.t": "Factory reuse", "pl.ex3.d": "Adapt an old textile factory into a creative park, retaining industrial heritage and adding exhibition, market and co-working spaces.",
    "pl.ex4.t": "Waterfront housing", "pl.ex4.d": "A waterfront high-rise residential community with pilotis, community facilities and roof gardens.",
    "pl.ex5.t": "City art museum", "pl.ex5.d": "Design a city art museum with a daylit atrium linking galleries, responding to accessibility and sustainability goals.",
    "pl.ex6.t": "Visitor centre", "pl.ex6.d": "A visitor centre and cultural exhibition hall in a mountain scenic area using local materials and passive design.",
    "pl.wf.title": "Workflow",
    "pl.wf.design_points": "Design brief analysis",
    "pl.wf.keywords": "Keyword extraction",
    "pl.wf.search": "Case retrieval",
    "pl.wf.document": "Concept brief generation",
    "pl.wf.drawings": "Concept drawings & 3D",
    "pl.wf.gallery": "Case image gallery",
    "pl.wf.idle": "Pending",
    "pl.wf.running": "Running…",
    "pl.wf.done": "Done",
    "pl.points.title": "Design brief analysis",
    "pl.meta.title": "Keywords & reference cases",
    "pl.meta.keywords": "Keywords",
    "pl.meta.query": "Query",
    "pl.meta.cases": "Reference cases",
    "pl.meta.sim": "similarity {n}%",
    "pl.doc.title": "Concept planning brief",
    "pl.doc.ask": "Follow-up question",
    "pl.doc.refine": "Refine brief",
    "pl.doc.summarize": "Summarise",
    "pl.doc.pdf": "Export PDF",
    "pl.doc.copy": "Copy Markdown",
    "pl.doc.copied": "Brief Markdown copied",
    "pl.doc.printTitle": "Concept Planning Brief",
    "pl.doc.printPrompt": "Project brief",
    "pl.doc.printDate": "Generated",
    "pl.doc.tokens": "approx. {n} token|tokens",
    "pl.doc.empty": "No brief yet — describe your project above and click “Generate brief”.",
    "pl.gallery.title": "Case image gallery",
    "pl.draw.title": "Concept drawings",
    "pl.draw.hint": "Site plan, ground-floor plan, section, elevation, axonometric 3D and 3D floor-plan diagrams generated from the brief — click to open the full drawing.",
    "pl.draw.note": "Schematic drawings; dimensions and form will develop with the design.",
    "pl.draw.open": "Open drawing",
    "pl.chat.title": "Follow-up questions & revision",
    "pl.chat.ask": "Ask",
    "pl.chat.refine": "Refine",
    "pl.chat.ask.ph": "Ask about the brief, e.g. What should we watch for in accessibility?",
    "pl.chat.refine.ph": "Describe the revision, e.g. Strengthen natural ventilation and shading, and add budget control advice.",
    "pl.chat.send": "Send",
    "pl.chat.needDoc": "Generate a brief first to use follow-up questions and revision.",
    "pl.chat.you": "You",
    "pl.chat.bot": "Planning agent",
    "pl.chat.thinking": "Thinking…",
    "pl.chat.cases": "Related cases",
    "pl.chat.refined": "The brief has been updated with your revision.",
    "pl.chat.summarized": "A condensed executive brief has been generated.",
    "pl.hist.title": "Planning history",
    "pl.hist.empty": "No saved briefs yet",
    "pl.hist.clear": "Clear",
    "pl.hist.delete": "Delete",
    "pl.hist.load": "Load this brief",
    "pl.hist.confirmDel": "Delete this planning record?",
    "pl.hist.confirmClear": "Clear all planning history? This cannot be undone.",
    "pl.mode.new": "New",
    "pl.mode.refine": "Revision",
    "pl.mode.summarize": "Summary",
    "pl.mode.ask": "Q&A",
    "pl.err.emptyPrompt": "Please describe your project brief first (at least 4 characters).",
    "pl.err.emptyInstruction": "Please enter a follow-up or revision instruction.",
    "pl.err.needDoc": "This action needs an existing brief as context. Generate a brief first.",
    "pl.err.stream": "The generation stream failed. Please try again.",
    "pl.err.noDocPdf": "There is no brief to export yet.",
    "pl.aborted": "Generation cancelled."
  }
});

const COSTS = { new: 10, refine: 8, summarize: 6, ask: 4 };
// Appends the live price to an action label; 0 shows as free.
function withCost(label, n) {
  const cost = Number(n) || 0;
  return `${label}${cost > 0 ? t("pl.cost.suffix", { n: cost }) : t("pl.cost.free")}`;
}
const STEPS = ["design_points", "keywords", "search", "document", "drawings", "gallery"];
const MAX_PROMPT = 2000;
const STEP_ICONS = { design_points: ICONS.doc, keywords: ICONS.spark, search: ICONS.search, document: ICONS.book, drawings: ICONS.image, gallery: ICONS.image };
const FIG_NO = { site: "A-01", plan: "A-02", section: "A-03", elevation: "A-04", axon: "A-05", plan3d: "A-06" };

// Parse the drawing images embedded in a saved brief (section 7), so loading a
// history item restores the drawing card without another request.
function drawingsFromDoc(doc) {
  const out = [];
  const re = /!\[([^\]]*)\]\((\/api\/legacy\/planning\/figure\.svg[^)]+)\)/g;
  let m;
  while ((m = re.exec(String(doc || ""))) && out.length < 6) {
    const url = m[2];
    let type = "site";
    try { type = new URLSearchParams(url.split("?")[1] || "").get("type") || "site"; } catch { /* keep site */ }
    out.push({ type, url, title: m[1] || type, no: FIG_NO[type] || "", caption: "" });
  }
  return out;
}

function renderPlanning(mount, ctx) {
  let disposed = false;
  let abortCtrl = null;
  let docRaf = 0;
  let turnRaf = 0;
  const en = getLang() === "en";
  const st = {
    id: null,
    prompt: "",
    reply: "",
    instruction: "",
    keywords: [],
    cases: [],
    searchQuery: "",
    points: "",
    gallery: [],
    tokens: 0,
    engine: null,
    model: null,
    doc: "",
    docView: "",
    drawings: [],
    steps: Object.fromEntries(STEPS.map((s) => [s, "idle"])),
    turns: [],
    curTurn: null,
    history: [],
    busy: false,
    action: null,
    askAction: "ask"
  };

  const root = h("div", { class: "container-wide page pl-page" });
  const creditsNote = h("p", { class: "tiny muted mb-0" }, t("common.aiNote"), " ", t("pl.credits.note", { a: COSTS.new, b: COSTS.refine, c: COSTS.summarize, d: COSTS.ask }));
  root.appendChild(h("div", { class: "page-head" },
    h("span", { class: "kicker" }, t("pl.kicker")),
    h("h1", null, t("pl.h1")),
    h("p", { class: "lead" }, t("pl.lead")),
    creditsNote
  ));

  // Carry a Taiwanese city named in the brief over to the climate tools.
  const climateLink = h("a", { class: "btn btn-sm btn-outline", href: "#/tools/climate", onClick: (e) => {
    const brief = (textarea.value || st.prompt).replace(/台/g, "臺");
    const city = [["臺北", "taipei"], ["臺中", "taichung"], ["臺南", "tainan"], ["高雄", "kaohsiung"], ["花蓮", "hualien"]].find(([name]) => brief.includes(name));
    e.currentTarget.href = city ? `#/tools/climate?city=${city[1]}` : "#/tools/climate";
  } }, t("footer.link.climate"));
  root.querySelector(".page-head").appendChild(climateLink);

  // ── compose ────────────────────────────────────────────────────
  const textarea = h("textarea", { class: "input pl-textarea", rows: "4", maxlength: String(MAX_PROMPT), placeholder: t("pl.compose.ph"), "aria-label": t("pl.compose.title") });
  const counter = h("span", { class: "tiny muted" }, t("pl.compose.hint", { n: 0 }));
  textarea.addEventListener("input", () => { counter.textContent = t("pl.compose.hint", { n: textarea.value.length }); });
  textarea.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); run("new"); } });
  const btnNew = h("button", { type: "button", class: "btn btn-primary", onClick: () => run("new") }, svgIcon(ICONS.spark, 16), h("span", { class: "pl-btn-label" }));
  const examples = [1, 2, 3, 4, 5, 6].map((i) => h("button", { type: "button", class: "pl-example", onClick: () => { textarea.value = t(`pl.ex${i}.d`); counter.textContent = t("pl.compose.hint", { n: textarea.value.length }); textarea.focus(); } },
    h("b", null, t(`pl.ex${i}.t`)), h("span", null, t(`pl.ex${i}.d`))));
  const compose = h("section", { class: "card card-pad pl-compose" },
    h("h2", { class: "panel-title" }, t("pl.compose.title")),
    textarea,
    h("div", { class: "pl-compose-foot" }, counter, h("span", { class: "grow" }), btnNew),
    h("div", { class: "tiny muted pl-examples-label" }, t("pl.compose.examples")),
    h("div", { class: "pl-examples" }, examples)
  );

  // ── workflow ───────────────────────────────────────────────────
  const wfSteps = h("div", { class: "wf-steps" });
  const workflow = h("section", { class: "card card-pad pl-workflow", hidden: true }, h("h2", { class: "panel-title" }, t("pl.wf.title")), wfSteps);

  function renderWorkflow() {
    const anyActive = st.busy || STEPS.some((s) => st.steps[s] !== "idle");
    workflow.hidden = !anyActive;
    wfSteps.replaceChildren(...STEPS.map((s, i) => {
      const status = st.steps[s];
      return h("div", { class: `wf-step ${status}`, dataset: { step: s } },
        h("span", { class: "wf-num" }, status === "done" ? svgIcon(ICONS.check, 16) : status === "running" ? h("span", { class: "spinner spinner-sm" }) : String(i + 1)),
        h("span", { class: "wf-ico" }, svgIcon(STEP_ICONS[s], 18)),
        h("span", { class: "wf-body" }, h("b", null, t(`pl.wf.${s}`)), h("span", { class: "tiny muted" }, t(`pl.wf.${status}`))));
    }));
  }
  function setStep(step, status) {
    if (!STEPS.includes(step)) return;
    st.steps = { ...st.steps, [step]: status };
    renderWorkflow();
  }

  // ── design points / meta ───────────────────────────────────────
  const pointsBody = h("div", { class: "md" });
  const pointsCard = h("section", { class: "card card-pad pl-points", hidden: true }, h("h2", { class: "panel-title" }, t("pl.points.title")), pointsBody);
  function renderPoints() {
    pointsCard.hidden = !st.points;
    if (st.points) pointsBody.innerHTML = mdToHtml(st.points);
  }

  const kwSlot = h("div", { class: "row gap-sm wrap" });
  const querySlot = h("div", { class: "tiny muted mono pl-query" });
  const caseSlot = h("div", { class: "pl-cases" });
  const metaCard = h("section", { class: "card card-pad pl-meta", hidden: true },
    h("h2", { class: "panel-title" }, t("pl.meta.title")),
    h("div", { class: "pl-meta-block" }, h("span", { class: "tiny muted" }, t("pl.meta.keywords")), kwSlot),
    querySlot,
    h("div", { class: "pl-meta-block" }, h("span", { class: "tiny muted" }, t("pl.meta.cases")), caseSlot)
  );
  function caseCard(c) {
    const name = en ? c.project_name_en : c.project_name;
    const img = h("img", { src: c.thumb_url || `/api/legacy/cases/${c.project_id}/image/0`, alt: name, loading: "lazy" });
    return h("a", { class: "pl-case", href: "#/history?q=" + encodeURIComponent(t("at.btn.ask.q").replace("{x}", name)), title: t("pl.hist.load") },
      img,
      h("span", { class: "pl-case-body" },
        h("b", null, name),
        h("span", { class: "tiny muted" }, `${en ? c.year_label_en : c.year_label} · ${en ? c.location_en : c.location}`),
        h("span", { class: "tiny" }, t("pl.meta.sim", { n: c.similarity }))));
  }
  function renderMeta() {
    const hasKw = st.keywords.length > 0, hasCases = st.cases.length > 0;
    metaCard.hidden = !(hasKw || hasCases || st.searchQuery);
    kwSlot.replaceChildren(...st.keywords.map((k) => h("span", { class: "chip chip-gold" }, k)));
    querySlot.textContent = st.searchQuery ? `${t("pl.meta.query")}${colon()}${st.searchQuery}` : "";
    querySlot.hidden = !st.searchQuery;
    caseSlot.replaceChildren(...st.cases.slice(0, 5).map(caseCard));
    caseSlot.hidden = !hasCases;
  }

  // ── document ───────────────────────────────────────────────────
  const docMd = h("div", { class: "md" });
  const docTitle = h("span", { class: "tiny muted pl-doc-meta" });
  const engineSlot = h("span", { class: "pl-engine" });
  const printTitle = h("h1", { class: "print-only print-h1" });
  const printMeta = h("div", { class: "print-only print-meta" });
  const docPaper = h("div", { class: "doc-paper print-area" }, printTitle, printMeta, docMd);
  const emptyDoc = h("div", { class: "empty-soft" }, t("pl.doc.empty"));

  const btnAsk = h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => focusAsk("ask") }, t("pl.doc.ask"));
  const btnRefine = h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => focusAsk("refine") }, t("pl.doc.refine"));
  const btnSum = h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => run("summarize") }, t("pl.doc.summarize"));
  const btnPdf = h("button", { type: "button", class: "btn btn-sm btn-soft", onClick: exportPdf }, svgIcon(ICONS.download, 14), " ", t("pl.doc.pdf"));
  const btnCopy = h("button", { type: "button", class: "btn btn-sm btn-ghost", onClick: async () => {
    if (!st.doc) return;
    const ok = await copyText(st.doc);
    toast(ok ? t("pl.doc.copied") : t("common.copyFail"), ok ? "ok" : "err");
  } }, t("pl.doc.copy"));
  const docActions = [btnAsk, btnRefine, btnSum, btnPdf, btnCopy];

  const docCard = h("section", { class: "card pl-doc" },
    h("div", { class: "doc-toolbar" },
      h("div", { class: "row gap-sm wrap" }, h("h2", { class: "panel-title mb-0" }, t("pl.doc.title")), docTitle, engineSlot),
      h("div", { class: "doc-actions" }, docActions)),
    emptyDoc,
    docPaper
  );

  // ── concept drawings (site / plan / section / elevation / 3D) ──
  const drawGrid = h("div", { class: "pl-drawings" });
  const drawCard = h("section", { class: "card card-pad pl-draw", hidden: true },
    h("div", { class: "card-head" },
      h("div", null,
        h("h2", { class: "panel-title" }, t("pl.draw.title")),
        h("p", { class: "tiny muted mb-0" }, t("pl.draw.hint")))),
    drawGrid,
    h("p", { class: "tiny muted pl-draw-note" }, t("pl.draw.note")));

  function figureTile(f) {
    const title = f.title || f.type;
    return h("a", { class: `pl-figure${f.type === "axon" || f.type === "plan3d" ? " is-3d" : ""}`, href: f.url, target: "_blank", rel: "noopener", title: `${title} — ${t("pl.draw.open")}` },
      h("span", { class: "pl-figure-img" }, h("img", { src: f.url, alt: title, loading: "lazy", decoding: "async" })),
      h("span", { class: "pl-figure-body" },
        h("b", null, `${f.no ? f.no + " · " : ""}${title}`),
        f.caption ? h("span", { class: "tiny muted" }, f.caption) : null));
  }
  function renderDrawings() {
    const list = st.drawings || [];
    drawCard.hidden = !list.length;
    drawGrid.replaceChildren(...list.map(figureTile));
  }

  function renderDoc() {
    const has = Boolean(st.docView);
    docPaper.hidden = !has;
    emptyDoc.hidden = has;
    if (has) {
      docMd.innerHTML = mdToHtml(st.docView, { gallery: true });
      // Load gallery figures eagerly so they are always ready for the PDF print view.
      docMd.querySelectorAll("img").forEach((img) => { img.loading = "eager"; });
      printTitle.textContent = t("pl.doc.printTitle");
      printMeta.textContent = `${t("pl.doc.printPrompt")}${colon()}${st.prompt || "—"} · ${t("pl.doc.printDate")}${colon()}${new Date().toLocaleDateString(localeCode())}`;
    }
    docTitle.textContent = st.tokens ? t("pl.doc.tokens", { n: fmtNum(st.tokens) }) : "";
    engineSlot.replaceChildren(...(st.engine ? [engineChip(st.engine, st.model)] : []));
    [btnAsk, btnRefine, btnSum, btnPdf, btnCopy].forEach((b) => { b.disabled = !st.doc || (st.busy && b !== btnCopy); });
  }
  function scheduleDocRender() {
    if (docRaf) return;
    docRaf = requestAnimationFrame(() => {
      docRaf = 0;
      if (disposed) return;
      st.docView = st.docDraft;
      renderDoc();
      docPaper.scrollIntoView({ block: "nearest" });
    });
  }

  function exportPdf() {
    if (!st.doc) { toast(t("pl.err.noDocPdf"), "info"); return; }
    toast(pick("請在列印對話框中選擇「另存為 PDF」", "Choose “Save as PDF” in the print dialog"), "info", 2600);
    setTimeout(() => { if (!disposed) window.print(); }, 60);
  }

  // ── chat (ask / refine) ────────────────────────────────────────
  const turnsEl = h("div", { class: "pl-turns" });
  const segAsk = h("button", { type: "button", class: "seg-btn on", onClick: () => setAskAction("ask") }, t("pl.chat.ask"));
  const segRefine = h("button", { type: "button", class: "seg-btn", onClick: () => setAskAction("refine") }, t("pl.chat.refine"));
  const askInput = h("input", { class: "input", type: "text", maxlength: "600", "aria-label": t("pl.chat.title") });
  const btnSend = h("button", { type: "submit", class: "btn btn-primary" }, h("span", { class: "pl-send-label" }));
  const chatForm = h("form", { class: "pl-ask-form", onSubmit: (e) => { e.preventDefault(); const v = askInput.value.trim(); if (run(st.askAction, v)) askInput.value = ""; } },
    h("div", { class: "seg", role: "group" }, segAsk, segRefine), askInput, btnSend);
  const chatHint = h("div", { class: "tiny muted" }, t("pl.chat.needDoc"));
  const chatCard = h("section", { class: "card card-pad pl-chat" }, h("h2", { class: "panel-title" }, t("pl.chat.title")), turnsEl, chatForm, chatHint);

  function setAskAction(a) {
    st.askAction = a;
    segAsk.classList.toggle("on", a === "ask");
    segRefine.classList.toggle("on", a === "refine");
    askInput.placeholder = a === "ask" ? t("pl.chat.ask.ph") : t("pl.chat.refine.ph");
    updateChatControls();
  }
  function updateChatControls() {
    btnSend.querySelector(".pl-send-label").textContent = withCost(t("pl.chat.send"), st.askAction === "refine" ? COSTS.refine : COSTS.ask);
    const disabled = !st.doc || st.busy;
    askInput.disabled = disabled;
    btnSend.disabled = disabled;
    segAsk.disabled = disabled;
    segRefine.disabled = disabled;
    chatHint.hidden = Boolean(st.doc);
    chatForm.hidden = !st.doc;
  }
  function focusAsk(action) {
    if (!st.doc) return;
    setAskAction(action);
    chatCard.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => askInput.focus(), 200);
  }

  function renderTurns() {
    turnsEl.replaceChildren(...st.turns.map((turn) => h("div", { class: "pl-turn" },
      h("div", { class: "msg user" }, h("div", { class: "msg-who" }, t("pl.chat.you")), h("div", { class: "msg-body" }, turn.q)),
      h("div", { class: "msg bot" },
        h("div", { class: "msg-who" }, t("pl.chat.bot")),
        turn.pending && !turn.a
          ? h("div", { class: "msg-body thinking" }, h("span", { class: "spinner spinner-sm" }), " ", t("pl.chat.thinking"))
          : (turn.a ? h("div", { class: "msg-body md", html: mdToHtml(turn.a) }) : null),
        turn.pending && turn.a ? h("div", { class: "msg-extra tiny muted" }, h("span", { class: "spinner spinner-sm" })) : null,
        turn.cases && turn.cases.length ? h("div", { class: "pl-turn-cases" },
          h("span", { class: "tiny muted" }, t("pl.chat.cases")),
          turn.cases.map((c) => h("a", { class: "chip chip-btn", href: "#/history?q=" + encodeURIComponent(t("at.btn.ask.q").replace("{x}", en ? c.project_name_en : c.project_name)) }, en ? c.project_name_en : c.project_name))) : null,
        turn.note ? h("div", { class: "tiny muted" }, turn.note) : null))));
    const last = turnsEl.lastElementChild;
    if (last) last.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  function scheduleTurnRender() {
    if (turnRaf) return;
    turnRaf = requestAnimationFrame(() => { turnRaf = 0; if (!disposed) renderTurns(); });
  }

  // ── history ────────────────────────────────────────────────────
  const histList = h("div", { class: "pl-hist-list" });
  const histCard = h("aside", { class: "card card-pad pl-side" },
    h("div", { class: "card-head" },
      h("h2", { class: "panel-title" }, t("pl.hist.title")),
      h("button", { type: "button", class: "btn btn-sm btn-ghost", onClick: clearHistory }, t("pl.hist.clear"))),
    histList);

  function renderHistory() {
    if (!st.history.length) { histList.replaceChildren(h("div", { class: "tiny muted" }, t("pl.hist.empty"))); return; }
    histList.replaceChildren(...st.history.map((item) => h("div", { class: `pl-hist-item${item.id === st.id ? " on" : ""}` },
      h("button", { type: "button", class: "pl-hist-main", title: t("pl.hist.load"), onClick: () => loadHistoryItem(item.id) },
        h("span", { class: "pl-hist-title" }, item.title || item.prompt || "—"),
        h("span", { class: "row gap-sm wrap mt-1" },
          h("span", { class: "badge badge-dark" }, t(`pl.mode.${item.mode || "new"}`)),
          h("span", { class: "tiny muted" }, `${fmtDate(item.updatedAt || item.createdAt, getLang())} · ${fmtNum(item.caseCount || 0)} ${item.caseCount === 1 ? pick("案例", "case") : pick("案例", "cases")}`))),
      h("button", { type: "button", class: "sr-hist-del", "aria-label": t("pl.hist.delete"), title: t("pl.hist.delete"), onClick: () => deleteHistoryItem(item.id) }, "×"))));
  }

  async function refreshHistory() {
    try {
      const d = await get("/api/legacy/history/planning");
      if (disposed) return;
      st.history = d.items || [];
      renderHistory();
    } catch { /* best-effort */ }
  }
  async function deleteHistoryItem(id) {
    const ok = await confirmDialog({ title: t("pl.hist.delete"), message: t("pl.hist.confirmDel"), okLabel: t("common.delete"), cancelLabel: t("common.cancel"), danger: true });
    if (!ok || disposed) return;
    try {
      await del(`/api/legacy/history/planning/${id}`);
      if (disposed) return;
      if (st.id === id) st.id = null;
      st.history = st.history.filter((x) => x.id !== id);
      renderHistory();
    } catch (err) { if (!disposed) toast(errText(err), "err"); }
  }
  async function clearHistory() {
    if (!st.history.length) return;
    const ok = await confirmDialog({ title: t("pl.hist.clear"), message: t("pl.hist.confirmClear"), okLabel: t("common.clear"), cancelLabel: t("common.cancel"), danger: true });
    if (!ok || disposed) return;
    try {
      await del("/api/legacy/history/planning");
      if (disposed) return;
      st.id = null;
      st.history = [];
      renderHistory();
    } catch (err) { if (!disposed) toast(errText(err), "err"); }
  }
  async function loadHistoryItem(id) {
    if (st.busy) { toast(pick("生成進行中，請稍候", "Generation in progress — please wait"), "info"); return; }
    try {
      const d = await get(`/api/legacy/history/planning/${id}`);
      if (disposed || !d.item) return;
      const it = d.item;
      st.id = it.id; st.prompt = it.prompt || ""; st.keywords = it.keywords || []; st.cases = it.cases || [];
      st.doc = it.document || ""; st.docView = st.doc; st.docDraft = st.doc; st.reply = it.reply || "";
      st.instruction = it.instruction || ""; st.tokens = it.tokens || 0; st.points = ""; st.searchQuery = "";
      st.engine = null; st.model = null;
      st.gallery = (it.cases || []).map((c, i) => ({ url: `/api/legacy/cases/${c.project_id}/image/${i % 3}`, title: c.project_name, title_en: c.project_name_en }));
      st.drawings = drawingsFromDoc(st.doc);
      st.turns = it.reply ? [{ q: it.instruction || pick("補充提問", "Follow-up"), a: it.reply, cases: [], pending: false }] : [];
      st.steps = Object.fromEntries(STEPS.map((s) => [s, st.doc ? "done" : "idle"]));
      textarea.value = st.prompt;
      counter.textContent = t("pl.compose.hint", { n: st.prompt.length });
      renderAll();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) { if (!disposed) toast(errText(err), "err"); }
  }

  // ── generation stream ──────────────────────────────────────────
  function resetRunState(mode) {
    st.steps = Object.fromEntries(STEPS.map((s) => [s, "idle"]));
    st.engine = null; st.model = null;
    if (mode === "new") {
      st.id = null; st.reply = ""; st.instruction = ""; st.keywords = []; st.cases = []; st.searchQuery = "";
      st.points = ""; st.gallery = []; st.tokens = 0; st.doc = ""; st.docView = ""; st.docDraft = ""; st.turns = []; st.drawings = [];
    }
    if (mode === "ask") {
      st.curTurn = { q: "", a: "", cases: [], pending: true, note: "" };
      st.turns = [...st.turns, st.curTurn];
    }
    if (mode === "refine" || mode === "summarize") {
      st.curTurn = { q: "", a: "", cases: [], pending: false, note: mode === "refine" ? t("pl.chat.refined") : t("pl.chat.summarized") };
      st.turns = [...st.turns, st.curTurn];
      st.reply = "";
    }
  }

  function handleEvent(ev) {
    if (disposed) return;
    switch (ev.event) {
      case "start":
        setCredits(ev.credits);
        if (ev.engine) { st.engine = ev.engine; st.model = ev.model || null; renderDoc(); }
        break;
      case "stage": setStep(ev.step, ev.status); break;
      case "design_points": st.points = ev.markdown || ""; renderPoints(); break;
      case "keywords": if (st.action !== "ask") { st.keywords = ev.keywords || []; renderMeta(); } break;
      case "search": if (st.action !== "ask") { st.searchQuery = ev.query || ""; renderMeta(); } break;
      case "cases":
        if (st.action === "ask" && st.curTurn) { st.curTurn.cases = ev.cases || []; scheduleTurnRender(); }
        else { st.cases = ev.cases || st.cases; renderMeta(); }
        break;
      case "document_delta":
        if (st.action !== "ask") { st.docDraft = (st.docDraft || "") + (ev.delta || ""); scheduleDocRender(); }
        break;
      case "document":
        if (st.action !== "ask") { st.doc = ev.markdown || ""; st.docDraft = st.doc; st.docView = st.doc; renderDoc(); }
        break;
      // Gallery images are rendered inside the document itself (section 6).
      case "gallery": st.gallery = ev.images || []; break;
      case "drawings":
        st.drawings = ev.figures || [];
        renderDrawings();
        break;
      case "instruction": st.instruction = ev.instruction || ""; break;
      case "reply_delta":
        if (st.curTurn) { st.curTurn.a = (st.curTurn.a || "") + (ev.delta || ""); scheduleTurnRender(); }
        break;
      case "reply":
        if (st.curTurn) { st.curTurn.a = ev.markdown || st.curTurn.a; st.curTurn.pending = false; renderTurns(); }
        break;
      case "done":
        st.tokens = ev.tokens || st.tokens;
        if (ev.engine) { st.engine = ev.engine; st.model = ev.model || null; }
        if (Array.isArray(ev.drawings) && ev.drawings.length && !st.drawings.length) { st.drawings = ev.drawings; renderDrawings(); }
        if (ev.credits) setCredits(ev.credits);
        if (st.curTurn && st.action === "ask") { st.curTurn.pending = false; st.reply = st.curTurn.a || ""; renderTurns(); }
        if (st.curTurn && (st.action === "refine" || st.action === "summarize")) st.curTurn.a = "";
        st.gotDone = true;
        renderWorkflow();
        renderDoc();
        break;
      case "error": toast(ev.message || t("pl.err.stream"), "err"); break;
      default: break;
    }
  }

  function run(mode, instruction = "") {
    if (st.busy || disposed) return false;
    let prompt = "";
    if (mode === "new") {
      prompt = textarea.value.trim();
      if (prompt.length < 4) { toast(t("pl.err.emptyPrompt"), "info"); return false; }
    } else {
      if (!st.doc) { toast(t("pl.err.needDoc"), "info"); return false; }
      if ((mode === "ask" || mode === "refine") && !instruction) { toast(t("pl.err.emptyInstruction"), "info"); return false; }
    }
    const previous = { prompt: mode === "new" ? prompt : st.prompt, keywords: st.keywords, cases: st.cases, document: st.doc };
    const body = { mode, lang: getLang(), prompt: mode === "new" ? prompt : st.prompt, instruction, previous };
    if (mode === "new") st.prompt = prompt;
    resetRunState(mode);
    if (st.curTurn) st.curTurn.q = mode === "ask" || mode === "refine" ? instruction : t(`pl.mode.${mode}`);
    st.busy = true; st.action = mode; st.gotDone = false;
    abortCtrl = new AbortController();
    renderAll();
    apiStream("/api/legacy/planning/generate_stream", body, handleEvent, { signal: abortCtrl.signal })
      .then(async () => {
        if (disposed) return;
        if (st.curTurn) { st.curTurn.pending = false; }
        if (st.gotDone) await saveHistory(mode);
      })
      .catch((err) => {
        if (disposed || (err && err.name === "AbortError")) return;
        toast(errText(err), "err");
        if (st.curTurn) { st.curTurn.pending = false; }
      })
      .finally(() => {
        st.busy = false; st.action = null; abortCtrl = null;
        if (!disposed) renderAll();
      });
    return true;
  }

  async function saveHistory(mode) {
    if (!st.doc && !st.reply) return;
    try {
      const res = await post("/api/legacy/history/planning", {
        id: st.id, prompt: st.prompt, mode, lang: getLang(), keywords: st.keywords, cases: st.cases,
        document: st.doc, reply: mode === "ask" ? st.reply : "", instruction: st.instruction, tokens: st.tokens
      });
      if (disposed) return;
      st.id = res.id;
      await refreshHistory();
    } catch { /* history is best-effort */ }
  }

  function renderButtons() {
    btnNew.disabled = st.busy;
    btnNew.querySelector(".pl-btn-label").textContent = withCost(t(st.doc ? "pl.compose.regen" : "pl.compose.go"), COSTS.new);
    textarea.disabled = st.busy;
    textarea.placeholder = st.busy ? t("pl.wf.running") : t("pl.compose.ph");
    updateChatControls();
    [btnAsk, btnRefine, btnSum, btnPdf, btnCopy].forEach((b) => { b.disabled = !st.doc || st.busy; });
  }

  // Prices are owner-configurable; refresh every credit label once they load.
  function refreshCostUi() {
    creditsNote.textContent = `${t("common.aiNote")} ${t("pl.credits.note", { a: COSTS.new, b: COSTS.refine, c: COSTS.summarize, d: COSTS.ask })}`;
    btnSum.textContent = withCost(t("pl.doc.summarize"), COSTS.summarize);
    renderButtons();
  }
  function applyCosts(costs) {
    if (!costs || typeof costs !== "object") return;
    const num = (v, fallback) => (Number.isInteger(v) && v >= 0 && v <= 999 ? v : fallback);
    COSTS.new = num(costs.planning_new, COSTS.new);
    COSTS.refine = num(costs.planning_refine, COSTS.refine);
    COSTS.summarize = num(costs.planning_summarize, COSTS.summarize);
    COSTS.ask = num(costs.planning_ask, COSTS.ask);
    refreshCostUi();
  }

  function renderAll() {
    renderButtons();
    renderWorkflow();
    renderPoints();
    renderMeta();
    renderDoc();
    renderDrawings();
    renderTurns();
    renderHistory();
  }

  root.append(h("div", { class: "pl-layout" }, h("div", { class: "pl-main" }, compose, workflow, pointsCard, metaCard, docCard, drawCard, chatCard), histCard));
  mount.replaceChildren(root);
  setAskAction("ask");
  renderAll();
  refreshHistory();
  get("/api/legacy/credits/costs")
    .then((d) => { if (!disposed && d && d.costs) applyCosts(d.costs); })
    .catch(() => { /* keep the shipped default prices */ });
  if (ctx.query.get("prompt")) { textarea.value = ctx.query.get("prompt").slice(0, MAX_PROMPT); counter.textContent = t("pl.compose.hint", { n: textarea.value.length }); }

  return () => {
    disposed = true;
    if (abortCtrl) { try { abortCtrl.abort(); } catch { /* ignore */ } }
    if (docRaf) cancelAnimationFrame(docRaf);
    if (turnRaf) cancelAnimationFrame(turnRaf);
  };
}

route("/planning", (ctx) => renderPlanning(ctx.mount, ctx), { auth: true, title: { zh: "智能策劃", en: "AI planning" } });
