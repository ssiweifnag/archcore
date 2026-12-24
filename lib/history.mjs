// 時空鑑築 · 全球建築史智能體 — knowledge graph construction and grounded Q&A.

import { BUILDINGS } from "../data/buildings.mjs";
import { CHAPTERS, TYPE_EN, PERIOD_EN, SCALE_EN, REC_EN, MATERIAL_EN, FEATURE_EN, PART_EN, SPACE_TYPE_EN, FINISH_EN, DEFAULT_LICENSE, DEFAULT_SOURCE } from "../data/chapters.mjs";
import { toTrad, libraryRevision, SPACE_TYPE_BY_TYPE, resolveColors } from "./library.mjs";

const GROUPS = [
  { kind: "case", label: "案例", labelEn: "Cases", color: "#e5b84b" },
  { kind: "feature", label: "特徵詞", labelEn: "Features", color: "#7fb8e6" },
  { kind: "material", label: "材料", labelEn: "Materials", color: "#9d8cf0" },
  { kind: "part", label: "建築部位", labelEn: "Parts", color: "#6fd0a8" },
  { kind: "period", label: "歷史分期", labelEn: "Periods", color: "#f08c6c" },
  { kind: "place", label: "場址", labelEn: "Places", color: "#e87fb0" },
  { kind: "type", label: "建築類型", labelEn: "Types", color: "#c9d16b" }
];

const EDGE_LABELS = {
  feature: ["指派特徵詞", "has feature"], material: ["使用材料", "material"], part: ["組成部位", "composed of"],
  period: ["歷史分期", "period"], place: ["場址", "site"], type: ["建築類型", "building type"]
};

let graphCache = null;
let graphRev = -1;

export function buildGraph() {
  // The graph is rebuilt whenever cases are added or removed at runtime.
  const rev = libraryRevision();
  if (graphCache && graphRev === rev) return graphCache;
  const nodes = new Map();
  const edges = [];
  const add = (id, label, labelEn, kind) => {
    if (!nodes.has(id)) nodes.set(id, { id, label, labelEn, kind, group: kind, degree: 0 });
  };
  for (const b of BUILDINGS) {
    const cid = `case:${b.id}`;
    add(cid, b.name, b.en, "case");
    for (const f of b.feat) { const n = `feat:${f}`; add(n, f, FEATURE_EN[f] || f, "feature"); edges.push({ source: cid, target: n, kind: "feature" }); }
    for (const m of b.mat) { const n = `mat:${m}`; add(n, m, MATERIAL_EN[m] || m, "material"); edges.push({ source: cid, target: n, kind: "material" }); }
    for (const p of b.part) { const n = `part:${p}`; add(n, p, PART_EN[p] || p, "part"); edges.push({ source: cid, target: n, kind: "part" }); }
    add(`period:${b.period}`, b.period, PERIOD_EN[b.period] || b.period, "period"); edges.push({ source: cid, target: `period:${b.period}`, kind: "period" });
    const placeKey = `${b.country}·${b.place}`;
    add(`place:${placeKey}`, b.place, b.place, "place"); edges.push({ source: cid, target: `place:${placeKey}`, kind: "place" });
    add(`type:${b.type}`, b.type, TYPE_EN[b.type] || b.type, "type"); edges.push({ source: cid, target: `type:${b.type}`, kind: "type" });
  }
  for (const e of edges) {
    nodes.get(e.source).degree += 1;
    nodes.get(e.target).degree += 1;
  }
  const list = [...nodes.values()];
  const counts = {};
  for (const n of list) counts[n.kind] = (counts[n.kind] || 0) + 1;
  graphCache = { nodes: list, edges, counts, groups: GROUPS, edgeLabels: EDGE_LABELS };
  graphRev = rev;
  return graphCache;
}

export function listCases() {
  return BUILDINGS.map((b) => ({ ...b, image_url: `/api/legacy/cases/${b.id}/image/0` }));
}

export function getCase(id) {
  return BUILDINGS.find((b) => b.id === id) || null;
}

export function atlasPayload() {
  return {
    chapters: CHAPTERS,
    cases: BUILDINGS.map((b) => { const pal = resolveColors(b); return {
      id: b.id, name: b.name, en: b.en, type: b.type, typeEn: TYPE_EN[b.type], scale: b.scale, scaleEn: SCALE_EN[b.scale],
      chapter: b.chapter, period: b.period, periodEn: PERIOD_EN[b.period], year: b.year, y0: b.y0, y1: b.y1,
      country: b.country, place: b.place, lat: b.lat, lon: b.lon, architect: b.arch, materials: b.mat,
      materialsEn: b.mat.map((m) => MATERIAL_EN[m] || m), features: b.feat, featuresEn: b.feat.map((f) => FEATURE_EN[f] || f),
      parts: b.part, desc: b.desc, descEn: b.descEn, rec: b.rec, recEn: REC_EN[b.rec], chapterId: (CHAPTERS.find((c) => c.name === b.chapter) || {}).id,
      spaceType: b.space_type || SPACE_TYPE_BY_TYPE[b.type] || "", spaceTypeEn: SPACE_TYPE_EN[b.space_type || SPACE_TYPE_BY_TYPE[b.type]] || "",
      finishes: b.finishes || [], finishesEn: (b.finishes || []).map((f) => FINISH_EN[f] || f),
      // INT-04 effective board + origin label (same resolution as buildItem).
      colors: pal.colors, colorsSource: pal.source,
      source: b.source || DEFAULT_SOURCE, sourceEn: b.sourceEn || b.source || DEFAULT_SOURCE,
      license: b.license || DEFAULT_LICENSE, verifiedBy: b.verified_by || null, verifiedAt: b.verified_at || null
    }; }),
    legend: { typeEn: TYPE_EN, periodEn: PERIOD_EN, materialEn: MATERIAL_EN, featureEn: FEATURE_EN, scaleEn: SCALE_EN, recEn: REC_EN }
  };
}

// ── question understanding ─────────────────────────────────────────
const TYPE_SYN = [
  ["教堂", "宗教建築"], ["神廟", "宗教建築"], ["寺廟", "宗教建築"], ["寺", "宗教建築"], ["清真寺", "宗教建築"], ["佛塔", "宗教建築"],
  ["博物館", "文化建築"], ["美術館", "文化建築"], ["圖書館", "文化建築"], ["住宅", "居住建築"], ["民居", "居住建築"], ["公寓", "居住建築"],
  ["宮殿", "宮殿建築"], ["皇宮", "宮殿建築"], ["園林", "園林建築"], ["陵墓", "墓葬建築"], ["金字塔", "墓葬建築"], ["橋", "交通建築"],
  ["摩天大樓", "辦公建築"], ["超高層", "辦公建築"], ["辦公樓", "辦公建築"], ["學校", "教育建築"], ["大學", "教育建築"], ["體育場", "體育建築"],
  ["體育館", "體育建築"], ["紀念碑", "紀念性建築"], ["紀念", "紀念性建築"], ["城牆", "防禦建築"], ["長城", "防禦建築"], ["祭壇", "禮制建築"],
  ["教堂建築", "宗教建築"], ["展覽", "展覽建築"], ["聚落", "城市與聚落"], ["村落", "城市與聚落"], ["古城", "城市與聚落"]
];

const PERIOD_SYN = [
  ["史前", "史前時期"], ["古埃及", "古代文明時期"], ["古代文明", "古代文明時期"], ["美索不達米亞", "古代文明時期"], ["兩河", "古代文明時期"],
  ["古希臘", "古希臘時期"], ["希臘", "古希臘時期"], ["古羅馬", "古羅馬時期"], ["羅馬", "古羅馬時期"], ["拜占庭", "拜占庭時期"],
  ["哥德", "中世紀時期"], ["哥特", "中世紀時期"], ["中世紀", "中世紀時期"], ["瑪雅", "中世紀時期"], ["印加", "中世紀時期"], ["高棉", "中世紀時期"],
  ["伊斯蘭", "伊斯蘭時期"], ["奧斯曼", "伊斯蘭時期"], ["莫臥兒", "伊斯蘭時期"], ["文藝復興", "文藝復興時期"], ["巴洛克", "巴洛克時期"],
  ["近代", "近代時期"], ["工業革命", "近代時期"], ["現代主義", "現代主義時期"], ["隋唐", "隋唐時期"], ["唐朝", "隋唐時期"], ["唐代", "隋唐時期"],
  ["唐構", "隋唐時期"], ["隋朝", "隋唐時期"], ["隋代", "隋唐時期"], ["宋代", "宋遼金時期"], ["宋朝", "宋遼金時期"], ["宋遼金", "宋遼金時期"],
  ["遼代", "宋遼金時期"], ["遼寧", "宋遼金時期"], ["明朝", "明清時期"], ["明代", "明清時期"], ["清朝", "明清時期"], ["清代", "明清時期"],
  ["明清", "明清時期"], ["當代", "當代時期"]
];

const COUNTRY_SYN = [["中國香港", "中國香港"], ["香港", "中國香港"], ["台灣", "台灣"], ["臺灣", "台灣"], ["中國", "中國"], ["土耳其", "土耳其"], ["英國", "英國"], ["法國", "法國"], ["德國", "德國"], ["義大利", "義大利"], ["意大利", "義大利"], ["西班牙", "西班牙"], ["希臘", "希臘"], ["埃及", "埃及"], ["印度", "印度"], ["美國", "美國"], ["澳洲", "澳洲"], ["澳大利亞", "澳洲"], ["巴西", "巴西"], ["墨西哥", "墨西哥"], ["秘魯", "秘魯"], ["柬埔寨", "柬埔寨"], ["印尼", "印尼"], ["伊拉克", "伊拉克"], ["以色列", "以色列"], ["阿聯", "阿聯"], ["梵蒂岡", "梵蒂岡"], ["衣索比亞", "衣索比亞"]];

const COUNTRY_EN_REV = {
  "turkey": "土耳其", "türkiye": "土耳其", "uk": "英國", "united kingdom": "英國", "egypt": "埃及", "iraq": "伊拉克", "greece": "希臘",
  "italy": "義大利", "france": "法國", "germany": "德國", "israel": "以色列", "spain": "西班牙", "india": "印度", "vatican": "梵蒂岡",
  "united states": "美國", "usa": "美國", "australia": "澳洲", "uae": "阿聯", "cambodia": "柬埔寨", "indonesia": "印尼", "peru": "秘魯",
  "mexico": "墨西哥", "ethiopia": "衣索比亞", "taiwan": "台灣", "china": "中國", "hong kong": "中國香港", "brazil": "巴西"
};

function detect(question) {
  const qt = toTrad(question);
  const ql = qt.toLowerCase();
  const features = new Set(Object.keys(FEATURE_EN).filter((f) => qt.includes(f)).sort((a, b) => b.length - a.length));
  for (const [zh, en] of Object.entries(FEATURE_EN)) {
    const e = en.toLowerCase();
    if (ql.includes(e) || ql.includes(`${e}s`)) features.add(zh);
  }
  const materials = new Set(Object.keys(MATERIAL_EN).filter((m) => qt.includes(m)));
  for (const [zh, en] of Object.entries(MATERIAL_EN)) if (ql.includes(en.toLowerCase())) materials.add(zh);
  const partsFound = new Set(Object.keys(PART_EN).filter((p) => qt.includes(p)));
  for (const [zh, en] of Object.entries(PART_EN)) if (ql.includes(en.toLowerCase()) || ql.includes(`${en.toLowerCase()}s`)) partsFound.add(zh);
  const types = new Set(Object.keys(TYPE_EN).filter((t) => qt.includes(t)));
  for (const [syn, type] of TYPE_SYN) if (qt.includes(syn)) types.add(type);
  const EN_TYPE_SYN = [["church", "宗教建築"], ["cathedral", "宗教建築"], ["temple", "宗教建築"], ["mosque", "宗教建築"], ["pagoda", "宗教建築"], ["museum", "文化建築"], ["library", "文化建築"], ["house", "居住建築"], ["residential", "居住建築"], ["palace", "宮殿建築"], ["garden", "園林建築"], ["tomb", "墓葬建築"], ["bridge", "交通建築"], ["skyscraper", "辦公建築"], ["tower", "辦公建築"], ["school", "教育建築"], ["stadium", "體育建築"], ["memorial", "紀念性建築"], ["city wall", "防禦建築"], ["settlement", "城市與聚落"], ["village", "城市與聚落"]];
  for (const [syn, type] of EN_TYPE_SYN) if (ql.includes(syn)) types.add(type);
  const periods = new Set(Object.keys(PERIOD_EN).filter((p) => qt.includes(p)));
  for (const [syn, period] of PERIOD_SYN) if (qt.includes(syn)) periods.add(period);
  for (const [zh, en] of Object.entries(PERIOD_EN)) {
    const e = en.toLowerCase();
    if (ql.includes(e)) periods.add(zh);
  }
  const countries = new Set();
  for (const [syn, c] of COUNTRY_SYN) if (qt.includes(syn)) countries.add(c);
  for (const [en, zh] of Object.entries(COUNTRY_EN_REV)) if (ql.includes(en)) countries.add(zh);
  if (countries.has("中國") && countries.size === 1) { /* keep 中國 only */ }
  const cases = BUILDINGS.filter((b) => {
    const base = b.name.replace(/（.*?）/g, "");
    return qt.includes(b.name) || (base.length >= 2 && qt.includes(base)) || ql.includes(b.en.toLowerCase());
  });
  // A part that is also a feature (e.g. 斗拱, 穹頂) or is swallowed by a longer
  // detected feature/part (e.g. 拱 inside 斗拱) must not become an extra AND filter.
  const parts = [...partsFound].filter((p) => !features.has(p) && ![...features].some((f) => f.includes(p)) && ![...partsFound].some((q) => q !== p && q.includes(p)));
  return {
    qt, ql, features: [...features].sort((a, b) => b.length - a.length), materials: [...materials], parts: parts.sort((a, b) => b.length - a.length),
    types: [...types], periods: [...periods], countries: [...countries], cases
  };
}

// ── answer helpers ─────────────────────────────────────────────────
const pad = (n) => String(n).padStart(2, "0");
const caseRef = (b, i) => ({
  project_id: b.id, id: b.id, project_name: b.name, project_name_en: b.en,
  year_label: b.year, year_label_en: b.y0 < 0 ? `c. ${-b.y0} BCE` : b.year,
  architect: b.arch, location: `${b.country} · ${b.place}`, location_en: `${b.place}, ${b.country}`,
  type: b.type, type_en: TYPE_EN[b.type], tags: b.feat, image_url: `/api/legacy/cases/${b.id}/image/0`,
  similarity: 96 - i * 2
});

function pickLang(lang, zh, en) { return lang === "en" ? en : zh; }

function caseLine(b, i, lang) {
  const img = `/api/legacy/cases/${b.id}/image/0`;
  if (lang === "en") {
    const feats = b.feat.slice(0, 5).map((f) => FEATURE_EN[f] || f).join(", ");
    return `${i + 1}. **${b.en}** (${b.place}, ${b.country}; ${b.y0 < 0 ? `c. ${-b.y0} BCE` : b.year}) — ${b.descEn} Key features: ${feats}. [Case ${i + 1}](${img})`;
  }
  return `${i + 1}. **${b.name}**（${b.country} · ${b.place}；${b.year}；${b.arch}）—— ${b.desc} 主要特徵：${b.feat.slice(0, 5).join("、")}。[案例${i + 1}](${img})`;
}

function pack(b, list, lang, subjZh, subjEn, note) {
  const shown = list.slice(0, 12);
  const lines = [];
  const head = pickLang(lang,
    `根據本地建築史知識圖譜（${BUILDINGS.length} 個建築案例），關於「${subjZh}」共檢索到 **${list.length}** 項案例${list.length > shown.length ? `（以下列出前 ${shown.length} 項）` : ""}：`,
    `According to the local history knowledge graph (${BUILDINGS.length} cases), **${list.length}** case(s) match “${subjEn}”${list.length > shown.length ? ` (top ${shown.length} shown)` : ""}:`);
  lines.push(head, "");
  shown.forEach((b, i) => lines.push(caseLine(b, i, lang)));
  if (list.length === 0) {
    lines.push(pickLang(lang,
      "沒有找到同時滿足所有條件的案例。可以嘗試減少條件（例如只保留一項特徵或材料），或改用更通用的詞彙。",
      "No case satisfies all conditions at once. Try relaxing some constraints (keep one feature or material), or use broader wording."));
  }
  if (note) lines.push("", note);
  lines.push("", pickLang(lang,
    "參考來源：本地示範資料集《世界與中國建築史綱要》案例卡片；AI 生成內容可能存在誤差，請核實後使用。",
    "Source: the local sample dataset “Survey of World and Chinese Architecture”. AI-generated content may contain errors — please verify."));
  const nodeIds = [];
  for (const b of shown) nodeIds.push(`case:${b.id}`);
  return { answer: lines.join("\n"), cases: shown.map(caseRef), node_ids: nodeIds };
}

function matchNodes(d, graph) {
  const ids = [];
  const has = (id) => graph.nodes.some((n) => n.id === id);
  for (const f of d.features) if (has(`feat:${f}`)) ids.push(`feat:${f}`);
  for (const m of d.materials) if (has(`mat:${m}`)) ids.push(`mat:${m}`);
  for (const p of d.parts) if (has(`part:${p}`)) ids.push(`part:${p}`);
  for (const t of d.types) if (has(`type:${t}`)) ids.push(`type:${t}`);
  for (const p of d.periods) if (has(`period:${p}`)) ids.push(`period:${p}`);
  for (const b of d.cases) ids.push(`case:${b.id}`);
  return ids;
}

export function answerQuestion(question, lang = "zh") {
  const q = String(question || "").trim();
  const graph = buildGraph();
  if (!q) {
    return { success: false, error: "EMPTY_QUESTION", message: "請輸入問題" };
  }

  // Out-of-scope detection for history Q&A
  const outOfScope = /天氣|氣溫|降雨|颱風|氣象|股票|匯率|新聞|電影|音樂|食譜|食物|菜單|購物|旅遊|機票|飯店|醫療|藥物|法律|合約|保險|稅務|銀行|貸款|投資|加密貨幣|區塊鏈|程式碼|程式設計|除錯|API|資料庫|SQL|伺服器|網路|設定|安裝|更新|帳號|密碼|登入|註冊/i.test(q);
  if (outOfScope) {
    const hint = lang === "en"
      ? "This question is outside the scope of architectural history. You can ask about buildings, architects, periods, materials, features, or parts — for example: \"Which buildings are similar to Pantheon?\" or \"Tell me about Fallingwater\"."
      : "此問題超出建築史範圍。您可以詢問建築案例、建築師、年代、材料、特徵或部位 — 例如：「哪些建築和萬神殿有相似特徵？」或「介紹佛光寺東大殿」";
    return { success: true, answer: hint, cases: [], node_ids: [], visual_query: { kind: "out_of_scope", value: "" } };
  }

  const d = detect(q);
  const matchIds = matchNodes(d, graph);
  const wantsEn = lang === "en";

  // 1) similarity to a named case
  if (d.cases.length && /相似|類似|相近|像|same feature|similar/i.test(d.qt + " " + d.ql)) {
    const target = d.cases[0];
    const scored = BUILDINGS.filter((b) => b.id !== target.id)
      .map((b) => ({ b, shared: b.feat.filter((f) => target.feat.includes(f)), sharedMat: b.mat.filter((m) => target.mat.includes(m)), sameType: b.type === target.type, samePeriod: b.period === target.period }))
      .map((x) => ({ ...x, score: x.shared.length * 3 + x.sharedMat.length * 1.5 + (x.sameType ? 1.5 : 0) + (x.samePeriod ? 1 : 0) }))
      .filter((x) => x.score >= 3)
      .sort((a, b2) => b2.score - a.score)
      .slice(0, 8);
    const list = scored.map((x) => x.b);
    const note = pickLang(lang,
      `比對基準為 **${target.name}**（特徵：${target.feat.join("、")}；材料：${target.mat.join("、")}）。`,
      `Reference case: **${target.en}** (features: ${target.feat.map((f) => FEATURE_EN[f] || f).join(", ")}; materials: ${target.mat.map((m) => MATERIAL_EN[m] || m).join(", ")}).`);
    const packed = pack(target, list, lang, `與「${target.name}」有相似特徵的建築`, `buildings with features similar to ${target.en}`, note);
    return { success: true, ...packed, node_ids: [...new Set([`case:${target.id}`, ...packed.node_ids, ...matchIds])], visual_query: { kind: "similar", value: target.id } };
  }

  // 2) case detail
  const detailIntent = /特徵|特色|簡介|介紹|詳情|資料|誰設計|建築師|何時|哪裡|說明|feature|detail|about|tell me|describe|who|when|where|what/i.test(d.qt + " " + d.ql);
  if (d.cases.length && detailIntent && !d.features.length && !d.materials.length && !d.periods.length) {
    const b = d.cases[0];
    const img = `/api/legacy/cases/${b.id}/image/0`;
    const lines = wantsEn ? [
      `### ${b.en}`, ``, `- **Location**: ${b.place}, ${b.country} (${b.lat.toFixed(3)}, ${b.lon.toFixed(3)})`,
      `- **Date**: ${b.y0 < 0 ? `c. ${-b.y0} BCE` : b.year} · **Period**: ${PERIOD_EN[b.period] || b.period} · **Chapter**: ${b.chapter}`,
      `- **Architect / builder**: ${b.arch}`, `- **Type**: ${TYPE_EN[b.type] || b.type} · **Scale**: ${SCALE_EN[b.scale] || b.scale}`,
      `- **Materials**: ${b.mat.map((m) => MATERIAL_EN[m] || m).join(", ")}`, `- **Features**: ${b.feat.map((f) => FEATURE_EN[f] || f).join(", ")}`,
      `- **Parts**: ${b.part.map((p) => PART_EN[p] || p).join(", ")}`, ``, `${b.descEn}`, ``, `![${b.en}](${img})`,
      ``, "Source: the local sample dataset. AI-generated content may contain errors — please verify."
    ] : [
      `### ${b.name}（${b.en}）`, ``, `- **所在地**：${b.country} · ${b.place}（座標 ${b.lat.toFixed(3)}, ${b.lon.toFixed(3)}）`,
      `- **年代**：${b.year} · **歷史分期**：${b.period} · **章節**：${b.chapter}`,
      `- **建築師／營造者**：${b.arch}`, `- **建築類型**：${b.type} · **尺度**：${b.scale}`,
      `- **材料**：${b.mat.join("、")}`, `- **特徵**：${b.feat.join("、")}`,
      `- **建築部位**：${b.part.join("、")}`, ``, `${b.desc}`, ``, `![${b.name}](${img})`,
      ``, "參考來源：本地示範資料集案例卡片；AI 生成內容可能存在誤差，請核實後使用。"
    ];
    return {
      success: true, answer: lines.join("\n"), cases: [caseRef(b, 0)], node_ids: [`case:${b.id}`, ...matchIds],
      visual_query: { kind: "case", value: b.id }
    };
  }

  // 3) parts query (architectural component)
  const partIntent = /(查詢)?建築部位|部位|構件|architectural part|\bpart:/i.test(d.qt);
  if (partIntent) {
    const parts = d.parts.length ? d.parts : [];
    if (!parts.length) {
      const allParts = Object.keys(PART_EN);
      const lines = wantsEn
        ? ["**Architectural parts** in the knowledge graph:", "", ...allParts.map((p) => `- ${p} (${PART_EN[p]}) — ${BUILDINGS.filter((b) => b.part.includes(p)).length} cases`)]
        : ["知識圖譜中的**建築部位**詞表如下：", "", ...allParts.map((p) => `- ${p} — 關聯 ${BUILDINGS.filter((b) => b.part.includes(p)).length} 個案例`)];
      lines.push("", pickLang(lang, "可輸入例如：「查詢建築部位：屋頂」或「哪些建築有飛扶壁？」", "Try: “architectural part: roof” or “which buildings have flying buttresses?”"));
      return { success: true, answer: lines.join("\n"), cases: [], node_ids: allParts.map((p) => `part:${p}`), visual_query: { kind: "part", value: "" } };
    }
    const list = BUILDINGS.filter((b) => parts.every((p) => b.part.includes(p)));
    const packed = pack(d.cases[0] || BUILDINGS[0], list, lang, `建築部位：${parts.join("、")}`, `part: ${parts.join(", ")}`);
    return { success: true, ...packed, node_ids: [...new Set([...packed.node_ids, ...matchIds])], visual_query: { kind: "part", value: parts[0] } };
  }

  // 4) structured filter (features / materials / parts / types / periods / countries)
  const hasFilter = d.features.length || d.materials.length || d.parts.length || d.types.length || d.periods.length || d.countries.length;
  if (hasFilter) {
    let list = BUILDINGS.filter((b) => {
      if (d.features.length && !d.features.every((f) => b.feat.includes(f))) return false;
      if (d.materials.length && !d.materials.every((m) => b.mat.includes(m))) return false;
      if (d.parts.length && !d.parts.every((p) => b.part.includes(p))) return false;
      if (d.types.length && !d.types.includes(b.type)) return false;
      if (d.periods.length && !d.periods.includes(b.period)) return false;
      if (d.countries.length && !d.countries.includes(b.country)) return false;
      return true;
    });
    // Relational cue: "同期/同時/同時代" with a named case → same period and overlapping years (within ±150y)
    const contemporaries = /同期|同時代|同時期|contemporar/i.test(d.qt) && d.cases.length;
    const anchor = d.cases[0];
    if (contemporaries && !d.features.length && !d.materials.length) {
      list = BUILDINGS.filter((b) => b.id !== anchor.id && Math.abs(b.y0 - anchor.y0) <= 220 && (d.countries.length ? d.countries.includes(b.country) : true));
      const packed = pack(anchor, list, lang, `與「${anchor.name}」大體同期的建築`, `buildings roughly contemporary with ${anchor.en}`);
      return { success: true, ...packed, node_ids: [...new Set([`case:${anchor.id}`, ...packed.node_ids, ...matchIds])], visual_query: { kind: "period", value: anchor.period } };
    }
    if (d.features.length || d.materials.length || d.parts.length || d.types.length || d.periods.length || d.countries.length) {
      const subj = [...d.periods, ...d.countries, ...d.types, ...d.materials, ...d.features, ...d.parts].join(" + ");
      const packed = pack(anchor || BUILDINGS[0], list, lang, `${subj} 相關案例`, subj, "");
      return { success: true, ...packed, node_ids: [...new Set([...packed.node_ids, ...matchIds])], visual_query: { kind: d.features.length ? "feature" : d.periods.length ? "period" : d.types.length ? "type" : "text", value: d.features[0] || d.periods[0] || d.types[0] || "" } };
    }
  }

  // 5) fallback keyword search over names & descriptions
  const words = q.replace(/[？?。，,、]/g, " ").split(/\s+/).filter((w) => w.length >= 1);
  const key = d.periods[0] || d.types[0] || words.sort((a, b) => b.length - a.length)[0] || q;
  const k = toTrad(key).replace(/有哪些|哪些|什麼|甚麼|介紹|建築|的|是|嗎|呢|？|\?/g, "") || toTrad(key);
  const list = BUILDINGS.filter((b) => `${b.name}${b.en}${b.desc}${b.descEn}${b.place}${b.country}${b.arch}${b.feat.join("")}${b.mat.join("")}`.toLowerCase().includes(k.toLowerCase())).slice(0, 10);
  const packed = pack(BUILDINGS[0], list, lang, k, k);
  return { success: true, ...packed, node_ids: [...new Set([...packed.node_ids, ...matchIds])], visual_query: { kind: "text", value: k } };
}

export const SUGGESTED_QUESTIONS = {
  zh: [
    "哪些建築同時使用斗拱和木構架？",
    "哪些伊斯蘭建築使用穹頂？",
    "與唐朝同期的中國建築有哪些？",
    "哪些建築和萬神殿有相似特徵？",
    "查詢建築部位：屋頂",
    "哪些建築同時使用石材和混凝土？",
    "介紹佛光寺東大殿",
    "與佛光寺東大殿大體同期的建築"
  ],
  en: [
    "Which buildings use both domes and stone?",
    "Which Islamic buildings have domes?",
    "Show buildings from the Ming–Qing period",
    "Which buildings are similar to Pantheon?",
    "architectural part: roof",
    "Tell me about Fallingwater"
  ]
};

export { GROUPS, CHAPTERS };
