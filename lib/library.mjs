// Sample case library (繪真見築 / ArchVista) derived from the architecture survey.
// Provides text / image / sketch / combined retrieval over the local collection.

import { BUILDINGS } from "../data/buildings.mjs";
import { TYPE_EN, MATERIAL_EN, FEATURE_EN, PERIOD_EN, PART_EN, REC_EN, SCALE_EN, CHAPTERS, SPACE_TYPE_EN, FINISH_EN, LICENSES, DEFAULT_LICENSE, DEFAULT_SOURCE } from "../data/chapters.mjs";
import { classifyKind, featureVectorFor, hashStr, paletteColors } from "./imaging.mjs";
import { HttpError } from "./util.mjs";

const MEDIA_TYPES = ["MediaPicture", "MediaPlan", "MediaRender"];
const MEDIA_EN = { MediaPicture: "Photo", MediaPlan: "Drawing", MediaRender: "Render" };

const AREA_BY_TYPE = {
  "宗教建築": 4200, "宮殿建築": 15000, "文化建築": 18000, "辦公建築": 120000, "居住建築": 1800,
  "園林建築": 26000, "墓葬建築": 5000, "展覽建築": 22000, "公共建築": 9000, "教育建築": 14000,
  "城市與聚落": 45000, "防禦建築": 60000, "交通建築": 2600, "基礎設施": 1800, "紀念性建築": 1500,
  "體育建築": 80000, "禮制建築": 3800
};

const COUNTRY_EN = {
  "土耳其": "Türkiye", "英國": "United Kingdom", "埃及": "Egypt", "伊拉克": "Iraq", "希臘": "Greece", "義大利": "Italy",
  "法國": "France", "德國": "Germany", "以色列": "Israel", "西班牙": "Spain", "印度": "India", "梵蒂岡": "Vatican City",
  "美國": "United States", "澳洲": "Australia", "阿聯": "United Arab Emirates", "柬埔寨": "Cambodia", "印尼": "Indonesia",
  "秘魯": "Peru", "墨西哥": "Mexico", "衣索比亞": "Ethiopia", "台灣": "Taiwan", "中國": "China", "中國香港": "Hong Kong, China", "巴西": "Brazil"
};

const PLACE_EN = {
  "尚勒烏爾法": "Şanlıurfa", "威爾特郡": "Wiltshire", "吉薩": "Giza", "盧克索": "Luxor", "濟加爾": "Dhi Qar", "雅典": "Athens",
  "羅馬": "Rome", "加爾省": "Gard", "伊斯坦堡": "Istanbul", "沙特爾": "Chartres", "科隆": "Cologne", "比薩": "Pisa", "威尼斯": "Venice",
  "暹粒": "Siem Reap", "中爪哇": "Central Java", "庫斯科": "Cusco", "尤卡坦": "Yucatán", "拉利貝拉": "Lalibela", "耶路撒冷": "Jerusalem",
  "哥多華": "Córdoba", "格拉納達": "Granada", "阿格拉": "Agra", "佛羅倫斯": "Florence", "梵蒂岡城": "Vatican City", "凡爾賽": "Versailles",
  "倫敦": "London", "巴黎": "Paris", "巴塞隆納": "Barcelona", "德紹": "Dessau", "普瓦西": "Poissy", "賓夕法尼亞州": "Pennsylvania",
  "紐約": "New York", "雪梨": "Sydney", "畢爾包": "Bilbao", "杜拜": "Dubai", "台北": "Taipei", "香港中環": "Central, Hong Kong",
  "巴西利亞": "Brasília", "北京": "Beijing", "北京八達嶺": "Badaling, Beijing", "山西五台山": "Mount Wutai, Shanxi", "山西應縣": "Yingxian, Shanxi",
  "山西太原": "Taiyuan, Shanxi", "天津薊州": "Jizhou, Tianjin", "陝西西安": "Xi'an, Shaanxi", "西藏拉薩": "Lhasa, Tibet", "安徽黟縣": "Yixian, Anhui",
  "福建龍岩": "Longyan, Fujian", "上海": "Shanghai", "南京": "Nanjing", "台中": "Taichung", "蘇州": "Suzhou", "河北趙縣": "Zhaoxian, Hebei"
};

const ARCHITECT_EN = [
  ["佚名", "Anonymous"], ["歷代軍工匠役", "Anonymous builders"], ["印加工匠", "Inca builders"], ["瑪雅工匠", "Maya builders"], ["藏族工匠", "Tibetan builders"],
  ["徽州工匠", "Huizhou builders"], ["客家工匠", "Hakka builders"], ["遼代工匠", "Liao builders"], ["宋代工匠", "Song builders"], ["明代官式工匠", "Ming official builders"],
  ["唐代工匠", "Tang builders"], ["清代樣式雷家族等", "Yangshi Lei family and others"], ["明代工匠", "Ming craftsmen"],
  ["勒·柯布西耶", "Le Corbusier"], ["密斯·凡·德·羅", "Mies van der Rohe"], ["法蘭克·洛伊·萊特", "Frank Lloyd Wright"], ["安東尼·高第", "Antoni Gaudí"],
  ["貝聿銘", "I. M. Pei"], ["奧斯卡·尼邁耶", "Oscar Niemeyer"], ["法蘭克·蓋瑞", "Frank Gehry"], ["諾曼·福斯特", "Norman Foster"],
  ["米馬爾·希南", "Mimar Sinan"], ["菲利波·布魯內萊斯基", "Filippo Brunelleschi"], ["古斯塔夫·艾菲爾", "Gustave Eiffel"], ["約瑟夫·帕克斯頓", "Joseph Paxton"],
  ["華特·葛羅培斯", "Walter Gropius"], ["約恩·烏松", "Jørn Utzon"], ["倫佐·皮亞諾", "Renzo Piano"], ["理查·羅傑斯", "Richard Rogers"],
  ["雷姆·庫哈斯", "Rem Koolhaas"], ["呂彥直", "Lü Yanzhi"], ["李春", "Li Chun"], ["陳其寬", "Chen Chi-kwan"], ["李祖原", "C. Y. Lee"],
  ["阿德里安·史密斯", "Adrian Smith"], ["施里夫、蘭姆與哈蒙事務所", "Shreve, Lamb & Harmon"], ["赫佐格與德梅隆", "Herzog & de Meuron"],
  ["多家外籍事務所", "Various foreign firms"], ["文徵明參與設計", "Wen Zhengming (adviser)"], ["米開朗基羅", "Michelangelo"],
  ["布拉曼特", "Bramante"], ["貝尼尼", "Bernini"], ["高第", "Gaudí"], ["勒沃", "Le Vau"], ["孟莎", "Mansart"], ["勒諾特爾", "Le Nôtre"], ["希南", "Sinan"]
];

function architectEn(zh) {
  if (!zh) return "Anonymous";
  let out = zh;
  for (const [zhKey, enVal] of ARCHITECT_EN) out = out.split(zhKey).join(enVal);
  return out;
}

const TO_TRAD = {
  "图": "圖", "馆": "館", "筑": "築", "术": "術", "历": "歷", "风": "風", "园": "園", "宫": "宮", "庙": "廟", "桥": "橋", "墙": "牆",
  "砖": "磚", "钢": "鋼", "铁": "鐵", "构": "構", "结": "結", "设": "設", "计": "計", "师": "師", "学": "學", "国": "國", "际": "際",
  "现": "現", "时": "時", "间": "間", "门": "門", "楼": "樓", "阁": "閣", "厅": "廳", "顶": "頂", "湾": "灣", "苏": "蘇", "广": "廣",
  "东": "東", "华": "華", "乡": "鄉", "农": "農", "业": "業", "产": "產", "资": "資", "经": "經", "济": "濟", "发": "發", "环": "環",
  "绿": "綠", "节": "節", "采": "採", "声": "聲", "书": "書", "画": "畫", "艺": "藝", "审": "審", "与": "與", "为": "為", "这": "這",
  "个": "個", "点": "點", "线": "線", "马": "馬", "头": "頭", "龙": "龍", "应": "應", "县": "縣", "赵": "趙", "刘": "劉", "陈": "陳",
  "张": "張", "杨": "楊", "黄": "黃", "丽": "麗", "质": "質", "体": "體", "点": "點", "无": "無", "满": "滿", "旧": "舊", "厂": "廠",
  "区": "區", "传": "傳", "统": "統", "数": "數", "据": "據", "环": "環", "电": "電", "视": "視", "台": "台", "万": "萬", "长": "長"
};

export function toTrad(text) {
  return String(text || "").replace(/[一-鿿]/g, (ch) => TO_TRAD[ch] || ch);
}

export function yearLabelEn(y0, y1) {
  const f = (y) => (y < 0 ? `${-y} BCE` : `${y} CE`);
  if (y0 === y1) return y0 < 0 ? `c. ${-y0} BCE` : `${y0}`;
  if (y0 < 0 && y1 < 0) return `${-y0}–${-y1} BCE`;
  if (y0 < 0) return `${-y0} BCE–${y1} CE`;
  return `${y0}–${y1}`;
}

// DATA-01: default space classification derived from the declared building type
// when a record does not state space_type explicitly.
export const SPACE_TYPE_BY_TYPE = {
  "宗教建築": "宗教空間", "紀念性建築": "紀念空間", "墓葬建築": "墓葬空間", "公共建築": "公共空間",
  "基礎設施": "基礎設施空間", "宮殿建築": "宮殿空間", "城市與聚落": "聚落空間", "展覽建築": "展示空間",
  "居住建築": "住宅空間", "教育建築": "教育空間", "文化建築": "文化空間", "辦公建築": "辦公空間",
  "體育建築": "運動空間", "禮制建築": "禮制空間", "防禦建築": "防禦空間", "交通建築": "交通空間",
  "園林建築": "園林空間",
  "住宅室內": "住宅空間", "商業室內": "商業空間", "辦公室內": "辦公空間", "展示室內": "展示空間"
};

function buildItem(b) {
  const h = hashStr(b.id);
  const area = Math.round((AREA_BY_TYPE[b.type] || 6000) * (0.75 + (h % 60) / 100) / 10) * 10;
  const chapter = CHAPTERS.find((c) => c.name === b.chapter);
  const spaceType = b.space_type || SPACE_TYPE_BY_TYPE[b.type] || b.type;
  // INT-04: effective color board — editorial colors win, procedural palette backs up.
  const palette = resolveColors(b);
  // Per-record English overrides take priority over the lookup tables so that
  // cases added at runtime (new countries, places, architects) localise cleanly.
  const countryEn = b.countryEn || COUNTRY_EN[b.country] || b.country;
  const placeEn = b.placeEn || PLACE_EN[b.place] || b.place;
  const item = {
    id: b.id, code: b.id, title: b.name, titleEn: b.en,
    year: b.y0, yearEnd: b.y1, yearLabel: b.year, yearLabelEn: yearLabelEn(b.y0, b.y1),
    architect: b.arch, architectEn: b.archEn || architectEn(b.arch),
    country: b.country, countryEn, place: b.place, placeEn,
    location: `${b.country} · ${b.place}`, locationEn: `${placeEn}, ${countryEn}`,
    type: b.type, typeEn: TYPE_EN[b.type] || b.type, period: b.period, periodEn: PERIOD_EN[b.period] || b.period,
    chapter: b.chapter, chapterEn: chapter ? chapter.en : b.chapter,
    materials: b.mat, materialsEn: b.mat.map((m) => MATERIAL_EN[m] || m),
    tags: b.feat, tagsEn: b.feat.map((f) => FEATURE_EN[f] || f),
    parts: b.part, desc: b.desc, descEn: b.descEn, rec: b.rec,
    // DATA-01 provenance: always present on served items. Built-in records that
    // declare nothing fall back to the editorial defaults / type derivation.
    spaceType, spaceTypeEn: SPACE_TYPE_EN[spaceType] || spaceType,
    finishes: b.finishes ? [...b.finishes] : [],
    finishesEn: (b.finishes || []).map((f) => FINISH_EN[f] || f),
    // INT-04 effective board (editorial preferred) + honest origin label.
    colors: palette.colors, colorsSource: palette.source,
    source: b.source || DEFAULT_SOURCE,
    sourceEn: b.sourceEn || b.source || DEFAULT_SOURCE,
    license: b.license || DEFAULT_LICENSE,
    verifiedBy: b.verified_by || null, verifiedAt: b.verified_at || null,
    ingest: b.ingest || "builtin",
    area, shape: classifyKind(b), mediaTypes: MEDIA_TYPES, mediaCount: 3,
    vectors: [featureVectorFor(b, 0), featureVectorFor(b, 1), featureVectorFor(b, 2)],
    quality: 0.78 + ((h >>> 4) % 21) / 100
  };
  item.doc = {
    title: `${item.title} ${item.titleEn}`.toLowerCase(),
    key: `${item.tags.join(" ")} ${item.tagsEn.join(" ")} ${item.materials.join(" ")} ${item.materialsEn.join(" ")} ${item.type} ${item.typeEn}`.toLowerCase(),
    meta: `${item.architect} ${item.architectEn} ${item.location} ${item.locationEn} ${item.country} ${item.place} ${item.period} ${item.periodEn} ${item.chapter} ${item.chapterEn} ${item.yearLabel} ${item.yearLabelEn}`.toLowerCase(),
    body: `${item.desc} ${item.descEn}`.toLowerCase()
  };
  return item;
}

// LIBRARY grows at runtime: addCase() appends a validated record to both the
// raw BUILDINGS list and the derived index, so every search/stats/graph call
// that iterates these collections sees the new case immediately.
export const LIBRARY = [];
export const LIBRARY_BY_ID = new Map();
const RAW_BY_ID = new Map();
// Bumped whenever the collection changes (add/remove); caches keyed on the library
// (e.g. the history knowledge graph) compare this instead of LIBRARY.length.
let revision = 0;

function indexCase(raw) {
  const item = buildItem(raw);
  LIBRARY.push(item);
  LIBRARY_BY_ID.set(item.id, item);
  RAW_BY_ID.set(item.id, raw);
  revision += 1;
  return item;
}

for (const b of [...BUILDINGS]) indexCase(b);

export function libraryRevision() {
  return revision;
}

export function getRawCase(id) {
  return RAW_BY_ID.get(id) || null;
}

// Remove a case from the live library (index, raw map and the shared raw list).
// Returns the removed index item, or null when the id is unknown.
export function removeCase(id) {
  const item = LIBRARY_BY_ID.get(id);
  if (!item) return null;
  const idx = LIBRARY.indexOf(item);
  if (idx >= 0) LIBRARY.splice(idx, 1);
  LIBRARY_BY_ID.delete(id);
  RAW_BY_ID.delete(id);
  const bi = BUILDINGS.findIndex((b) => b.id === id);
  if (bi >= 0) BUILDINGS.splice(bi, 1);
  revision += 1;
  return item;
}

const CASE_ID_RE = /^[A-Z][0-9]{3}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const isText = (v) => typeof v === "string" && v.trim().length > 0;
const isKeyList = (list, map, min) => Array.isArray(list) && list.length >= min && list.every((k) => Object.prototype.hasOwnProperty.call(map, k));
// DATA-01: interior-space rules key off the ch15 chapter name.
const INTERIOR_CHAPTER = (CHAPTERS.find((c) => c.id === "ch15") || {}).name || "室內設計";

// Strict YYYY-MM-DD calendar check (Date.parse silently rolls 2026-02-30 over).
function isIsoCalendarDate(v) {
  const m = typeof v === "string" ? ISO_DATE_RE.exec(v) : null;
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1) return false;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return d <= days[mo - 1];
}

// Returns a human-readable problem string, or null when the record is valid.
export function validateCase(b) {
  if (!b || typeof b !== "object") return "Case record must be an object.";
  if (!isText(b.id) || !CASE_ID_RE.test(b.id)) return "id must look like A001.";
  for (const f of ["name", "en", "year", "country", "place", "arch", "desc", "descEn"]) {
    if (!isText(b[f])) return `Field "${f}" must be a non-empty string.`;
  }
  if (!Object.prototype.hasOwnProperty.call(TYPE_EN, b.type)) return `Unknown type "${b.type}".`;
  if (!Object.prototype.hasOwnProperty.call(PERIOD_EN, b.period)) return `Unknown period "${b.period}".`;
  if (!Object.prototype.hasOwnProperty.call(SCALE_EN, b.scale)) return `Unknown scale "${b.scale}".`;
  if (!Object.prototype.hasOwnProperty.call(REC_EN, b.rec)) return `Unknown rec "${b.rec}".`;
  if (!CHAPTERS.some((c) => c.name === b.chapter)) return `Unknown chapter "${b.chapter}".`;
  if (!isKeyList(b.mat, MATERIAL_EN, 1)) return "mat must list known materials.";
  if (!isKeyList(b.feat, FEATURE_EN, 2)) return "feat must list at least two known features.";
  if (!isKeyList(b.part, PART_EN, 1)) return "part must list known building parts.";
  if (!Number.isInteger(b.y0) || !Number.isInteger(b.y1) || b.y0 > b.y1) return "y0/y1 must be ordered integers (BCE negative).";
  if (!Number.isFinite(b.lat) || b.lat < -90 || b.lat > 90) return "lat out of range.";
  if (!Number.isFinite(b.lon) || b.lon < -180 || b.lon > 180) return "lon out of range.";
  for (const f of ["countryEn", "placeEn", "archEn"]) {
    if (b[f] !== undefined && !isText(b[f])) return `Field "${f}" must be a non-empty string when present.`;
  }
  // DATA-01 provenance fields.
  if (!isText(b.source) || b.source.length > 200) return 'Field "source" must be a non-empty string (data provenance).';
  if (!LICENSES.includes(b.license)) return `Unknown license "${b.license}".`;
  if (b.space_type !== undefined && !Object.prototype.hasOwnProperty.call(SPACE_TYPE_EN, b.space_type)) return `Unknown space_type "${b.space_type}".`;
  if (b.chapter === INTERIOR_CHAPTER && !isText(b.space_type)) return "space_type is required for interior cases.";
  if (b.finishes !== undefined && (!isKeyList(b.finishes, FINISH_EN, 1) || b.finishes.length > 8)) return "finishes must list one to eight known surface finishes.";
  if (b.colors !== undefined && (!Array.isArray(b.colors) || b.colors.length > 12 || !b.colors.every((c) => typeof c === "string" && COLOR_RE.test(c)))) return "colors must list up to twelve #RRGGBB hex values.";
  if (b.verified_by !== undefined && !isText(b.verified_by)) return 'Field "verified_by" must be a non-empty string when present.';
  if (b.verified_at !== undefined) {
    if (!isText(b.verified_by)) return "verified_at requires verified_by.";
    if (!isIsoCalendarDate(b.verified_at)) return "verified_at must be a valid YYYY-MM-DD date.";
  }
  return null;
}

export function addCase(record, { source = "manual" } = {}) {
  const problem = validateCase(record);
  if (problem) throw new HttpError(400, "INVALID_CASE", problem);
  if (RAW_BY_ID.has(record.id)) throw new HttpError(409, "CASE_EXISTS", `Case ${record.id} already exists.`);
  // DATA-01: "source" on the record now means data provenance, so the ingest
  // channel (manual/auto/admin) is stored under "ingest" instead.
  const frozen = Object.freeze({
    ...record,
    mat: Object.freeze([...record.mat]),
    feat: Object.freeze([...record.feat]),
    part: Object.freeze([...record.part]),
    ...(Array.isArray(record.finishes) ? { finishes: Object.freeze([...record.finishes]) } : {}),
    ...(Array.isArray(record.colors) ? { colors: Object.freeze([...record.colors]) } : {}),
    ingest: source
  });
  const item = indexCase(frozen);
  BUILDINGS.push(frozen);
  return item;
};

// DATA-01: fill provenance defaults on records that arrive without them (curated
// pool, restored custom cases) so validateCase's required source/license hold
// without editing stored records. Explicit values are never overwritten — an
// invalid explicit license still fails validation loudly.
// INT-04: resolve the effective color board for any raw record — editorial
// colors (when declared) win; otherwise the deterministic procedural palette
// behind the case illustration. The returned label lets UIs say which it is.
export function resolveColors(b) {
  if (Array.isArray(b && b.colors) && b.colors.length) {
    return { colors: [...b.colors], source: "editorial" };
  }
  return { colors: paletteColors(b), source: "procedural" };
}

export function withProvenanceDefaults(raw) {
  const rec = { ...(raw || {}) };
  if (!isText(rec.source)) rec.source = DEFAULT_SOURCE;
  if (rec.license === undefined || rec.license === null || rec.license === "") rec.license = DEFAULT_LICENSE;
  if (!isText(rec.space_type) && rec.chapter === INTERIOR_CHAPTER) {
    const derived = SPACE_TYPE_BY_TYPE[rec.type];
    if (derived) rec.space_type = derived;
  }
  return rec;
}

// ── tokenisation ───────────────────────────────────────────────────
const CJK_RE = /[一-鿿]/;
const STOP_LATIN = new Set(["the", "and", "of", "in", "a", "an", "with", "for", "to", "on", "by", "is", "are"]);

export function tokenize(q) {
  const text = toTrad(q).toLowerCase();
  const out = [];
  const seen = new Set();
  const push = (t, w) => {
    if (!t || seen.has(t)) return;
    seen.add(t);
    out.push({ t, w });
  };
  const runs = text.split(/[^一-鿿A-Za-z0-9]+/).filter(Boolean);
  for (const run of runs) {
    if (CJK_RE.test(run)) {
      for (const chunk of run.match(/[一-鿿]+|[a-z0-9]+/g) || []) {
        if (CJK_RE.test(chunk)) {
          if (chunk.length === 1) push(chunk, 0.8);
          else {
            push(chunk, 1.6);
            for (let i = 0; i < chunk.length - 1; i += 1) push(chunk.slice(i, i + 2), 1.0);
          }
        } else if (!STOP_LATIN.has(chunk)) {
          push(chunk, chunk.length >= 4 ? 1.4 : 1.0);
        }
      }
    } else if (!STOP_LATIN.has(run)) {
      push(run, run.length >= 4 ? 1.4 : 1.0);
    }
  }
  return out;
}

function scoreText(item, tokens) {
  if (!tokens.length) return 0;
  let raw = 0;
  let denom = 0;
  for (const { t, w } of tokens) {
    denom += w * 6.5;
    let hit = 0;
    if (item.doc.title.includes(t)) hit = 8;
    else if (item.doc.key.includes(t)) hit = 4.5;
    else if (item.doc.meta.includes(t)) hit = 3;
    else if (item.doc.body.includes(t)) hit = 1.2;
    raw += w * hit;
  }
  return denom > 0 ? Math.min(1, raw / denom) : 0;
}

// ── filters ────────────────────────────────────────────────────────
export function applyFilters(item, f = {}) {
  if (Array.isArray(f.types) && f.types.length && !f.types.includes(item.type)) return false;
  if (Array.isArray(f.materials) && f.materials.length && !f.materials.some((m) => item.materials.includes(m))) return false;
  if (f.mediaType && MEDIA_TYPES.includes(f.mediaType)) { /* all cases carry every media type */ }
  if (Number.isFinite(f.yearMin) && item.year < f.yearMin) return false;
  if (Number.isFinite(f.yearMax) && item.year > f.yearMax) return false;
  return true;
}

function excludeHit(item, excludeStr) {
  if (!excludeStr) return false;
  const terms = toTrad(excludeStr).toLowerCase().split(/[\s,，、;；]+/).filter((x) => x.length >= 1);
  if (!terms.length) return false;
  const all = `${item.doc.title} ${item.doc.key} ${item.doc.meta} ${item.doc.body}`;
  return terms.some((t) => all.includes(t));
}

// ── image / sketch similarity ──────────────────────────────────────
const DIM_W = [1.0, 1.0, 1.0, 1.1, 1.3, 1.2, 1.2, 1.2, 0.8, 0.4, 0.9, 0.8, 0.8, 0.8, 1.0];
const MEDIA_INDEX = { MediaPicture: 0, MediaPlan: 1, MediaRender: 2 };

function normalizeVec(v) {
  if (!Array.isArray(v)) return null;
  const out = [];
  for (let i = 0; i < 15; i += 1) {
    const n = Number(v[i]);
    if (!Number.isFinite(n)) return null;
    out.push(Math.max(0, Math.min(1, n)));
  }
  return out;
}

function imageSim(a, b) {
  let diff = 0, wsum = 0;
  for (let i = 0; i < 15; i += 1) {
    diff += DIM_W[i] * Math.abs(a[i] - b[i]);
    wsum += DIM_W[i];
  }
  const d = diff / wsum;
  return Math.max(0, Math.min(1, 1 - d * 1.25));
}

function bestImageScore(item, vec, allowedIdx) {
  let best = { sim: 0, idx: allowedIdx[0] ?? 0 };
  for (const idx of allowedIdx) {
    const sim = imageSim(vec, item.vectors[idx]);
    if (sim > best.sim) best = { sim, idx };
  }
  return { sim: best.sim, idx: best.idx, mediaType: MEDIA_TYPES[best.idx] };
}

function allowedIndices(mediaTypes, mode) {
  if (Array.isArray(mediaTypes) && mediaTypes.length) {
    const idxs = mediaTypes.map((m) => MEDIA_INDEX[m]).filter((n) => n !== undefined);
    if (idxs.length) return idxs;
  }
  if (mode === "sketch") return [1];
  if (mode === "render") return [2];
  return [0, 1, 2];
}

// ── public search API ──────────────────────────────────────────────
export function toResult(item, score, extra = {}) {
  const idx = extra.mediaIndex ?? 0;
  return {
    project_id: item.id, id: item.id,
    project_name: item.title, project_name_en: item.titleEn,
    score: Math.round(score * 1000) / 1000,
    similarity: Math.round(score * 100),
    year: item.year, year_label: item.yearLabel, year_label_en: item.yearLabelEn,
    architect: item.architect, architect_en: item.architectEn,
    location: item.location, location_en: item.locationEn,
    type: item.type, type_en: item.typeEn,
    materials: item.materials, materials_en: item.materialsEn,
    tags: item.tags, tags_en: item.tagsEn,
    space_type: item.spaceType, space_type_en: item.spaceTypeEn,
    finishes: item.finishes, finishes_en: item.finishesEn, colors: item.colors, colors_source: item.colorsSource,
    source: item.source, source_en: item.sourceEn, license: item.license,
    verified_by: item.verifiedBy, verified_at: item.verifiedAt,
    area: item.area,
    desc: item.desc, desc_en: item.descEn,
    media_type: extra.mediaType || MEDIA_TYPES[idx], media_index: idx,
    image_url: `/api/legacy/cases/${item.id}/image/${idx}`,
    thumb_url: `/api/legacy/cases/${item.id}/image/${extra.thumbIndex ?? idx}`
  };
}

export function searchText({ query, filters = {}, topK = 24 }) {
  const tokens = tokenize(query || "");
  const results = [];
  for (const item of LIBRARY) {
    if (!applyFilters(item, filters)) continue;
    if (excludeHit(item, filters.exclude || "")) continue;
    const s = tokens.length ? scoreText(item, tokens) : 0.35 * item.quality;
    if (tokens.length && s <= 0.02) continue;
    results.push(toResult(item, s, { mediaIndex: 0, thumbIndex: 0 }));
  }
  results.sort((a, b) => b.score - a.score || a.project_id.localeCompare(b.project_id));
  return { results: results.slice(0, topK), total: results.length, tokens: tokens.map((t) => t.t) };
}

export function searchImage({ features, filters = {}, topK = 24, mode = "photo" }) {
  const vec = normalizeVec(features);
  if (!vec) return { error: "INVALID_FEATURES" };
  const allowed = allowedIndices(filters.mediaTypes, mode);
  const results = [];
  for (const item of LIBRARY) {
    if (!applyFilters(item, filters)) continue;
    if (excludeHit(item, filters.exclude || "")) continue;
    const { sim, idx, mediaType } = bestImageScore(item, vec, allowed);
    results.push(toResult(item, sim, { mediaIndex: idx, thumbIndex: idx, mediaType }));
  }
  results.sort((a, b) => b.score - a.score || a.project_id.localeCompare(b.project_id));
  return { results: results.slice(0, topK), total: results.length };
}

export function searchCombined({ query = "", features = null, weights = {}, filters = {}, topK = 24, mode = "photo" }) {
  const wt = Number.isFinite(weights.text) ? weights.text : 0.6;
  const wi = Number.isFinite(weights.image) ? weights.image : 0.4;
  const tokens = tokenize(query || "");
  const vec = features ? normalizeVec(features) : null;
  const allowed = allowedIndices(filters.mediaTypes, mode);
  const sumW = (vec ? wt : 0) + (vec ? wi : 0) || 1;
  const results = [];
  for (const item of LIBRARY) {
    if (!applyFilters(item, filters)) continue;
    if (excludeHit(item, filters.exclude || "")) continue;
    const ts = tokens.length ? scoreText(item, tokens) : 0;
    const img = vec ? bestImageScore(item, vec, allowed) : { sim: 0, idx: 0, mediaType: MEDIA_TYPES[0] };
    let score;
    if (vec && tokens.length) score = (wt * ts + wi * img.sim) / sumW;
    else if (vec) score = img.sim;
    else score = tokens.length ? ts : 0.35 * item.quality;
    if (tokens.length && score < 0.04) continue;
    if (!tokens.length && !vec) score = 0.35 * item.quality;
    results.push(toResult(item, score, { mediaIndex: img.idx, thumbIndex: img.idx, mediaType: img.mediaType }));
  }
  results.sort((a, b) => b.score - a.score || a.project_id.localeCompare(b.project_id));
  return { results: results.slice(0, topK), total: results.length };
}

export function summarize(query, results, lang = "zh") {
  const top = (results || []).slice(0, 5);
  if (!top.length) {
    return lang === "en"
      ? "No sufficiently relevant cases were found in the local sample library. Try broader keywords or remove some filters."
      : "本地案例庫中沒有找到足夠相關的案例。可嘗試放寬關鍵詞或移除部分篩選條件。";
  }
  if (lang === "en") {
    const lines = [`Based on the local sample library, the cases most relevant to “${query || "your request"}” are:`, ""];
    top.forEach((r, i) => {
      lines.push(`${i + 1}. **${r.project_name_en}** (${r.year_label_en}, ${r.architect_en}, ${r.location_en}) — similarity ${r.similarity}%. ${r.desc_en} Key features: ${r.tags_en.slice(0, 4).join(", ")}. [Case ${i + 1}]`);
    });
    lines.push("", "Note: AI-generated content may contain errors — please verify before use.");
    return lines.join("\n");
  }
  const lines = [`根據本地案例庫，與「${query || "您的需求"}」最相關的案例包括：`, ""];
  top.forEach((r, i) => {
    lines.push(`${i + 1}. **${r.project_name}**（${r.year_label}，${r.architect}，${r.location}）— 相似度 ${r.similarity}%。${r.desc} 關鍵特徵：${r.tags.slice(0, 4).join("、")}。[案例${i + 1}]`);
  });
  lines.push("", "以上摘要由本地檢索結果自動整理，AI 生成內容可能存在誤差，請核實後使用。");
  return lines.join("\n");
}

export function libraryStats() {
  const byType = {}, byMaterial = {}, byTag = {}, byArchitect = {}, byChapter = {}, media = { MediaPicture: 0, MediaPlan: 0, MediaRender: 0 };
  let minYear = Infinity, maxYear = -Infinity;
  for (const it of LIBRARY) {
    byType[it.type] = (byType[it.type] || 0) + 1;
    byChapter[it.chapter] = (byChapter[it.chapter] || 0) + 1;
    it.materials.forEach((m) => { byMaterial[m] = (byMaterial[m] || 0) + 1; });
    it.tags.forEach((t) => { byTag[t] = (byTag[t] || 0) + 1; });
    const a = it.architectEn.split(/[、,，]/)[0].trim();
    byArchitect[a] = (byArchitect[a] || 0) + 1;
    minYear = Math.min(minYear, it.year); maxYear = Math.max(maxYear, it.year);
    it.mediaTypes.forEach((m) => { media[m] += 1; });
  }
  const top = (obj, n, enMap) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ name: k, nameEn: enMap ? (enMap[k] || k) : k, count: v }));
  return {
    projects: LIBRARY.length,
    images: LIBRARY.length * 3,
    media,
    yearRange: { min: minYear, max: maxYear },
    byType: top(byType, 20, TYPE_EN),
    byMaterial: top(byMaterial, 20, MATERIAL_EN),
    byTag: top(byTag, 16, FEATURE_EN),
    byArchitect: top(byArchitect, 10),
    byChapter: CHAPTERS.map((c) => ({ name: c.name, nameEn: c.en, count: byChapter[c.name] || 0 })).filter((c) => c.count > 0),
    textChunks: LIBRARY.length * 11
  };
}

export { MEDIA_TYPES, MEDIA_EN };
