// EST-01: 造價估算工具 (/estimate). Parametric concept estimate in the
// browser — same assumptions as lib/estimate.mjs (duplicated here so the
// tool works without API calls and stays in sync with the planning brief's
// quoted figures). No sign-in, no credits.

import { addDict, t, getLang } from "../i18n.js";
import { h, fmtNum } from "../ui.js";
import { route } from "../router.js";

addDict({
  zh: {
    "es.kicker": "COST ESTIMATE", "es.h1": "造價估算工具", "es.lead": "輸入類型、樓地板面積、品質等級與基地條件，即時估算概念造價、分項占比與價格區間。免登入、不扣積分。",
    "es.prog": "建築／室內類型", "es.optgroup.building": "建築類型", "es.optgroup.interior": "室內類型",
    "es.area": "樓地板面積 m²", "es.classes": "或班級數（學校）", "es.quality": "品質等級", "es.site": "基地條件", "es.floors": "樓層數",
    "es.q.economy": "經濟型", "es.q.standard": "標準型", "es.q.premium": "精緻型",
    "es.total": "概念造價（NT$）", "es.range": "合理區間（±15%）", "es.unit": "單方造價 NT$/m²", "es.perping": "每坪造價 NT$",
    "es.breakdown": "分項估算", "es.category": "分項", "es.amount": "金額（NT$）", "es.share": "占比",
    "es.cat.foundations": "基礎工程", "es.cat.structure": "主體結構", "es.cat.finishes": "建築與裝修", "es.cat.mep": "機電設備", "es.cat.sitework": "景觀與戶外", "es.cat.design": "設計與監造",
    "es.note": "單方造價為站內概念估價示範假設（NT$/m²），非市場報價；實際造價依結構、規模與地區調整。分項占比為示意分配。未含土地、建照規費、融資成本與稅費。",
    "es.invalid": "請輸入有效數值"
  },
  en: {
    "es.kicker": "COST ESTIMATE", "es.h1": "Cost estimate tool", "es.lead": "Enter a building type, floor area, quality level and site condition to estimate concept cost, breakdown shares and a price range. No sign-in, no credits.",
    "es.prog": "Building / interior type", "es.optgroup.building": "Building types", "es.optgroup.interior": "Interior types",
    "es.area": "Gross floor area m²", "es.classes": "or classes (school)", "es.quality": "Quality level", "es.site": "Site condition", "es.floors": "Floors",
    "es.q.economy": "Economy", "es.q.standard": "Standard", "es.q.premium": "Premium",
    "es.total": "Concept cost (NT$)", "es.range": "Plausible range (±15%)", "es.unit": "Unit cost NT$/m²", "es.perping": "Per ping NT$",
    "es.breakdown": "Cost breakdown", "es.category": "Item", "es.amount": "Amount (NT$)", "es.share": "Share",
    "es.cat.foundations": "Foundations", "es.cat.structure": "Structure", "es.cat.finishes": "Finishes & fit-out", "es.cat.mep": "MEP systems", "es.cat.sitework": "Sitework & landscape", "es.cat.design": "Design & supervision",
    "es.note": "Unit rates are in-house concept-estimate assumptions (NT$/m²), not market quotations; actual costs vary with structure, scale and region. Shares are indicative. Excludes land, permit fees, financing and taxes.",
    "es.invalid": "Enter valid numbers"
  }
});

// Mirrors lib/estimate.mjs — keep in sync.
const PROGRAMS = {
  school: { zh: "學校", en: "School", rate: 62000, scope: "building" },
  library: { zh: "圖書館", en: "Library", rate: 68000, scope: "building" },
  culture: { zh: "文化中心", en: "Cultural centre", rate: 72000, scope: "building" },
  housing: { zh: "住宅", en: "Housing", rate: 58000, scope: "building" },
  renewal: { zh: "都市更新", en: "Urban renewal", rate: 64000, scope: "building" },
  exhibition: { zh: "展覽館", en: "Exhibition", rate: 78000, scope: "building" },
  generic: { zh: "綜合建築", en: "General building", rate: 65000, scope: "building" },
  "residential-unit": { zh: "住宅室內", en: "Residential interior", rate: 42000, scope: "interior" },
  "office-partition": { zh: "辦公隔間", en: "Office interior", rate: 36000, scope: "interior" },
  storefront: { zh: "店面", en: "Storefront", rate: 48000, scope: "interior" }
};
const QUALITIES = { economy: 0.85, standard: 1, premium: 1.25 };
const SITES = { default: 1, urban: 1.03, water: 1.05, oldtown: 1.06, slope: 1.08, nature: 1.1 };
const SITE_LABELS = {
  default: { zh: "一般地段", en: "General" }, urban: { zh: "城市中心區", en: "City centre" },
  water: { zh: "濱水地段", en: "Waterfront" }, oldtown: { zh: "舊城更新地段", en: "Historic district" },
  slope: { zh: "山麓坡地", en: "Hillside" }, nature: { zh: "自然山林", en: "Natural landscape" }
};
const CATEGORIES = [
  { key: "foundations", b: 0.08, i: 0 },
  { key: "structure", b: 0.34, i: 0.04 },
  { key: "finishes", b: 0.28, i: 0.52 },
  { key: "mep", b: 0.22, i: 0.36 },
  { key: "sitework", b: 0.05, i: 0.02 },
  { key: "design", b: 0.03, i: 0.06 }
];
const PING_PER_M2 = 3.3058;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function compute({ prog, area, classes, quality, site, floors }) {
  const spec = PROGRAMS[prog] || PROGRAMS.generic;
  let a = Math.round(Number(area) || 0);
  if (!(a >= 12 && a <= 200000)) {
    const cls = clamp(Math.round(Number(classes) || 0), 0, 200);
    a = cls > 0 ? Math.round((cls * 65) / 0.45 / 100) * 100 : spec.scope === "interior" ? 90 : 4500;
  }
  const qf = QUALITIES[quality] || 1;
  const sf = SITES[site] || 1;
  const fl = clamp(Math.floor(Number(floors) || 1), 1, 60);
  const ff = clamp(1 + (fl - 1) * 0.006, 1, 1.04);
  const unitRate = Math.round(spec.rate * qf * sf * ff);
  const total = unitRate * a;
  const breakdown = CATEGORIES.map((c) => {
    const share = spec.scope === "interior" ? c.i : c.b;
    return { key: c.key, share, amount: Math.round(total * share) };
  });
  const drift = total - breakdown.reduce((s, b) => s + b.amount, 0);
  if (drift !== 0) {
    const largest = breakdown.reduce((m, b, i) => (b.amount > breakdown[m].amount ? i : m), 0);
    breakdown[largest].amount += drift;
  }
  return {
    area: a, unitRate, total,
    perPing: Math.round(unitRate * PING_PER_M2),
    range: { low: Math.round(total * 0.85), high: Math.round(total * 1.15) },
    breakdown
  };
}

function renderEstimate(mount) {
  const en = getLang() === "en";
  const L = (o) => (en ? o.en : o.zh);

  const progSelect = h("select", { class: "select", "aria-label": t("es.prog") },
    h("optgroup", { label: t("es.optgroup.building") },
      Object.entries(PROGRAMS).filter(([, p]) => p.scope === "building").map(([k, p]) => h("option", { value: k }, L(p)))),
    h("optgroup", { label: t("es.optgroup.interior") },
      Object.entries(PROGRAMS).filter(([, p]) => p.scope === "interior").map(([k, p]) => h("option", { value: k }, L(p))))
  );
  const qualitySelect = h("select", { class: "select", "aria-label": t("es.quality") },
    Object.keys(QUALITIES).map((k) => h("option", { value: k }, t(`es.q.${k}`)))
  );
  qualitySelect.value = "standard";
  const siteSelect = h("select", { class: "select", "aria-label": t("es.site") },
    Object.keys(SITES).map((k) => h("option", { value: k }, L(SITE_LABELS[k])))
  );
  const field = (labelKey, input) => h("label", { class: "field" }, h("span", { class: "label" }, t(labelKey)), input);
  const numField = (labelKey, value, min, max) => {
    const input = h("input", { class: "input", type: "number", value: String(value), min: String(min), max: String(max), step: "any" });
    return { input, node: field(labelKey, input) };
  };
  const areaF = numField("es.area", 3500, 12, 200000);
  const classesF = numField("es.classes", "", 0, 200);
  const floorsF = numField("es.floors", 3, 1, 60);

  const out = h("div", { class: "es-out", "aria-live": "polite" });
  const update = () => {
    const r = compute({
      prog: progSelect.value, area: areaF.input.value, classes: classesF.input.value,
      quality: qualitySelect.value, site: siteSelect.value, floors: floorsF.input.value
    });
    const fmt = (n) => fmtNum(n);
    const rows = r.breakdown.filter((b) => b.amount > 0).map((b) => h("tr", null,
      h("td", null, t(`es.cat.${b.key}`)),
      h("td", { class: "num" }, fmt(b.amount)),
      h("td", { class: "num" }, `${Math.round(b.share * 100)}%`)
    ));
    out.replaceChildren(
      h("div", { class: "es-stats" },
        h("div", { class: "es-stat es-total" }, h("span", null, t("es.total")), h("b", null, `NT$ ${fmt(r.total)}`)),
        h("div", { class: "es-stat" }, h("span", null, t("es.range")), h("b", null, `NT$ ${fmt(r.range.low)} – ${fmt(r.range.high)}`)),
        h("div", { class: "es-stat" }, h("span", null, t("es.unit")), h("b", null, `NT$ ${fmt(r.unitRate)}`)),
        h("div", { class: "es-stat" }, h("span", null, t("es.perping")), h("b", null, `NT$ ${fmt(r.perPing)}`))
      ),
      h("h3", { class: "es-h" }, t("es.breakdown")),
      h("div", { class: "es-table-wrap" },
        h("table", { class: "es-table" },
          h("thead", null, h("tr", null, h("th", null, t("es.category")), h("th", { class: "num" }, t("es.amount")), h("th", { class: "num" }, t("es.share")))),
          h("tbody", null, rows)
        )
      ),
      h("p", { class: "es-note" }, t("es.note"))
    );
  };
  [progSelect, qualitySelect, siteSelect].forEach((s) => s.addEventListener("change", update));
  [areaF.input, classesF.input, floorsF.input].forEach((i) => i.addEventListener("input", update));

  mount.replaceChildren(h("div", { class: "page narrow-page" },
    h("p", { class: "kicker" }, t("es.kicker")),
    h("h1", null, t("es.h1")),
    h("p", { class: "lead" }, t("es.lead")),
    h("div", { class: "es-grid" },
      h("div", { class: "es-form" },
        field("es.prog", progSelect),
        areaF.node,
        classesF.node,
        field("es.quality", qualitySelect),
        field("es.site", siteSelect),
        floorsF.node
      ),
      out
    )
  ));
  update();
}

route("/estimate", (ctx) => renderEstimate(ctx.mount), { title: { zh: "造價估算工具", en: "Cost estimate tool" } });
