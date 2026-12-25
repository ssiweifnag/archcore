// EST-01: 造價估算工具 (/estimate).
// API-driven: the options catalogue (programmes, quality/site multipliers,
// cost categories, limits) and every computed estimate come from
// lib/estimate.mjs via /api/legacy/planning/estimate[-options].json — no
// rates, factors or formulas are duplicated in the client. No sign-in.

import { addDict, t, getLang, errText, colon } from "../i18n.js";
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
    "es.note": "單方造價為站內概念估價示範假設（NT$/m²），非市場報價；實際造價依結構、規模與地區調整。分項占比為示意分配。未含土地、建照規費、融資成本與稅費。",
    "es.market.title": "工程市場行情參考",
    "es.market.intro": "市場行情表（{label}，資料日期 {date}），僅供參考，未直接用於上方概念估價計算。",
    "es.market.source": "資料來源",
    "es.market.count": "{n} / {total} 項",
    "es.market.search.ph": "搜尋項目或備註…",
    "es.market.item": "項目規格",
    "es.market.prev": "上季（{label}）",
    "es.market.current": "本季",
    "es.market.unit": "單位",
    "es.market.note": "備註",
    "es.market.empty": "沒有符合的項目",
    "es.market.csv": "下載 CSV"
  },
  en: {
    "es.kicker": "COST ESTIMATE", "es.h1": "Cost estimate tool", "es.lead": "Enter a building type, floor area, quality level and site condition to estimate concept cost, breakdown shares and a price range. No sign-in, no credits.",
    "es.prog": "Building / interior type", "es.optgroup.building": "Building types", "es.optgroup.interior": "Interior types",
    "es.area": "Gross floor area m²", "es.classes": "or classes (school)", "es.quality": "Quality level", "es.site": "Site condition", "es.floors": "Floors",
    "es.total": "Concept cost (NT$)", "es.range": "Plausible range (±{p}%)", "es.unit": "Unit cost NT$/m²", "es.perping": "Per ping NT$",
    "es.breakdown": "Cost breakdown", "es.category": "Item", "es.amount": "Amount (NT$)", "es.share": "Share",
    "es.note": "Unit rates are in-house concept-estimate assumptions (NT$/m²), not market quotations; actual costs vary with structure, scale and region. Shares are indicative. Excludes land, permit fees, financing and taxes.",
    "es.market.title": "Construction market-rate reference",
    "es.market.intro": "Market-rate table ({label}, survey date {date}) for reference only; it is not used in the concept estimate above.",
    "es.market.source": "Source",
    "es.market.count": "{n} / {total} items",
    "es.market.search.ph": "Search items or notes…",
    "es.market.item": "Item",
    "es.market.prev": "Previous ({label})",
    "es.market.current": "Current",
    "es.market.unit": "Unit",
    "es.market.note": "Note",
    "es.market.empty": "No matching items",
    "es.market.csv": "Download CSV"
  }
});

function renderEstimate(mount) {
  const en = () => getLang() === "en";
  const L = (o) => (en() ? o.en : o.zh);
  const fmt = (n) => fmtNum(n);

  const form = h("div", { class: "es-form" }, h("p", { class: "muted" }, "…"));
  const out = h("div", { class: "es-out", "aria-live": "polite" });
  const marketBody = h("div");
  const market = h("details", { class: "es-market card card-pad" },
    h("summary", null, t("es.market.title")),
    marketBody
  );
  mount.replaceChildren(h("div", { class: "page narrow-page" },
    h("p", { class: "kicker" }, t("es.kicker")),
    h("h1", null, t("es.h1")),
    h("p", { class: "lead" }, t("es.lead")),
    h("div", { class: "es-grid" }, form, out),
    market
  ));

  // Market-rate reference table (owner-editable quarterly data).
  const renderMarket = (d) => {
    const meta = d.meta || {};
    const sections = d.sections || [];
    let section = sections[0] ? sections[0].id : "";
    let query = "";
    const body = h("div");
    const draw = () => {
      const sec = sections.find((s) => s.id === section) || sections[0] || { items: [] };
      const q = query.trim().toLowerCase();
      const rows = (sec.items || []).filter((it) => !q || `${it.name} ${it.note || ""}`.toLowerCase().includes(q));
      body.replaceChildren(
        h("p", { class: "tiny muted" }, t("es.market.intro", { label: en() ? meta.labelEn : meta.labelZh, date: meta.published || "—" })),
        h("p", { class: "tiny muted" }, `${t("es.market.source")}${colon()}${en() ? meta.sourceEn : meta.sourceZh}`),
        h("div", { class: "es-market-tools" },
          h("div", { class: "row gap-sm wrap" }, sections.map((s) => h("button", {
            type: "button", class: `chip chip-btn${s.id === section ? " on" : ""}`,
            onClick: () => { section = s.id; draw(); }
          }, en() ? s.en : s.zh))),
          h("input", {
            class: "input input-sm", type: "search", placeholder: t("es.market.search.ph"), value: query,
            onInput: (e) => { query = e.target.value; draw(); }
          }),
          h("a", { class: "btn btn-sm btn-outline", href: "/api/costs/rates.csv", download: "" }, t("es.market.csv"))
        ),
        h("div", { class: "table-wrap" },
          h("table", { class: "data es-market-table" },
            h("thead", null, h("tr", null,
              h("th", null, "#"),
              h("th", null, t("es.market.item")),
              h("th", null, t("es.market.unit")),
              h("th", { class: "num" }, t("es.market.prev", { label: en() ? meta.prevLabelEn : meta.prevLabelZh })),
              h("th", { class: "num" }, t("es.market.current")),
              h("th", null, t("es.market.note"))
            )),
            h("tbody", null, rows.length ? rows.map((it) => h("tr", null,
              h("td", { class: "mono" }, String(it.no)),
              h("td", null, it.name),
              h("td", null, it.unit),
              h("td", { class: "num es-market-prev" }, it.previous),
              h("td", { class: "num" }, h("b", null, it.current)),
              h("td", { class: "tiny muted" }, it.note || "")
            )) : h("tr", null, h("td", { colspan: "6", class: "muted" }, t("es.market.empty"))))
          )
        ),
        h("p", { class: "tiny muted" }, t("es.market.count", { n: rows.length, total: (sec.items || []).length }))
      );
    };
    marketBody.replaceChildren(body);
    draw();
  };
  let disposed = false;
  get("/api/costs/rates").then((d) => { if (!disposed) renderMarket(d); }).catch(() => { /* reference table is optional */ });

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
        h("table", { class: "data" },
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
    disposed = true;
    clearTimeout(debounce);
    if (ctrl) ctrl.abort();
  };
}

route("/estimate", (ctx) => renderEstimate(ctx.mount), { title: { zh: "造價估算工具", en: "Cost estimate tool" } });
