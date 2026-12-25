// EST-01: 造價估算工具 (/estimate).
// API-driven: the options catalogue (programmes, quality/site multipliers,
// cost categories, limits) and every computed estimate come from
// lib/estimate.mjs via /api/legacy/planning/estimate[-options].json — no
// rates, factors or formulas are duplicated in the client. No sign-in.

import { addDict, t, getLang, errText } from "../i18n.js";
import { h, fmtNum, errorBox } from "../ui.js";
import { get } from "../api.js";
import { route } from "../router.js";

addDict({
  zh: {
    "es.kicker": "COST ESTIMATE", "es.h1": "造價估算工具", "es.lead": "輸入類型、樓地板面積、品質等級與基地條件，即時估算概念造價、分項占比與價格區間。免登入、不扣積分。",
    "es.prog": "建築／室內類型", "es.optgroup.building": "建築類型", "es.optgroup.interior": "室內類型",
    "es.area": "樓地板面積 m²", "es.classes": "或班級數（學校）", "es.quality": "品質等級", "es.site": "基地條件", "es.floors": "樓層數",
    "es.total": "概念造價（NT$）", "es.range": "合理區間（±{p}%）", "es.unit": "單方造價 NT$/m²", "es.perping": "每坪造價 NT$",
    "es.breakdown": "分項估算", "es.category": "分項", "es.amount": "金額（NT$）", "es.share": "占比",
    "es.note": "單方造價為站內概念估價示範假設（NT$/m²），非市場報價；實際造價依結構、規模與地區調整。分項占比為示意分配。未含土地、建照規費、融資成本與稅費。"
  },
  en: {
    "es.kicker": "COST ESTIMATE", "es.h1": "Cost estimate tool", "es.lead": "Enter a building type, floor area, quality level and site condition to estimate concept cost, breakdown shares and a price range. No sign-in, no credits.",
    "es.prog": "Building / interior type", "es.optgroup.building": "Building types", "es.optgroup.interior": "Interior types",
    "es.area": "Gross floor area m²", "es.classes": "or classes (school)", "es.quality": "Quality level", "es.site": "Site condition", "es.floors": "Floors",
    "es.total": "Concept cost (NT$)", "es.range": "Plausible range (±{p}%)", "es.unit": "Unit cost NT$/m²", "es.perping": "Per ping NT$",
    "es.breakdown": "Cost breakdown", "es.category": "Item", "es.amount": "Amount (NT$)", "es.share": "Share",
    "es.note": "Unit rates are in-house concept-estimate assumptions (NT$/m²), not market quotations; actual costs vary with structure, scale and region. Shares are indicative. Excludes land, permit fees, financing and taxes."
  }
});

function renderEstimate(mount) {
  const en = () => getLang() === "en";
  const L = (o) => (en() ? o.en : o.zh);
  const fmt = (n) => fmtNum(n);

  const form = h("div", { class: "es-form" }, h("p", { class: "muted" }, "…"));
  const out = h("div", { class: "es-out", "aria-live": "polite" });
  mount.replaceChildren(h("div", { class: "page narrow-page" },
    h("p", { class: "kicker" }, t("es.kicker")),
    h("h1", null, t("es.h1")),
    h("p", { class: "lead" }, t("es.lead")),
    h("div", { class: "es-grid" }, form, out)
  ));

  let seq = 0;
  let ctrl = null;
  let debounce = 0;
  let rangePct = 15;

  const renderResult = (e) => {
    if (!e) { out.replaceChildren(); return; }
    const rows = (e.breakdown || []).filter((b) => b.amount > 0).map((b) => h("tr", null,
      h("td", null, L(b)),
      h("td", { class: "num" }, fmt(b.amount)),
      h("td", { class: "num" }, `${Math.round(b.share * 100)}%`)
    ));
    out.replaceChildren(
      h("div", { class: "es-stats" },
        h("div", { class: "es-stat es-total" }, h("span", null, t("es.total")), h("b", null, `NT$ ${fmt(e.total)}`)),
        h("div", { class: "es-stat" }, h("span", null, t("es.range", { p: rangePct })), h("b", null, `NT$ ${fmt(e.range.low)} – ${fmt(e.range.high)}`)),
        h("div", { class: "es-stat" }, h("span", null, t("es.unit")), h("b", null, `NT$ ${fmt(e.unitRate)}`)),
        h("div", { class: "es-stat" }, h("span", null, t("es.perping")), h("b", null, `NT$ ${fmt(e.perPing)}`))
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

  const buildForm = (options) => {
    const limits = options.limits || {};
    const defaults = limits.defaults || {};
    rangePct = Math.round((Number(limits.rangePct) || 0.15) * 100);

    const opt = (o) => h("option", { value: o.key }, L(o));
    const progSelect = h("select", { class: "select", "aria-label": t("es.prog") },
      h("optgroup", { label: t("es.optgroup.building") }, options.programs.filter((p) => p.scope === "building").map(opt)),
      h("optgroup", { label: t("es.optgroup.interior") }, options.programs.filter((p) => p.scope === "interior").map(opt))
    );
    progSelect.value = defaults.programKey || "generic";
    const qualitySelect = h("select", { class: "select", "aria-label": t("es.quality") }, options.qualities.map(opt));
    qualitySelect.value = defaults.quality || "standard";
    const siteSelect = h("select", { class: "select", "aria-label": t("es.site") }, options.sites.map(opt));
    siteSelect.value = defaults.siteKey || "default";

    const field = (labelKey, input) => h("label", { class: "field" }, h("span", { class: "label" }, t(labelKey)), input);
    const numField = (labelKey, value, min, max) => {
      const input = h("input", { class: "input", type: "number", value: String(value), min: String(min), max: String(max), step: "any" });
      return { input, node: field(labelKey, input) };
    };
    const areaF = numField("es.area", defaults.area ?? 4500, limits.areaMin ?? 12, limits.areaMax ?? 200000);
    const classesF = numField("es.classes", "", 0, limits.classesMax ?? 200);
    const floorsF = numField("es.floors", defaults.floors ?? 3, limits.floorsMin ?? 1, limits.floorsMax ?? 60);

    const fetchEstimate = () => {
      const q = new URLSearchParams({
        prog: progSelect.value,
        area: areaF.input.value || "0",
        classes: classesF.input.value || "0",
        quality: qualitySelect.value,
        site: siteSelect.value,
        floors: floorsF.input.value || "1"
      });
      const mine = ++seq;
      if (ctrl) ctrl.abort();
      ctrl = new AbortController();
      get(`/api/legacy/planning/estimate.json?${q}`, { signal: ctrl.signal })
        .then((d) => { if (mine === seq) renderResult(d.estimate); })
        .catch((err) => {
          if (err && err.name === "AbortError") return;
          if (mine === seq) out.replaceChildren(errorBox(errText(err)));
        });
    };
    const schedule = () => { clearTimeout(debounce); debounce = setTimeout(fetchEstimate, 160); };

    [progSelect, qualitySelect, siteSelect].forEach((s) => s.addEventListener("change", fetchEstimate));
    [areaF.input, classesF.input, floorsF.input].forEach((i) => i.addEventListener("input", schedule));

    form.replaceChildren(
      field("es.prog", progSelect),
      areaF.node,
      classesF.node,
      field("es.quality", qualitySelect),
      field("es.site", siteSelect),
      floorsF.node
    );
    fetchEstimate();
  };

  get("/api/legacy/planning/estimate-options.json")
    .then((d) => buildForm(d.options))
    .catch((err) => { form.replaceChildren(errorBox(errText(err))); });

  return () => {
    clearTimeout(debounce);
    if (ctrl) ctrl.abort();
  };
}

route("/estimate", (ctx) => renderEstimate(ctx.mount), { title: { zh: "造價估算工具", en: "Cost estimate tool" } });
