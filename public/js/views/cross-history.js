// ChronoArch hub (/cross-history): two entries (history Q&A, world atlas) and graph stats.

import { addDict, t, pick, getLang } from "../i18n.js";
import { h, svgIcon, ICONS, fmtNum } from "../ui.js";
import { get } from "../api.js";
import { route } from "../router.js";

addDict({
  zh: {
    "ca.kicker": "CHRONOARCH · 時空鑑築",
    "ca.h1": "看建築 · 問歷史 · 連空間",
    "ca.lead": "時空鑑築把建築史變成一座可以提問、可以漫遊的知識圖譜。你可以用自然語言追問特徵、材料、部位與時期，也可以在全球圖譜上沿著時間軸，從史前一路走到當代。",
    "ca.entry.history.t": "歷史智能問答",
    "ca.entry.history.d": "以本地《世界與中國建築史綱要》示範資料集建立的時空知識圖譜。每個回答都附案例卡片、可回溯的圖譜節點，並在右側畫布上高亮關聯。",
    "ca.entry.history.cta": "開始提問",
    "ca.entry.history.tag": "知識圖譜 RAG · 免費提問",
    "ca.entry.atlas.t": "全球建築圖譜",
    "ca.entry.atlas.d": "館藏案例分布在 15 個章節、多個世紀與五大洲。切換平面地圖與 3D 地球，拖動時間軸，依章節與類型篩選，並把最多 3 件案例放進比較台。",
    "ca.entry.atlas.cta": "打開全球圖譜",
    "ca.entry.atlas.tag": "公開瀏覽 · 時間軸 × 地圖 × 3D 地球",
    "ca.stats.nodes": "圖譜節點",
    "ca.stats.edges": "圖譜關係",
    "ca.stats.cases": "建築案例",
    "ca.stats.chapters": "建築史章節",
    "ca.groups.t": "圖譜的七類節點",
    "ca.samples.t": "可以這樣問",
    "ca.samples.note": "以上問題由本地示範資料集支援；AI 生成內容可能存在誤差，請核實後使用。",
    "ca.sample.try": "在問答中試試"
  },
  en: {
    "ca.kicker": "CHRONOARCH",
    "ca.h1": "See buildings · Ask history · Link space",
    "ca.lead": "ChronoArch turns architectural history into a knowledge graph you can question and roam. Ask about features, materials, parts and periods in natural language, or travel along the timeline on the world atlas from prehistory to today.",
    "ca.entry.history.t": "History Q&A",
    "ca.entry.history.d": "A spatio-temporal knowledge graph built on the local sample dataset “Survey of World and Chinese Architecture”. Every answer comes with case cards and traceable graph nodes highlighted on the canvas.",
    "ca.entry.history.cta": "Start asking",
    "ca.entry.history.tag": "Graph RAG · free Q&A",
    "ca.entry.atlas.t": "World atlas",
    "ca.entry.atlas.d": "Cases span 15 chapters, many centuries and five continents. Switch between a flat map and a 3D globe, drag the timeline, filter by chapter and type, and place up to 3 cases on the comparison bench.",
    "ca.entry.atlas.cta": "Open the atlas",
    "ca.entry.atlas.tag": "Open to all · timeline × map × 3D globe",
    "ca.stats.nodes": "Graph nodes",
    "ca.stats.edges": "Graph edges",
    "ca.stats.cases": "Building cases",
    "ca.stats.chapters": "History chapters",
    "ca.groups.t": "Seven node groups in the graph",
    "ca.samples.t": "Things you can ask",
    "ca.samples.note": "These questions are supported by the local sample dataset. AI-generated content may contain errors — please verify.",
    "ca.sample.try": "Try in Q&A"
  }
});

const GROUP_STYLE = {
  case: "#e5b84b", feature: "#7fb8e6", material: "#9d8cf0", part: "#6fd0a8", period: "#f08c6c", place: "#e87fb0", type: "#c9d16b"
};

function renderCross(mount) {
  let disposed = false;
  const en = getLang() === "en";
  const statVals = { nodes: "—", edges: "—", cases: "—", chapters: "—" };
  const statEls = {
    nodes: h("div", { class: "n" }, "—"), edges: h("div", { class: "n" }, "—"), cases: h("div", { class: "n" }, "—"), chapters: h("div", { class: "n" }, "—")
  };

  const hero = h("section", { class: "ca-hero" },
    h("div", null,
      h("span", { class: "kicker" }, t("ca.kicker")),
      h("h1", null, t("ca.h1")),
      h("p", { class: "lead" }, t("ca.lead"))
    ),
    h("div", { class: "ca-stats" },
      [["nodes", "ca.stats.nodes"], ["edges", "ca.stats.edges"], ["cases", "ca.stats.cases"], ["chapters", "ca.stats.chapters"]].map(([k, lk]) =>
        h("div", { class: "ca-stat" }, statEls[k], h("div", { class: "l" }, t(lk))))
    )
  );
  void statVals;

  const entries = h("section", { class: "ca-entries" },
    h("a", { class: "ca-entry history", href: "#/history" },
      h("div", { class: "ico" }, svgIcon(ICONS.chat, 30)),
      h("div", { class: "tag" }, t("ca.entry.history.tag")),
      h("h2", null, t("ca.entry.history.t")),
      h("p", null, t("ca.entry.history.d")),
      h("span", { class: "go" }, t("ca.entry.history.cta"), " ", h("span", { "aria-hidden": "true" }, "→"))
    ),
    h("a", { class: "ca-entry atlas", href: "#/atlas" },
      h("div", { class: "ico" }, svgIcon(ICONS.globe, 30)),
      h("div", { class: "tag" }, t("ca.entry.atlas.tag")),
      h("h2", null, t("ca.entry.atlas.t")),
      h("p", null, t("ca.entry.atlas.d")),
      h("span", { class: "go" }, t("ca.entry.atlas.cta"), " ", h("span", { "aria-hidden": "true" }, "→"))
    )
  );

  const groupsBox = h("div", { class: "ca-groups card card-pad" },
    h("h3", null, t("ca.groups.t")),
    h("div", { class: "ca-group-chips" }, Object.keys(GROUP_STYLE).map((k) => h("span", { class: "ca-gchip", dataset: { kind: k } },
      h("i", { style: `background:${GROUP_STYLE[k]}` }), h("span", null, k), " ", h("b", { class: "mono", dataset: { gcount: k } }, "—"))))
  );

  const samplesBox = h("div", { class: "ca-samples card card-pad" },
    h("h3", null, t("ca.samples.t")),
    h("div", { class: "ca-q-list", dataset: { samples: "1" } }, h("div", { class: "tiny muted" }, t("common.loading"))),
    h("p", { class: "tiny muted mt-2" }, t("ca.samples.note"))
  );

  mount.replaceChildren(h("div", { class: "container-wide page ca-hub" }, hero, entries, h("div", { class: "ca-two" }, groupsBox, samplesBox)));

  Promise.all([get("/api/legacy/stats"), get("/api/history/graph"), get("/api/history/cases")]).then(([s, g, c]) => {
    if (disposed) return;
    statEls.nodes.textContent = fmtNum(g.nodes.length);
    statEls.edges.textContent = fmtNum(g.edges.length);
    statEls.cases.textContent = fmtNum(s.hist_buildings || s.cases);
    statEls.chapters.textContent = fmtNum(s.chapters);
    const counts = g.counts || {};
    groupsBox.querySelectorAll("[data-gcount]").forEach((el) => { el.textContent = String(counts[el.dataset.gcount] || 0); });
    const groupByKind = {};
    (g.groups || []).forEach((gr) => { groupByKind[gr.kind] = en ? gr.labelEn : gr.label; });
    groupsBox.querySelectorAll(".ca-gchip").forEach((chip) => {
      const k = chip.dataset.kind;
      chip.querySelector("span").textContent = groupByKind[k] || k;
    });
    const suggested = (c.suggested || { zh: [], en: [] });
    const list = (en ? suggested.en : suggested.zh) || [];
    const box = samplesBox.querySelector("[data-samples]");
    box.replaceChildren(...list.slice(0, 6).map((q) => h("a", { class: "ca-q", href: "#/history?q=" + encodeURIComponent(q) },
      h("span", null, q), h("em", null, t("ca.sample.try") + " →"))));
  }).catch(() => {
    if (disposed) return;
    samplesBox.querySelector("[data-samples]").replaceChildren(h("div", { class: "tiny muted" }, t("err.NETWORK")));
  });

  void pick;
  return () => { disposed = true; };
}

route("/cross-history", (ctx) => renderCross(ctx.mount), { auth: true, title: { zh: "時空鑑築", en: "ChronoArch" } });
