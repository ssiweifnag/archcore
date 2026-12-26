// ArchVista hub (/home): greeting, credits, capability entries, library overview.

import { addDict, t, pick, getLang, colon } from "../i18n.js";
import { h, svgIcon, ICONS, fmtNum, errorBox, loadingRow } from "../ui.js";
import { get } from "../api.js";
import { state, onAuth } from "../state.js";
import { route } from "../router.js";

addDict({
  zh: {
    "av.kicker": "ARCHVISTA · 繪真見築",
    "av.h1": "識萬象 · 理脈絡 · 謀方略",
    "av.hello": "你好",
    "av.lead": "歡迎來到繪真見築——設計策劃智能體。從館藏案例的多模態檢索開始，或直接讓 AI 設計助理把一個模糊的想法寫成完整的策劃書。",
    "av.credits.label": "積分",
    "av.credits.note": "註冊即贈 200 積分",
    "av.entry.search.t": "案例檢索",
    "av.entry.search.d": "以文字、手繪草圖或上傳圖片檢索館藏案例；支援權重混合、類型／材料／年代篩選、並排比較與一鍵總結。",
    "av.entry.search.cta": "開始檢索",
    "av.entry.search.tag": "文字 · 草圖 · 圖像",
    "av.entry.plan.t": "智能策劃",
    "av.entry.plan.d": "向 AI 設計助理描述你的設計任務，系統以五個串流階段產出：設計要點、關鍵詞、參考案例、六段式策劃書與案例圖片集。",
    "av.entry.plan.cta": "開始策劃",
    "av.entry.plan.tag": "五步串流 · 可深化 · 可匯出",
    "av.entry.climate.t": "基地氣候工具", "av.entry.climate.d": "日照軌跡、遮陽深度與雨水回收試算，純前端計算、不扣積分。",
    "av.entry.climate.cta": "打開工具",
    "av.entry.estimate.t": "造價估算工具", "av.entry.estimate.d": "依類型、面積、品質與基地條件即時估算概念造價；結果與策劃書引用同一組數字。",
    "av.entry.estimate.cta": "開始估算",
    "av.entry.class.t": "班級模式", "av.entry.class.d": "學程×年級課程表與投影版面，適合課堂投影與全班共用。",
    "av.entry.class.cta": "進入班級模式",
    "av.flow.t": "一個典型的工作流程",
    "av.flow.s1": "描述需求", "av.flow.s2": "檢索與篩選", "av.flow.s3": "比較與總結", "av.flow.s4": "生成策劃書",
    "av.overview.t": "館藏總覽",
    "av.overview.projects": "案例",
    "av.overview.images": "示意圖像",
    "av.overview.yearRange": "年代跨度",
    "av.overview.chunks": "檢索文本塊",
    "av.overview.media": "三種媒體",
    "av.overview.media.pic": "示意圖",
    "av.overview.media.plan": "圖紙",
    "av.overview.media.render": "渲染",
    "av.overview.byType": "按建築類型",
    "av.overview.byMaterial": "按主要材料",
    "av.overview.byTag": "按特徵標籤",
    "av.overview.byChapter": "按建築史章節",
    "av.overview.byArchitect": "高頻建築師",
    "av.cost.t": "基準價格（參考）",
    "av.cost.p": "基準價格僅供參考：策劃書生成 10 · 深化修訂 8 · 總結策劃書 6 · 補充提問 4 · 檢索總結 2 · 建築史問答免費 · 培養方案問答 1（實際定價可由擁有者調整）",
    "av.quick.history": "時空鑑築・建築史問答",
    "av.quick.zhizhu": "知築經緯・培養方案問答"
  },
  en: {
    "av.kicker": "ARCHVISTA",
    "av.h1": "Recognise the world · Trace the threads · Shape the brief",
    "av.hello": "Hello",
    "av.lead": "Welcome to ArchVista, the design planning agent. Start with multimodal retrieval over the case library, or let the AI design assistant turn a vague idea into a complete planning brief.",
    "av.credits.label": "Credits",
    "av.credits.note": "200 credits on registration",
    "av.entry.search.t": "Case retrieval",
    "av.entry.search.d": "Search library cases by text, hand-drawn sketch or uploaded image, with weighted blending, type / material / year filters, side-by-side comparison and one-click summaries.",
    "av.entry.search.cta": "Start searching",
    "av.entry.search.tag": "Text · Sketch · Image",
    "av.entry.plan.t": "AI planning",
    "av.entry.plan.d": "Describe your design task to the AI assistant and receive five streamed stages: design points, keywords, reference cases, a six-part planning brief and an image gallery.",
    "av.entry.plan.cta": "Start planning",
    "av.entry.plan.tag": "5 streaming steps · refine · export",
    "av.entry.climate.t": "Site climate tools", "av.entry.climate.d": "Sun-path, shading-depth and rainwater-harvest estimates — computed in the browser, no credits.",
    "av.entry.climate.cta": "Open the tool",
    "av.entry.estimate.t": "Cost estimate tool", "av.entry.estimate.d": "Instant concept-cost estimates from type, area, quality and site — the same figures the planning brief quotes.",
    "av.entry.estimate.cta": "Run an estimate",
    "av.entry.class.t": "Class mode", "av.entry.class.d": "Programme-by-year course tables with a projection-friendly layout for the whole class.",
    "av.entry.class.cta": "Enter class mode",
    "av.flow.t": "A typical workflow",
    "av.flow.s1": "Describe the need", "av.flow.s2": "Retrieve & filter", "av.flow.s3": "Compare & summarise", "av.flow.s4": "Generate the brief",
    "av.overview.t": "Library overview",
    "av.overview.projects": "Cases",
    "av.overview.images": "Indicative images",
    "av.overview.yearRange": "Year span",
    "av.overview.chunks": "Text chunks",
    "av.overview.media": "Three media types",
    "av.overview.media.pic": "Illustration",
    "av.overview.media.plan": "Drawing",
    "av.overview.media.render": "Render",
    "av.overview.byType": "By building type",
    "av.overview.byMaterial": "By main material",
    "av.overview.byTag": "By feature tag",
    "av.overview.byChapter": "By history chapter",
    "av.overview.byArchitect": "Frequent architects",
    "av.cost.t": "Reference prices",
    "av.cost.p": "Reference prices only: New brief 10 · Refine 8 · Summarise brief 6 · Follow-up 4 · Search summary 2 · History Q&A free · Course Q&A 1 (actual prices are owner-adjustable)",
    "av.quick.history": "ChronoArch · History Q&A",
    "av.quick.zhizhu": "ArchWeave · Programme Q&A"
  }
});

function statBox(label, value, sub) {
  return h("div", { class: "ov-stat" }, h("div", { class: "v" }, value), h("div", { class: "l" }, label), sub ? h("div", { class: "s" }, sub) : null);
}

// BCE years are stored as negative numbers; show them readably (約前9600 / c. 9600 BCE).
function fmtYear(n) {
  if (n < 0) return getLang() === "en" ? `c. ${-n} BCE` : `約前${-n}`;
  return String(n);
}

function barList(title, items, max) {
  const top = max || Math.max(1, ...items.map((i) => i.count));
  return h("div", { class: "bar-block" },
    h("h3", { class: "bar-title" }, title),
    h("ul", { class: "bar-list" }, items.slice(0, 8).map((it) => h("li", null,
      h("span", { class: "bar-label" }, getLang() === "en" ? (it.nameEn || it.name) : it.name),
      h("span", { class: "bar-track" }, h("span", { class: "bar-fill", style: `width:${Math.max(4, Math.round((it.count / top) * 100))}%` })),
      h("span", { class: "bar-count mono" }, fmtNum(it.count))
    )))
  );
}

function renderHome(mount) {
  let disposed = false;
  const creditText = () => fmtNum(Number(state.credits) || 0);
  const creditNum = h("div", { class: "credit-num" }, creditText());
  const unsub = onAuth(() => { creditNum.textContent = creditText(); });
  // re-render on language change is handled by the router; unsubscribe on cleanup.

  const hero = h("section", { class: "av-hero" },
    h("div", { class: "av-hero-copy" },
      h("span", { class: "kicker" }, t("av.kicker")),
      h("h1", null, t("av.h1")),
      h("p", null, state.user && getLang() === "en"
        ? `${t("av.hello")}, ${state.user.username}. ${t("av.lead")}`
        : `${t("av.hello")}${state.user ? `，${state.user.username}` : ""}。${t("av.lead")}`),
      h("div", { class: "av-flow" },
        h("span", { class: "av-flow-title" }, t("av.flow.t")),
        h("ol", null, ["s1", "s2", "s3", "s4"].map((s, i) => h("li", null, h("b", null, String(i + 1).padStart(2, "0")), " ", t(`av.flow.${s}`))))
      )
    ),
    h("div", { class: "av-credit" },
      h("div", { class: "credit-label" }, t("av.credits.label")),
      creditNum,
      h("div", { class: "credit-note" }, t("av.credits.note")),
      h("div", { class: "credit-bar" }, h("span", { style: "width:100%" })),
      h("div", { class: "credit-quick" },
        h("a", { href: "#/history" }, t("av.quick.history")),
        h("a", { href: "#/zhizhu" }, t("av.quick.zhizhu")),
        h("a", { href: "#/tools/climate" }, t("av.entry.climate.t")),
        h("a", { href: "#/estimate" }, t("av.entry.estimate.t")),
        h("a", { href: "#/class" }, t("av.entry.class.t"))
      )
    )
  );

  const entries = h("section", { class: "av-entries" },
    h("a", { class: "av-entry search", href: "#/search" },
      h("div", { class: "ico" }, svgIcon(ICONS.search, 30)),
      h("div", { class: "tag" }, t("av.entry.search.tag")),
      h("h2", null, t("av.entry.search.t")),
      h("p", null, t("av.entry.search.d")),
      h("span", { class: "go" }, t("av.entry.search.cta"), " ", h("span", { "aria-hidden": "true" }, "→"))
    ),
    h("a", { class: "av-entry plan", href: "#/planning" },
      h("div", { class: "ico" }, svgIcon(ICONS.spark, 30)),
      h("div", { class: "tag" }, t("av.entry.plan.tag")),
      h("h2", null, t("av.entry.plan.t")),
      h("p", null, t("av.entry.plan.d")),
      h("span", { class: "go" }, t("av.entry.plan.cta"), " ", h("span", { "aria-hidden": "true" }, "→"))
    ),
    h("a", { class: "av-entry climate", href: "#/tools/climate" },
      h("div", { class: "ico" }, svgIcon(ICONS.globe, 30)),
      h("div", { class: "tag" }, t("av.entry.climate.cta")),
      h("h2", null, t("av.entry.climate.t")),
      h("p", null, t("av.entry.climate.d")),
      h("span", { class: "go" }, t("av.entry.climate.cta"), " ", h("span", { "aria-hidden": "true" }, "→"))
    ),
    h("a", { class: "av-entry estimate", href: "#/estimate" },
      h("div", { class: "ico" }, svgIcon(ICONS.cube, 30)),
      h("div", { class: "tag" }, t("av.entry.estimate.cta")),
      h("h2", null, t("av.entry.estimate.t")),
      h("p", null, t("av.entry.estimate.d")),
      h("span", { class: "go" }, t("av.entry.estimate.cta"), " ", h("span", { "aria-hidden": "true" }, "→"))
    ),
    h("a", { class: "av-entry class", href: "#/class" },
      h("div", { class: "ico" }, svgIcon(ICONS.book, 30)),
      h("div", { class: "tag" }, t("av.entry.class.cta")),
      h("h2", null, t("av.entry.class.t")),
      h("p", null, t("av.entry.class.d")),
      h("span", { class: "go" }, t("av.entry.class.cta"), " ", h("span", { "aria-hidden": "true" }, "→"))
    )
  );

  const overview = h("section", { class: "av-overview card card-pad" },
    h("div", { class: "card-head" }, h("h2", null, t("av.overview.t")), h("span", { class: "tiny muted" }, t("av.cost.p"))),
    h("div", { class: "ov-loading" }, loadingRow(t("common.loading")))
  );

  mount.replaceChildren(h("div", { class: "container-wide page av-home" }, hero, entries, overview));

  get("/api/legacy/library/overview").then((d) => {
    if (disposed) return;
    const yr = d.yearRange || { min: 0, max: 0 };
    const media = d.media || {};
    overview.replaceChildren(
      h("div", { class: "card-head" }, h("h2", null, t("av.overview.t")), h("span", { class: "tiny muted" }, t("av.cost.p"))),
      h("div", { class: "ov-stats" },
        statBox(t("av.overview.projects"), fmtNum(d.projects)),
        statBox(t("av.overview.images"), fmtNum(d.images)),
        statBox(t("av.overview.chunks"), fmtNum(d.textChunks)),
        statBox(t("av.overview.yearRange"), `${fmtYear(yr.min)} – ${fmtYear(yr.max)}`),
        h("div", { class: "ov-stat" },
          h("div", { class: "v small-v" },
            h("span", { class: "badge badge-gold" }, `${t("av.overview.media.pic")} ${media.MediaPicture ?? 0}`),
            h("span", { class: "badge badge-info" }, `${t("av.overview.media.plan")} ${media.MediaPlan ?? 0}`),
            h("span", { class: "badge badge-ok" }, `${t("av.overview.media.render")} ${media.MediaRender ?? 0}`)),
          h("div", { class: "l" }, t("av.overview.media")))
      ),
      h("div", { class: "ov-bars" },
        barList(t("av.overview.byType"), d.byType || []),
        barList(t("av.overview.byMaterial"), d.byMaterial || []),
        barList(t("av.overview.byTag"), d.byTag || []),
        barList(t("av.overview.byChapter"), d.byChapter || [])
      ),
      h("div", { class: "ov-arch" },
        h("span", { class: "tiny muted" }, t("av.overview.byArchitect") + colon()),
        (d.byArchitect || []).slice(0, 8).map((a) => h("span", { class: "chip" }, a.name, " ", h("b", null, fmtNum(a.count))))
      )
    );
  }).catch((err) => {
    if (disposed) return;
    overview.replaceChildren(errorBox(err.message || "Failed to load overview"));
  });

  return () => { disposed = true; unsub(); };
}

route("/home", (ctx) => renderHome(ctx.mount), { auth: true, title: { zh: "繪真見築", en: "ArchVista" } });
