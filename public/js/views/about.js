// About page: platform overview, the three agents, data & technology notes.

import { addDict, t, pick, isEn } from "../i18n.js";
import { h, svgIcon, ICONS } from "../ui.js";
import { get } from "../api.js";
import { route } from "../router.js";

addDict({
  zh: {
    "about.title": "關於平台",
    "about.kicker": "ABOUT ARCHCORE",
    "about.h1": "三個智能體，一座建築學的知識工坊",
    "about.lead": "築芯 ArchCore 是一個以繁體中文與英文為主要語言的建築學科智能體平台。它把課程學習、建築史與設計前期三件事，分別交給三個可解釋、可追溯的智能體：知築經緯 ArchWeave、時空鑑築 ChronoArch 與繪真見築 ArchVista。知築經緯以逢甲大學建築專業學院官方課程、師資與學院介紹為內容骨幹。",
    "about.author": "作者：方思惟",
    "about.sec1.t": "平台理念",
    "about.sec1.p1": "建築學的知識是交織的：一門設計課連著構造、歷史與物理環境；一座建築連著材料、部位、時期與地理；一個設計構想連著無數先例。ArchCore 用知識圖譜與多模態檢索把這些連結顯性化，讓學生、教師與設計師在同一個工作台上完成「學什麼、看什麼、做什麼」。",
    "about.sec1.p2": "平台預設不依賴外部模型：所有問答、檢索、圖譜與策劃文件，都能由伺服器上的規則推理與可解釋的相似度模型即時計算，資料保存在本地。營運者亦可選擇在後台填入 NVIDIA API 金鑰，啟用 NVIDIA NIM 生成式模型（未設定或連線失敗時自動回到本地引擎）。目前平台已啟用 NVIDIA 模型（meta/llama-3.3-70b-instruct），生成時會顯示實際使用的引擎。",
    "about.agents.t": "三個智能體",
    "about.aw.d": "課程智能體。收錄逢甲大學建築專業學院建築學士學位學程、建築學士班、建築碩士學位學程、室內設計學士學位學程與室內設計進修學士班五個學程的課程科目表、145 位師資與 26 篇學院介紹，並建立課程、學年、方向、能力與先修關係的關聯節點圖，提供學生／教師雙視角的課程問答。",
    "about.ca.d": "建築史智能體。以本地《世界與中國建築史綱要》示範資料集建立時空知識圖譜，既能用自然語言提問特徵、材料、部位與時期，也能在地圖與 3D 地球上沿時間軸漫遊。",
    "about.av.d": "設計策劃智能體。以文字、手繪草圖與上傳圖像檢索館藏案例，支援多維篩選、並排比較與一鍵總結；再由 AI 設計助理以串流方式生成六段式策劃書。",
    "about.sec2.t": "資料說明",
    "about.sec2.p": "知築經緯的課程科目表、師資名錄與學院介紹整理自逢甲大學建築專業學院官方網站（114 學年度公開資料），版權屬原網站所有，僅供學習與參考；其餘資料集（建築案例卡片、策劃情境模板、建築史綱要）為本地原創示範資料。案例館藏會依精選擴充池自動增長。",
    "about.sec2.li1": "知築經緯：逢甲大學建築專業學院 5 個學程、246 筆課程科目、166 門不重複課程、145 位師資、26 篇學院介紹，含先修、能力、教材與畢業要求欄位；來源：archschool.fcu.edu.tw。",
    "about.sec2.li2": "案例與策劃：世界與中國建築史案例，14 個章節，每件附 3 幅程序生成的示意圖（示意圖／圖紙／渲染）；館藏會隨自動擴充持續增加。",
    "about.sec2.li3": "策劃資料：六類策劃情境、六類場地類型、六類設計目標的雙語知識模板；建築史與策劃資料為本地示範資料集，不代表任何學校、機構或事務所的官方資料。",
    "about.sec3.t": "技術架構",
    "about.sec3.li1": "零外部套件：Node.js 原生 HTTP 伺服器 + 原生 JavaScript 單頁應用，無任何第三方套件或 CDN 前端資源（後端 AI 推論可選 NVIDIA）。",
    "about.sec3.li2": "帳號與積分：scrypt 密碼雜湊、HMAC 簽章權杖、登入與註冊速率限制；註冊即贈 200 積分，各 AI 功能依動作扣減積分，管理員亦可於後台發放積分。",
    "about.sec3.li3": "串流策劃：以 NDJSON 逐段輸出設計要點、關鍵詞、檢索、策劃書與圖片集五個階段。",
    "about.sec3.li4": "安全標頭：嚴格內容安全政策（CSP）、X-Frame-Options、nosniff 與權限政策。",
    "about.links.t": "資料來源與外部資源",
    "about.links.visit": "前往",
    "about.links.fcu": "逢甲大學建築專業學院",
    "about.links.fcuDesc": "知築經緯課程、師資與學院介紹之資料來源",
    "about.mcp.t": "可外掛 MCP 技能",
    "about.mcp.lead": "平台以 MCP（Model Context Protocol）技能的方式對外提供工具：內建技能可直接查詢逢甲大學建築專業學院的課程、師資、學程與介紹，以及建築案例庫；營運者也可在後台註冊外部 HTTP MCP 端點，外掛更多工具。",
    "about.mcp.builtin": "內建",
    "about.mcp.external": "外部",
    "about.mcp.empty": "目前沒有可用的 MCP 技能",
    "about.credits.t": "積分說明",
    "about.credits.p": "註冊新帳號即贈 200 積分；管理員亦可透過後台發放積分。各功能依下列基準扣減：策劃書生成 10、深化修訂 8、總結策劃書 6、補充提問 4、檢索結果總結 2、建築史問答免費、課程問答 1。",
    "about.cta": "開始使用",
    "about.cta.sub": "註冊即贈 200 積分，可用於全部智能體功能。"
  },
  en: {
    "about.title": "About",
    "about.kicker": "ABOUT ARCHCORE",
    "about.h1": "Three agents, one workshop for architectural knowledge",
    "about.lead": "ArchCore is an architecture discipline agent platform built for Traditional Chinese and English. It hands three things — coursework, architectural history and early-stage design — to three explainable, traceable agents: ArchWeave, ChronoArch and ArchVista. ArchWeave is built on the official curriculum, faculty and college introductions of the Feng Chia University School of Architecture.",
    "about.author": "Author: Szu-wei Fang",
    "about.sec1.t": "Philosophy",
    "about.sec1.p1": "Architectural knowledge is woven together: a design studio connects to construction, history and environmental physics; a building connects to materials, parts, periods and geography; a design idea connects to countless precedents. ArchCore makes those links explicit through knowledge graphs and multimodal retrieval, so students, teachers and designers can work on one bench.",
    "about.sec1.p2": "By default the platform needs no external model: every answer, retrieval, graph and planning document can be computed live by rule-based reasoning and explainable similarity models on the server, with data kept local. Operators may optionally add an NVIDIA API key in the dashboard to enable NVIDIA NIM generative models (falling back to the local engines when unset or unreachable). Currently the platform has NVIDIA enabled (meta/llama-3.3-70b-instruct); the actual engine used is shown during generation.",
    "about.agents.t": "The three agents",
    "about.aw.d": "Curriculum agent. It covers the five programmes of the Feng Chia University School of Architecture — the bachelor and master programmes in architecture, the architecture bachelor class, and the bachelor and continuing-education programmes in interior design — with 145 faculty members and 26 college introductions. Courses, years, tracks, abilities and prerequisites are mapped into a relationship node graph, with student and teacher Q&A perspectives.",
    "about.ca.d": "Architectural history agent. A spatio-temporal knowledge graph over a local sample dataset of world and Chinese architectural history, with natural-language Q&A plus a map and 3D globe timeline.",
    "about.av.d": "Design planning agent. Search the case library by text, hand-drawn sketch or uploaded image, filter and compare side by side, summarise in one click, then stream a six-part planning brief from the AI design assistant.",
    "about.sec2.t": "About the data",
    "about.sec2.p": "The course tables, faculty roster and college introductions in ArchWeave are compiled from the official website of the Feng Chia University School of Architecture (AY114 public data) and remain the property of the original site; they are provided for study and reference only. The remaining datasets — building case cards (each with procedurally generated indicative images), planning scenario templates and the architectural history outline — are original demonstration sets. The case library grows automatically from a curated expansion pool.",
    "about.sec2.li1": "ArchWeave: Feng Chia University School of Architecture — 5 programmes, 246 course entries, 166 distinct courses, 145 faculty members and 26 college introductions, with prerequisite, ability, reading and graduation requirement fields; source: archschool.fcu.edu.tw.",
    "about.sec2.li2": "Cases and planning: world and Chinese architectural history cases across 14 chapters, each with 3 procedural images (photo / drawing / render); the library keeps growing through automatic expansion.",
    "about.sec2.li3": "Planning: bilingual knowledge templates for six programmes, six site types and six design goals. History and planning datasets are local samples; values, codes and images are for demonstration and teaching only and do not represent the official data of any school, institution or practice.",
    "about.sec3.t": "Technology",
    "about.sec3.li1": "Zero npm packages: a native Node.js HTTP server and a vanilla JavaScript SPA, with no third-party packages or CDN front-end resources (backend AI inference optionally uses NVIDIA).",
    "about.sec3.li2": "Accounts & credits: scrypt password hashing, HMAC-signed tokens, rate-limited login and registration; new accounts receive 200 credits on registration, AI actions deduct credits, and administrators can grant credits from the dashboard.",
    "about.sec3.li3": "Streaming planning: NDJSON output across five stages — design points, keywords, retrieval, brief and gallery.",
    "about.sec3.li4": "Security headers: a strict Content Security Policy, X-Frame-Options, nosniff and Permissions-Policy.",
    "about.links.t": "Sources and external resources",
    "about.links.visit": "Visit",
    "about.links.fcu": "Feng Chia University School of Architecture",
    "about.links.fcuDesc": "Source of the ArchWeave courses, faculty and college introductions",
    "about.mcp.t": "Pluggable MCP skills",
    "about.mcp.lead": "The platform exposes tools as MCP (Model Context Protocol) skills: built-in skills query the Feng Chia University School of Architecture courses, faculty, programmes and introductions plus the building case library, and operators can register external HTTP MCP endpoints in the dashboard to plug in more tools.",
    "about.mcp.builtin": "Built-in",
    "about.mcp.external": "External",
    "about.mcp.empty": "No MCP skills available yet",
    "about.credits.t": "Credits",
    "about.credits.p": "New accounts receive 200 credits on registration; administrators can also grant credits from the dashboard. Actions deduct according to these base prices: new planning brief 10, refine 8, summarise brief 6, follow-up question 4, search summary 2, history Q&A free, curriculum Q&A 1.",
    "about.cta": "Get started",
    "about.cta.sub": "Register to receive 200 credits, usable across every agent."
  }
});

// The official FCU School of Architecture link is always shown; owner-managed links (GET /api/links)
// from the dashboard are appended after it.
const FCU_URL = "https://archschool.fcu.edu.tw/";
function extLinkNode({ host, title, desc, url }) {
  return h("a", { class: "ext-link", href: url, target: "_blank", rel: "noopener noreferrer" },
    host ? h("span", { class: "ext-link-src mono tiny" }, host) : null,
    h("b", { class: "ext-link-title" }, title),
    desc ? h("span", { class: "ext-link-desc tiny muted" }, desc) : null,
    h("span", { class: "ext-link-go tiny" }, `${t("about.links.visit")} ↗`));
}
function linksSection() {
  const list = h("div", { class: "ext-links" },
    extLinkNode({ host: "archschool.fcu.edu.tw", title: t("about.links.fcu"), desc: t("about.links.fcuDesc"), url: FCU_URL }));
  get("/api/links").then((d) => {
    const items = (d && d.items) || [];
    if (!items.length) return;
    const en = isEn();
    list.append(...items.map((it) => extLinkNode({
      host: (() => { try { return new URL(it.url).host; } catch { return ""; } })(),
      title: en ? (it.titleEn || it.titleZh) : (it.titleZh || it.titleEn),
      desc: en ? (it.descEn || it.descZh) : (it.descZh || it.descEn),
      url: it.url
    })));
  }).catch(() => { /* links are optional — keep the source link only */ });
  return h("section", { class: "about-section" },
    h("h2", { class: "about-h2" }, t("about.links.t")),
    list);
}

// Live list of registered MCP skills (GET /api/mcp/skills); the empty note stays if the call fails.
function mcpSection() {
  const grid = h("div", { class: "mcp-list" }, h("div", { class: "empty-soft" }, t("about.mcp.empty")));
  get("/api/mcp/skills").then((d) => {
    const skills = (d && d.skills) || [];
    if (!skills.length) return;
    const en = isEn();
    grid.replaceChildren(...skills.map((s) => {
      const name = en ? (s.nameEn || s.name) : (s.name || s.nameEn);
      const desc = en ? (s.descriptionEn || s.description) : (s.description || s.descriptionEn);
      const tools = s.tools || [];
      return h("article", { class: "card card-pad mcp-card" },
        h("div", { class: "auto-head" },
          h("div", null,
            h("h3", { class: "panel-title mb-0" }, name, " ", h("span", { class: "mono tiny muted" }, s.id)),
            desc ? h("p", { class: "tiny muted auto-desc" }, desc) : null),
          h("span", { class: `badge ${s.builtin ? "badge-info" : "badge-ok"}` },
            s.builtin ? t("about.mcp.builtin") : `${t("about.mcp.external")} · ${s.endpointHost || "http"}`)),
        tools.length
          ? h("div", { class: "graph-chips" }, tools.map((tool) => h("span", { class: "chip mono", title: tool.description || "" }, tool.name)))
          : null);
    }));
  }).catch(() => { /* MCP list is optional — keep the empty note */ });
  return h("section", { class: "about-section" },
    h("h2", { class: "about-h2" }, t("about.mcp.t")),
    h("p", { class: "muted" }, t("about.mcp.lead")),
    grid);
}

function renderAbout(mount) {
  const agents = [
    { cls: "aw", icon: ICONS.graph, name: pick("知築經緯", "ArchWeave"), en: pick("ArchWeave · 課程智能體", "知築經緯 · Curriculum agent"), d: t("about.aw.d"), href: "/zhizhu" },
    { cls: "ca", icon: ICONS.globe, name: pick("時空鑑築", "ChronoArch"), en: pick("ChronoArch · 建築史智能體", "時空鑑築 · History agent"), d: t("about.ca.d"), href: "/cross-history" },
    { cls: "av", icon: ICONS.search, name: pick("繪真見築", "ArchVista"), en: pick("ArchVista · 設計策劃智能體", "繪真見築 · Planning agent"), d: t("about.av.d"), href: "/home" }
  ];
  mount.replaceChildren(h("div", { class: "container page about-page" },
    h("header", { class: "page-head" },
      h("span", { class: "kicker" }, t("about.kicker")),
      h("h1", null, t("about.h1")),
      h("p", { class: "lead" }, t("about.lead"))
    ),
    h("p", { class: "about-author" }, t("about.author")),
    h("section", { class: "about-grid" },
      h("div", { class: "card card-pad" },
        h("h2", { class: "about-h2" }, t("about.sec1.t")),
        h("p", null, t("about.sec1.p1")),
        h("p", null, t("about.sec1.p2"))
      ),
      h("div", { class: "card card-pad" },
        h("h2", { class: "about-h2" }, t("about.sec2.t")),
        h("p", null, t("about.sec2.p")),
        h("ul", { class: "about-list" }, h("li", null, t("about.sec2.li1")), h("li", null, t("about.sec2.li2")), h("li", null, t("about.sec2.li3")))
      )
    ),
    h("section", { class: "about-section" },
      h("h2", { class: "about-h2" }, t("about.agents.t")),
      h("div", { class: "about-agents" }, agents.map((a) => h("div", { class: `about-agent ${a.cls}` },
        h("div", { class: "ico" }, svgIcon(a.icon, 26)),
        h("h3", null, a.name),
        h("div", { class: "en" }, a.en),
        h("p", null, a.d),
        h("a", { class: "go", href: "#" + a.href }, pick("進入", "Enter"), " →")
      )))
    ),
    linksSection(),
    mcpSection(),
    h("section", { class: "about-grid" },
      h("div", { class: "card card-pad" },
        h("h2", { class: "about-h2" }, t("about.sec3.t")),
        h("ul", { class: "about-list" }, h("li", null, t("about.sec3.li1")), h("li", null, t("about.sec3.li2")), h("li", null, t("about.sec3.li3")), h("li", null, t("about.sec3.li4")))
      ),
      h("div", { class: "card card-pad" },
        h("h2", { class: "about-h2" }, t("about.credits.t")),
        h("p", null, t("about.credits.p")),
        h("div", { class: "divider" }),
        h("p", { class: "muted" }, t("about.cta.sub")),
        h("div", { class: "row" },
          h("a", { class: "btn btn-primary", href: "#/login?tab=register" }, pick("免費註冊", "Create free account")),
          h("a", { class: "btn btn-outline", href: "#/atlas" }, pick("全球建築圖譜", "World atlas"))
        )
      )
    )
  ));
}

route("/about", (ctx) => renderAbout(ctx.mount), { title: { zh: "關於平台", en: "About" } });
