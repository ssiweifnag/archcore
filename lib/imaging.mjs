// Deterministic procedural SVG illustrations for sample-library cases.
// Each case yields 3 images: 0 = photo (MediaPicture), 1 = drawing (MediaPlan), 2 = render (MediaRender).
// The same parameters drive the feature vectors used by sketch / image similarity search.

export function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function makeRng(seed) {
  let s = (seed || 1) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const rgb = (c, k = 1) => `rgb(${Math.round(Math.min(1, c[0] * k) * 255)},${Math.round(Math.min(1, c[1] * k) * 255)},${Math.round(Math.min(1, c[2] * k) * 255)})`;

// Base palettes and geometric signatures per silhouette family.
// ink = silhouette darkness, edge = line density, horiz/vert/diag = stroke orientation mix, center = centrality.
const KINDS = {
  classic: { bg: [0.50, 0.68, 0.88], bg2: [0.90, 0.85, 0.76], body: [0.88, 0.82, 0.70], roof: [0.76, 0.63, 0.48], ink: 0.30, edge: 0.44, horiz: 0.48, vert: 0.38, diag: 0.14, center: 0.62 },
  dome: { bg: [0.40, 0.63, 0.84], bg2: [0.93, 0.88, 0.78], body: [0.95, 0.90, 0.80], roof: [0.42, 0.66, 0.76], ink: 0.26, edge: 0.40, horiz: 0.42, vert: 0.30, diag: 0.28, center: 0.66 },
  pagoda: { bg: [0.96, 0.82, 0.66], bg2: [0.99, 0.93, 0.82], body: [0.62, 0.24, 0.18], roof: [0.36, 0.35, 0.38], ink: 0.36, edge: 0.52, horiz: 0.58, vert: 0.26, diag: 0.16, center: 0.55 },
  tower: { bg: [0.45, 0.60, 0.80], bg2: [0.85, 0.89, 0.94], body: [0.34, 0.44, 0.56], roof: [0.22, 0.30, 0.42], ink: 0.42, edge: 0.56, horiz: 0.30, vert: 0.56, diag: 0.14, center: 0.52 },
  hall: { bg: [0.82, 0.86, 0.90], bg2: [0.95, 0.93, 0.88], body: [0.64, 0.22, 0.16], roof: [0.45, 0.48, 0.52], ink: 0.34, edge: 0.50, horiz: 0.60, vert: 0.24, diag: 0.16, center: 0.58 },
  palace: { bg: [0.98, 0.80, 0.55], bg2: [0.99, 0.90, 0.72], body: [0.72, 0.20, 0.16], roof: [0.90, 0.70, 0.18], ink: 0.34, edge: 0.48, horiz: 0.62, vert: 0.24, diag: 0.14, center: 0.60 },
  garden: { bg: [0.80, 0.90, 0.92], bg2: [0.90, 0.95, 0.92], body: [0.94, 0.94, 0.92], roof: [0.30, 0.32, 0.34], ink: 0.22, edge: 0.34, horiz: 0.50, vert: 0.20, diag: 0.30, center: 0.48 },
  arch: { bg: [0.88, 0.78, 0.60], bg2: [0.96, 0.90, 0.78], body: [0.78, 0.66, 0.48], roof: [0.66, 0.54, 0.38], ink: 0.30, edge: 0.40, horiz: 0.40, vert: 0.34, diag: 0.26, center: 0.58 },
  house: { bg: [0.55, 0.74, 0.90], bg2: [0.92, 0.94, 0.92], body: [0.94, 0.92, 0.88], roof: [0.70, 0.34, 0.26], ink: 0.28, edge: 0.38, horiz: 0.46, vert: 0.34, diag: 0.20, center: 0.54 },
  village: { bg: [0.72, 0.84, 0.92], bg2: [0.90, 0.93, 0.90], body: [0.92, 0.92, 0.90], roof: [0.30, 0.32, 0.36], ink: 0.26, edge: 0.42, horiz: 0.48, vert: 0.30, diag: 0.22, center: 0.44 },
  shell: { bg: [0.44, 0.70, 0.90], bg2: [0.86, 0.93, 0.96], body: [0.96, 0.96, 0.95], roof: [0.70, 0.80, 0.88], ink: 0.24, edge: 0.36, horiz: 0.34, vert: 0.28, diag: 0.38, center: 0.62 }
};

export function classifyKind(b) {
  const f = b.feat || [];
  const t = b.type || "";
  if (f.includes("穹頂") && (t === "宗教建築" || t === "墓葬建築")) return "dome";
  if (f.includes("樓閣式塔") || b.id === "Z011") return "pagoda";
  if (f.includes("摩天大樓") || f.includes("玻璃幕牆") && t === "辦公建築") return "tower";
  if (t === "園林建築") return "garden";
  if (t === "交通建築" || f.includes("單孔拱橋")) return "arch";
  if (t === "宮殿建築") return "palace";
  if (t === "城市與聚落") return "village";
  if (t === "防禦建築") return "hall";
  if (f.includes("薄殼") || f.includes("編織") || f.includes("帆形屋頂") || f.includes("螺旋形")) return "shell";
  if (f.includes("木構架") || f.includes("抬梁式")) return "hall";
  if (t === "居住建築") return "house";
  return "classic";
}

function paletteFor(b, idx) {
  const kind = classifyKind(b);
  const base = KINDS[kind];
  const h = hashStr(b.id + ":" + b.name);
  const shift = ((h % 41) - 20) / 100; // -0.20 .. +0.20
  const num = (h >>> 8) % 1000 / 1000;
  if (idx === 1) {
    return {
      isPlan: true, kind, line: "#e6f0ff", accent: "#fcd34d", bg: "#0f2b46", bg2: "#0b2238",
      bgc: [0.06, 0.17, 0.28], bodyc: [0.06, 0.17, 0.28], roofc: [0.86, 0.90, 0.97],
      ink: 0.30, edge: 0.62, horiz: base.horiz, vert: base.vert, diag: base.diag, center: base.center
    };
  }
  const bump = idx === 2 ? 0.12 : 0;
  const c = (v) => v.map((x, i) => Math.max(0.04, Math.min(0.98, x + shift * (i === 0 ? 1 : i === 1 ? 0.8 : -0.6) + (idx === 2 ? bump * (i === 2 ? 1 : 0.4) : 0) - (idx === 2 ? 0.05 : 0))));
  const bgc = c(base.bg);
  const bg2c = c(base.bg2);
  const bodyc = c(base.body);
  const roofc = c(base.roof);
  return {
    isPlan: false, kind, line: rgb(roofc, 0.55), accent: rgb([1, 0.86, 0.4]),
    bg: rgb(bgc), bg2: rgb(bg2c), bgc, body: rgb(bodyc), roof: rgb(roofc), bodyc, roofc,
    ink: base.ink + (idx === 2 ? 0.05 : 0), edge: base.edge + (idx === 2 ? 0.04 : 0),
    horiz: base.horiz, vert: base.vert, diag: base.diag, center: base.center, seedShift: num
  };
}

function fAttr(p, color, extra = "") {
  if (p.isPlan) return `fill="none" stroke="${p.line}" stroke-width="2.2" stroke-linejoin="round" ${extra}`;
  return `fill="${color}" ${extra}`;
}
const R = (x, y, w, h, p, color, extra = "") => `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" ${fAttr(p, color, extra)}/>`;
const P = (pts, p, color, extra = "") => `<polygon points="${pts.map((q) => q[0].toFixed(1) + "," + q[1].toFixed(1)).join(" ")}" ${fAttr(p, color, extra)}/>`;
const L = (x1, y1, x2, y2, p, color, w = 1.4, extra = "") => `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${p.isPlan ? p.line : color}" stroke-width="${w}" ${extra}/>`;
const C = (cx, cy, r, p, color, extra = "") => `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" ${fAttr(p, color, extra)}/>`;
const PATH = (d, p, color, extra = "") => `<path d="${d}" ${fAttr(p, color, extra)}/>`;

// ── silhouette painters ────────────────────────────────────────────
function paintClassic(p, rng) {
  const e = [];
  e.push(R(110, 236, 260, 18, p, p.roof));
  e.push(R(124, 250, 232, 12, p, rgb(p.bodyc, 0.85)));
  for (let i = 0; i < 6; i += 1) e.push(R(136 + i * 37, 150, 15, 86, p, p.body));
  e.push(R(118, 136, 244, 16, p, p.body));
  e.push(P([[118, 136], [240, 84], [362, 136]], p, p.roof));
  for (let i = 0; i < 5; i += 1) e.push(L(140 + i * 36, 210, 140 + i * 36, 236, p, p.line, 1));
  if (p.isPlan) { e.push(L(96, 278, 384, 278, p, p.line, 1, 'stroke-dasharray="6 4"')); e.push(L(96, 278, 96, 268, p, p.line, 1)); e.push(L(384, 278, 384, 268, p, p.line, 1)); }
  return e.join("");
}

function paintDome(p, rng) {
  const e = [];
  e.push(R(96, 238, 288, 16, p, p.roof));
  e.push(R(126, 170, 228, 68, p, p.body));
  for (let i = 0; i < 5; i += 1) e.push(R(140 + i * 44, 186, 12, 52, p, p.roof));
  e.push(R(150, 130, 180, 40, p, p.body));
  e.push(PATH("M150 130 Q240 20 330 130 Z", p, p.roof));
  e.push(L(240, 32, 240, 70, p, p.line, 2));
  e.push(C(240, 30, 5, p, p.accent));
  if (p.isPlan) { e.push(L(112, 270, 368, 270, p, p.line, 1, 'stroke-dasharray="6 4"')); }
  return e.join("");
}

function paintPagoda(p, rng) {
  const e = [];
  e.push(R(150, 252, 180, 14, p, p.roof));
  const tiers = 5;
  for (let i = 0; i < tiers; i += 1) {
    const w = 150 - i * 20;
    const x = 240 - w / 2;
    const y = 236 - i * 36;
    e.push(R(x, y - 22, w, 22, p, i % 2 ? p.body : rgb(p.bodyc, 0.9)));
    e.push(P([[x - 16, y - 22], [x + w + 16, y - 22], [x + w - 4, y - 32], [x + 4, y - 32]], p, p.roof));
    for (let k = 0; k < 3; k += 1) e.push(L(x + w / 4 * (k + 0.5) + 4, y - 20, x + w / 4 * (k + 0.5) + 4, y - 3, p, p.line, 1));
  }
  e.push(L(240, 40, 240, 80, p, p.line, 2.4));
  e.push(C(240, 36, 4, p, p.accent));
  return e.join("");
}

function paintTower(p, rng) {
  const e = [];
  e.push(R(60, 270, 360, 10, p, p.roof));
  const tiers = [[186, 230, 34], [170, 186, 62], [150, 150, 50], [204, 150, 42], [228, 96, 18]];
  // left, top, width ; heights derived from previous top
  let prevTop = 276;
  const rects = [[186, 232, 36, 238], [168, 190, 72, 152], [146, 148, 60, 118], [222, 156, 40, 118], [250, 100, 22, 56]];
  for (const [x, top, w, bottom] of rects) { e.push(R(x, top, w, bottom - top + 4, p, p.body)); }
  for (const [x, top, w, bottom] of rects) {
    for (let y = top + 8; y < bottom - 4; y += 10) e.push(L(x + 3, y, x + w - 3, y, p, p.line, 0.8, 'opacity="0.55"'));
    for (let k = 1; k < 3; k += 1) e.push(L(x + (w * k) / 3, top + 4, x + (w * k) / 3, bottom - 2, p, p.line, 0.8, 'opacity="0.35"'));
  }
  e.push(L(261, 100, 261, 60, p, p.line, 2.4));
  return e.join("");
}

function paintHall(p, rng) {
  const e = [];
  e.push(R(70, 246, 340, 22, p, p.body));
  e.push(R(96, 234, 288, 12, p, p.body));
  for (let i = 0; i < 7; i += 1) e.push(R(112 + i * 42, 160, 13, 74, p, p.body));
  e.push(R(86, 146, 308, 16, p, p.roof));
  e.push(P([[58, 146], [110, 100], [370, 100], [422, 146]], p, p.roof));
  e.push(L(58, 146, 422, 146, p, p.line, 2));
  e.push(L(118, 100, 362, 100, p, p.line, 2));
  for (let i = 0; i < 9; i += 1) e.push(L(104 + i * 34, 150, 116 + i * 34, 160, p, p.line, 1.2));
  e.push(R(214, 200, 52, 46, p, rgb(p.roofc, 0.8)));
  return e.join("");
}

function paintPalace(p, rng) {
  const e = [];
  e.push(R(60, 250, 360, 20, p, p.roof));
  e.push(R(96, 214, 288, 38, p, p.body));
  e.push(P([[56, 214], [100, 176], [380, 176], [424, 214]], p, p.roof));
  e.push(R(150, 150, 180, 28, p, p.body));
  e.push(P([[120, 150], [160, 112], [320, 112], [360, 150]], p, p.roof));
  e.push(R(214, 226, 52, 26, p, rgb(p.roofc, 0.45)));
  for (let i = 0; i < 6; i += 1) e.push(R(116 + i * 46, 224, 10, 24, p, rgb(p.bodyc, 0.7)));
  e.push(L(240, 112, 240, 92, p, p.line, 2));
  return e.join("");
}

function paintGarden(p, rng) {
  const e = [];
  e.push(PATH("M40 250 Q120 228 200 244 T440 240 L440 292 L40 292 Z", p, p.roof, p.isPlan ? "" : 'opacity="0.78"'));
  e.push(R(250, 176, 110, 56, p, p.body));
  e.push(P([[232, 176], [270, 142], [340, 142], [378, 176]], p, p.roof));
  e.push(PATH("M120 232 Q140 204 160 232", p, p.roof));
  e.push(R(140, 200, 8, 34, p, p.roof));
  e.push(PATH("M60 214 Q80 190 100 214", p, p.roof));
  e.push(R(78, 196, 6, 32, p, p.roof));
  e.push(PATH("M300 244 Q330 226 360 244 Q390 262 420 244", p, p.accent === "" ? p.roof : p.line, 'opacity="0.6"'));
  e.push(P([[186, 252], [214, 244], [238, 252], [212, 262]], p, p.body));
  e.push(C(110, 150, 22, p, "#9db8a0", 'opacity="0.6"'));
  e.push(C(150, 136, 16, p, "#9db8a0", 'opacity="0.5"'));
  return e.join("");
}

function paintArch(p, rng) {
  const e = [];
  e.push(R(60, 210, 360, 14, p, p.body));
  e.push(R(60, 224, 36, 62, p, p.body));
  e.push(R(384, 224, 36, 62, p, p.body));
  e.push(R(170, 224, 30, 62, p, p.body));
  e.push(R(280, 224, 30, 62, p, p.body));
  for (const cx of [132, 240, 348]) e.push(PATH(`M${cx - 44} 224 A44 44 0 0 1 ${cx + 44} 224`, p, p.roof));
  e.push(L(60, 206, 420, 206, p, p.line, 2));
  for (const cx of [132, 240]) e.push(PATH(`M${cx - 34} 196 A44 44 0 0 1 ${cx + 10} 152`, p, p.line));
  e.push(PATH("M36 286 Q120 268 220 286 T444 284 L444 298 L36 298 Z", p, p.roof, p.isPlan ? "" : 'opacity="0.6"'));
  return e.join("");
}

function paintHouse(p, rng) {
  const e = [];
  e.push(R(70, 276, 340, 10, p, p.roof));
  e.push(R(130, 180, 220, 96, p, p.body));
  e.push(P([[108, 180], [240, 112], [372, 180]], p, p.roof));
  e.push(R(216, 220, 48, 56, p, rgb(p.roofc, 0.6)));
  for (const x of [152, 290]) {
    e.push(R(x, 200, 34, 32, p, p.roof, p.isPlan ? "" : 'opacity="0.55"'));
    e.push(L(x + 17, 200, x + 17, 232, p, p.line, 1));
    e.push(L(x, 216, x + 34, 216, p, p.line, 1));
  }
  e.push(R(196, 100, 14, 30, p, p.roof));
  return e.join("");
}

function paintVillage(p, rng) {
  const e = [];
  e.push(PATH("M20 252 Q130 226 250 246 T460 244 L460 296 L20 296 Z", p, p.roof, p.isPlan ? "" : 'opacity="0.6"'));
  const houses = [[70, 184, 84, 46], [170, 200, 70, 38], [262, 170, 96, 54], [366, 196, 66, 40]];
  for (const [x, y, w, h] of houses) {
    e.push(R(x, y, w, h + 18, p, p.body));
    e.push(P([[x - 10, y], [x + w / 2, y - 30], [x + w + 10, y]], p, p.roof));
    e.push(R(x + w / 2 - 8, y + 22, 16, 26, p, rgb(p.roofc, 0.8)));
    for (let k = 0; k < 3; k += 1) e.push(L(x - 10 + (k + 1) * ((w + 20) / 4), y - (30 - Math.abs(k - 1) * 10), x - 10 + (k + 1) * ((w + 20) / 4), y, p, p.line, 1));
  }
  return e.join("");
}

function paintShell(p, rng) {
  const e = [];
  e.push(R(60, 262, 360, 12, p, p.roof));
  e.push(PATH("M110 262 Q120 130 200 78 Q236 128 238 262 Z", p, p.body));
  e.push(PATH("M222 262 Q230 150 286 96 Q322 152 326 262 Z", p, p.roof));
  e.push(PATH("M312 262 Q322 180 366 134 Q390 182 394 262 Z", p, p.body));
  e.push(PATH("M148 262 Q160 176 204 128", p, p.line));
  e.push(PATH("M258 262 Q266 190 290 144", p, p.line));
  e.push(PATH("M344 262 Q352 208 368 170", p, p.line));
  e.push(L(90, 272, 390, 272, p, p.line, 1.6));
  return e.join("");
}

const PAINTERS = { classic: paintClassic, dome: paintDome, pagoda: paintPagoda, tower: paintTower, hall: paintHall, palace: paintPalace, garden: paintGarden, arch: paintArch, house: paintHouse, village: paintVillage, shell: paintShell };

// INT-04 color board: the five photo-variant tones (body, roof, sky, ground,
// outline) as uppercase hex — parsed from the same deterministic rgb() palette
// the SVG illustration is painted with, so board and image always agree.
const rgbToHex = (s) => {
  const m = /^rgb\((\d+),(\d+),(\d+)\)$/.exec(s);
  return "#" + m.slice(1).map((n) => Number(n).toString(16).padStart(2, "0")).join("").toUpperCase();
};
export function paletteColors(b) {
  const p = paletteFor(b, 0);
  return [p.body, p.roof, p.bg, p.bg2, p.line].map(rgbToHex);
}

// ── public: SVG renderer ───────────────────────────────────────────
export function renderCaseSvg(b, idx = 0) {
  const kindIdx = ((idx % 3) + 3) % 3;
  const p = paletteFor(b, kindIdx);
  const seed = hashStr(b.id + "#" + kindIdx);
  const rng = makeRng(seed + 7);
  const W = 480, H = 320;
  let defs = "";
  let backdrop = "";
  if (p.isPlan) {
    backdrop = `<rect width="${W}" height="${H}" fill="url(#g)"/>`;
    defs += `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#12365a"/><stop offset="1" stop-color="#0a1f36"/></linearGradient>`;
    let grid = "";
    for (let x = 20; x < W; x += 20) grid += `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#9cc4ee" stroke-width="0.5" opacity="${x % 100 === 0 ? 0.35 : 0.14}"/>`;
    for (let y = 20; y < H; y += 20) grid += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#9cc4ee" stroke-width="0.5" opacity="${y % 100 === 0 ? 0.35 : 0.14}"/>`;
    backdrop += grid + `<rect x="14" y="14" width="${W - 28}" height="${H - 28}" fill="none" stroke="#bcd7f7" stroke-width="1.2"/>`;
    backdrop += `<rect x="26" y="272" width="150" height="30" fill="#0f2b46" stroke="#bcd7f7" stroke-width="1"/><text x="34" y="285" fill="#e6f0ff" font-size="11" font-family="Georgia,serif">${escapeXml(b.id)} · ${escapeXml(b.en.slice(0, 16))}</text><text x="34" y="297" fill="#9cc4ee" font-size="8" font-family="sans-serif">DRAWING / PLAN 1:200</text>`;
  } else {
    const grad = kindIdx === 2 ? `<linearGradient id="g" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="${p.bg}"/><stop offset="1" stop-color="${p.bg2}"/></linearGradient>` : `<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.bg}"/><stop offset="0.75" stop-color="${p.bg2}"/><stop offset="1" stop-color="${p.bg2}"/></linearGradient>`;
    defs += grad;
    backdrop = `<rect width="${W}" height="${H}" fill="url(#g)"/>`;
    if (kindIdx !== 0) {
      backdrop += `<circle cx="${340 + Math.round(rng() * 40)}" cy="${64 + Math.round(rng() * 14)}" r="26" fill="#fff8e1" opacity="0.55"/>`;
    }
    backdrop += `<rect y="286" width="${W}" height="34" fill="${rgb(p.roofc, 0.55)}" opacity="${p.isPlan ? 0 : 0.45}"/>`;
    // soft vignette / paper grain
    backdrop += `<rect width="${W}" height="${H}" fill="none" stroke="#000" stroke-opacity="0.12" stroke-width="14"/>`;
  }
  const painter = PAINTERS[p.kind] || paintClassic;
  const art = painter(p, rng);
  const caption = p.isPlan ? "" : `<text x="${W - 14}" y="${H - 12}" text-anchor="end" fill="#000" fill-opacity="0.45" font-size="10" font-family="sans-serif">${kindIdx === 0 ? "ILLUSTRATION" : "RENDER"} · ${escapeXml(b.id)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${escapeXml(b.en)}"><defs>${defs}</defs>${backdrop}<g>${art}</g>${caption}</svg>`;
}

function escapeXml(s) {
  return String(s).replace(/[<>&"']/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" }[ch]));
}

// ── feature vectors (15 dims, 0..1) ────────────────────────────────
// Order: [meanR, meanG, meanB, darkRatio, edgeDensity, horizRatio, vertRatio, diagRatio,
//         avgSat, aspect, centerInk, warmRatio, contrast, lightRatio, inkAmount]
export function featureVectorFor(b, idx = 0) {
  const p = paletteFor(b, ((idx % 3) + 3) % 3);
  const h = hashStr(b.id + "#f" + idx);
  const jitter = ((h % 100) / 100 - 0.5) * 0.06;
  const bg = p.bgc;
  const body = p.roofc;
  const meanR = Math.min(1, Math.max(0, bg[0] * 0.55 + body[0] * 0.45 + jitter));
  const meanG = Math.min(1, Math.max(0, bg[1] * 0.55 + body[1] * 0.45 + jitter));
  const meanB = Math.min(1, Math.max(0, bg[2] * 0.55 + body[2] * 0.45 + jitter));
  const maxc = Math.max(meanR, meanG, meanB), minc = Math.min(meanR, meanG, meanB);
  const sat = maxc <= 0 ? 0 : (maxc - minc) / maxc;
  const lum = 0.299 * meanR + 0.587 * meanG + 0.114 * meanB;
  const total = p.horiz + p.vert + p.diag || 1;
  const contrast = Math.min(1, Math.abs(lum - 0.5) * 1.6 + p.ink * 0.6 + 0.1);
  return [
    round3(meanR), round3(meanG), round3(meanB),
    round3(p.ink), round3(p.edge),
    round3(p.horiz / total), round3(p.vert / total), round3(p.diag / total),
    round3(sat), round3(480 / (480 + 320)),
    round3(p.center), round3(Math.max(0, (meanR - meanB) * 0.5 + 0.5)),
    round3(contrast), round3(Math.min(1, lum * 1.1)), round3(p.isPlan ? 0.82 : p.ink + 0.15)
  ];
}

const round3 = (x) => Math.round(x * 1000) / 1000;
