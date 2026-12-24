// Concept drawings for the planning assistant: six deterministic, seed-varied
// SVG figures (site plan, floor plan, section, elevation, axonometric 3D, 3D floor plan).
// No external assets, no client-side 3D library — every line is drawn here, so the
// figures render in an <img> under the site's strict CSP and stay cacheable.

import { PROGRAMS, SITES } from "./planning-content.mjs";

const W = 1200;
const H = 800;

export const FIGURE_TYPES = Object.freeze(["site", "plan", "section", "elevation", "axon", "plan3d"]);

const C = {
  bg: "#0b2338",
  bg2: "#081a2a",
  grid: "#12395a",
  frame: "#5d8aa6",
  ink: "#dcecf5",
  dim: "#89aec4",
  faint: "#4e7893",
  teal: "#79d3bd",
  amber: "#eac37e",
  coral: "#e98a6c",
  white: "#f2f8fb"
};

function esc(raw) {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function hash32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function rngFrom(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const int = (rng, min, max) => Math.floor(min + rng() * (max - min + 1));
const num = (rng, min, max) => min + rng() * (max - min);

function line(x1, y1, x2, y2, stroke = C.ink, width = 1, extra = "") {
  return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${stroke}" stroke-width="${width}" ${extra}/>`;
}

function rect(x, y, w, h, stroke = C.ink, width = 1, fill = "none", extra = "") {
  return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" ${extra}/>`;
}

function poly(points, stroke = C.ink, width = 1, fill = "none", extra = "") {
  const d = points.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  return `<polygon points="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" ${extra}/>`;
}

function path(d, stroke = C.ink, width = 1, fill = "none", extra = "") {
  return `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" ${extra}/>`;
}

function circle(cx, cy, r, stroke = C.ink, width = 1, fill = "none") {
  return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
}

function text(x, y, body, opts = {}) {
  const size = opts.size || 14;
  const fill = opts.fill || C.ink;
  const anchor = opts.anchor || "start";
  const family = opts.mono
    ? "'Cascadia Mono','JetBrains Mono','Consolas',monospace"
    : opts.serif
      ? "'Noto Serif TC','Songti TC','Microsoft JhengHei',serif"
      : "'Microsoft JhengHei','Noto Sans TC','Segoe UI',sans-serif";
  const spacing = opts.spacing ? `letter-spacing="${opts.spacing}"` : "";
  const weight = opts.weight ? `font-weight="${opts.weight}"` : "";
  const rotate = opts.rotate ? ` transform="rotate(${opts.rotate} ${x} ${y})"` : "";
  return `<text x="${x}" y="${y}" font-family="${family}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" ${spacing} ${weight}${rotate}>${esc(body)}</text>`;
}

function gridDefs() {
  return `<defs>
    <pattern id="grid40" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="${C.grid}" stroke-width="0.7"/>
    </pattern>
    <linearGradient id="paper" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${C.bg}"/>
      <stop offset="1" stop-color="${C.bg2}"/>
    </linearGradient>
    <pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="8" stroke="${C.faint}" stroke-width="1"/>
    </pattern>
    <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 0 L 10 5 L 0 10 z" fill="${C.teal}"/>
    </marker>
  </defs>`;
}

function frame(title, subtitle, figNo, lang) {
  const brand = lang === "en" ? "ARCHCORE · Concept drawing" : "築芯 ARCHCORE · 概念圖";
  return [
    `<rect x="0" y="0" width="${W}" height="${H}" fill="url(#paper)"/>`,
    `<rect x="0" y="0" width="${W}" height="${H}" fill="url(#grid40)" opacity="0.55"/>`,
    rect(24, 24, W - 48, H - 48, C.frame, 1.2),
    rect(34, 34, W - 68, H - 68, C.frame, 0.5),
    // corner ticks
    line(24, 60, 24, 24, C.ink, 1.6), line(24, 24, 60, 24, C.ink, 1.6),
    line(W - 24, 60, W - 24, 24, C.ink, 1.6), line(W - 24, 24, W - 60, 24, C.ink, 1.6),
    line(24, H - 60, 24, H - 24, C.ink, 1.6), line(24, H - 24, 60, H - 24, C.ink, 1.6),
    line(W - 24, H - 60, W - 24, H - 24, C.ink, 1.6), line(W - 24, H - 24, W - 60, H - 24, C.ink, 1.6),
    text(56, 66, brand, { size: 11, fill: C.dim, mono: true, spacing: "2.4" }),
    text(56, 96, title, { size: 26, fill: C.white, serif: true, weight: 600 }),
    text(56, 118, subtitle, { size: 12.5, fill: C.dim }),
    // title block
    rect(780, 694, 380, 76, C.frame, 1),
    line(780, 730, 1160, 730, C.frame, 0.6),
    line(980, 694, 980, 770, C.frame, 0.6),
    text(794, 717, lang === "en" ? "FIGURE" : "圖號", { size: 9.5, fill: C.dim, mono: true, spacing: "1.4" }),
    text(794, 738, figNo, { size: 17, fill: C.amber, mono: true }),
    text(794, 758, lang === "en" ? "SCHEMATIC · NTS" : "概念示意 · 比例不拘", { size: 9, fill: C.faint, mono: true }),
    text(994, 716, lang === "en" ? "PROJECT" : "項目", { size: 9.5, fill: C.dim, mono: true, spacing: "1.4" }),
    text(994, 736, lang === "en" ? "Concept planning brief" : "概念策劃書", { size: 12, fill: C.ink }),
    text(994, 754, lang === "en" ? "study drawings" : "研究圖面", { size: 10, fill: C.faint })
  ].join("\n");
}

function north(x, y) {
  return [
    circle(x, y, 20, C.dim, 0.8),
    path(`M ${x} ${y - 17} L ${x + 6} ${y + 8} L ${x} ${y + 3} L ${x - 6} ${y + 8} Z`, C.ink, 0.8, C.ink),
    text(x, y + 30, "N", { size: 11, fill: C.ink, anchor: "middle", mono: true })
  ].join("");
}

function scaleBar(x, y, lang) {
  const seg = 40;
  const bits = [];
  for (let i = 0; i < 4; i++) {
    bits.push(rect(x + i * seg, y, seg, 6, C.ink, 0.6, i % 2 ? C.ink : "none"));
  }
  bits.push(text(x, y - 8, "0", { size: 9, fill: C.dim, mono: true }));
  bits.push(text(x + 4 * seg, y - 8, lang === "en" ? "20 m" : "20 公尺", { size: 9, fill: C.dim, mono: true, anchor: "end" }));
  return bits.join("");
}

function trees(rng, count, area, avoid) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const x = num(rng, area[0], area[2]);
    const y = num(rng, area[1], area[3]);
    if (avoid && x > avoid[0] && x < avoid[2] && y > avoid[1] && y < avoid[3]) continue;
    const r = num(rng, 7, 15);
    out.push(circle(x, y, r, C.faint, 0.8));
    out.push(path(`M ${x} ${y + r} L ${x} ${y + r + 5}`, C.faint, 0.8));
  }
  return out.join("");
}

function contours(rng, x0, y0, x1, y1) {
  const out = [];
  const n = 5;
  for (let i = 0; i < n; i++) {
    const y = y0 + ((y1 - y0) / (n + 1)) * (i + 1) + num(rng, -8, 8);
    let d = `M ${x0} ${y}`;
    const steps = 6;
    for (let s = 1; s <= steps; s++) {
      const x = x0 + ((x1 - x0) / steps) * s;
      const yy = y + Math.sin((s / steps) * Math.PI * 1.4 + i) * num(rng, 4, 14);
      d += ` Q ${(x - (x1 - x0) / steps / 2).toFixed(1)} ${(yy - 10).toFixed(1)} ${x.toFixed(1)} ${yy.toFixed(1)}`;
    }
    out.push(path(d, C.grid, 0.9, "none", 'stroke-dasharray="2 4"'));
  }
  return out.join("");
}

function programInfo(progKey) {
  const p = PROGRAMS[progKey];
  if (p) return p;
  return {
    zh: "綜合建築", en: "general building", terms: ["複合功能", "公共空間", "彈性使用"], termsEn: ["mixed use", "public space", "flexible use"],
    funcs: [
      { zh: "主要使用空間", en: "Primary spaces", ratio: "55%" },
      { zh: "公共共享空間", en: "Shared spaces", ratio: "20%" },
      { zh: "輔助服務", en: "Support", ratio: "15%" },
      { zh: "交通與設備", en: "Circulation & plant", ratio: "10%" }
    ]
  };
}

function siteInfo(siteKey) {
  return SITES[siteKey] || SITES.default;
}

function labelOf(item, lang) {
  return lang === "en" ? item.en : item.zh;
}

// ── site plan ─────────────────────────────────────────────────────
function drawSite(rng, prog, site, lang) {
  const out = [];
  // boundary
  const bx = [140, 940];
  const by = [150, 640];
  const notch = int(rng, 20, 60);
  const boundary = [
    [bx[0], by[0] + 30], [bx[0] + 120, by[0]], [bx[1] - 140, by[0] + notch * 0.4],
    [bx[1], by[0] + 110], [bx[1] - 30, by[1] - 60], [bx[1] - 200, by[1]],
    [bx[0] + 140, by[1] - 18], [bx[0], by[1] - 120]
  ];
  out.push(poly(boundary, C.amber, 1.6, "rgba(234,195,126,0.04)", 'stroke-dasharray="9 5"'));
  out.push(text(bx[0] + 8, by[0] + 22, lang === "en" ? "SITE BOUNDARY" : "基地範圍", { size: 10, fill: C.amber, mono: true, spacing: "1.4" }));
  out.push(contours(rng, bx[0] + 60, by[0] + 40, bx[1] - 80, by[1] - 40));

  // building footprint (L / bar / court)
  const fx = num(rng, 330, 420);
  const fy = num(rng, 260, 320);
  const fw = num(rng, 300, 380);
  const fh = num(rng, 170, 220);
  const kind = int(rng, 0, 2);
  let foot;
  if (kind === 0) {
    foot = [[fx, fy], [fx + fw, fy], [fx + fw, fy + fh], [fx + fw * 0.62, fy + fh], [fx + fw * 0.62, fy + fh * 0.55], [fx, fy + fh * 0.55]];
  } else if (kind === 1) {
    foot = [[fx, fy], [fx + fw, fy], [fx + fw, fy + fh * 0.6], [fx + fw * 0.55, fy + fh * 0.6], [fx + fw * 0.55, fy + fh], [fx, fy + fh]];
  } else {
    foot = [[fx, fy], [fx + fw, fy], [fx + fw, fy + fh], [fx + fw * 0.7, fy + fh], [fx + fw * 0.7, fy + fh * 0.35], [fx + fw * 0.3, fy + fh * 0.35], [fx + fw * 0.3, fy + fh], [fx, fy + fh]];
  }
  out.push(poly(foot, C.ink, 2, "rgba(121,211,189,0.12)"));
  const cx = foot.reduce((s, p) => s + p[0], 0) / foot.length;
  const cy = foot.reduce((s, p) => s + p[1], 0) / foot.length;
  out.push(text(cx, cy - 2, lang === "en" ? prog.en : prog.zh, { size: 16, fill: C.white, anchor: "middle", serif: true }));
  out.push(text(cx, cy + 18, lang === "en" ? "main volume" : "主體量", { size: 10, fill: C.teal, anchor: "middle", mono: true, spacing: "1.2" }));

  // entrance plaza + approach
  out.push(rect(fx + fw * 0.36, fy + fh, 90, 70, C.teal, 0.9, "rgba(121,211,189,0.08)", 'stroke-dasharray="4 4"'));
  out.push(text(fx + fw * 0.36 + 45, fy + fh + 40, lang === "en" ? "PLAZA" : "入口廣場", { size: 10, fill: C.teal, anchor: "middle", mono: true }));
  out.push(path(`M ${fx + fw * 0.36 + 45} ${by[1] + 20} L ${fx + fw * 0.36 + 45} ${fy + fh + 74}`, C.teal, 1.4, "none", 'marker-end="url(#arrow)" stroke-dasharray="7 5"'));

  // landscape
  out.push(trees(rng, 10, [bx[0] + 40, by[0] + 40, bx[1] - 40, by[1] - 40], [fx - 10, fy - 10, fx + fw + 10, fy + fh + 80]));
  if (site === SITES.water) {
    out.push(path(`M ${bx[0] + 60} ${by[1] - 30} Q ${bx[0] + 220} ${by[1] - 90} ${bx[0] + 380} ${by[1] - 24} T ${bx[0] + 640} ${by[1] - 34}`, C.teal, 1.3));
    out.push(text(bx[0] + 80, by[1] - 44, lang === "en" ? "water edge" : "水岸", { size: 10, fill: C.teal, mono: true }));
  }
  if (site === SITES.slope) {
    out.push(text(bx[1] - 120, by[0] + 150, lang === "en" ? "contours · slope" : "等高線 · 坡向", { size: 10, fill: C.dim, mono: true, anchor: "end" }));
  }
  out.push(text(bx[1] - 30, by[1] - 8, lang === "en" ? "service access" : "後勤入口", { size: 9.5, fill: C.dim, anchor: "end", mono: true }));

  out.push(north(bx[1] + 80, by[0] + 40));
  out.push(scaleBar(bx[0] + 6, by[1] + 34, lang));
  return out.join("");
}

// ── floor plan ────────────────────────────────────────────────────
function drawPlan(rng, prog, site, lang) {
  const out = [];
  const x0 = 250, y0 = 190, w = 660, h = 430;
  out.push(rect(x0 - 18, y0 - 18, w + 36, h + 36, C.amber, 0.8, "none", 'stroke-dasharray="6 6"'));
  out.push(rect(x0, y0, w, h, C.ink, 2.4, "rgba(121,211,189,0.05)"));
  // columns
  const cols = 6, rows = 4;
  for (let i = 1; i < cols; i++) {
    for (let j = 1; j < rows; j++) {
      out.push(rect(x0 + (w / cols) * i - 4, y0 + (h / rows) * j - 4, 8, 8, C.dim, 0.8, C.faint));
    }
  }
  // partitions: vertical corridors and rooms
  const corridor = 46;
  const midX = x0 + w * num(rng, 0.42, 0.55);
  out.push(rect(midX - corridor / 2, y0 + 6, corridor, h - 12, C.teal, 1, "rgba(121,211,189,0.10)"));
  out.push(text(midX, y0 + h - 16, lang === "en" ? "SPINE" : "主廊", { size: 9.5, fill: C.teal, anchor: "middle", mono: true, spacing: "1.4" }));
  for (const side of [-1, 1]) {
    const cuts = int(rng, 2, 3);
    for (let c = 1; c <= cuts; c++) {
      const yy = y0 + (h / (cuts + 1)) * c;
      const xa = side < 0 ? x0 : midX + corridor / 2;
      const xb = side < 0 ? midX - corridor / 2 : x0 + w;
      out.push(line(xa, yy, xb, yy, C.ink, 1.6));
    }
  }
  // doors on the spine
  for (let i = 0; i < 4; i++) {
    const yy = y0 + 50 + i * ((h - 100) / 3);
    out.push(path(`M ${midX - corridor / 2} ${yy} A 18 18 0 0 1 ${midX - corridor / 2 + 18} ${yy + 18}`, C.amber, 1.1));
  }
  // room labels from programme functions
  const funcs = prog.funcs || [];
  const slots = [
    [x0 + 26, y0 + 46], [midX + corridor / 2 + 30, y0 + 46],
    [x0 + 26, y0 + h - 40], [midX + corridor / 2 + 30, y0 + h - 40],
    [x0 + 26, y0 + h / 2], [midX + corridor / 2 + 30, y0 + h / 2]
  ];
  funcs.slice(0, 6).forEach((f, i) => {
    const s = slots[i];
    if (!s) return;
    out.push(text(s[0], s[1] - 12, labelOf(f, lang), { size: 12, fill: C.white, serif: true }));
    out.push(text(s[0], s[1] + 5, f.ratio || "", { size: 10, fill: C.dim, mono: true }));
  });
  // stair + core
  const sx = x0 + w - 90, sy = y0 + 40;
  out.push(rect(sx, sy, 56, 90, C.dim, 1, "none"));
  for (let i = 0; i < 6; i++) out.push(line(sx, sy + 12 + i * 12, sx + 56, sy + 12 + i * 12, C.faint, 0.8));
  out.push(text(sx + 28, sy + 108, lang === "en" ? "STAIR" : "樓梯", { size: 9, fill: C.dim, anchor: "middle", mono: true }));
  // entry
  out.push(path(`M ${midX} ${y0 + h + 52} L ${midX} ${y0 + h + 8}`, C.teal, 1.6, "none", 'marker-end="url(#arrow)"'));
  out.push(text(midX + 8, y0 + h + 46, lang === "en" ? "MAIN ENTRY" : "主入口", { size: 10, fill: C.teal, mono: true, spacing: "1.2" }));
  out.push(scaleBar(x0 - 6, y0 + h + 62, lang));
  out.push(north(x0 + w + 60, y0 + 30));
  out.push(text(x0 + w + 18, y0 + h + 30, lang === "en" ? "GROUND FLOOR · SCHEMATIC" : "首層平面 · 示意", { size: 9.5, fill: C.dim, anchor: "end", mono: true }));
  return out.join("");
}

// ── section ───────────────────────────────────────────────────────
function drawSection(rng, prog, site, lang) {
  const out = [];
  const ground = 600;
  const x0 = 230, x1 = 930;
  // ground hatch
  out.push(rect(90, ground, W - 230, 60, "none", 0, "url(#hatch)", 'opacity="0.35"'));
  out.push(line(90, ground, W - 130, ground, C.ink, 2));
  out.push(text(100, ground + 24, lang === "en" ? "±0.000" : "±0.000", { size: 10, fill: C.dim, mono: true }));
  // stepped volumes
  const floors = int(rng, 3, 4);
  const fh = num(rng, 76, 92);
  let curX = x0;
  let curW = x1 - x0;
  for (let f = 0; f < floors; f++) {
    const rectY = ground - (f + 1) * fh;
    out.push(rect(curX, rectY, curW, fh, C.ink, 1.8, f === 0 ? "rgba(121,211,189,0.06)" : "none"));
    out.push(line(curX, rectY, curX + curW, rectY, C.ink, 1));
    out.push(text(curX + curW - 10, rectY + fh / 2 + 4, `+${(fh * (f + 1) / 100).toFixed(2)}`, { size: 9, fill: C.dim, anchor: "end", mono: true }));
    curX += num(rng, 20, 60);
    curW -= num(rng, 40, 100);
    if (curW < 240) break;
  }
  // roof canopy + columns
  const roofY = ground - floors * fh - 14;
  out.push(line(x0 - 30, roofY, x1 + 20, roofY, C.amber, 2.2));
  for (let i = 0; i < 5; i++) {
    const px = x0 + 30 + i * ((x1 - x0 - 60) / 4);
    out.push(line(px, ground, px, roofY, C.dim, 0.9, 'stroke-dasharray="2 6"'));
  }
  // interior light shaft
  const shaftX = x0 + (x1 - x0) * num(rng, 0.3, 0.6);
  out.push(rect(shaftX, ground - floors * fh, 70, floors * fh, C.teal, 1, "rgba(121,211,189,0.07)"));
  out.push(text(shaftX + 35, ground - floors * fh + 22, lang === "en" ? "LIGHT WELL" : "採光井", { size: 9, fill: C.teal, anchor: "middle", mono: true, spacing: "1" }));
  // level names left
  out.push(text(x0 - 18, roofY - 10, lang === "en" ? "ROOF" : "屋頂", { size: 10, fill: C.amber, anchor: "end", mono: true }));
  out.push(text(x0 - 18, ground - fh + 6, lang === "en" ? "L1" : "一層", { size: 10, fill: C.dim, anchor: "end", mono: true }));
  out.push(text(x0 - 18, ground - floors * fh + 6, lang === "en" ? "TOP" : "頂層", { size: 10, fill: C.dim, anchor: "end", mono: true }));
  // trees outside
  out.push(circle(x1 + 70, ground - 40, 26, C.faint, 1));
  out.push(line(x1 + 70, ground - 14, x1 + 70, ground, C.faint, 1.2));
  out.push(circle(x1 + 120, ground - 28, 18, C.faint, 0.9));
  out.push(line(x1 + 120, ground - 10, x1 + 120, ground, C.faint, 1));
  // dimension line
  out.push(line(x0, ground + 46, x1, ground + 46, C.dim, 0.8));
  out.push(line(x0, ground + 38, x0, ground + 54, C.dim, 0.8));
  out.push(line(x1, ground + 38, x1, ground + 54, C.dim, 0.8));
  out.push(text((x0 + x1) / 2, ground + 40, lang === "en" ? "building width" : "建築寬度", { size: 9.5, fill: C.dim, anchor: "middle", mono: true }));
  out.push(text(x1 + 40, roofY - 22, lang === "en" ? `${floors} storeys · schematic section` : `${floors} 層 · 剖面示意`, { size: 10, fill: C.dim, mono: true }));
  return out.join("");
}

// ── elevation ─────────────────────────────────────────────────────
function drawElevation(rng, prog, site, lang) {
  const out = [];
  const ground = 590;
  const x0 = 220, x1 = 960, w = x1 - x0;
  out.push(line(90, ground, W - 90, ground, C.ink, 2));
  const floors = int(rng, 3, 4);
  const fh = num(rng, 84, 100);
  const top = ground - floors * fh;
  out.push(rect(x0, top, w, floors * fh, C.ink, 2, "rgba(121,211,189,0.035)"));
  // floor bands
  for (let f = 1; f < floors; f++) {
    out.push(line(x0, ground - f * fh, x1, ground - f * fh, C.ink, 1));
  }
  // vertical fins
  const fins = int(rng, 9, 14);
  for (let i = 0; i <= fins; i++) {
    const fx = x0 + (w / fins) * i;
    out.push(line(fx, top, fx, ground, i % 2 ? C.dim : C.faint, i % 2 ? 0.8 : 1.4));
  }
  // glazing strips
  for (let f = 0; f < floors; f++) {
    const gy = ground - (f + 1) * fh + 22;
    out.push(rect(x0 + 14, gy, w - 28, fh - 40, C.teal, 0.6, "none", 'opacity="0.55"'));
    for (let g = 1; g < 8; g++) {
      const gx = x0 + 14 + ((w - 28) / 8) * g;
      out.push(line(gx, gy, gx, gy + fh - 40, C.teal, 0.5, 'opacity="0.5"'));
    }
  }
  // entrance
  out.push(rect(x0 + w * 0.42, ground - 58, 110, 58, C.amber, 1.4, "rgba(234,195,126,0.10)"));
  out.push(text(x0 + w * 0.42 + 55, ground - 24, lang === "en" ? "ENTRY" : "入口", { size: 10, fill: C.amber, anchor: "middle", mono: true, spacing: "1.6" }));
  // canopy
  out.push(line(x0 + w * 0.36, ground - 72, x0 + w * 0.36 + 190, ground - 72, C.amber, 2));
  // roof line
  out.push(line(x0 - 16, top, x1 + 16, top, C.amber, 2));
  // dimension line
  out.push(line(x0, ground + 46, x1, ground + 46, C.dim, 0.8));
  out.push(line(x0, ground + 36, x0, ground + 56, C.dim, 0.8));
  out.push(line(x1, ground + 36, x1, ground + 56, C.dim, 0.8));
  out.push(text((x0 + x1) / 2, ground + 40, lang === "en" ? `${fins + 1} bays · facade study` : `${fins + 1} 開間 · 立面研究`, { size: 9.5, fill: C.dim, anchor: "middle", mono: true }));
  out.push(text(x1 + 20, top - 18, lang === "en" ? "SOUTH ELEVATION" : "南向立面", { size: 10, fill: C.dim, anchor: "end", mono: true, spacing: "1.4" }));
  return out.join("");
}

// ── axonometric 3D ────────────────────────────────────────────────
function drawAxon(rng, prog, site, lang) {
  const out = [];
  const cx = 600, cy = 470;
  const s = 9.2;
  const cos = Math.cos(Math.PI / 6), sin = Math.sin(Math.PI / 6);
  const P = (x, y, z) => [cx + (x - y) * cos * s, cy + (x + y) * sin * s - z * s];
  const d = (pts) => pts.map(([x, y, z]) => P(x, y, z));

  // ground grid
  for (let i = -4; i <= 22; i += 2) {
    const a = P(i, -6, 0), b = P(i, 24, 0);
    const c = P(-6, i, 0), e = P(24, i, 0);
    out.push(line(a[0], a[1], b[0], b[1], C.grid, 0.8));
    out.push(line(c[0], c[1], e[0], e[1], C.grid, 0.8));
  }
  // shadow first so the volumes read on top of it
  const shadow = d([[0.6, 0.6, 0], [19.6, 0.6, 0], [19.6, 15.4, 0], [0.6, 15.4, 0]]);
  out.push(poly(shadow, "none", 0, "rgba(0,0,0,0.20)"));

  // volumes: [x,y,w,d,h]
  const volumes = [
    [0, 0, 12, 10, 4.2],
    [12, 1, 7, 8, 8.5],
    [3, 10, 8, 5, 2.6]
  ];
  if (rng() > 0.5) volumes.push([13, 9, 5, 5, 3.4]);
  const shade = { top: "#2a6383", left: "#1b4660", right: "#123449" };
  for (const [x, y, w, dd, h] of volumes) {
    const topPts = d([[x, y, h], [x + w, y, h], [x + w, y + dd, h], [x, y + dd, h]]);
    const leftPts = d([[x, y + dd, h], [x + w, y + dd, h], [x + w, y + dd, 0], [x, y + dd, 0]]);
    const rightPts = d([[x + w, y, h], [x + w, y + dd, h], [x + w, y + dd, 0], [x + w, y, 0]]);
    out.push(poly(leftPts, "#5b8aa3", 1, shade.left));
    out.push(poly(rightPts, "#5b8aa3", 1, shade.right));
    out.push(poly(topPts, C.ink, 1.2, shade.top));
    // floor lines on the tall side
    for (let f = 1; f < Math.floor(h / 3); f++) {
      const z = f * 3;
      const a = P(x + w, y, z), b = P(x + w, y + dd, z);
      out.push(line(a[0], a[1], b[0], b[1], C.faint, 0.6, 'opacity="0.7"'));
    }
  }
  // accent cantilever canopy
  const canA = d([[10, 2, 9.6], [19.5, 2, 9.6], [19.5, 9, 9.6], [10, 9, 9.6]]);
  out.push(poly(canA, C.amber, 1.6, "rgba(234,195,126,0.10)"));
  // labels
  const labelPts = [
    [P(6, 5, 4.2), lang === "en" ? "main volume" : "主體量"],
    [P(15.5, 5, 8.5), lang === "en" ? "tower" : "塔樓"],
    [P(7, 12.5, 2.6), lang === "en" ? "pavilion" : "附屬量體"]
  ];
  for (const [pt, label] of labelPts) {
    out.push(circle(pt[0], pt[1], 2.2, C.amber, 1, C.amber));
    out.push(text(pt[0] + 8, pt[1] - 6, label, { size: 11, fill: C.ink, serif: true }));
  }
  // axis triad
  const o = [110, 640];
  const ax = (dx, dy, label) => {
    out.push(line(o[0], o[1], o[0] + dx, o[1] + dy, C.dim, 1.2, 'marker-end="url(#arrow)"'));
    out.push(text(o[0] + dx * 1.18, o[1] + dy * 1.18 + 4, label, { size: 10, fill: C.dim, anchor: "middle", mono: true }));
  };
  ax(70, 40, "X");
  ax(-70, 40, "Y");
  ax(0, -78, "Z");
  out.push(text(110, 676, lang === "en" ? "AXONOMETRIC · MASSING" : "軸測 · 量體分解", { size: 10, fill: C.dim, anchor: "middle", mono: true, spacing: "1.2" }));
  // program note
  out.push(text(1090, 640, lang === "en" ? prog.en : prog.zh, { size: 15, fill: C.white, anchor: "end", serif: true }));
  out.push(text(1090, 660, site ? (lang === "en" ? `${site.en}` : `${site.zh}`) : "", { size: 10, fill: C.dim, anchor: "end", mono: true }));
  return out.join("");
}

const META = {
  site: { zh: "總平面配置圖", en: "Site plan", no: "A-01" },
  plan: { zh: "首層平面圖", en: "Ground floor plan", no: "A-02" },
  section: { zh: "剖面圖", en: "Section", no: "A-03" },
  elevation: { zh: "立面圖", en: "Elevation", no: "A-04" },
  axon: { zh: "軸測 3D 圖", en: "Axonometric 3D", no: "A-05" },
  plan3d: { zh: "3D 平面圖（軸測剖切）", en: "3D floor plan (axonometric cutaway)", no: "A-06" }
};

function caption(type, prog, site, lang, interior = false) {
  const en = lang === "en";
  const f0 = prog.funcs && prog.funcs[0] ? labelOf(prog.funcs[0], lang) : (en ? "primary spaces" : "主要空間");
  const term = prog.termsEn && prog.termsEn[0] || prog.terms && prog.terms[0] || "";
  // INT-07: interior figures describe the spatial condition, not the site.
  if (interior) {
    const imap = {
      site: en ? `Interior layout tested against the ${site.en} condition.` : `室內布局在「${site.zh}」空間條件下檢討動線與介面秩序。`,
      plan: en ? `Plan organisation: ${f0} opens onto the main circulation spine and entry.` : `首層以中央主廊串聯${f0}等機能，主入口面向主要人流界面。`,
      section: en ? "Sectional relationship between rooms, light shelves and the ceiling plane." : "以採光與天花界面組織房間剖面關係。",
      elevation: en ? `Interface rhythm of partitions and glazing bands, tuned to the ${term} strategy.` : `室內立面以垂直構件與玻璃帶建立節奏，呼應「${term}」策略。`,
      axon: en ? `Interior axonometric: room volumes, partitions and circulation on the plate grid.` : `室內軸測：以房間量體、隔間與動線在地板網格中分解配置。`,
      plan3d: en ? `Stacked floor plans with rooms, stairs and circulation packed floor by floor from the brief's programme.` : `依策劃書機能逐層排布房間、樓梯與走廊的堆疊式 3D 平面，呈現量體的空間組織。`
    };
    return imap[type] || "";
  }
  const map = {
    site: en
      ? `Massing, entrance plaza and landscape buffer tested against the ${site.en} condition.`
      : `在主體量、入口廣場與景觀緩衝之間建立秩序，回應「${site.zh}」的場地條件。`,
    plan: en
      ? `Ground-floor organisation: ${f0} opens onto the main circulation spine and entry.`
      : `首層以中央主廊串聯${f0}等機能，主入口面向主要人流界面。`,
    section: en
      ? "Sectional relationship between stacked volumes, the light well and the roof canopy."
      : "以採光井串聯各層量體，並以屋頂簷篷統整剖面輪廓。",
    elevation: en
      ? `Facade rhythm of vertical fins and glazing bands, tuned to the ${term} strategy.`
      : `立面以垂直構件與帶狀玻璃建立節奏，呼應「${term}」策略。`,
    axon: en
      ? `Axonometric massing study of the main volume, tower and pavilion on the site grid.`
      : `以軸測圖拆解主體量、塔樓與附屬量體，並標示其在場地網格中的關係。`,
    plan3d: en
      ? `Stacked floor plans with rooms, stairs and circulation packed floor by floor from the brief's programme.`
      : `依策劃書機能逐層排布房間、樓梯與走廊的堆疊式 3D 平面，呈現量體的空間組織。`
  };
  return map[type] || "";
}

// Return the five figure descriptors for a planning brief.
export function planFigures(brief, lang = "zh", seedOverride = null) {
  const progKey = brief.programKey || "generic";
  // INT-07: interior briefs carry their physical condition (corner / arcade
  // / full-floor …) in the site slot so every figure URL resolves correctly.
  // Unspecified conditions fall back to the type's first condition.
  const defaultInteriorSite = brief.interior ? { "residential-unit": "corner", "office-partition": "full-floor", storefront: "arcade" }[brief.interior.typeKey] : null;
  const siteKey = (brief.interior && brief.interior.conditionKey) || defaultInteriorSite || brief.siteKey || "default";
  const prog = programInfo(progKey);
  const site = brief.interior && brief.interior.condition ? brief.interior.condition : siteInfo(siteKey);
  const seed = Number.isInteger(seedOverride)
    ? seedOverride >>> 0
    : hash32(`${brief.prompt || ""}|${progKey}|${siteKey}`);
  return FIGURE_TYPES.map((type) => {
    const m = META[type];
    return {
      type,
      no: m.no,
      title: lang === "en" ? m.en : m.zh,
      title_en: m.en,
      caption: caption(type, prog, site, lang, !!brief.interior),
      url: `/api/legacy/planning/figure.svg?type=${type}&prog=${encodeURIComponent(progKey)}&site=${encodeURIComponent(siteKey)}&seed=${seed}&lang=${lang}`
    };
  });
}

// Render one SVG figure. Unknown types are rejected by the caller.
export function renderFigure({ type, prog = "generic", site = "default", seed = 1, lang = "zh" } = {}) {
  const draw = { site: drawSite, plan: drawPlan, section: drawSection, elevation: drawElevation, axon: drawAxon }[type];
  if (!draw) return "";
  const language = lang === "en" ? "en" : "zh";
  const program = programInfo(prog);
  const siteInfoObj = siteInfo(site);
  const rng = rngFrom(hash32(`${type}|${prog}|${site}|${seed >>> 0}`));
  const m = META[type];
  const subtitle = `${language === "en" ? program.en : program.zh} · ${language === "en" ? `${siteInfoObj.en} site` : siteInfoObj.zh}`;
  const body = draw(rng, program, siteInfoObj, language);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(m[language])}">`,
    gridDefs(),
    frame(m[language], subtitle, m.no, language),
    body,
    "</svg>"
  ].join("\n");
}

// Append section 7 (concept drawings) to a planning document. An existing
// section 7 is replaced so a refined brief always carries the current figures.
export function appendDrawingsSection(doc, figures, lang = "zh") {
  let out = String(doc || "").trim();
  if (!out || !Array.isArray(figures) || !figures.length) return out;
  const en = lang === "en";
  const cut = out.search(/\n# 7\. (?:專案概念圖|Concept drawings)/);
  if (cut >= 0) out = out.slice(0, cut).trim();
  const lines = [out, "", en ? "# 7. Concept drawings" : "# 7. 專案概念圖", ""];
  for (const f of figures) {
    lines.push(`![${f.title}](${f.url})`, "", `*${f.no} · ${f.caption}*`, "");
  }
  lines.push(en
    ? "_Schematic drawings generated from the brief; dimensions and form are illustrative until the design develops._"
    : "_以上為依策劃書生成的示意圖面；尺寸與形式僅供概念討論，將隨設計深化調整。_");
  return lines.join("\n");
}

export { caption as figureCaption, C, W, H, esc, hash32, rngFrom, frame, north, gridDefs, text, line };
