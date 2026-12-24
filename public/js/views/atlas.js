// 全球建築圖譜 (/atlas): timeline × flat map × 3D globe, chapter guide, case detail and compare bench.

import { addDict, t, pick, getLang, errText, colon, parens } from "../i18n.js";
import { h, svgIcon, ICONS, lightbox, toast, copyText, openModal, loadingRow, errorBox, fmtNum } from "../ui.js";
import { get } from "../api.js";
import { createWorldMap } from "../components/worldmap.js";
import { route, navigate } from "../router.js";

addDict({
  zh: {
    "at.title": "全球建築圖譜",
    "at.kicker": "GLOBAL ATLAS · 時空鑑築",
    "at.h1": "全球建築圖譜",
    "at.lead": "從史前巨石到當代地標：拖動時間軸，讓建築在歷史長河中依次浮現；切換平面地圖與 3D 地球，依章節與類型篩選，並把最多 3 件案例放進比較台並排比較。",
    "at.mode.map": "平面地圖",
    "at.mode.globe": "3D 地球",
    "at.search.ph": "搜尋案例、地點或建築師…",
    "at.filter.chapter": "全部章節",
    "at.filter.type": "全部類型",
    "at.autorotate": "自動旋轉",
    "at.reset": "重設視角",
    "at.timeline.label": "時間軸：顯示開工年代不晚於",
    "at.timeline.play": "播放時間軸",
    "at.timeline.pause": "暫停時間軸",
    "at.count": "顯示 {n} / {total} 件案例",
    "at.span": "章節年代：{s}",
    "at.tip.hint": "拖曳平移 · 滾輪縮放",
    "at.tip.globe": "拖曳旋轉 · 滾輪縮放",
    "at.detail.title": "案例詳情",
    "at.detail.empty": "點選地圖或地球上的標記，或從章節列表中選擇一章，這裡會顯示詳細資料。",
    "at.chapters.title": "章節導覽",
    "at.chapters.count": "{n} 件",
    "at.chapters.prev": "上一章",
    "at.chapters.next": "下一章",
    "at.f.year": "年代",
    "at.f.place": "地點",
    "at.f.arch": "建築師／營造者",
    "at.f.type": "建築類型",
    "at.f.scale": "尺度",
    "at.f.chapter": "章節",
    "at.f.period": "歷史分期",
    "at.f.mat": "材料",
    "at.f.feat": "特徵",
    "at.f.part": "建築部位",
    "at.f.space": "空間類型",
    "at.f.finishes": "表面材質",
    "at.f.palette": "色彩板",
    "at.palette.editorial": "編輯代表色",
    "at.palette.procedural": "由圖像調色衍生",
    "at.palette.copy": "複製 {x}",
    "at.f.source": "資料來源",
    "at.f.license": "授權",
    "at.f.verified": "資料查核",
    "at.f.rec": "學習層級",
    "at.f.desc": "簡介",
    "at.btn.compareAdd": "加入比較",
    "at.btn.compareRemove": "移出比較",
    "at.btn.compareFull": "比較台已滿",
    "at.btn.locate": "在地球上定位",
    "at.btn.ask": "在時空鑑築提問",
    "at.btn.ask.q": "介紹{x}",
    "at.compare.title": "案例比較",
    "at.compare.note": "底色標示的列為所有案例的共同屬性。",
    "at.compare.empty": "請先從案例詳情或地圖上的彈出卡片，把 2–3 件案例加入比較台。",
    "at.compare.common": "共同點",
    "at.compare.none": "所選案例沒有明顯的共同屬性，正好可以對照差異。",
    "at.compare.shared": "共同",
    "at.compare.go": "直接比較",
    "at.compare.clear": "清空",
    "at.compare.tray": "比較台",
    "at.compare.hint": "最多 3 件",
    "at.compare.need": "請至少加入 2 件案例",
    "at.float.detail": "查看詳情",
    "at.gallery": "示意圖集（程序生成，僅供演示）",
    "at.err": "無法載入全球圖譜資料",
    "at.attribution": "底圖為原創簡化輪廓，僅作示意；案例資料為本地示範資料集。"
  },
  en: {
    "at.title": "World atlas",
    "at.kicker": "GLOBAL ATLAS · CHRONOARCH",
    "at.h1": "World atlas of architecture",
    "at.lead": "From prehistoric megaliths to contemporary landmarks: drag the timeline to watch buildings emerge through history, switch between the flat map and a 3D globe, filter by chapter and type, and place up to 3 cases on the comparison bench.",
    "at.mode.map": "Flat map",
    "at.mode.globe": "3D globe",
    "at.search.ph": "Search cases, places or architects…",
    "at.filter.chapter": "All chapters",
    "at.filter.type": "All types",
    "at.autorotate": "Auto-rotate",
    "at.reset": "Reset view",
    "at.timeline.label": "Timeline: show cases started no later than",
    "at.timeline.play": "Play timeline",
    "at.timeline.pause": "Pause timeline",
    "at.count": "Showing {n} / {total} cases",
    "at.span": "Chapter span: {s}",
    "at.tip.hint": "Drag to pan · scroll to zoom",
    "at.tip.globe": "Drag to rotate · scroll to zoom",
    "at.detail.title": "Case details",
    "at.detail.empty": "Click a marker on the map or globe, or pick a chapter from the list, to see details here.",
    "at.chapters.title": "Chapter guide",
    "at.chapters.count": "{n} case|cases",
    "at.chapters.prev": "Previous",
    "at.chapters.next": "Next",
    "at.f.year": "Date",
    "at.f.place": "Location",
    "at.f.arch": "Architect / builder",
    "at.f.type": "Building type",
    "at.f.scale": "Scale",
    "at.f.chapter": "Chapter",
    "at.f.period": "Period",
    "at.f.mat": "Materials",
    "at.f.feat": "Features",
    "at.f.part": "Parts",
    "at.f.space": "Space type",
    "at.f.finishes": "Finishes",
    "at.f.palette": "Color palette",
    "at.palette.editorial": "Editorial palette",
    "at.palette.procedural": "Derived from the illustration palette",
    "at.palette.copy": "Copy {x}",
    "at.f.source": "Source",
    "at.f.license": "License",
    "at.f.verified": "Verified",
    "at.f.rec": "Learning level",
    "at.f.desc": "Description",
    "at.btn.compareAdd": "Add to compare",
    "at.btn.compareRemove": "Remove from compare",
    "at.btn.compareFull": "Compare bench full",
    "at.btn.locate": "Locate on globe",
    "at.btn.ask": "Ask ChronoArch",
    "at.btn.ask.q": "Tell me about {x}",
    "at.compare.title": "Compare cases",
    "at.compare.note": "Highlighted rows are attributes shared by all compared cases.",
    "at.compare.empty": "Add 2–3 cases to the comparison bench from the case details or the map card first.",
    "at.compare.common": "In common",
    "at.compare.none": "The selected cases share no obvious attribute — a good contrast to study differences.",
    "at.compare.shared": "Shared",
    "at.compare.go": "Compare now",
    "at.compare.clear": "Clear",
    "at.compare.tray": "Compare bench",
    "at.compare.hint": "up to 3",
    "at.compare.need": "Add at least 2 cases",
    "at.float.detail": "View details",
    "at.gallery": "Indicative gallery (procedural, for demonstration only)",
    "at.err": "Could not load atlas data",
    "at.attribution": "Basemap is an original simplified outline for illustration only; case data is a local sample dataset."
  }
});

const CHAPTER_COLORS = ["#d9b36c", "#e0a458", "#7fb8e6", "#e5674a", "#9d8cf0", "#6fd0a8", "#f08c9a", "#f2d16b", "#8fd0c8", "#b58ad9", "#66c2a5", "#e58fb1", "#c9d16b", "#f0a35a", "#c98a6b"];
const MAX_COMPARE = 3;

// Chapter colours work as map dots, but as small text they must clear WCAG AA
// (4.5:1) on both the light card surface and the dark selected-row surface.
const CARD_RGB = [251, 250, 246];
const ROW_DARK_RGB = [16, 41, 74];
const INK_RGB = [11, 31, 54];
const PAPER_LIGHT_RGB = [243, 246, 251];
const CONTRAST_TARGET = 4.6;

function relLum([r, g, b]) {
  const lin = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function contrastRatio(a, b) {
  const la = relLum(a); const lb = relLum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
function blend(from, to, t) { return from.map((v, i) => Math.round(v + (to[i] - v) * t)); }
function readableColor(hex, bg, toward) {
  const n = parseInt(hex.slice(1), 16);
  const base = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  let out = base;
  for (let t = 0; t <= 1 && contrastRatio(out, bg) < CONTRAST_TARGET; t += 0.05) out = blend(base, toward, Math.min(1, t));
  return `rgb(${out.join(",")})`;
}
const chapterInkText = (hex) => readableColor(hex, CARD_RGB, INK_RGB);
const chapterDarkText = (hex) => readableColor(hex, ROW_DARK_RGB, PAPER_LIGHT_RGB);

function fmtYear(y, en) {
  if (y < 0) return en ? `${-y} BCE` : `前${-y}年`;
  if (y === 0) return en ? "c. 1 CE" : "約公元元年";
  return en ? `${y} CE` : `公元${y}年`;
}

function commonOf(lists) {
  if (!lists.length) return [];
  return lists[0].filter((x) => lists.every((l) => l.includes(x)));
}

function renderAtlas(mount) {
  let disposed = false;
  let map = null;
  const root = h("div", { class: "container-wide page atlas-page" }, loadingRow(t("common.loading")));
  mount.replaceChildren(root);

  get("/api/atlas/cases").then((data) => {
    if (disposed) return;
    build(data);
  }).catch((err) => {
    if (disposed) return;
    root.replaceChildren(errorBox(`${t("at.err")}${colon()}${errText(err)}`));
  });

  function build(data) {
    const en = getLang() === "en";
    const cases = data.cases || [];
    const chapters = data.chapters || [];
    const chapterById = new Map(chapters.map((c) => [c.id, c]));
    const chapterIndex = new Map(chapters.map((c, i) => [c.id, i]));
    const colorOf = (c) => CHAPTER_COLORS[(chapterIndex.get(c.chapterId) ?? 0) % CHAPTER_COLORS.length];
    const minY = Math.min(...cases.map((c) => c.y0));
    const maxY = Math.max(...cases.map((c) => Math.max(c.y0, c.y1 ?? c.y0)));
    const types = [...new Set(cases.map((c) => c.type))];
    const typeEn = (data.legend && data.legend.typeEn) || {};
    const st = {
      mode: "map", chapterId: "all", type: "all", q: "",
      T: maxY, playing: false, selectedId: null, compare: []
    };
    let playRaf = 0;

    // ── filter logic ───────────────────────────────────────────────
    function matchesFilters(c) {
      if (st.chapterId !== "all" && c.chapterId !== st.chapterId) return false;
      if (st.type !== "all" && c.type !== st.type) return false;
      if (st.q) {
        const hay = `${c.name} ${c.en} ${c.place} ${c.country} ${c.architect} ${c.typeEn} ${c.chapter} ${c.year}`.toLowerCase();
        if (!hay.includes(st.q)) return false;
      }
      return true;
    }
    const isVisible = (c) => matchesFilters(c) && c.y0 <= st.T;

    // ── header ─────────────────────────────────────────────────────
    const countries = new Set(cases.map((c) => c.country)).size;
    const head = h("header", { class: "atlas-head" },
      h("div", null,
        h("span", { class: "kicker" }, t("at.kicker")),
        h("h1", null, t("at.h1")),
        h("p", { class: "lead" }, t("at.lead"))
      ),
      h("div", { class: "hi-counts" },
        h("div", { class: "ca-stat" }, h("div", { class: "n" }, fmtNum(cases.length)), h("div", { class: "l" }, pick("案例", "Cases"))),
        h("div", { class: "ca-stat" }, h("div", { class: "n" }, fmtNum(chapters.length)), h("div", { class: "l" }, pick("章節", "Chapters"))),
        h("div", { class: "ca-stat" }, h("div", { class: "n" }, fmtNum(countries)), h("div", { class: "l" }, pick("國家與地區", "Countries & regions")))
      )
    );

    // ── toolbar ────────────────────────────────────────────────────
    const btnMap = h("button", { type: "button", class: "seg-btn on", onClick: () => setMode("map") }, t("at.mode.map"));
    const btnGlobe = h("button", { type: "button", class: "seg-btn", onClick: () => setMode("globe") }, t("at.mode.globe"));
    const searchInput = h("input", { class: "input atlas-search", type: "search", placeholder: t("at.search.ph"), "aria-label": t("at.search.ph") });
    const chapterSel = h("select", { class: "select", "aria-label": t("at.filter.chapter") },
      h("option", { value: "all" }, t("at.filter.chapter")),
      chapters.map((c) => h("option", { value: c.id }, en ? c.en : c.name)));
    const typeSel = h("select", { class: "select", "aria-label": t("at.filter.type") },
      h("option", { value: "all" }, t("at.filter.type")),
      types.map((tp) => h("option", { value: tp }, en ? `${typeEn[tp] || tp}` : tp)));
    const btnRotate = h("button", { type: "button", class: "graph-btn on", "aria-pressed": "true", style: "display:none" }, t("at.autorotate"));
    const btnReset = h("button", { type: "button", class: "graph-btn", onClick: () => map && map.resetView() }, svgIcon(ICONS.reset, 15), h("span", null, t("at.reset")));

    searchInput.addEventListener("input", () => { st.q = searchInput.value.trim().toLowerCase(); applyFilters(); });
    chapterSel.addEventListener("change", () => { st.chapterId = chapterSel.value; applyFilters(); });
    typeSel.addEventListener("change", () => { st.type = typeSel.value; applyFilters(); });
    btnRotate.addEventListener("click", () => {
      if (!map) return;
      const on = map.setAutoRotate(!map.getAutoRotate());
      btnRotate.classList.toggle("on", on);
      btnRotate.setAttribute("aria-pressed", String(on));
    });

    // ── stage ──────────────────────────────────────────────────────
    const canvas = h("canvas", { class: "atlas-canvas", role: "img", "aria-label": pick("全球建築圖譜地圖", "World atlas map") });
    const tip = h("div", { class: "atlas-tip", hidden: true });
    const floatCard = h("div", { class: "atlas-float", hidden: true });
    const stageHint = h("div", { class: "atlas-hint" }, t("at.tip.hint"));
    const canvasWrap = h("div", { class: "atlas-canvas-wrap" }, canvas, tip, floatCard, stageHint);

    // timeline
    const slider = h("input", { class: "atlas-slider", type: "range", min: String(minY), max: String(maxY), step: "1", value: String(st.T), "aria-label": t("at.timeline.label") });
    const btnPlay = h("button", { type: "button", class: "atlas-play", "aria-label": t("at.timeline.play"), title: t("at.timeline.play") }, svgIcon(ICONS.play, 18));
    const yearLabel = h("div", { class: "atlas-year" }, fmtYear(st.T, en));
    const countEl = h("div", { class: "atlas-count" });
    const spanEl = h("div", { class: "atlas-span tiny muted" });
    const tlLabel = h("div", { class: "tiny muted" }, t("at.timeline.label"));

    slider.addEventListener("input", () => { stopPlay(); st.T = Number(slider.value); applyTimeline(); });
    btnPlay.addEventListener("click", () => { if (st.playing) stopPlay(); else startPlay(); });

    function startPlay() {
      if (st.playing) return;
      if (st.T >= maxY - 0.5) st.T = minY;
      st.playing = true;
      btnPlay.replaceChildren(svgIcon(ICONS.pause, 18));
      btnPlay.setAttribute("aria-label", t("at.timeline.pause"));
      btnPlay.title = t("at.timeline.pause");
      btnPlay.classList.add("on");
      const span = maxY - minY;
      const stepPerFrame = span / (22 * 60);
      const tick = () => {
        if (disposed || !st.playing) return;
        st.T = Math.min(maxY, st.T + stepPerFrame);
        applyTimeline();
        if (st.T >= maxY) { stopPlay(); return; }
        playRaf = requestAnimationFrame(tick);
      };
      playRaf = requestAnimationFrame(tick);
    }
    function stopPlay() {
      st.playing = false;
      if (playRaf) { cancelAnimationFrame(playRaf); playRaf = 0; }
      btnPlay.replaceChildren(svgIcon(ICONS.play, 18));
      btnPlay.setAttribute("aria-label", t("at.timeline.play"));
      btnPlay.title = t("at.timeline.play");
      btnPlay.classList.remove("on");
    }

    // legend chips (chapters)
    const legendChips = h("div", { class: "atlas-legend" }, chapters.map((c, i) => {
      const count = cases.filter((x) => x.chapterId === c.id).length;
      return h("button", { type: "button", class: "achip", dataset: { chapter: c.id }, title: `${c.spanEn || c.span}`, onClick: () => toggleChapter(st.chapterId === c.id ? "all" : c.id) },
        h("i", { style: `background:${CHAPTER_COLORS[i % CHAPTER_COLORS.length]}` }),
        h("span", null, en ? c.en : c.name),
        h("b", { class: "mono" }, String(count)));
    }));
    const allChip = h("button", { type: "button", class: "achip achip-all on", onClick: () => toggleChapter("all") }, pick("全部章節", "All chapters"));
    legendChips.insertBefore(allChip, legendChips.firstChild);

    function toggleChapter(id) {
      st.chapterId = id;
      chapterSel.value = id;
      applyFilters();
    }

    // compare bar
    const trayEl = h("div", { class: "atlas-tray" });
    const btnCompare = h("button", { type: "button", class: "btn btn-primary btn-sm", onClick: () => openCompare() }, t("at.compare.go"));
    const compareBar = h("div", { class: "atlas-comparebar card" },
      h("div", { class: "tray-head" },
        h("span", { class: "tray-title" }, svgIcon(ICONS.compare, 16), " ", t("at.compare.tray")),
        h("span", { class: "tiny muted" }, t("at.compare.hint"))
      ),
      trayEl,
      h("div", { class: "tray-actions" },
        h("button", { type: "button", class: "btn btn-ghost btn-sm", onClick: () => { st.compare = []; syncCompare(); } }, t("at.compare.clear")),
        btnCompare
      )
    );

    const stage = h("section", { class: "atlas-stage" },
      h("div", { class: "atlas-bar" },
        h("div", { class: "seg", role: "group" }, btnMap, btnGlobe),
        searchInput, chapterSel, typeSel,
        h("span", { class: "grow" }),
        btnRotate, btnReset
      ),
      canvasWrap,
      h("div", { class: "atlas-timeline" },
        btnPlay,
        h("div", { class: "atlas-yearbox" }, tlLabel, yearLabel, spanEl),
        h("div", { class: "atlas-sliderbox" }, slider, countEl)
      ),
      legendChips
    );

    // ── detail + chapters ──────────────────────────────────────────
    const detailEl = h("section", { class: "card card-pad atlas-detail" });
    const chapterDetailEl = h("section", { class: "card card-pad atlas-detail" });
    const chapterList = h("div", { class: "atlas-chapters" });
    const chaptersCard = h("section", { class: "card card-pad atlas-side" },
      h("div", { class: "card-head" }, h("h2", { class: "panel-title" }, t("at.chapters.title")), h("span", { class: "tiny muted" }, t("at.attribution")))
    );

    root.replaceChildren(
      h("div", { class: "atlas-wrap" },
        head, stage,
        h("div", { class: "atlas-lower" }, h("div", { class: "atlas-lower-main" }, detailEl, chapterDetailEl), chaptersCard),
        compareBar
      )
    );

    // ── map component ──────────────────────────────────────────────
    map = createWorldMap(canvas, {
      colorOf,
      onPick: (c) => { if (c) selectCase(c.id, { scroll: false }); else deselect(); },
      onHover: (c, pt) => {
        if (!c) { tip.hidden = true; return; }
        tip.replaceChildren(h("b", null, en ? c.en : c.name), h("span", null, `${c.year} · ${c.place}`));
        tip.hidden = false;
        const tw = tip.offsetWidth || 140;
        const left = pt.x + 14 + tw > canvas.clientWidth ? pt.x - tw - 12 : pt.x + 14;
        tip.style.left = `${Math.max(6, left)}px`;
        tip.style.top = `${Math.max(6, pt.y - 40)}px`;
      }
    });
    map.setCases(cases);
    map.setFilter(isVisible);
    map.resize();

    function setMode(mode) {
      st.mode = mode;
      map.setMode(mode);
      btnMap.classList.toggle("on", mode === "map");
      btnGlobe.classList.toggle("on", mode === "globe");
      btnRotate.style.display = mode === "globe" ? "" : "none";
      stageHint.textContent = mode === "globe" ? t("at.tip.globe") : t("at.tip.hint");
    }

    // ── timeline / filter updates ──────────────────────────────────
    function applyTimeline() {
      slider.value = String(Math.round(st.T));
      yearLabel.textContent = fmtYear(Math.round(st.T), en);
      map.setFilter(isVisible);
      updateCounts();
    }
    function updateCounts() {
      const n = cases.filter(isVisible).length;
      countEl.textContent = t("at.count", { n: fmtNum(n), total: fmtNum(cases.length) });
      const ch = st.chapterId !== "all" ? chapterById.get(st.chapterId) : null;
      spanEl.textContent = ch ? t("at.span").replace("{s}", en ? ch.spanEn : ch.span) : (en ? "Timeline = start date of each case" : "時間軸以各案例的開工／建成起始年代為準");
    }
    function applyFilters() {
      legendChips.querySelectorAll(".achip").forEach((el) => {
        el.classList.toggle("on", el.dataset.chapter ? el.dataset.chapter === st.chapterId : st.chapterId === "all");
      });
      map.setFilter(isVisible);
      updateCounts();
      renderChapterList();
      renderChapterDetail();
      if (st.selectedId) {
        const c = cases.find((x) => x.id === st.selectedId);
        if (c) renderFloat(c);
      }
    }

    // ── selection & detail ─────────────────────────────────────────
    function deselect() {
      st.selectedId = null;
      map.setSelected(null);
      floatCard.hidden = true;
      renderDetailEmpty();
    }

    function selectCase(id, { scroll = false, fly = false } = {}) {
      const c = cases.find((x) => x.id === id);
      if (!c) return;
      st.selectedId = id;
      map.setSelected(id);
      if (fly) { setMode("globe"); map.focus(c.lat, c.lon); }
      renderFloat(c);
      renderDetail(c);
      if (scroll) detailEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    function inCompare(id) { return st.compare.includes(id); }

    function toggleCompare(id) {
      if (inCompare(id)) st.compare = st.compare.filter((x) => x !== id);
      else if (st.compare.length >= MAX_COMPARE) { toast(t("at.compare.hint"), "info", 2200); return; }
      else st.compare = [...st.compare, id];
      syncCompare();
    }

    function syncCompare() {
      const items = st.compare.map((id) => cases.find((c) => c.id === id)).filter(Boolean);
      trayEl.replaceChildren(...(items.length ? items.map((c) => h("span", { class: "tray-chip" },
        h("i", { style: `background:${colorOf(c)}` }),
        h("button", { type: "button", class: "tray-name", title: t("at.float.detail"), onClick: () => selectCase(c.id, { scroll: true }) }, en ? c.en : c.name),
        h("button", { type: "button", class: "tray-x", "aria-label": t("at.btn.compareRemove"), onClick: () => toggleCompare(c.id) }, "×")
      )) : [h("span", { class: "tiny muted" }, en ? "No cases selected yet — add cases from the details panel or the map card." : "尚未加入案例——可在案例詳情或地圖卡片中按「加入比較」。")]));
      btnCompare.disabled = items.length < 2;
      btnCompare.title = items.length < 2 ? t("at.compare.need") : "";
      // refresh compare buttons in detail + float card
      detailEl.querySelectorAll("[data-cmp]").forEach(refreshCmpBtn);
      floatCard.querySelectorAll("[data-cmp]").forEach(refreshCmpBtn);
    }
    function refreshCmpBtn(btn) {
      const id = btn.dataset.cmp;
      const on = inCompare(id);
      const full = !on && st.compare.length >= MAX_COMPARE;
      btn.classList.toggle("btn-primary", !on && !full);
      btn.classList.toggle("btn-outline", on || full);
      btn.disabled = full;
      btn.replaceChildren(svgIcon(ICONS.compare, 14), " ", on ? t("at.btn.compareRemove") : full ? t("at.btn.compareFull") : t("at.btn.compareAdd"));
    }
    function cmpButton(id) {
      const b = h("button", { type: "button", class: "btn btn-sm", dataset: { cmp: id }, onClick: () => toggleCompare(id) });
      refreshCmpBtn(b);
      return b;
    }

    function chips(listZh, listEn) {
      const list = en ? listEn : listZh;
      return h("div", { class: "row gap-sm" }, (list || []).map((x) => h("span", { class: "chip" }, x)));
    }

    // INT-04 color board: swatches in the case's effective palette order.
    // Clicking a swatch copies its HEX; the caption states the palette origin.
    function paletteBoard(c) {
      const board = (c.colors || []).map((hex) => {
        const sw = h("button", {
          type: "button", class: "swatch", title: t("at.palette.copy", { x: hex }),
          "aria-label": t("at.palette.copy", { x: hex }),
          onClick: async () => {
            const ok = await copyText(hex);
            toast(ok ? `${hex} ${t("common.copied")}` : t("common.copyFail"), ok ? "ok" : "err");
          }
        }, h("span", { class: "swatch-fill", style: `background:${hex}` }), h("span", { class: "swatch-hex mono" }, hex));
        return sw;
      });
      const origin = c.colorsSource === "editorial" ? t("at.palette.editorial") : t("at.palette.procedural");
      return h("div", null,
        h("div", { class: "swatch-row" }, board),
        h("div", { class: "tiny muted mt-1" }, origin));
    }

    function askLink(c) {
      const q = t("at.btn.ask.q").replace("{x}", en ? c.en : c.name);
      return h("a", { class: "btn btn-sm btn-soft", href: "#/history?q=" + encodeURIComponent(q) }, svgIcon(ICONS.chat, 14), " ", t("at.btn.ask"));
    }

    function renderFloat(c) {
      floatCard.hidden = false;
      floatCard.replaceChildren(
        h("div", { class: "af-name" }, en ? c.en : c.name),
        h("div", { class: "af-meta tiny muted" }, `${c.year} · ${c.place}, ${c.country}`),
        h("div", { class: "af-actions" },
          cmpButton(c.id),
          h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => selectCase(c.id, { scroll: true }) }, t("at.float.detail"))
        )
      );
    }

    function kvRow(k, v) {
      return h("div", { class: "kv-row" }, h("div", { class: "kv-k" }, k), h("div", { class: "kv-v" }, v));
    }

    function renderDetailEmpty() {
      chapterDetailEl.hidden = true;
      detailEl.hidden = false;
      detailEl.replaceChildren(
        h("h2", { class: "panel-title" }, t("at.detail.title")),
        h("p", { class: "muted" }, t("at.detail.empty"))
      );
    }

    function renderDetail(c) {
      chapterDetailEl.hidden = st.chapterId === "all";
      detailEl.hidden = false;
      const imgs = [0, 1, 2].map((i) => `/api/legacy/cases/${c.id}/image/${i}`);
      const main = h("img", { class: "atlas-detail-main", src: imgs[0], alt: en ? c.en : c.name, loading: "lazy" });
      main.addEventListener("click", () => lightbox(imgs[0], en ? c.en : c.name));
      const gallery = h("div", { class: "atlas-detail-gallery" }, imgs.map((u, i) => {
        const im = h("img", { src: u, alt: `${en ? c.en : c.name} ${i + 1}`, loading: "lazy" });
        im.addEventListener("click", () => lightbox(u, `${en ? c.en : c.name} · ${i + 1}/3`));
        return im;
      }));
      const recText = en ? c.recEn : c.rec;
      const factRows = [
        kvRow(t("at.f.place"), `${c.country} · ${c.place}${parens(`${c.lat.toFixed(2)}, ${c.lon.toFixed(2)}`)}`),
        kvRow(t("at.f.arch"), c.architect),
        kvRow(t("at.f.period"), `${en ? c.periodEn : c.period} · ${recText}`),
        kvRow(t("at.f.mat"), chips(c.materials, c.materialsEn)),
        kvRow(t("at.f.feat"), chips(c.features, c.featuresEn)),
        kvRow(t("at.f.part"), (c.parts || []).join(en ? ", " : "、"))
      ];
      // DATA-01 provenance rows: space type appears for the interior chapter,
      // finishes when declared; source & license always; verification opt-in.
      if (c.chapterId === "ch15" && c.spaceType) factRows.push(kvRow(t("at.f.space"), en ? c.spaceTypeEn : c.spaceType));
      if ((c.finishes || []).length) factRows.push(kvRow(t("at.f.finishes"), chips(c.finishes, c.finishesEn)));
      if ((c.colors || []).length) factRows.push(kvRow(t("at.f.palette"), paletteBoard(c)));
      if (c.source) factRows.push(kvRow(t("at.f.source"), en ? c.sourceEn || c.source : c.source));
      if (c.license) factRows.push(kvRow(t("at.f.license"), c.license));
      if (c.verifiedBy) factRows.push(kvRow(t("at.f.verified"), `${c.verifiedBy}${c.verifiedAt ? ` · ${c.verifiedAt}` : ""}`));
      detailEl.replaceChildren(
        h("div", { class: "card-head" },
          h("h2", { class: "panel-title" }, t("at.detail.title")),
          h("div", { class: "row gap-sm" },
            cmpButton(c.id),
            h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => selectCase(c.id, { fly: true }) }, svgIcon(ICONS.globe, 14), " ", t("at.btn.locate")),
            askLink(c)
          )
        ),
        h("div", { class: "atlas-detail-grid" },
          h("div", { class: "atlas-detail-media" }, main, h("div", { class: "tiny muted mt-2" }, t("at.gallery")), gallery),
          h("div", { class: "atlas-detail-info" },
            h("h3", { class: "atlas-detail-name" }, en ? c.en : c.name),
            h("div", { class: "tiny muted" }, en ? c.name : c.en),
            h("div", { class: "row gap-sm mt-2" },
              h("span", { class: "badge badge-gold" }, c.year),
              h("span", { class: "badge badge-info" }, en ? c.typeEn : c.type),
              h("span", { class: "badge badge-ok" }, en ? c.scaleEn : c.scale),
              h("span", { class: "badge badge-dark" }, h("i", { class: "dot", style: `background:${colorOf(c)}` }), " ", en ? c.chapter : c.chapter)),
            h("p", { class: "atlas-detail-desc" }, en ? c.descEn : c.desc),
            h("div", { class: "kv" }, factRows)
          )
        )
      );
      syncCompareButtons();
    }
    function syncCompareButtons() {
      detailEl.querySelectorAll("[data-cmp]").forEach(refreshCmpBtn);
      floatCard.querySelectorAll("[data-cmp]").forEach(refreshCmpBtn);
    }

    // ── chapters ───────────────────────────────────────────────────
    function renderChapterList() {
      chaptersCard.replaceChildren(
        h("div", { class: "card-head" }, h("h2", { class: "panel-title" }, t("at.chapters.title")), h("span", { class: "tiny muted" }, t("at.attribution"))),
        chapterList
      );
      chapterList.replaceChildren(...chapters.map((c, i) => {
        const list = cases.filter((x) => x.chapterId === c.id);
        const raw = CHAPTER_COLORS[i % CHAPTER_COLORS.length];
        return h("button", { type: "button", class: `atlas-ch-row${st.chapterId === c.id ? " on" : ""}`, onClick: () => toggleChapter(st.chapterId === c.id ? "all" : c.id) },
          h("span", { class: "atlas-ch-idx mono", style: `--ch-ink:${chapterInkText(raw)};--ch-on:${chapterDarkText(raw)}` }, String(i + 1).padStart(2, "0")),
          h("span", { class: "atlas-ch-body" },
            h("span", { class: "atlas-ch-name" }, en ? c.en : c.name),
            h("span", { class: "tiny muted" }, `${en ? c.name : c.en} · ${en ? c.spanEn : c.span}`)
          ),
          h("span", { class: "badge badge-dark" }, t("at.chapters.count", { n: fmtNum(list.length) }))
        );
      }));
    }

    function renderChapterDetail() {
      const ch = st.chapterId !== "all" ? chapterById.get(st.chapterId) : null;
      if (!ch) { chapterDetailEl.hidden = true; return; }
      const idx = chapters.indexOf(ch);
      const list = cases.filter((c) => c.chapterId === ch.id);
      const prev = chapters[(idx - 1 + chapters.length) % chapters.length];
      const next = chapters[(idx + 1) % chapters.length];
      const chCases = h("div", { class: "atlas-ch-cases" }, list.map((c) => {
        const img = h("img", { src: `/api/legacy/cases/${c.id}/image/0`, alt: en ? c.en : c.name, loading: "lazy" });
        return h("button", { type: "button", class: `atlas-ch-case${st.selectedId === c.id ? " on" : ""}`, onClick: () => selectCase(c.id, { scroll: false }) },
          img,
          h("span", { class: "acc-name" }, en ? c.en : c.name),
          h("span", { class: "tiny muted" }, c.year)
        );
      }));
      chapterDetailEl.hidden = false;
      chapterDetailEl.replaceChildren(
        h("div", { class: "card-head" },
          h("div", null,
            h("span", { class: "kicker" }, `${String(idx + 1).padStart(2, "0")} · ${en ? ch.spanEn : ch.span}`),
            h("h2", { class: "atlas-ch-title" }, en ? ch.en : ch.name)
          ),
          h("div", { class: "row gap-sm" },
            h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => toggleChapter(prev.id) }, "← ", en ? prev.en : prev.name),
            h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => toggleChapter(next.id) }, en ? next.en : next.name, " →"),
            h("button", { type: "button", class: "btn btn-sm btn-ghost", onClick: () => toggleChapter("all") }, "×")
          )
        ),
        h("p", { class: "lead" }, en ? ch.summaryEn : ch.summary),
        chCases
      );
    }

    // ── compare modal ──────────────────────────────────────────────
    function openCompare() {
      const items = st.compare.map((id) => cases.find((c) => c.id === id)).filter(Boolean);
      if (items.length < 2) { toast(t("at.compare.need"), "info"); return; }
      const sharedType = items.every((c) => c.type === items[0].type);
      const sharedPeriod = items.every((c) => c.period === items[0].period);
      const sharedMat = commonOf(items.map((c) => c.materials));
      const sharedFeat = commonOf(items.map((c) => c.features));
      const sharedParts = commonOf(items.map((c) => c.parts || []));
      const sharedChapter = items.every((c) => c.chapterId === items[0].chapterId);
      const commons = [];
      if (sharedType) commons.push(pick("類型", "Type") + colon() + (en ? items[0].typeEn : items[0].type));
      if (sharedPeriod) commons.push(pick("分期", "Period") + colon() + (en ? items[0].periodEn : items[0].period));
      if (sharedChapter) commons.push(pick("章節", "Chapter") + colon() + (en ? items[0].chapter : items[0].chapter));
      if (sharedMat.length) commons.push(pick("材料", "Materials") + colon() + (en ? sharedMat.map((m) => (items[0].materialsEn[items[0].materials.indexOf(m)] || m)).join(", ") : sharedMat.join("、")));
      if (sharedFeat.length) commons.push(pick("特徵", "Features") + colon() + (en ? sharedFeat.map((m) => (items[0].featuresEn[items[0].features.indexOf(m)] || m)).join(", ") : sharedFeat.join("、")));
      if (sharedParts.length) commons.push(pick("部位", "Parts") + colon() + sharedParts.join(en ? ", " : "、"));

      const chipRow = (valsZh, valsEn, sharedList) => h("div", { class: "cmp-chips" }, (en ? valsEn : valsZh).map((v, i) => {
        const isShared = sharedList && sharedList.includes(valsZh[i]);
        return h("span", { class: `chip${isShared ? " chip-shared" : ""}` }, v, isShared ? h("em", null, t("at.compare.shared")) : null);
      }));

      const rows = [
        { k: "", render: (c) => { const u = `/api/legacy/cases/${c.id}/image/0`; return h("img", { class: "cmp-img", src: u, alt: en ? c.en : c.name, onClick: () => lightbox(u, en ? c.en : c.name) }); } },
        { k: "", render: (c) => h("div", null, h("b", { class: "cmp-name" }, en ? c.en : c.name), h("div", { class: "tiny muted" }, en ? c.name : c.en)) },
        { k: t("at.f.year"), render: (c) => c.year },
        { k: t("at.f.place"), render: (c) => `${c.place}, ${c.country}` },
        { k: t("at.f.arch"), render: (c) => c.architect },
        { k: t("at.f.type"), shared: sharedType, render: (c) => (en ? c.typeEn : c.type) },
        { k: t("at.f.scale"), render: (c) => (en ? c.scaleEn : c.scale) },
        { k: t("at.f.chapter"), shared: sharedChapter, render: (c) => (en ? c.chapter : c.chapter) },
        { k: t("at.f.period"), shared: sharedPeriod, render: (c) => (en ? c.periodEn : c.period) },
        { k: t("at.f.mat"), shared: sharedMat.length > 0, render: (c) => chipRow(c.materials, c.materialsEn, sharedMat) },
        { k: t("at.f.feat"), shared: sharedFeat.length > 0, render: (c) => chipRow(c.features, c.featuresEn, sharedFeat) },
        { k: t("at.f.part"), shared: sharedParts.length > 0, render: (c) => chipRow(c.parts || [], c.parts || [], sharedParts) },
        { k: t("at.f.rec"), render: (c) => (en ? c.recEn : c.rec) },
        { k: t("at.f.desc"), wide: true, render: (c) => h("p", { class: "cmp-desc" }, en ? c.descEn : c.desc) }
      ];
      const table = h("div", { class: "table-wrap" },
        h("table", { class: "data compare-table" },
          h("thead", null, h("tr", null, h("th", null, ""), items.map((c) => h("th", null, h("i", { class: "dot", style: `background:${colorOf(c)}` }), " ", en ? c.en : c.name)))),
          h("tbody", null, rows.map((r) => h("tr", { class: r.shared ? "shared" : "" },
            h("th", { scope: "row" }, r.k),
            items.map((c) => h("td", { class: r.wide ? "cmp-wide" : "" }, r.render(c)))
          )))
        )
      );
      const body = h("div", { class: "compare-modal" },
        h("div", { class: `alert ${commons.length ? "alert-ok" : "alert-info"}` },
          h("b", null, t("at.compare.common") + colon()),
          commons.length ? commons.join(" · ") : t("at.compare.none")),
        table,
        h("p", { class: "tiny muted mt-2" }, t("at.compare.note"))
      );
      openModal({ title: `${t("at.compare.title")}${parens(items.length)}`, body, xwide: true });
    }

    // ── initial paint ──────────────────────────────────────────────
    applyFilters();
    renderDetailEmpty();
    syncCompare();
    stageHint.textContent = t("at.tip.hint");
    // keep references alive for lint-free clarity
    void navigate; void maxY; void CHAPTER_COLORS;
  }

  return () => {
    disposed = true;
    if (map) { map.destroy(); map = null; }
  };
}

route("/atlas", (ctx) => renderAtlas(ctx.mount), { title: { zh: "全球建築圖譜", en: "World atlas" }, dark: false });
