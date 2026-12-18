// Turn a case name into a prefilled case draft.
// Pipeline: web search (provider layer) → optional NVIDIA JSON extraction →
// deterministic heuristic fallback. The result is a *draft* only: the owner
// reviews it in the admin form and presses "save". Nothing is persisted here.

import { HttpError } from "./util.mjs";
import { searchWeb } from "./websearch.mjs";
import { nvidiaConfig, chat } from "./nvidia.mjs";
import {
  CHAPTERS, TYPE_EN, PERIOD_EN, SCALE_EN, REC_EN, MATERIAL_EN, FEATURE_EN, PART_EN
} from "../data/chapters.mjs";

const MAX_SOURCES = 6;
const AI_TIMEOUT_MS = 25000;

const FIELDS = [
  "id", "name", "en", "type", "scale", "chapter", "period", "rec",
  "year", "y0", "y1", "country", "countryEn", "place", "placeEn",
  "arch", "archEn", "lat", "lon", "mat", "feat", "part", "desc", "descEn"
];

const COUNTRY_WORDS = [
  ["中國", "China"], ["大陆", "China"], ["香港", "Hong Kong"], ["台灣", "Taiwan"], ["日本", "Japan"],
  ["韓國", "South Korea"], ["美國", "United States"], ["英國", "United Kingdom"], ["法國", "France"],
  ["德國", "Germany"], ["義大利", "Italy"], ["意大利", "Italy"], ["西班牙", "Spain"], ["葡萄牙", "Portugal"],
  ["荷蘭", "Netherlands"], ["瑞士", "Switzerland"], ["奧地利", "Austria"], ["希臘", "Greece"], ["土耳其", "Türkiye"],
  ["埃及", "Egypt"], ["印度", "India"], ["澳洲", "Australia"], ["澳大利亞", "Australia"], ["加拿大", "Canada"],
  ["墨西哥", "Mexico"], ["巴西", "Brazil"], ["俄羅斯", "Russia"], ["新加坡", "Singapore"], ["阿聯酋", "United Arab Emirates"]
];

const CITY_WORDS = [
  ["北京", "Beijing"], ["上海", "Shanghai"], ["廣州", "Guangzhou"], ["深圳", "Shenzhen"], ["杭州", "Hangzhou"],
  ["南京", "Nanjing"], ["成都", "Chengdu"], ["重慶", "Chongqing"], ["西安", "Xi'an"], ["蘇州", "Suzhou"],
  ["香港", "Hong Kong"], ["台北", "Taipei"], ["台中", "Taichung"], ["高雄", "Kaohsiung"], ["東京", "Tokyo"],
  ["京都", "Kyoto"], ["大阪", "Osaka"], ["首爾", "Seoul"], ["紐約", "New York"], ["芝加哥", "Chicago"],
  ["洛杉磯", "Los Angeles"], ["倫敦", "London"], ["巴黎", "Paris"], ["柏林", "Berlin"], ["羅馬", "Rome"],
  ["威尼斯", "Venice"], ["米蘭", "Milan"], ["巴塞隆納", "Barcelona"], ["馬德里", "Madrid"], ["雪梨", "Sydney"],
  ["杜拜", "Dubai"], ["伊斯坦堡", "Istanbul"], ["雅典", "Athens"]
];

const TYPE_HINTS = [
  [["博物館", "美術館", "展覽館", "展覽", "美術", "museum", "gallery", "歌劇院", "劇院", "音樂廳", "表演藝術", "opera house", "performing arts", "concert hall", "theatre", "theater"], "文化建築"],
  [["教堂", "大教堂", "寺", "廟", "廟宇", "清真寺", "宗教", "church", "cathedral", "temple", "mosque"], "宗教建築"],
  [["學校", "大學", "學院", "圖書館", "校園", "school", "university", "library"], "教育建築"],
  [["總部", "辦公", "寫字樓", "商辦", "office", "headquarters"], "辦公建築"],
  [["住宅", "公寓", "民居", "別墅", "居住", "residence", "apartment", "house"], "居住建築"],
  [["車站", "機場", "航站", "碼頭", "交通", "station", "airport", "terminal"], "交通建築"],
  [["體育館", "體育場", "球場", "奧運", "stadium", "arena"], "體育建築"],
  [["園林", "花園", "公園", "庭園", "garden", "park"], "園林建築"],
  [["宮殿", "皇宮", "宮", "palace"], "宮殿建築"],
  [["古城", "城市", "聚落", "村落", "村", "古鎮", "city", "settlement", "village"], "城市與聚落"],
  [["城牆", "堡", "要塞", "防禦", "fort", "castle", "wall"], "防禦建築"],
  [["紀念", "紀念碑", "碑", "memorial", "monument"], "紀念性建築"],
  [["墓", "陵", "葬", "tomb", "mausoleum"], "墓葬建築"],
  [["橋", "水壩", "大壩", "隧道", "基礎設施", "bridge", "dam", "infrastructure"], "基礎設施"],
  [["會展", "博覽", "展場", "expo", "convention"], "展覽建築"],
  [["壇", "祠", "廟祭", "禮制", "ritual"], "禮制建築"],
  [["商場", "購物", "商場", "百貨", "mall", "shopping"], "公共建築"]
];

const FEATURE_HINTS = [
  [["玻璃幕牆", "玻璃帷幕", "glass curtain"], "玻璃幕牆"],
  [["穹頂", "圓頂", "dome"], "穹頂"],
  [["尖拱", "哥德", "gothic"], "尖拱"],
  [["飛扶壁", "flying buttress"], "飛扶壁"],
  [["斗拱", "斗栱", "dougong"], "斗拱"],
  [["木構架", "木構", "timber frame"], "木構架"],
  [["院落", "合院", "courtyard"], "院落式"],
  [["塔", "pagoda", "tower"], "塔"],
  [["拱券", "拱", "arch"], "拱券"],
  [["柱廊", "colonnade"], "柱廊"],
  [["鋼結構", "鋼構", "steel structure"], "鋼結構"],
  [["懸挑", "懸臂", "cantilever"], "懸臂"],
  [["屋頂花園", "roof garden"], "屋頂花園"],
  [["天窗", "skylight"], "天窗"],
  [["水池", "水景", "reflecting pool"], "水池"],
  [["曲面", "curved"], "曲面"],
  [["摩天大樓", "超高層", "skyscraper"], "摩天大樓"],
  [["對稱軸線", "對稱", "symmetr"], "對稱軸線"],
  [["中軸線", "中軸", "axis"], "中軸線"],
  [["螺旋", "spiral"], "螺旋形"],
  [["穹窿", "vault"], "肋架拱頂"],
  [["彩窗", "stained glass"], "彩窗"],
  [["白牆灰瓦", "white wall"], "白牆灰瓦"],
  [["有機", "organic"], "有機形體"]
];

const MATERIAL_HINTS = [
  [["鋼筋混凝土", "reinforced concrete"], "鋼筋混凝土"],
  [["混凝土", "concrete"], "混凝土"],
  [["大理石", "marble"], "大理石"],
  [["花崗岩", "granite"], "花崗岩"],
  [["玻璃", "glass"], "玻璃"],
  [["鋼", "steel"], "鋼"],
  [["鋁", "aluminium", "aluminum"], "鋁"],
  [["鈦", "titanium"], "鈦金屬"],
  [["夯土", "rammed earth"], "夯土"],
  [["磚", "brick"], "磚"],
  [["木材", "木構", "timber", "wood"], "木材"],
  [["石材", "石砌", "stone"], "石材"],
  [["琉璃瓦", "glazed tile"], "琉璃瓦"],
  [["瓦", "tile"], "瓦"],
  [["膜", "membrane"], "膜材"]
];

const PART_HINTS = [
  [["屋頂", "roof"], "屋頂"], [["柱廊", "柱", "column"], "柱"], [["牆", "wall"], "牆"],
  [["拱", "arch"], "拱"], [["穹頂", "dome"], "穹頂"], [["台基", "平台", "platform"], "台基"],
  [["門", "door"], "門"], [["窗", "window"], "窗"], [["樓梯", "stair"], "樓梯"],
  [["塔身", "tower shaft"], "塔身"], [["中庭", "atrium", "courtyard"], "中庭"], [["立面", "facade"], "立面"]
];

const clean = (v, max) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");

function reverseLookup(map) {
  const out = {};
  for (const [key, en] of Object.entries(map)) out[String(en).toLowerCase()] = key;
  return out;
}

const TYPE_BY_EN = reverseLookup(TYPE_EN);
const PERIOD_BY_EN = reverseLookup(PERIOD_EN);
const SCALE_BY_EN = reverseLookup(SCALE_EN);
const REC_BY_EN = reverseLookup(REC_EN);
const MATERIAL_BY_EN = reverseLookup(MATERIAL_EN);
const FEATURE_BY_EN = reverseLookup(FEATURE_EN);
const PART_BY_EN = reverseLookup(PART_EN);
const CHAPTER_BY_EN = Object.fromEntries(CHAPTERS.map((c) => [c.en.toLowerCase(), c.name]));

function pickEnum(raw, map, byEn) {
  const v = clean(raw, 80);
  if (!v) return "";
  if (Object.prototype.hasOwnProperty.call(map, v)) return v;
  return byEn[v.toLowerCase()] || "";
}

function pickList(raw, map, byEn, cap) {
  const src = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[、,，;；/]+/) : [];
  const out = [];
  for (const item of src) {
    const key = pickEnum(item, map, byEn);
    if (key && !out.includes(key)) out.push(key);
    if (out.length >= cap) break;
  }
  return out;
}

function toInt(raw, min, max) {
  if (raw === null || raw === undefined || String(raw).trim() === "") return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

function extractJson(text) {
  const raw = String(text || "").replace(/```(?:json)?/gi, "").trim();
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const obj = JSON.parse(raw.slice(start, end + 1));
    return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : null;
  } catch {
    return null;
  }
}

function sanitizeAiDraft(data, query) {
  const d = {};
  d.id = "";
  d.name = clean(data.name, 120) || query;
  d.en = clean(data.en || data.nameEn, 160);
  d.type = pickEnum(data.type, TYPE_EN, TYPE_BY_EN);
  d.scale = pickEnum(data.scale, SCALE_EN, SCALE_BY_EN);
  d.chapter = pickEnum(data.chapter, Object.fromEntries(CHAPTERS.map((c) => [c.name, c.name])), CHAPTER_BY_EN);
  d.period = pickEnum(data.period, PERIOD_EN, PERIOD_BY_EN);
  d.rec = pickEnum(data.rec, REC_EN, REC_BY_EN);
  d.y0 = toInt(data.y0, -5000, 2100);
  d.y1 = toInt(data.y1, -5000, 2100);
  d.year = clean(data.year, 80) || (d.y0 !== null ? String(d.y0) : "");
  d.country = clean(data.country, 80);
  d.countryEn = clean(data.countryEn, 80);
  d.place = clean(data.place, 80);
  d.placeEn = clean(data.placeEn, 80);
  d.arch = clean(data.arch, 120);
  d.archEn = clean(data.archEn, 160);
  d.lat = Number.isFinite(Number(data.lat)) && Math.abs(Number(data.lat)) <= 90 ? Number(data.lat) : null;
  d.lon = Number.isFinite(Number(data.lon)) && Math.abs(Number(data.lon)) <= 180 ? Number(data.lon) : null;
  d.mat = pickList(data.mat || data.materials, MATERIAL_EN, MATERIAL_BY_EN, 3);
  d.feat = pickList(data.feat || data.features, FEATURE_EN, FEATURE_BY_EN, 6);
  d.part = pickList(data.part || data.parts, PART_EN, PART_BY_EN, 4);
  d.desc = clean(data.desc, 2000);
  d.descEn = clean(data.descEn, 2000);
  return d;
}

function joinEvidence(sources) {
  return sources.map((s, i) => `[${i + 1}] ${s.title} — ${s.url}\n${s.snippet}`).join("\n\n").slice(0, 6000);
}

function aiMessages(query, sources) {
  const tax = [
    `type (choose one): ${Object.keys(TYPE_EN).join("、")}`,
    `period (choose one): ${Object.keys(PERIOD_EN).join("、")}`,
    `scale (choose one): ${Object.keys(SCALE_EN).join("、")}`,
    `rec (choose one): ${Object.keys(REC_EN).join("、")}`,
    `chapter (choose one): ${CHAPTERS.map((c) => c.name).join("、")}`,
    `mat (0–3): ${Object.keys(MATERIAL_EN).join("、")}`,
    `feat (0–6): ${Object.keys(FEATURE_EN).join("、")}`,
    `part (0–4): ${Object.keys(PART_EN).join("、")}`
  ].join("\n");
  const system = [
    "You extract structured facts about one building from web search results.",
    "Reply with ONE JSON object and nothing else. Use only facts supported by the results.",
    "When a value is unknown, use an empty string (or an empty array). Never invent coordinates or dates.",
    "Write desc in Traditional Chinese (80–160 characters) and descEn in English (80–200 characters).",
    "Taxonomy fields must be chosen from the allowed values below, copied exactly.",
    tax
  ].join("\n");
  const user = [
    `Building name: ${query}`,
    "Return keys: name, en, type, scale, chapter, period, rec, year, y0, y1, country, countryEn, place, placeEn, arch, archEn, lat, lon, mat, feat, part, desc, descEn.",
    "y0/y1 are integers: negative for BCE, e.g. -447. lat/lon in decimal degrees.",
    "Search results:",
    joinEvidence(sources)
  ].join("\n");
  return [
    { role: "system", content: system },
    { role: "user", content: user }
  ];
}

function findFirst(text, pairs) {
  for (const [needles, value] of pairs) {
    if (needles.some((n) => text.includes(n))) return value;
  }
  return "";
}

function findCountry(text) {
  for (const [zh, en] of COUNTRY_WORDS) {
    if (text.includes(zh) || new RegExp(`\\b${en.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text)) {
      return { zh, en };
    }
  }
  return { zh: "", en: "" };
}

function findCity(text) {
  for (const [zh, en] of CITY_WORDS) {
    if (text.includes(zh) || new RegExp(`\\b${en.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text)) {
      return { zh, en };
    }
  }
  return { zh: "", en: "" };
}

function findYear(text) {
  const bce = text.match(/(?:公元前|BCE?\.?\s*|前)\s*(\d{1,4})\s*年?/i);
  if (bce) return -Number(bce[1]);
  const m = text.match(/\b(1[0-9]{3}|20[0-9]{2}|[5-9][0-9]{2})\b/);
  return m ? Number(m[1]) : null;
}

function periodForYear(year, china, text) {
  if (year !== null && china) {
    if (year >= 1368 && year <= 1912) return "明清時期";
    if (year >= 960 && year <= 1279) return "宋遼金時期";
    if (year >= 581 && year <= 907) return "隋唐時期";
  }
  if (year !== null) {
    if (year < -3000) return "史前時期";
    if (year < -800) return "古代文明時期";
    if (year < -146) return text.includes("希臘") || /greek/i.test(text) ? "古希臘時期" : "古代文明時期";
    if (year <= 476) return "古羅馬時期";
    if (year < 1450) return text.includes("拜占庭") || /byzantine/i.test(text) ? "拜占庭時期" : "中世紀時期";
    if (year < 1600) return "文藝復興時期";
    if (year < 1750) return "巴洛克時期";
    if (year < 1910) return "近代時期";
    if (year < 1960) return "現代主義時期";
    return "當代時期";
  }
  if (text.includes("伊斯蘭") || /islamic/i.test(text)) return "伊斯蘭時期";
  return "";
}

function chapterFor(period, year, china) {
  if (china) {
    if (year !== null && year >= 1980) return "中國當代建築";
    if (year !== null && year >= 1840) return "中國近現代建築";
    if (year !== null && year < 1912) return "中國古代建築";
  }
  const map = {
    "史前時期": "史前建築",
    "古代文明時期": "古代文明建築",
    "古希臘時期": "古希臘建築",
    "古羅馬時期": "古羅馬建築",
    "拜占庭時期": "中世紀建築",
    "中世紀時期": "中世紀建築",
    "伊斯蘭時期": "伊斯蘭建築",
    "文藝復興時期": "文藝復興建築",
    "巴洛克時期": "巴洛克建築",
    "近代時期": "近代建築",
    "現代主義時期": "現代主義建築",
    "當代時期": "當代建築",
    "隋唐時期": "中國古代建築",
    "宋遼金時期": "中國古代建築",
    "明清時期": "中國古代建築"
  };
  return map[period] || "";
}

export function heuristicDraft(query, sources) {
  const text = sources.map((s) => `${s.title} ${s.snippet}`).join(" ").slice(0, 8000);
  const country = findCountry(text);
  const city = findCity(text);
  const year = findYear(text);
  const type = findFirst(text.toLowerCase(), TYPE_HINTS.map(([k, v]) => [k, v])) || "公共建築";
  const period = periodForYear(year, country.zh === "中國", text);
  const scale = findFirst(text, [[["建築群", "群體", "complex"], "建築群"], [["城市", "聚落", "古城", "村", "settlement", "village"], "城市與聚落"]]) || "單體建築";
  const features = [];
  for (const [needles, key] of FEATURE_HINTS) {
    if (features.length >= 4) break;
    if (needles.some((n) => text.toLowerCase().includes(n.toLowerCase())) && FEATURE_EN[key]) features.push(key);
  }
  const materials = [];
  for (const [needles, key] of MATERIAL_HINTS) {
    if (materials.length >= 3) break;
    if (needles.some((n) => text.toLowerCase().includes(n.toLowerCase())) && !materials.includes(key)) materials.push(key);
  }
  const parts = [];
  for (const [needles, key] of PART_HINTS) {
    if (parts.length >= 3) break;
    if (needles.some((n) => text.toLowerCase().includes(n.toLowerCase())) && !parts.includes(key)) parts.push(key);
  }
  const archMatch = text.match(/(?:建築師|設計者|設計|architect(?:s)?(?: by)?|designed by)[：:\s]+([A-Za-z一-鿿·．.\- ]{3,40})/i);
  const arch = archMatch ? clean(archMatch[1], 120) : "";
  const enTitle = sources
    .map((s) => s.title)
    .map((t) => t.replace(/\s*[|–—-]\s*(Wikipedia|ArchDaily|Dezeen|Britannica).*$/i, "").trim())
    .find((t) => /^[\x20-\x7e]{3,}$/.test(t) && !/^(home|search|architecture)$/i.test(t));
  const bestSnippet = sources.map((s) => s.snippet).sort((a, b) => b.length - a.length)[0] || "";
  return {
    id: "",
    name: query,
    en: enTitle || (/^[\x20-\x7e]+$/.test(query) ? query : ""),
    type,
    scale,
    chapter: chapterFor(period, year, country.zh === "中國"),
    period,
    rec: "理解",
    year: year === null ? "" : year < 0 ? `公元前 ${Math.abs(year)} 年` : String(year),
    y0: year,
    y1: year,
    country: country.zh,
    countryEn: country.en,
    place: city.zh,
    placeEn: city.en,
    arch,
    archEn: /^[\x20-\x7e]+$/.test(arch) ? arch : "",
    lat: null,
    lon: null,
    mat: materials,
    feat: features,
    part: parts,
    desc: clean(bestSnippet, 480),
    descEn: sources.map((s) => s.snippet).find((s) => /^[\x20-\x7e\s.,;:'"()\-]+$/.test(s)) || ""
  };
}

async function aiDraft(query, sources) {
  const cfg = nvidiaConfig();
  if (!cfg.enabled) return { draft: null, engine: "heuristic", reason: "AI_OFF" };
  try {
    const out = await chat({
      messages: aiMessages(query, sources),
      maxTokens: 900,
      temperature: 0.2,
      signal: AbortSignal.timeout(AI_TIMEOUT_MS)
    });
    const parsed = extractJson(out.text);
    if (!parsed) return { draft: null, engine: "heuristic", reason: "AI_BAD_JSON" };
    return { draft: sanitizeAiDraft(parsed, query), engine: "nvidia", model: out.model };
  } catch (err) {
    return { draft: null, engine: "heuristic", reason: err && err.code ? err.code : "AI_FAILED" };
  }
}

export function researchFields() {
  return [...FIELDS];
}

// Research a building by name. Returns a draft for the admin form plus the
// sources it was derived from. Web search must be configured; when NVIDIA is
// also enabled its extraction is preferred, with a deterministic fallback.
export async function researchCase(input = {}) {
  const query = clean(input.query || input.name, 160);
  if (!query) throw new HttpError(400, "EMPTY_QUERY", "Enter a case name or search query first.");
  const started = Date.now();
  const search = await searchWeb(query, { count: MAX_SOURCES });
  const sources = search.results.map((r) => ({ title: r.title, url: r.url, snippet: r.snippet }));
  const ai = await aiDraft(query, sources);
  const draft = ai.draft || heuristicDraft(query, sources);
  return {
    draft,
    sources,
    engine: ai.draft ? "nvidia" : "heuristic",
    model: ai.model || "",
    aiSkipped: ai.draft ? "" : ai.reason,
    provider: search.provider,
    query,
    tookMs: Date.now() - started
  };
}
