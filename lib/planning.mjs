// 智能策劃 — planning assistant: brief analysis, keyword extraction, case retrieval,
// and a six-section concept brief generated from structured templates (zh-Hant / en).

import { PROGRAMS, SITES, GOALS, INTERIOR_PROGRAMS, INTERIOR_CONDITIONS, INTERIOR_INTENT } from "./planning-content.mjs";
import { LIBRARY, searchCombined, toTrad, toResult } from "./library.mjs";
import { clamp } from "./util.mjs";
import { estimateGfa, INTERIOR_TYPES } from "./floorplan.mjs";
import { estimateCost } from "./estimate.mjs";
import { costRatesPayload } from "./cost-rates.mjs";

function genericProgram(lang) {
  return {
    zh: "綜合建築", en: "general building", terms: ["複合功能", "公共空間", "彈性使用"], termsEn: ["mixed use", "public space", "flexible use"],
    funcs: [
      { zh: "主要使用空間", en: "Primary programme spaces", ratio: "55%" },
      { zh: "公共共享與交流空間", en: "Shared & social spaces", ratio: "20%" },
      { zh: "輔助服務與後勤", en: "Support & services", ratio: "15%" },
      { zh: "交通與設備空間", en: "Circulation & plant", ratio: "10%" }
    ],
    pointsZh: ["先釐清使用對象、使用時段與核心功能，再據以確定體量與流線組織。", "將公共性較強的功能布置於首層與主要人流界面，形成開放的共享空間。", "以結構模數與設備管井的秩序，為未來功能調整保留彈性。"],
    pointsEn: ["Clarify users, time patterns and core functions first, then derive massing and circulation.", "Place the most public functions on the ground floor and main frontages as open shared space.", "Use structural grids and service shafts to leave flexibility for future change."],
    risksZh: ["任務書中的面積、班級數或床位數等指標需與營運方確認。", "基地紅線、退界與出入口條件需以官方圖則覆核。"],
    risksEn: ["Confirm brief figures such as floor area or capacity with the operator.", "Verify plot boundaries, setbacks and access with official drawings."],
    adviceZh: "策劃階段最重要的是把模糊的需求轉化為可驗證的空間綱要。",
    adviceEn: "At briefing stage the key task is turning vague needs into a verifiable spatial brief."
  };
}

function detectProgram(text) {
  const lower = text.toLowerCase();
  let best = null, bestScore = 0;
  for (const [key, p] of Object.entries(PROGRAMS)) {
    let score = 0;
    for (const w of p.words) if (lower.includes(w.toLowerCase())) score += w.length >= 2 ? 2 : 1;
    if (p.zh && text.includes(p.zh)) score += 2;
    if (score > bestScore) { best = key; bestScore = score; }
  }
  return { key: best || "generic", score: bestScore };
}

// ASCII keywords must match whole words so "park" does not fire on "parking".
function hasKeyword(lower, w) {
  const lw = w.toLowerCase();
  if (/^[a-z0-9 -]+$/.test(lw)) return new RegExp(`(?<![a-z0-9])${lw}(?![a-z0-9])`).test(lower);
  return lower.includes(lw);
}

function detectSite(text) {
  const lower = text.toLowerCase();
  for (const [key, s] of Object.entries(SITES)) {
    if (key === "default") continue;
    if (s.words.some((w) => hasKeyword(lower, w))) return key;
  }
  return "default";
}

function detectGoals(text) {
  const lower = text.toLowerCase();
  const found = [];
  for (const [key, g] of Object.entries(GOALS)) {
    if (g.words.some((w) => lower.includes(w.toLowerCase()))) found.push(key);
  }
  return found;
}

function detectInteriorType(text) {
  const lower = text.toLowerCase();
  let best = null, bestScore = 0;
  for (const [key, p] of Object.entries(INTERIOR_PROGRAMS)) {
    let score = 0;
    for (const w of p.names) if (text.includes(w) || lower.includes(w.toLowerCase())) score += 5;
    for (const w of p.rooms) if (text.includes(w)) score += 2;
    for (const w of p.roomsEn) if (hasKeyword(lower, w)) score += 2;
    // Condition words ("邊間", "整層", "騎樓" …) are strong interior signals.
    const condOrder = { "residential-unit": ["corner", "mid"], "office-partition": ["full-floor", "partial"], storefront: ["arcade", "mall"] }[key] || [];
    for (const ck of condOrder) {
      const cond = INTERIOR_CONDITIONS[ck];
      if (cond && cond.words.some((w) => hasKeyword(lower, w))) score += 6;
    }
    if (score > bestScore) { best = key; bestScore = score; }
  }
  return best ? { key: best, score: bestScore } : { key: null, score: 0 };
}

function detectInteriorConditionKey(typeKey, text) {
  const lower = text.toLowerCase();
  const order = {
    "residential-unit": ["corner", "mid"],
    "office-partition": ["full-floor", "partial"],
    storefront: ["arcade", "mall"]
  }[typeKey] || [];
  for (const key of order) {
    const cond = INTERIOR_CONDITIONS[key];
    if (cond && cond.words.some((w) => hasKeyword(lower, w))) return key;
  }
  return null;
}

function parseScale(text) {
  const out = {};
  const classes = text.match(/(\d+)\s*個?\s*班/);
  if (classes) out.classes = Number(classes[1]);
  const area = text.match(/(\d[\d,]*)\s*(?:平方米|平方公尺|㎡|m2|m²)/i);
  if (area) out.area = Number(area[1].replace(/,/g, ""));
  return out;
}

export function analyzePrompt(prompt, lang = "zh") {
  const text = toTrad(String(prompt || "").trim());
  const intent = INTERIOR_INTENT.some((w) => hasKeyword(text.toLowerCase(), w));
  const interior = detectInteriorType(text);
  const prog = detectProgram(text);
  const siteKey = detectSite(text);
  const goalKeys = detectGoals(text);
  const scale = parseScale(text);
  const goals = goalKeys.map((k) => ({ key: k, ...GOALS[k] }));

  // INT-07: an interior signal wins over building-programme words. Building
  // words ("住宅社區", "學校" …) still win on ties so mixed briefs keep
  // their building reading while pure interior briefs route to interiors.
  const buildingStrong = prog.score >= 4 && prog.key !== "generic";
  if (interior.key && !buildingStrong && (interior.score >= 5 || intent || prog.key === "generic")) {
    const typeKey = interior.key;
    const condKey = detectInteriorConditionKey(typeKey, text);
    const program = INTERIOR_PROGRAMS[typeKey];
    const condition = condKey ? INTERIOR_CONDITIONS[condKey] : null;
    const keywords = lang === "en"
      ? [...new Set([program.en, ...program.termsEn, ...(condition ? [condition.en] : []), ...goals.map((g) => g.en)])]
      : [...new Set([program.zh, ...program.terms, ...(condition ? [condition.zh] : []), ...goals.map((g) => g.zh)])];
    const query = [text, program.zh, ...program.terms, ...(condition ? [condition.kwZh] : []), ...goals.map((g) => g.kwZh)].join(" ");
    return { prompt: text, lang, programKey: typeKey, program, siteKey: "default", site: SITES.default, goalKeys, goals, scale, keywords, query, interior: { typeKey, conditionKey: condKey, condition, intent } };
  }

  const program = prog.key === "generic" ? genericProgram(lang) : PROGRAMS[prog.key];
  const site = SITES[siteKey];
  const keywords = lang === "en"
    ? [...new Set([program.en, ...program.termsEn, site.en, ...goals.map((g) => g.en)])]
    : [...new Set([program.zh, ...program.terms, ...(siteKey !== "default" ? [site.zh] : []), ...goals.map((g) => g.zh)])];
  const query = [text, program.zh, ...program.terms, ...goals.map((g) => g.kwZh)].join(" ");
  return { prompt: text, lang, programKey: prog.key, program, siteKey, site, goalKeys, goals, scale, keywords, query, interior: null };
}

// Concept → metadata affinities used to rank library cases against a design brief.
const PROGRAM_TYPES = {
  school: ["教育建築"], library: ["文化建築"], culture: ["文化建築", "展覽建築", "公共建築"], housing: ["居住建築"],
  renewal: ["城市與聚落", "文化建築", "展覽建築"], exhibition: ["展覽建築", "文化建築"], generic: ["公共建築", "文化建築"],
  "residential-unit": ["住宅室內"], "office-partition": ["辦公室內"], storefront: ["商業室內", "展示室內"]
};
const GOAL_TAGS = {
  energy: ["自然採光", "玻璃幕牆", "膜材", "鋼結構", "桁架", "穹頂"],
  daylight: ["自然採光", "玻璃幕牆", "穹頂", "桁架", "中庭"],
  access: ["柱廊", "院落式", "對稱軸線"],
  heritage: ["斗拱", "木構架", "石砌", "院落式", "琉璃瓦"],
  safety: ["鋼結構", "桁架", "斗拱", "石砌"],
  smart: ["玻璃幕牆", "鋼結構", "摩天大樓", "桁架"]
};
const GOAL_BODY_WORDS = {
  energy: ["節能", "綠色", "永續", "通風", "被動", "自然採光", "隔熱"],
  daylight: ["自然採光", "天窗", "中庭", "通風", "光線", "天光"],
  access: ["無障礙", "坡道", "通用"],
  heritage: ["遺產", "保存", "修復", "再利用", "活化", "古蹟"],
  safety: ["抗震", "防震", "防火", "結構"],
  smart: ["智慧", "智能", "數字", "監測"]
};

function affinity(item, brief) {
  let rel = 0;
  const allowedTypes = PROGRAM_TYPES[brief.programKey] || PROGRAM_TYPES.generic;
  const typeIdx = allowedTypes.indexOf(item.type);
  if (typeIdx === 0) rel += 6; else if (typeIdx > 0) rel += 3.5;
  const hay = `${item.title} ${item.titleEn} ${item.tags.join(" ")} ${item.tagsEn.join(" ")} ${item.materials.join(" ")} ${item.desc} ${item.descEn} ${item.typeEn} ${item.periodEn}`.toLowerCase();
  for (const g of brief.goalKeys) {
    let hit = 0;
    for (const tag of GOAL_TAGS[g] || []) if (item.tags.includes(tag)) hit += 1.2;
    rel += Math.min(hit, 3.6);
    if ((GOAL_BODY_WORDS[g] || []).some((w) => item.desc.includes(w) || item.descEn.toLowerCase().includes(w))) rel += 1.2;
  }
  const termHit = (t) => t && t.length >= 2 && (item.tags.includes(t) || hay.includes(t.toLowerCase()));
  for (const term of [...brief.program.terms, ...brief.program.termsEn]) if (termHit(term)) rel += 1.6;
  if (brief.siteKey !== "default" && brief.site.words.some((w) => w.length >= 2 && item.descEn.toLowerCase().includes(w.toLowerCase()))) rel += 1;
  // INT-07: interior briefs prefer cases from the interior chapter; the
  // strong type bonus above only fires on the same interior type.
  if (brief.interior) {
    if (item.chapter === "室內設計") rel += 1.5;
    const cond = brief.interior.condition;
    if (cond && cond.kwZh && (item.desc.includes(cond.kwZh) || item.tags.includes(cond.kwZh))) rel += 1.2;
    if (cond && cond.kwEn && item.descEn.toLowerCase().includes(cond.kwEn)) rel += 0.8;
  }
  return rel;
}

export function retrieveCases(brief, topK = 5) {
  const textHit = searchCombined({ query: brief.query, topK: 30, filters: {} });
  const textScore = new Map(textHit.results.map((r) => [r.project_id, r.score]));
  const fallbackHit = searchCombined({ query: [brief.program.zh, ...brief.program.terms].join(" "), topK: 30, filters: {} });
  for (const r of fallbackHit.results) if (!textScore.has(r.project_id)) textScore.set(r.project_id, r.score * 0.85);
  const ranked = LIBRARY.map((item) => {
    const rel = affinity(item, brief);
    const sim = clamp(0.3 + rel * 0.045 + (textScore.get(item.id) || 0) * 0.35, 0, 0.97);
    return { item, rel, sim };
  }).filter((x) => x.rel > 0 || (textScore.get(x.item.id) || 0) > 0.08)
    .sort((a, b) => b.sim - a.sim || a.item.id.localeCompare(b.item.id))
    .slice(0, topK);
  return ranked.map(({ item, sim }) => toResult(item, sim, { mediaIndex: 0, thumbIndex: 0 }));
}

// ── INT-07 interior section builders ────────────────────────────────
function interiorDesignPointsZh(brief) {
  const { program, goals, prompt, scale, interior } = brief;
  const cond = interior && interior.condition;
  const L = [];
  L.push(`**項目類型**：室內設計（${program.zh}）`, `**空間條件**：${cond ? cond.zh : "未明確（依平面條件再行確認）"}`, `**核心訴求**：${goals.length ? goals.map((g) => g.zh).join("、") : "（未明確，以下按一般設計品質訴求考慮）"}`);
  if (scale.area) L.push(`**規模線索**：約 ${scale.area} 平方公尺`);
  L.push(`**原始描述**：「${prompt}」`, "");
  if (cond) L.push("### 1.1 空間條件", cond.adviceZh, "");
  L.push("### 1.2 功能與空間", program.adviceZh);
  program.pointsZh.forEach((p, i) => L.push(`${i + 1}. ${p}`));
  L.push("", "### 1.3 設計策略");
  goals.forEach((g) => L.push(`- **${g.zh}**：${g.adviceZh}`));
  L.push("- **空間組織**：以入口、主要使用空間與服務空間的梯度組織，避免穿越房間的動線，並讓主要空間獲得自然採光。");
  L.push("- **介面與收尾**：統一收邊、燈光與材料界面，確保長時間停留的舒適度與可維護性。");
  L.push("", "### 1.4 風險與注意事項");
  [...program.risksZh, "室內設計的面積、管線與消防要求需在施工前與物業、業主及主管部門確認。"].forEach((r) => L.push(`- ${r}`));
  return L.join("\n");
}

function interiorDesignPointsEn(brief) {
  const { program, goals, prompt, scale, interior } = brief;
  const cond = interior && interior.condition;
  const L = [];
  L.push(`**Project type**: Interior design (${program.en})`, `**Spatial condition**: ${cond ? cond.en : "not specified (to be confirmed against the floor plan)"}`, `**Key ambitions**: ${goals.length ? goals.map((g) => g.en).join("; ") : "(not specified — general design quality assumed)"}`);
  if (scale.area) L.push(`**Scale cues**: about ${scale.area} m²`);
  L.push(`**Original brief**: “${prompt}”`, "");
  if (cond) L.push("### 1.1 Spatial condition", cond.adviceEn, "");
  L.push("### 1.2 Programme and space", program.adviceEn);
  program.pointsEn.forEach((p, i) => L.push(`${i + 1}. ${p}`));
  L.push("", "### 1.3 Design strategies");
  goals.forEach((g) => L.push(`- **${g.en}**: ${g.adviceEn}`));
  L.push("- **Spatial organisation**: order entry, primary spaces and service spaces as a gradient, avoiding routes through rooms and giving primary spaces daylight.");
  L.push("- **Interfaces and detailing**: unify edges, lighting and material interfaces for long-stay comfort and maintainability.");
  L.push("", "### 1.4 Risks and cautions");
  [...program.risksEn, "Confirm interior areas, services and fire requirements with the owners, property management and authorities before construction."].forEach((r) => L.push(`- ${r}`));
  return L.join("\n");
}

function interiorProjectPlanZh(brief, cases) {
  const { program, goals, scale, interior } = brief;
  const cond = interior && interior.condition;
  const L = [];
  L.push("## 5.1 項目定位與願景");
  L.push(`本項目定位為以**${program.zh}**為主體的室內設計，${cond ? `空間條件為「${cond.zh}」` : "空間條件依平面再行確認"}，回應「${brief.prompt}」的核心訴求${goals.length ? "，並以" + goals.map((g) => g.zh).join("、") + "作為關鍵績效方向" : ""}。願景是讓室內成為使用者日常生活的容器，同時承載場所的尺度、採光與材料秩序。`);
  L.push("", "## 5.2 空間介面與動線策略");
  L.push(cond ? cond.adviceZh : "先確認平面條件（採光面、結構、管道與消防界面），再決定房間布局與動線。");
  L.push("- **動線**：入口直達主要使用空間，避免穿越臥室、辦公或後場；顧客、使用者與服務動線分離。");
  L.push("- **介面**：主要界面與街道／走廊保持開放，服務與後勤退入內側。");
  L.push("", "## 5.3 功能策劃與面積建議");
  if (scale.area) L.push(`- **規模控制**：以 ${scale.area} 平方公尺為目標面積，按下列比例分配各功能。`);
  L.push("", funcTable(brief), "");
  estimateLinesZh(brief).forEach((l) => L.push(l));
  marketLinesZh(brief).forEach((l) => L.push(l));
  L.push("", "## 5.4 空間與形式策略");
  program.pointsZh.forEach((p, i) => L.push(`${i + 1}. ${p}`));
  if (cases.length) L.push(`${program.pointsZh.length + 1}. 借鑑參考案例 ${cases.slice(0, 3).map((c, i) => `[案例${i + 1}]「${c.project_name}」（${c.tags.slice(0, 2).join("、")}）`).join("、")} 的空間手法，轉譯為適合本案面積與預算的策略。`);
  L.push("", "## 5.5 材料、構造與光環境");
  L.push("- **材料選擇**：優先採用耐久、低維護、可回收的面層；主要界面選用觸感與耐磨性兼備的材料。");
  goals.forEach((g) => L.push(`- **${g.zh}**：${g.adviceZh}`));
  if (!goals.length) L.push("- **環境策略**：確保主要使用空間獲得自然採光與可開啟通風，避免西曬與眩光，並以人工照明補足進深。");
  if (cases.length) L.push(`- **案例啟發**：${cases.slice(0, 2).map((c, i) => `[案例${i + 1}] 的「${c.tags.slice(0, 2).join("、")}」`).join("；")}可作為材料與構造選型的直接參照。`);
  L.push("", "## 5.6 實施步驟與風險管理");
  ["**現況調查（1–2 週）**：測量、結構與管線確認，確認面積任務書與消防界面。", "**布局比選（2–3 週）**：發展 2–3 個平面方案，完成面積表與初步造價估算。", "**深化設計（4–6 週）**：完成平立面、節點、燈光與設備協調，並通過法規檢核。", "**施工配合**：建立材料樣板與施工節點清單，重點跟蹤防水、隔音與機電介面。"].forEach((s) => L.push(`- ${s}`));
  L.push("", "**風險管理**：");
  [...program.risksZh, `預算超支風險：在方案階段以 5.3 節概念估價設定單方造價上限（NT$ ${fmtNtd(estimateFor(brief).unitRate)}／m²），並預留 10% 預備費（約 NT$ ${fmtNtd(Math.round(estimateFor(brief).total * 0.1))}）。`].forEach((r) => L.push(`- ${r}`));
  return L.join("\n");
}

function interiorProjectPlanEn(brief, cases) {
  const { program, goals, scale, interior } = brief;
  const cond = interior && interior.condition;
  const L = [];
  L.push("## 5.1 Positioning and vision");
  L.push(`The project is positioned as an interior design centred on ${program.en}${cond ? ` under the condition “${cond.en}”` : ""}, responding to the brief “${brief.prompt}”${goals.length ? `, with ${goals.map((g) => g.en).join(" and ")} as key performance directions` : ""}. The vision is an interior that holds everyday life while carrying the place's scale, daylight and material order.`);
  L.push("", "## 5.2 Interface and circulation strategy");
  L.push(cond ? cond.adviceEn : "Confirm the plan condition first (daylight faces, structure, shafts and fire interfaces), then fix the layout and routes.");
  L.push("- **Circulation**: enter directly into primary spaces, avoiding routes through bedrooms, offices or stockrooms; separate customer, user and service routes.");
  L.push("- **Edges**: keep main frontages open to the street or corridor; tuck services and back-of-house inside.");
  L.push("", "## 5.3 Programme and indicative areas");
  if (scale.area) L.push(`- **Area target**: allocate the ${scale.area} m² target according to the shares below.`);
  L.push("", funcTable(brief), "");
  estimateLinesEn(brief).forEach((l) => L.push(l));
  marketLinesEn(brief).forEach((l) => L.push(l));
  L.push("", "## 5.4 Spatial and formal strategies");
  program.pointsEn.forEach((p, i) => L.push(`${i + 1}. ${p}`));
  if (cases.length) L.push(`${program.pointsEn.length + 1}. Translate spatial tactics from ${cases.slice(0, 3).map((c, i) => `[Case ${i + 1}] ${c.project_name_en} (${c.tags_en.slice(0, 2).join(", ")})`).join(", ")} to this project's area and budget.`);
  L.push("", "## 5.5 Materials, construction and light environment");
  L.push("- **Materials**: prefer durable, low-maintenance, recyclable finishes; choose surfaces that balance touch and wear for main interfaces.");
  goals.forEach((g) => L.push(`- **${g.en}**: ${g.adviceEn}`));
  if (!goals.length) L.push("- **Environment**: give primary spaces daylight and openable ventilation, avoid west sun and glare, and supplement deep areas with artificial light.");
  if (cases.length) L.push(`- **Case lessons**: ${cases.slice(0, 2).map((c, i) => `[Case ${i + 1}] ${c.tags_en.slice(0, 2).join(" and ")}`).join("; ")} can serve as direct references for material and construction choices.`);
  L.push("", "## 5.6 Implementation steps and risk management");
  ["**Site survey (1–2 weeks)**: measure, confirm structure and services, and settle the area brief and fire interfaces.", "**Layout options (2–3 weeks)**: develop 2–3 plan options with an area schedule and preliminary cost estimate.", "**Design development (4–6 weeks)**: plans, elevations, details, lighting and MEP coordination with code checks.", "**Construction support**: establish material samples and a detail list; track waterproofing, acoustic separation and MEP interfaces."].forEach((s) => L.push(`- ${s}`));
  L.push("", "**Risk management**:");
  [...program.risksEn, `Budget overrun: cap the unit cost at scheme stage using the section 5.3 estimate (NT$ ${fmtNtd(estimateFor(brief).unitRate)}/m²) and hold a 10% contingency (approx. NT$ ${fmtNtd(Math.round(estimateFor(brief).total * 0.1))}).`].forEach((r) => L.push(`- ${r}`));
  return L.join("\n");
}

// ── section builders ───────────────────────────────────────────────
function scaleLine(brief) {
  const parts = [];
  if (brief.scale.classes) parts.push(brief.lang === "en" ? `${brief.scale.classes} classes` : `${brief.scale.classes} 個班級`);
  if (brief.scale.area) parts.push(brief.lang === "en" ? `about ${brief.scale.area} m²` : `約 ${brief.scale.area} 平方公尺`);
  return parts.join(brief.lang === "en" ? ", " : "、");
}

function designPointsZh(brief) {
  const { program, site, goals, prompt, scale } = brief;
  const L = [];
  L.push(`**項目類型**：${program.zh}`, `**場地條件**：${site.zh}`, `**核心訴求**：${goals.length ? goals.map((g) => g.zh).join("、") : "（未明確，以下按一般設計品質訴求考慮）"}`);
  if (scale.classes || scale.area) L.push(`**規模線索**：${scaleLine(brief)}`);
  L.push(`**原始描述**：「${prompt}」`, "");
  L.push("### 1.1 場地與環境", site.adviceZh, "");
  L.push("### 1.2 功能與空間", program.adviceZh);
  program.pointsZh.forEach((p, i) => L.push(`${i + 1}. ${p}`));
  L.push("", "### 1.3 設計策略");
  (goals.length ? goals : []).forEach((g) => L.push(`- **${g.zh}**：${g.adviceZh}`));
  L.push("- **空間組織**：以清晰的公共—半公共—私密層次組織空間，讓主要使用空間獲得良好朝向、採光與通風。");
  L.push("- **流線與介面**：區分使用者流線、服務流線與緊急疏散流線；首層界面儘量開放並回應街道或自然地景。");
  L.push("", "### 1.4 風險與注意事項");
  [...program.risksZh, "策劃階段的面積指標與規範要求需在方案設計前與業主及主管部門確認。"].forEach((r) => L.push(`- ${r}`));
  return L.join("\n");
}

function designPointsEn(brief) {
  const { program, site, goals, prompt, scale } = brief;
  const L = [];
  L.push(`**Project type**: ${program.en}`, `**Site**: ${site.en}`, `**Key ambitions**: ${goals.length ? goals.map((g) => g.en).join("; ") : "(not specified — general design quality assumed)"}`);
  if (scale.classes || scale.area) L.push(`**Scale cues**: ${scaleLine(brief)}`);
  L.push(`**Original brief**: “${prompt}”`, "");
  L.push("### 1.1 Site and context", site.adviceEn, "");
  L.push("### 1.2 Programme and space", program.adviceEn);
  program.pointsEn.forEach((p, i) => L.push(`${i + 1}. ${p}`));
  L.push("", "### 1.3 Design strategies");
  goals.forEach((g) => L.push(`- **${g.en}**: ${g.adviceEn}`));
  L.push("- **Spatial organisation**: organise public, semi-public and private layers clearly so primary spaces gain good orientation, daylight and ventilation.");
  L.push("- **Circulation and edges**: separate user, service and emergency routes; keep ground-floor edges open to the street or landscape.");
  L.push("", "### 1.4 Risks and cautions");
  [...program.risksEn, "Area targets and code requirements must be confirmed with the client and authorities before schematic design."].forEach((r) => L.push(`- ${r}`));
  return L.join("\n");
}

function caseDetail(r, i, lang) {
  const img = `/api/legacy/cases/${r.project_id}/image/0`;
  if (lang === "en") {
    return [
      `### [Case ${i + 1}] ${r.project_name_en} (${r.project_name})`, "",
      `- **Date / architect / location**: ${r.year_label_en} · ${r.architect_en} · ${r.location_en}`,
      `- **Type / materials**: ${r.type_en} · ${r.materials_en.join(", ")}`,
      `- **Design features**: ${r.tags_en.slice(0, 6).join(", ")}`,
      `- **What to borrow**: ${r.desc_en} Consider how its ${r.tags_en.slice(0, 2).join(" and ")} could inform the project's spatial and environmental strategy.`,
      `- **Thumbnail**: ![${r.project_name_en}](${img})`
    ].join("\n");
  }
  return [
    `### [案例${i + 1}] ${r.project_name}（${r.project_name_en}）`, "",
    `- **年代／建築師／地點**：${r.year_label} · ${r.architect} · ${r.location}`,
    `- **類型／材料**：${r.type} · ${r.materials.join("、")}`,
    `- **設計特徵**：${r.tags.slice(0, 6).join("、")}`,
    `- **可借鑑之處**：${r.desc} 可思考其「${r.tags.slice(0, 2).join("、")}」手法如何回應本案的空間與環境訴求。`,
    `- **縮圖**：![${r.project_name}](${img})`
  ].join("\n");
}

// EST-01: concept estimate lines quoted in section 5.3 of every brief —
// same assumptions as the standalone /estimate tool and the JSON endpoint.
function estimateFor(brief) {
  return estimateCost({
    programKey: brief.programKey,
    area: brief.scale && brief.scale.area,
    classes: brief.scale && brief.scale.classes,
    quality: "standard",
    siteKey: brief.siteKey
  });
}

function fmtNtd(n) {
  return Math.round(Number(n) || 0).toLocaleString("en-US");
}

function estimateLinesZh(brief) {
  const e = estimateFor(brief);
  const lines = [
    `- **概念造價估算（示意）**：樓地板 ${fmtNtd(e.area)} m² × 單方造價 NT$ ${fmtNtd(e.unitRate)}／m²（NT$ ${fmtNtd(e.perPing)}／坪）≈ **NT$ ${fmtNtd(e.total)}**（約 NT$ ${fmtNtd(Math.round(e.total / 10000))} 萬元），合理區間 NT$ ${fmtNtd(e.range.low)} – ${fmtNtd(e.range.high)}（±15%，未含土地與稅費）。`
  ];
  const top = [...e.breakdown].filter((b) => b.amount > 0).sort((a, b) => b.amount - a.amount).slice(0, 3);
  if (top.length) {
    lines.push(`- **分項占比（前三）**：${top.map((b) => `${b.zh} ${Math.round(b.share * 100)}%（NT$ ${fmtNtd(b.amount)}）`).join("、")}。`);
  }
  lines.push("- **預備費**：上表已含 10% 概念預備費概念，實際造價應由承包商依圖說比價確認；詳見 /estimate 工具。");
  return lines;
}

function estimateLinesEn(brief) {
  const e = estimateFor(brief);
  const lines = [
    `- **Concept cost estimate (indicative)**: ${fmtNtd(e.area)} m² × NT$ ${fmtNtd(e.unitRate)}/m² (NT$ ${fmtNtd(e.perPing)}/ping) ≈ **NT$ ${fmtNtd(e.total)}**, plausible range NT$ ${fmtNtd(e.range.low)} – ${fmtNtd(e.range.high)} (±15%, excluding land and taxes).`
  ];
  const top = [...e.breakdown].filter((b) => b.amount > 0).sort((a, b) => b.amount - a.amount).slice(0, 3);
  if (top.length) {
    lines.push(`- **Largest cost shares**: ${top.map((b) => `${b.en} ${Math.round(b.share * 100)}% (NT$ ${fmtNtd(b.amount)})`).join(", ")}.`);
  }
  lines.push("- **Contingency**: the figure already carries a conceptual contingency; confirm final costs by contractor quotation against drawings — see the /estimate tool.");
  return lines;
}

// Market-rate excerpt for section 5.3: eight commonly-quoted items per scope,
// read live from the owner-editable cost-rates table so briefs follow edits.
const MARKET_PICKS = Object.freeze({
  building: ["st-21", "st-27", "st-16", "st-19", "me-01", "me-02", "me-03", "fi-52"],
  interior: ["fi-50", "fi-52", "fi-56", "fi-59", "fi-60", "fi-25", "fi-21", "me-03"]
});

function marketPickRows(scope) {
  const payload = costRatesPayload();
  const ids = MARKET_PICKS[scope] || MARKET_PICKS.building;
  const byId = new Map();
  for (const s of payload.sections) for (const it of s.items) byId.set(it.id, it);
  return { meta: payload.meta, rows: ids.map((id) => byId.get(id)).filter(Boolean) };
}

function marketLinesZh(brief) {
  const { meta, rows } = marketPickRows(brief.interior ? "interior" : "building");
  if (!rows.length) return [];
  return [
    `- **市場行情參考（節錄）**：${meta.labelZh}，資料日期 ${meta.published}，${meta.sourceZh}；僅供比價參考、非報價。完整 115 項見 \`/estimate\` 頁「工程市場行情參考」，或[下載完整行情表 CSV](/api/costs/rates.csv)（UTF-8，Excel 可直接開啟）。`,
    "",
    `| 項目 | 單位 | 上季（${meta.prevLabelZh}） | 本季 |`,
    "| --- | --- | --- | --- |",
    ...rows.map((r) => `| ${r.name} | ${r.unit} | ${r.previous} | **${r.current}** |`)
  ];
}

function marketLinesEn(brief) {
  const { meta, rows } = marketPickRows(brief.interior ? "interior" : "building");
  if (!rows.length) return [];
  return [
    `- **Market-rate reference (excerpt)**: ${meta.labelEn}, survey ${meta.published}, ${meta.sourceEn}; for comparison only, not a quotation. The full 115-item table is on the \`/estimate\` page, or [download the full rates CSV](/api/costs/rates.csv) (UTF-8, opens directly in Excel).`,
    "",
    `| Item | Unit | Previous (${meta.prevLabelEn}) | Current |`,
    "| --- | --- | --- | --- |",
    ...rows.map((r) => `| ${r.name} | ${r.unit} | ${r.previous} | **${r.current}** |`)
  ];
}

function funcTable(brief) {
  const { program, lang } = brief;
  const head = lang === "en" ? ["Programme", "Indicative share"] : ["功能分區", "建議比例"];
  // Interior programmes borrow their room ratios from INTERIOR_TYPES.
  const funcs = program.funcs || (INTERIOR_TYPES[brief.programKey] || {}).rooms || [];
  const rows = funcs.map((f) => `| ${lang === "en" ? f.en : f.zh} | ${f.ratio} |`);
  return [`| ${head[0]} | ${head[1]} |`, "| --- | --- |", ...rows].join("\n");
}

function projectPlanZh(brief, cases) {
  const { program, site, goals, siteKey, scale } = brief;
  const L = [];
  L.push("## 5.1 項目定位與願景");
  L.push(`本項目定位為以**${program.zh}**為主體的${siteKey === "default" ? "綜合性建築" : site.zh + "示範項目"}，回應「${brief.prompt}」的核心訴求${goals.length ? "，並以" + goals.map((g) => g.zh).join("、") + "作為關鍵績效方向" : ""}。願景是讓建築成為使用者日常生活的容器，同時成為場地公共生活與環境品質的提升者。`);
  L.push("", "## 5.2 場地策略");
  L.push(site.adviceZh);
  L.push("- **出入口**：主要人行入口面向人流來向並設置前場緩衝；車行與服務入口設於次要道路，實現人車分流。");
  L.push("- **開放空間**：以中央庭院或退讓廣場作為空間核心，串聯各主要功能並承擔集散、休憩與活動功能。");
  L.push("", "## 5.3 功能策劃與面積建議");
  if (scale.classes) L.push(`- **規模換算**：${scale.classes} 個班級，按每班約 60–70 平方公尺教學空間估算，普通教室約 ${Math.round(scale.classes * 65)} 平方公尺，加上專用教室、公共與後勤空間，總樓地板面積約 ${Math.round(scale.classes * 65 / 0.45 / 100) * 100} 平方公尺（示意，需依任務書覆核）。`);
  if (scale.area) L.push(`- **規模控制**：以 ${scale.area} 平方公尺總樓地板面積為上限，按下列比例分配各功能。`);
  L.push("", funcTable(brief), "");
  estimateLinesZh(brief).forEach((l) => L.push(l));
  marketLinesZh(brief).forEach((l) => L.push(l));
  L.push("## 5.4 空間與形式策略");
  program.pointsZh.forEach((p, i) => L.push(`${i + 1}. ${p}`));
  if (cases.length) L.push(`${program.pointsZh.length + 1}. 借鑑參考案例 ${cases.slice(0, 3).map((c, i) => `[案例${i + 1}]「${c.project_name}」（${c.tags.slice(0, 2).join("、")}）`).join("、")} 的空間手法，轉譯為適合本案尺度與預算的策略。`);
  L.push("", "## 5.5 材料、構造與永續設計");
  L.push(`- **材料選擇**：優先採用當地基準材料與可回收、低蘊含碳的材料；主要公共界面選用耐久且易維護的面層。`);
  goals.forEach((g) => L.push(`- **${g.zh}**：${g.adviceZh}`));
  if (!goals.length) L.push("- **環境策略**：確保主要使用空間獲得自然採光與可開啟通風窗，外遮陽與保溫隔熱並重，設備系統選擇高效機型。");
  if (cases.length) L.push(`- **案例啟發**：${cases.slice(0, 2).map((c, i) => `[案例${i + 1}] 的「${c.tags.slice(0, 2).join("、")}」`).join("；")}可作為材料與構造選型的直接參照。`);
  L.push("", "## 5.6 實施步驟與風險管理");
  ["**前期調研（2–4 週）**：完成基地調查、使用者訪談與規範梳理，確認面積任務書。", "**概念與方案（4–6 週）**：發展 2–3 個布局比選方案，完成體量、流線與初步造價估算。", "**深化設計（8–12 週）**：完成平立剖、構造節點、設備與結構協調，並通過法規檢核。", "**招標與施工配合**：建立材料樣板與施工節點清單，重點跟蹤防水、保溫與機電介面。"].forEach((s) => L.push(`- ${s}`));
  L.push("", "**風險管理**：");
  [...program.risksZh, `預算超支風險：在方案階段以 5.3 節概念估價設定單方造價上限（NT$ ${fmtNtd(estimateFor(brief).unitRate)}／m²），並預留 10% 預備費（約 NT$ ${fmtNtd(Math.round(estimateFor(brief).total * 0.1))}）。`].forEach((r) => L.push(`- ${r}`));
  return L.join("\n");
}

function projectPlanEn(brief, cases) {
  const { program, site, goals, siteKey, scale } = brief;
  const L = [];
  L.push("## 5.1 Positioning and vision");
  L.push(`The project is positioned as a ${program.en}${siteKey === "default" ? "" : ` in a ${site.en} setting`} responding to the brief “${brief.prompt}”${goals.length ? `, with ${goals.map((g) => g.en).join(" and ")} as key performance directions` : ""}. The vision is a building that holds everyday life while improving public life and environmental quality on the site.`);
  L.push("", "## 5.2 Site strategy");
  L.push(site.adviceEn);
  L.push("- **Access**: face the main pedestrian entrance to approaching flows with a forecourt buffer; put vehicles and servicing on a secondary road to separate people and cars.");
  L.push("- **Open space**: use a central courtyard or set-back square as the spatial core linking main functions and hosting gathering, rest and events.");
  L.push("", "## 5.3 Programme and indicative areas");
  if (scale.classes) L.push(`- **Scale conversion**: ${scale.classes} classes × approx. 65 m² of general teaching space gives about ${Math.round(scale.classes * 65)} m²; adding specialist, shared and support areas yields a gross floor area of roughly ${estimateGfa(scale.classes)} m² (indicative — verify against the brief).`);
  if (scale.area) L.push(`- **Area ceiling**: allocate the ${scale.area} m² gross floor area according to the shares below.`);
  L.push("", funcTable(brief), "");
  estimateLinesEn(brief).forEach((l) => L.push(l));
  marketLinesEn(brief).forEach((l) => L.push(l));
  L.push("## 5.4 Spatial and formal strategies");
  program.pointsEn.forEach((p, i) => L.push(`${i + 1}. ${p}`));
  if (cases.length) L.push(`${program.pointsEn.length + 1}. Translate spatial tactics from ${cases.slice(0, 3).map((c, i) => `[Case ${i + 1}] ${c.project_name_en} (${c.tags_en.slice(0, 2).join(", ")})`).join(", ")} to this project's scale and budget.`);
  L.push("", "## 5.5 Materials, construction and sustainability");
  L.push("- **Materials**: prefer local, recyclable, low-embodied-carbon materials; choose durable, low-maintenance finishes for major public surfaces.");
  goals.forEach((g) => L.push(`- **${g.en}**: ${g.adviceEn}`));
  if (!goals.length) L.push("- **Environment**: give primary spaces daylight and openable windows for ventilation; combine external shading with insulation and efficient plant.");
  if (cases.length) L.push(`- **Case lessons**: ${cases.slice(0, 2).map((c, i) => `[Case ${i + 1}] ${c.tags_en.slice(0, 2).join(" and ")}`).join("; ")} can serve as direct references for material and construction choices.`);
  L.push("", "## 5.6 Implementation steps and risk management");
  ["**Pre-design research (2–4 weeks)**: site survey, user interviews and code review; confirm the area brief.", "**Concept and scheme (4–6 weeks)**: develop 2–3 layout options with massing, circulation and preliminary cost estimate.", "**Design development (8–12 weeks)**: plans, sections, elevations, details and MEP/structure coordination with code checks.", "**Tender and construction support**: establish material samples and a detail list; track waterproofing, insulation and MEP interfaces."].forEach((s) => L.push(`- ${s}`));
  L.push("", "**Risk management**:");
  [...program.risksEn, `Budget overrun: cap the unit cost at scheme stage using the section 5.3 estimate (NT$ ${fmtNtd(estimateFor(brief).unitRate)}/m²) and hold a 10% contingency (approx. NT$ ${fmtNtd(Math.round(estimateFor(brief).total * 0.1))}).`].forEach((r) => L.push(`- ${r}`));
  return L.join("\n");
}

export function buildDocument(brief, cases, { mode = "new", instruction = "", concise = false } = {}) {
  const en = brief.lang === "en";
  const isInterior = !!brief.interior;
  const top = cases.slice(0, concise ? 3 : 5);
  const L = [];
  L.push(en ? "# Concept Planning Brief" : "# 概念策劃書", "");
  if (mode === "refine" && instruction) L.push(en ? `> **Revision focus**: ${instruction}` : `> **深化修訂方向**：${instruction}`, "");
  if (concise) L.push(en ? "> Condensed executive version of the planning brief." : "> 本文件為策劃書的精要總結版，保留核心結論與優先參考案例。", "");
  const designPoints = isInterior ? (en ? interiorDesignPointsEn(brief) : interiorDesignPointsZh(brief)) : (en ? designPointsEn(brief) : designPointsZh(brief));
  L.push(en ? "# 1. Design brief analysis" : "# 1. 設計要點分析", designPoints, "");
  L.push(en ? "# 2. Keywords" : "# 2. 關鍵詞", ...brief.keywords.map((k) => `- \`${k}\``), "");
  L.push(en ? "# 3. Reference case links" : "# 3. 參考案例連結");
  if (!top.length) L.push(en ? "- No strongly matching cases were found; consider broadening the keywords." : "- 未找到高度匹配的案例，可嘗試放寬關鍵詞。");
  top.forEach((r, i) => {
    L.push(en
      ? `- [Case ${i + 1}] **${r.project_name_en}** — ${r.location_en} · similarity ${r.similarity}% · keywords: ${brief.keywords.slice(0, 3).join(", ")}`
      : `- [案例${i + 1}] **${r.project_name}**（${r.project_name_en}）— ${r.location} · 相似度 ${r.similarity}% · 對應關鍵詞：${brief.keywords.slice(0, 3).join("、")}`);
  });
  L.push("", en ? "# 4. Related case details" : "# 4. 相關案例詳情", "");
  top.forEach((r, i) => L.push(caseDetail(r, i, brief.lang), ""));
  const plan = isInterior ? (en ? interiorProjectPlanEn(brief, top) : interiorProjectPlanZh(brief, top)) : (en ? projectPlanEn(brief, top) : projectPlanZh(brief, top));
  L.push(en ? "# 5. Project plan" : "# 5. 項目企劃", plan, "");
  L.push(en ? "# 6. Case image gallery" : "# 6. 案例圖片集", "");
  top.forEach((r, i) => {
    L.push(`![${en ? `Case ${i + 1}` : `案例${i + 1}`} · ${r.project_name_en}](${imgUrl(r, i)})`);
  });
  if (en) L.push("", `_Images: photo / drawing / render of each reference case. Generated ${new Date().toISOString().slice(0, 10)}._`);
  return L.join("\n");
}

function imgUrl(r, i) {
  const idx = i % 3;
  return `/api/legacy/cases/${r.project_id}/image/${idx}`;
}

// ── follow-up Q&A ("ask") ──────────────────────────────────────────
function replyForAsk(brief, instruction, previous) {
  const en = brief.lang === "en";
  const q = toTrad(instruction);
  const prevCases = (previous && Array.isArray(previous.cases) ? previous.cases : []);
  const { results } = searchCombined({ query: `${q} ${(previous && previous.keywords ? previous.keywords.join(" ") : "")}`, topK: 4, filters: {} });
  const prog = detectProgram(q);
  const goalKeys = detectGoals(q);
  const siteKey = detectSite(q);
  const L = [];
  L.push(en ? `### Reply: ${q}` : `### 回覆：${q}`, "");
  if (goalKeys.length) {
    for (const k of goalKeys) L.push(en ? `**${GOALS[k].en}** — ${GOALS[k].adviceEn}` : `**${GOALS[k].zh}**——${GOALS[k].adviceZh}`);
    L.push("");
  }
  if (siteKey !== "default") L.push(en ? `**Site** — ${SITES[siteKey].adviceEn}` : `**場地**——${SITES[siteKey].adviceZh}`, "");
  if (prog.key !== "generic") {
    const p = PROGRAMS[prog.key];
    L.push(en ? `**Programme (${p.en})** — ${p.adviceEn}` : `**功能（${p.zh}）**——${p.adviceZh}`, "");
    L.push(...(en ? p.pointsEn : p.pointsZh).slice(0, 2).map((x) => `- ${x}`), "");
  }
  if (!goalKeys.length && prog.key === "generic" && siteKey === "default") {
    L.push(en
      ? "Building on the current brief, refine the proposal in three steps: (1) re-check how the question affects programme, massing and circulation; (2) test it against the reference cases below; (3) update the corresponding part of section 5 before the next review."
      : "結合當前策劃，建議按三步回應此問題：(1) 先釐清它對功能、體量與流線的影響；(2) 對照下方相關案例的處理手法；(3) 在下一輪討論前更新第 5 部分的對應內容。", "");
  }
  if (results.length) {
    L.push(en ? "**Related cases**" : "**可參考的案例**", "");
    results.forEach((r, i) => L.push(en
      ? `- **${r.project_name_en}** (${r.location_en}; similarity ${r.similarity}%) — ${r.desc_en}`
      : `- **${r.project_name}**（${r.location}；相似度 ${r.similarity}%）— ${r.desc}`));
    L.push("");
  } else if (prevCases.length) {
    L.push(en ? `You may also revisit the existing reference case **${prevCases[0].project_name_en}**.` : `也可回頭檢視策劃書中既有的參考案例 **${prevCases[0].project_name}**。`, "");
  }
  L.push(en ? "_You can click “Refine” to fold these suggestions into the brief, or “Summarise” for a condensed version._" : "_可點擊「深化修訂」將上述建議納入策劃書，或點擊「總結策劃書」產出精要版。_");
  return { markdown: L.join("\n"), cases: results };
}

// ── high-level generation (returns ordered stream events) ──────────
export function generatePlan({ prompt = "", mode = "new", instruction = "", previous = null, lang = "zh" }) {
  const basePrompt = mode === "new" || !previous || !previous.prompt ? prompt : previous.prompt;
  const brief = analyzePrompt(basePrompt, lang);
  const events = [];
  if (mode === "ask") {
    const q = instruction || prompt;
    if (!q) return { error: "EMPTY_INSTRUCTION" };
    const ctxBrief = analyzePrompt(`${basePrompt} ${q}`, lang);
    const reply = replyForAsk(ctxBrief, q, previous);
    const prevDoc = (previous && previous.document) || "";
    const cases = (previous && previous.cases) || [];
    events.push({ event: "start", data: { mode } });
    events.push({ event: "stage", data: { step: "design_points", status: "done" } });
    events.push({ event: "reply", data: { markdown: reply.markdown, cases: reply.cases } });
    events.push({ event: "document", data: { markdown: prevDoc } });
    events.push({ event: "done", data: { mode, cases, keywords: brief.keywords, prompt: basePrompt, tokens: Math.round((reply.markdown.length + 200) / 1.6) } });
    return { events, brief };
  }
  const cases = previous && Array.isArray(previous.cases) && previous.cases.length && mode !== "new" ? previous.cases : retrieveCases(brief, 5);
  const refineInstruction = mode === "refine" ? (instruction || prompt) : "";
  const doc = buildDocument(brief, cases, { mode, instruction: refineInstruction, concise: mode === "summarize" });
  events.push({ event: "start", data: { mode } });
  const pointsMd = brief.interior ? (lang === "en" ? interiorDesignPointsEn(brief) : interiorDesignPointsZh(brief)) : (lang === "en" ? designPointsEn(brief) : designPointsZh(brief));
  events.push({ event: "design_points_data", data: { markdown: pointsMd } });
  events.push({ event: "keywords_data", data: { keywords: brief.keywords } });
  events.push({ event: "search", data: { query: brief.query } });
  events.push({ event: "cases_data", data: { cases } });
  events.push({ event: "document", data: { markdown: doc } });
  events.push({ event: "done", data: { mode, cases, keywords: brief.keywords, prompt: basePrompt, instruction: refineInstruction, tokens: Math.round(180 + doc.length / 1.8) } });
  return { events, brief, cases, document: doc };
}
