// 知築經緯 · ArchWeave — curriculum knowledge graph and programme Q&A.
// Content: Feng Chia University School of Architecture (逢甲大學建築專業學院),
// 114 academic-year curricula of all five programmes, 145 faculty, 26 official
// introductions. The default programme (p01) stays owner-editable; edits flow in
// through courses-overrides.

import { PROGRAM, COURSE_LABELS } from "../data/courses.mjs";
import { COLLEGE, PROGRAMMES, COURSES_BY_PROGRAMME, INTROS, FACULTY } from "./fcu.mjs";
import { getCourses, getImportantCourses, getCourseMeta, coursesRevision } from "./courses-overrides.mjs";
import { toTrad } from "./library.mjs";

const CN_NUM = { 1: "一", 2: "二", 3: "三", 4: "四", 5: "五" };
const TERM_EN = { "上學期": "First semester", "下學期": "Second semester", "秋": "Fall", "春": "Spring", "暑期": "Summer" };

export const GRAPH_GROUPS = [
  { kind: "college", label: "學院", labelEn: "College", color: "#e8b84a" },
  { kind: "program", label: "學程", labelEn: "Programme", color: "#f2d16b" },
  { kind: "course", label: "課程", labelEn: "Courses", color: "#e0a83c" },
  { kind: "important", label: "重要課程", labelEn: "Key courses", color: "#e5674a" },
  { kind: "year", label: "學年", labelEn: "Year", color: "#8fd0c8" },
  { kind: "nature", label: "課程性質", labelEn: "Nature", color: "#7aa7d9" },
  { kind: "majorClass", label: "課程大類", labelEn: "Category", color: "#66c2a5" },
  { kind: "direction", label: "課程方向", labelEn: "Direction", color: "#b58ad9" },
  { kind: "type", label: "課程類型", labelEn: "Type", color: "#d9c45f" },
  { kind: "category", label: "課程類別", labelEn: "Class", color: "#e58fb1" },
  { kind: "track", label: "專業方向", labelEn: "Tracks", color: "#f08c5a" },
  { kind: "goal", label: "培養目標", labelEn: "Goals", color: "#9ccf6b" },
  { kind: "req", label: "畢業要求", labelEn: "Requirements", color: "#6fa8dc" },
  { kind: "faculty", label: "師資", labelEn: "Faculty", color: "#7fd1ae" },
  { kind: "intro", label: "學院介紹", labelEn: "Introductions", color: "#c79be8" }
];

export const EDGE_LABELS = {
  "學院": ["所屬學院", "College"], "層級": ["課程層級結構", "Hierarchy"], "同學期": ["同學期課程", "Same term"], "學習順序": ["課程學習順序", "Prerequisite"],
  "同系列": ["同系列課程", "Same series"], "重要": ["重要課程", "Key course"], "目標": ["支撐培養目標", "Programme goal"],
  "要求": ["支撐畢業要求", "Graduation requirement"], "方向": ["歸屬專業方向", "Track"], "師資": ["學院師資", "Faculty"], "介紹": ["學院介紹", "Introductions"]
};

// ── p01 course → track / goal / outcome heuristics (FCU goals & outcomes) ──
// Goals PEO1 知識傳授 g1, PEO2 專業訓練 g2, PEO3 思維創新 g3, PEO4 自我表現 g4,
// PEO5 協調合作 g5, PEO6 國際觀 g6.
function tracksFor(c) {
  const n = c.name;
  const t = [];
  if (c.majorClass === "設計課") t.push("t1");
  else if (c.majorClass === "實踐課") t.push(/建築設計實習|專業實習/.test(n) ? "t1" : "t4");
  else if (c.majorClass === "通識課") return [];
  else {
    if (c.direction === "人文類" || /人文|歷史|理論|思潮|心理|藝術|社會|文化/.test(n)) t.push("t2");
    if (c.direction === "工科類" || c.type === "技術類") t.push("t3");
    if (/環境|景觀|生態|都市|城鄉|敷地|住宅|計劃|規劃|療癒|植物|永續|淨零|氣候|地理|社會責任/.test(n)) t.push("t4");
  }
  if (!t.length) t.push(c.type === "技術類" ? "t3" : "t2");
  return [...new Set(t)];
}

function goalsFor(c) {
  const n = c.name;
  const g = [];
  if (c.majorClass === "理論課" || c.majorClass === "通識課") g.push("g1");
  if (c.majorClass === "設計課" || c.majorClass === "實踐課" || c.type === "技術類") g.push("g2");
  if (c.majorClass === "設計課" || /生成式|AI|機器學習|設計運算|數位|電腦輔助|專題|獨立研究|思潮|當代|創作|素描|多媒材|藝術|創新/.test(n)) g.push("g3");
  if (c.majorClass === "設計課" || /圖學|表現法|素描|寫作|計劃書|英語|設計表現|展演|藝術|媒體|模型/.test(n)) g.push("g4");
  if (c.majorClass === "設計課" || c.majorClass === "實踐課" || /倫理|社會責任|團隊|合作|參與|實習|專題/.test(n)) g.push("g5");
  if (c.majorClass === "通識課" || /永續|環境|景觀|生態|國際|海外|都市|城鄉|淨零|氣候|全球化|世界/.test(n)) g.push("g6");
  return [...new Set(g)];
}

// Outcomes A 建築設計 r1, B 環境規劃 r2, C 科技運用與統合 r3, D 歷史與理論 r4,
// E 作品展現 r5, F 溝通協調/團隊/倫理/社會責任 r6, G 全球趨勢與永續 r7.
function reqsFor(c) {
  const n = c.name;
  const r = [];
  if (c.majorClass === "設計課") { r.push("r1"); r.push("r2"); r.push("r5"); }
  if (/環境|景觀|生態|都市|城鄉|敷地|住宅|計劃|規劃|療癒|綠化|閒置|永續|淨零/.test(n)) r.push("r2");
  if (c.type === "技術類" || /結構|力學|設備|物理|構造|材料|BIM|電腦|AI|生成式|機器學習|運算|模擬|法規|施工圖|估價/.test(n)) r.push("r3");
  if (c.type === "人文類" || /史|理論|思潮|概論|人文|心理|社會|藝術|倫理|哲學|批評/.test(n)) r.push("r4");
  if (c.majorClass === "設計課" || /圖學|表現法|素描|多媒材|媒體|模型|展演|藝術|創作|設計表現/.test(n)) r.push("r5");
  if (c.majorClass === "設計課" || c.majorClass === "實踐課" || /倫理|法規|實習|社會責任|經營|實務|專題|團隊|溝通|英語/.test(n)) r.push("r6");
  if (c.majorClass === "通識課" || /永續|生態|環境|淨零|氣候|國際|海外|景觀|都市|綠|全球|地球/.test(n)) r.push("r7");
  return [...new Set(r)];
}

let cache = null;
let cacheRev = -1;

export function buildCourseGraph() {
  const rev = coursesRevision();
  if (cache && cacheRev === rev) return cache;
  const p01Courses = getCourses();
  const meta = getCourseMeta();
  const important = new Set(getImportantCourses());
  const nodes = new Map();
  const edges = [];
  const add = (id, label, labelEn, kind, extra = {}) => {
    if (!nodes.has(id)) nodes.set(id, { id, label, labelEn, kind, group: kind, degree: 0, ...extra });
  };

  // College hub
  add("college:fcu-arch", COLLEGE.name, COLLEGE.nameEn, "college", {
    meta: { id: COLLEGE.id, name: COLLEGE.name, nameEn: COLLEGE.nameEn, url: COLLEGE.url, tagline: COLLEGE.tagline, motto: COLLEGE.motto, dean: COLLEGE.dean, stats: COLLEGE.stats }
  });

  // Shared taxonomy nodes (course nature / class / direction / type / category)
  const groupKinds = [["nature", "natures"], ["majorClass", "majorClasses"], ["direction", "directions"], ["type", "types"], ["category", "categories"]];
  for (const [kind, metaKey] of groupKinds) {
    for (const v of meta[metaKey]) add(`${kind}:${v}`, v, (COURSE_LABELS[v] || [v])[0], kind);
  }
  add("important:key", "重要課程", "Key courses", "important");

  const courseNodeId = (pid, c) => (pid === "p01" ? `course:${c.id}` : `course:${pid}:${c.id}`);
  const yearNodeId = (pid, y) => (pid === "p01" ? `year:${y}` : `year:${pid}:${y}`);
  const goalNodeId = (pid, g) => (pid === "p01" ? `goal:${g.id}` : `goal:${pid}:${g.id}`);
  const reqNodeId = (pid, r) => (pid === "p01" ? `req:${r.id}` : `req:${pid}:${r.id}`);
  const trackNodeId = (pid, t) => (pid === "p01" ? `track:${t}` : `track:${pid}:${t}`);

  for (const p of PROGRAMMES) {
    const pid = p.id;
    const isDefault = pid === "p01";
    const list = isDefault ? p01Courses : COURSES_BY_PROGRAMME[pid];
    add(`program:${pid}`, p.name, p.nameEn, "program", {
      meta: { id: p.id, slug: p.slug, name: p.name, nameEn: p.nameEn, code: p.code, degree: p.degree, degreeEn: p.degreeEn, years: p.years, yearsLabel: p.yearsLabel, summary: p.summary, pageUrl: p.pageUrl, intro: p.intro, introEn: p.introEn }
    });
    edges.push({ source: `program:${pid}`, target: "college:fcu-arch", kind: "學院" });
    for (const g of p.goals) { add(goalNodeId(pid, g), g.name, g.en, "goal", { meta: { ...g, programme: pid } }); edges.push({ source: `program:${pid}`, target: goalNodeId(pid, g), kind: "層級" }); }
    for (const r of p.outcomes) { add(reqNodeId(pid, r), r.name, r.en, "req", { meta: { ...r, programme: pid } }); edges.push({ source: `program:${pid}`, target: reqNodeId(pid, r), kind: "層級" }); }
    for (const t of p.tracks || []) { const tid = trackNodeId(pid, t.id); add(tid, t.name, t.en, "track", { meta: { ...t, programme: pid } }); edges.push({ source: `program:${pid}`, target: tid, kind: "層級" }); }
    const years = isDefault ? meta.years : [...new Set(list.map((c) => c.year))].sort((a, b) => a - b);
    for (const y of years) add(yearNodeId(pid, y), `${CN_NUM[y]}年級`, `Year ${y}`, "year", { meta: { programme: pid, year: y } });

    for (const c of list) {
      const id = courseNodeId(pid, c);
      add(id, c.name, c.en, "course", {
        credits: c.credits, hours: c.hours, weekly: c.weekly, year: c.year, term: c.term, yearTerm: `${c.year}-${c.term}`,
        nature: c.nature, majorClass: c.majorClass, direction: c.direction, type: c.type, category: c.category, core: c.core, programme: pid
      });
      edges.push({ source: id, target: yearNodeId(pid, c.year), kind: "層級" });
      for (const [kind, field] of [["nature", c.nature], ["majorClass", c.majorClass], ["direction", c.direction], ["type", c.type], ["category", c.category]]) {
        edges.push({ source: id, target: `${kind}:${field}`, kind: "層級" });
      }
      if (isDefault) {
        for (const t of tracksFor(c)) edges.push({ source: id, target: trackNodeId(pid, t), kind: "方向" });
        for (const g of goalsFor(c)) edges.push({ source: id, target: `goal:${g}`, kind: "目標" });
        for (const r of reqsFor(c)) edges.push({ source: id, target: `req:${r}`, kind: "要求" });
        if (important.has(c.name)) edges.push({ source: "important:key", target: id, kind: "重要" });
      }
      for (const pre of c.prereq || []) edges.push({ source: id, target: courseNodeId(pid, { id: pre }), kind: "學習順序" });
    }
  }
  // same-term chains (default programme, matching the original graph)
  for (const y of meta.years) {
    for (const term of meta.terms) {
      const list = p01Courses.filter((c) => c.year === y && c.term === term);
      for (let i = 0; i < list.length - 1; i += 1) edges.push({ source: `course:${list[i].id}`, target: `course:${list[i + 1].id}`, kind: "同學期" });
    }
  }
  // same-series chains (every programme)
  for (const p of PROGRAMMES) {
    const pid = p.id;
    const list = pid === "p01" ? p01Courses : COURSES_BY_PROGRAMME[pid];
    const seriesMap = new Map();
    for (const c of list) {
      if (!c.series) continue;
      if (!seriesMap.has(c.series)) seriesMap.set(c.series, []);
      seriesMap.get(c.series).push(c);
    }
    for (const arr of seriesMap.values()) {
      for (let i = 0; i < arr.length - 1; i += 1) edges.push({ source: courseNodeId(pid, arr[i]), target: courseNodeId(pid, arr[i + 1]), kind: "同系列" });
    }
  }
  // faculty
  for (const f of FACULTY) {
    add(`faculty:${f.id}`, f.name, f.name, "faculty", {
      meta: { id: f.id, name: f.name, job: f.job, jobEn: f.jobEn, fullTime: f.fullTime, profileUrl: f.profileUrl, listExpertise: f.listExpertise, listEducation: f.listEducation, skills: f.skills.map((s) => s.zh), counts: f.counts }
    });
    edges.push({ source: `faculty:${f.id}`, target: "college:fcu-arch", kind: "師資" });
  }
  // official introductions (26 pages)
  for (const it of INTROS) {
    const id = `intro:${it.slug}`;
    add(id, it.title, it.titleEn, "intro", {
      meta: { id: it.id, slug: it.slug, title: it.title, titleEn: it.titleEn, url: it.url, category: it.category, categoryZh: it.categoryZh, categoryEn: it.categoryEn, summaryEn: it.summaryEn, programmes: it.programmes }
    });
    edges.push({ source: id, target: "college:fcu-arch", kind: "介紹" });
    for (const pid of it.programmes) edges.push({ source: id, target: `program:${pid}`, kind: "介紹" });
  }

  for (const e of edges) {
    const a = nodes.get(e.source), b = nodes.get(e.target);
    if (a) a.degree += 1;
    if (b) b.degree += 1;
  }
  const list = [...nodes.values()];
  const counts = {};
  for (const n of list) counts[n.kind] = (counts[n.kind] || 0) + 1;
  const edgeCounts = {};
  for (const e of edges) edgeCounts[e.kind] = (edgeCounts[e.kind] || 0) + 1;
  cache = { nodes: list, edges, counts, edgeCounts, groups: GRAPH_GROUPS, edgeLabels: EDGE_LABELS };
  cacheRev = rev;
  return cache;
}

export function totals() {
  const courses = getCourses();
  const meta = getCourseMeta();
  const sum = (arr) => arr.reduce((s, c) => s + c.credits, 0);
  const hours = courses.reduce((s, c) => s + c.hours, 0);
  const byNature = {};
  for (const n of meta.natures) byNature[n] = sum(courses.filter((c) => c.nature === n));
  const byCategory = {};
  for (const n of meta.categories) byCategory[n] = sum(courses.filter((c) => c.category === n));
  const practice = byCategory["集中實踐環節"] || 0;
  const total = sum(courses);
  return { total, hours, count: courses.length, byNature, byCategory, practice, practiceRatio: total ? Math.round((practice / total) * 1000) / 10 : 0 };
}

// Programme summaries derived from live data (used by coursesPayload and /api/programmes).
export function programmesWithTotals() {
  return PROGRAMMES.map((p) => {
    if (p.id !== "p01") return p;
    const courses = getCourses();
    const t = totals();
    return {
      ...p,
      summary: {
        ...p.summary,
        courses: t.count,
        required: { courses: courses.filter((c) => c.nature === "必修").length, credits: t.byNature["必修"] || 0 },
        elective: { courses: courses.filter((c) => c.nature === "選修").length, credits: t.byNature["選修"] || 0 },
        listedCredits: t.total, hours: t.hours,
        practiceCredits: t.practice, practiceCount: courses.filter((c) => c.category === "集中實踐環節").length,
        practiceRatio: t.practiceRatio
      },
      important: getImportantCourses()
    };
  });
}

export function coursesPayload() {
  const t = totals();
  const g = buildCourseGraph();
  return {
    program: { ...PROGRAM, totalCredits: t.total, hours: t.hours, practiceCredits: t.practice, practiceRatio: `${t.practiceRatio}%` },
    courses: getCourses(),
    meta: { ...getCourseMeta(), totals: t, labels: COURSE_LABELS },
    graph: g,
    programmes: programmesWithTotals(),
    college: COLLEGE
  };
}

// ── Q&A ────────────────────────────────────────────────────────────
function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

// Pick the course named in the question: exact Chinese name (longest first),
// then course code, then a boundary-aware English title match so that
// "Architectural Design III" never resolves to "Architectural Design I".
function findCourse(courses, qt, ql) {
  const byZh = [...courses].sort((a, b) => b.name.length - a.name.length).find((c) => qt.includes(c.name));
  if (byZh) return byZh;
  const byCode = courses.find((c) => c.code && ql.includes(c.code.toLowerCase()));
  if (byCode) return byCode;
  const byEn = [...courses].sort((a, b) => b.en.length - a.en.length);
  for (const c of byEn) {
    const en = String(c.en || "").toLowerCase();
    if (en.length < 3) continue;
    const re = new RegExp(`(?:^|[^a-z0-9])${escapeRe(en)}(?=$|[^a-z0-9])`);
    if (re.test(ql)) return c;
  }
  return null;
}

function courseRef(c) { return `course:${c.id}`; }
const labelEn = (v) => (COURSE_LABELS[v] || [v])[0];

function termZh(c) {
  if (c.term === "上學期" || c.term === "下學期") return `${CN_NUM[c.year]}年級${c.term}`;
  return `${CN_NUM[c.year]}年級${c.term === "暑期" ? "暑期" : c.term + "季"}`;
}

function lineOf(c, lang) {
  if (lang === "en") return `- **${c.en}** (${c.code}, ${c.credits} cr, Year ${c.year} ${TERM_EN[c.term] || c.term}, ${labelEn(c.nature)}) — ${c.descEn}`;
  return `- **${c.name}**（${c.code}，${c.credits} 學分，${termZh(c)}，${c.nature}）— ${c.desc}`;
}

function foot(lang) {
  return lang === "en"
    ? "\n\nSource: Feng Chia University School of Architecture, AY114 curriculum tables (official data, for study reference only; official announcements prevail). AI-generated content may contain errors — please verify."
    : "\n\n參考來源：逢甲大學建築專業學院 114 學年度課程科目表（官方資料，僅供學習參考；實際修課規定以校方公告為準）。AI 生成內容可能存在誤差，請核實後使用。";
}

export function answerCourseQuestion(question, lang = "zh", role = "student") {
  const qt = toTrad(String(question || "").trim());
  const ql = qt.toLowerCase();
  const wantsEn = lang === "en";
  if (!qt) return { success: false, error: "EMPTY_QUESTION" };

  // Out-of-scope detection for course Q&A
  const outOfScope = /天氣|氣溫|降雨|颱風|氣象|股票|匯率|新聞|電影|音樂|食譜|食物|菜單|購物|旅遊|機票|飯店|醫療|藥物|法律|合約|保險|稅務|銀行|貸款|投資|加密貨幣|區塊鏈|程式碼|程式設計|除錯|API|資料庫|SQL|伺服器|網路|設定|安裝|更新|帳號|密碼|登入|註冊/i.test(qt);
  if (outOfScope) {
    const hint = wantsEn
      ? "This question is outside the scope of the FCU Architecture curriculum. You can ask about courses, prerequisites, credits, or programme requirements — for example: \"What are the prerequisites of Architectural Design III?\" or \"How many credits for graduation?\""
      : "此問題超出課程範圍。您可以詢問課程、先修、學分或畢業要求 — 例如：「建築設計(三) 的先修課程是什麼？」或「畢業學分幾學分？」";
    return { success: true, answer: hint, related: [] };
  }
  const t = totals();
  const courses = getCourses();
  const meta = getCourseMeta();
  const c = findCourse(courses, qt, ql);
  const roleTag = role === "teacher" ? (wantsEn ? "\n\n_Teacher view: you may want to compare this with programme goals and graduation requirements._" : "\n\n_教師視角：可進一步對照培養目標與畢業要求，檢視課程的支撐關係。_") : "";

  // credit / programme summary
  if (/學分|畢業|總計|幾年|學制|學位|credits?|graduate/.test(qt + " " + ql) && !c) {
    const rules = PROGRAM.creditRules || {};
    const nat = meta.natures.map((n) => `${n} ${t.byNature[n]} 學分`).join("、");
    const practiceNames = courses.filter((x) => x.category === "集中實踐環節").map((x) => x.name);
    const lines = wantsEn ? [
      `### ${PROGRAM.name} (${PROGRAM.code}) at a glance`, "",
      `- **Length / degree**: ${PROGRAM.yearsEn}, ${PROGRAM.degreeEn}`,
      `- **Graduation credits (official rule)**: ${PROGRAM.gradCredits} credits — required ${rules.required}, electives at least ${rules.elective}, external electives at least ${rules.external}, general-education foundation ${rules.geFoundation}, general-education electives ${rules.geElective}`,
      `- **Curriculum table**: ${t.count} courses listed, ${t.total} credits in total (${t.hours} contact hours)`,
      `- **By nature**: ${meta.natures.map((n) => `${labelEn(n)} ${t.byNature[n]} cr`).join(", ")}`,
      `- **Intensive practice**: ${t.practice} credits (${t.practiceRatio}%) — ${practiceNames.join(", ") || "—"}`, "",
      "Ask me things like “What are the prerequisites of Architectural Design III?” or “Which courses are compulsory in Year 2?”"
    ] : [
      `### ${PROGRAM.name}（${PROGRAM.code}）課程規劃概覽`, "",
      `- **學制與學位**：${PROGRAM.years}，${PROGRAM.degree}`,
      `- **畢業學分（官方規定）**：${PROGRAM.gradCredits} 學分——本系必修 ${rules.required}、本系選修至少 ${rules.elective}、外系選修至少 ${rules.external}、通識基礎 ${rules.geFoundation}、通識選修 ${rules.geElective}`,
      `- **課程科目表**：共列 ${t.count} 門課程、${t.total} 學分（總學時 ${t.hours}）`,
      `- **按課程性質**：${nat}`,
      `- **集中實踐環節**：${t.practice} 學分，佔 ${t.practiceRatio}%（${practiceNames.join("、") || "—"}）`, "",
      "你可以繼續問我：「建築設計(三) 的先修課程是什麼？」「二年級有哪些必修課？」「介紹建築構造」"
    ];
    return { success: true, answer: lines.join("\n") + roleTag + foot(lang), related: ["program:p01", "goal:g1", "req:r1"] };
  }

  // prerequisites / next
  if (c && /先修|前修|需要先|prerequisite|pre-requisite|next|後修|後續|接下來/.test(qt + " " + ql)) {
    const pre = c.prereq.map((id) => courses.find((x) => x.id === id)).filter(Boolean);
    const isPre = /先修|前修|需要先|prerequisite|pre-requisite/.test(qt + " " + ql);
    const list = isPre ? pre : c.next;
    const lines = wantsEn ? [
      `${isPre ? "**Prerequisites**" : "**Follow-up courses**"} of **${c.en}** (${c.code}):`, "",
      ...(list.length ? list.map((x) => lineOf(x, "en")) : ["None — this course has no direct prerequisite in the AY114 curriculum table."])
    ] : [
      `**${c.name}**（${c.code}）的${isPre ? "先修課程" : "後續課程"}：`, "",
      ...(list.length ? list.map((x) => lineOf(x)) : ["無——本課程在 114 學年度課程科目表中沒有直接先修要求。"])
    ];
    return { success: true, answer: lines.join("\n") + roleTag + foot(lang), related: [courseRef(c), ...list.map(courseRef)] };
  }

  // list by nature / year
  const wantsList = /哪些課程|有什麼課|有什么课|列表|list|which courses|課程有哪些/.test(qt + " " + ql) || /必修|選修|compulsory|elective|required/.test(qt + " " + ql);
  if (!c && wantsList) {
    const yearMatch = qt.match(/([一二三四五1-5])年級|year\s*([1-5])/i);
    let year = null;
    if (yearMatch) {
      const yk = yearMatch[1] ? Object.keys(CN_NUM).find((k) => CN_NUM[k] === yearMatch[1]) : null;
      const yn = Number(yk || yearMatch[1] || yearMatch[2]);
      year = Number.isInteger(yn) && yn >= 1 && yn <= 5 ? yn : null;
    }
    const nature = /必修|compulsory|required/.test(qt + ql) ? "必修" : /選修|elective/.test(qt + ql) ? "選修" : null;
    let list = courses.filter((x) => (year ? x.year === year : true) && (nature ? x.nature === nature : true));
    if (!year && !nature) list = courses.slice(0, 12);
    const title = wantsEn
      ? `Courses${year ? ` in Year ${year}` : ""}${nature ? ` (${labelEn(nature)})` : ""}: ${list.length} found`
      : `${year ? CN_NUM[year] + "年級" : ""}${nature ? nature + "課" : "課程"}：共 ${list.length} 門`;
    const lines = [wantsEn ? `**${title}**` : `**${title}**`, "", ...list.slice(0, 30).map((x) => lineOf(x, lang))];
    const related = list.slice(0, 30).map(courseRef);
    if (year) related.push(`year:${year}`);
    if (nature) related.push(`nature:${nature}`);
    return { success: true, answer: lines.join("\n") + roleTag + foot(lang), related };
  }

  // course detail
  if (c) {
    const pre = c.prereq.map((id) => (courses.find((x) => x.id === id) || {}).name).filter(Boolean);
    const lines = wantsEn ? [
      `### ${c.en} (${c.name})`, "",
      `- **Code**: ${c.code} · **Credits**: ${c.credits} · **Hours**: ${c.hours} (weekly ${c.weekly})`,
      `- **Year / term**: Year ${c.year}, ${TERM_EN[c.term] || c.term}`, `- **Nature**: ${labelEn(c.nature)} · **Category**: ${labelEn(c.majorClass)} · **Direction**: ${labelEn(c.direction)} · **Type**: ${labelEn(c.type)}`,
      `- **Assessment**: ${c.assessment} · **Teaching team**: ${c.teacher}`, `- **Prerequisites**: ${pre.length ? pre.join(", ") : "None"}`,
      `- **Leads to**: ${c.next.length ? c.next.join(", ") : "—"}`, `- **Abilities**: ${c.abilities.length ? c.abilities.join(", ") : "—"}`, `- **Readings**: ${c.books.length ? c.books.join("; ") : "—"}`, "",
      c.descEn
    ] : [
      `### ${c.name}（${c.en}）`, "",
      `- **課程編號**：${c.code} · **學分**：${c.credits} · **學時**：${c.hours}（周學時 ${c.weekly}）`,
      `- **開課學期**：${termZh(c)}`,
      `- **課程性質**：${c.nature} · **課程大類**：${c.majorClass} · **課程方向**：${c.direction} · **課程類型**：${c.type} · **課程類別**：${c.category}`,
      `- **考核方式**：${c.assessment} · **授課教師**：${c.teacher}`,
      `- **先修課程**：${pre.length ? pre.join("、") : "無"}`, `- **後續課程**：${c.next.length ? c.next.join("、") : "—"}`,
      `- **能力培養**：${c.abilities.length ? c.abilities.join("、") : "—"}`, `- **教材及參考書目**：${c.books.length ? c.books.join("；") : "—"}`, "",
      c.desc
    ];
    return { success: true, answer: lines.join("\n") + roleTag + foot(lang), related: [courseRef(c), ...c.prereq.map((id) => `course:${id}`), ...c.next.map((nm) => { const x = courses.find((y) => y.name === nm); return x ? courseRef(x) : null; }).filter(Boolean)] };
  }

  // keyword search over courses
  const k = qt.replace(/有哪些|哪些|什麼|甚麼|課程|推薦|想學|關於|相關|的|是|嗎|呢|？|\?|which|courses?|about|related|to|are|is/gi, " ").trim();
  const keys = (k || qt).split(/\s+/).filter((w) => w.length >= 2);
  const scored = courses.map((x) => {
    const hay = `${x.name} ${x.en} ${x.desc} ${x.descEn} ${x.abilities.join(" ")} ${x.books.join(" ")} ${x.majorClass} ${x.direction} ${x.type}`.toLowerCase();
    const s = keys.reduce((acc, w) => acc + (hay.includes(w.toLowerCase()) ? (x.name.toLowerCase().includes(w.toLowerCase()) ? 3 : 1) : 0), 0);
    return { x, s };
  }).filter((o) => o.s > 0).sort((a, b) => b.s - a.s).slice(0, 8);
  if (scored.length) {
    const lines = wantsEn
      ? [`Here are the courses most related to “${k || qt}”:`, "", ...scored.map((o) => lineOf(o.x, "en"))]
      : [`與「${k || qt}」最相關的課程如下：`, "", ...scored.map((o) => lineOf(o.x))];
    return { success: true, answer: lines.join("\n") + roleTag + foot(lang), related: scored.map((o) => courseRef(o.x)) };
  }
  const lines = wantsEn
    ? ["I could not find a matching course or programme rule. Try asking about a course name (e.g. “Architectural Design III”, “Green Building”), prerequisites, credits, or compulsory courses by year."]
    : ["沒有找到相符的課程或課程規劃規則。可以嘗試詢問具體課程名稱（例如「建築設計(三)」、「中國建築史」）、先修課程、畢業學分，或某年級的必修課。"];
  return { success: true, answer: lines.join("\n") + roleTag + foot(lang), related: ["program:p01"] };
}
