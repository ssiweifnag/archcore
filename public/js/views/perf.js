// 公開載量儀表板 (/perf): what a visitor actually downloads — initial JS,
// public lazy chunks per route, CSS bundle — measured live from public/ and
// checked against the same budgets the QA gate enforces. No sign-in.

import { addDict, t, errText, colon } from "../i18n.js";
import { h, fmtNum, errorBox, loadingRow } from "../ui.js";
import { get } from "../api.js";
import { route } from "../router.js";

addDict({
  zh: {
    "pf.kicker": "PERFORMANCE", "pf.h1": "公開載量儀表板",
    "pf.lead": "訪客實際下載的 JS 與 CSS 載量，由伺服器即時量測 public/ 檔案並對照 QA 閘門的同一組預算。後台程式碼（僅擁有者下載）單獨計算，不計入公開載量。",
    "pf.tiles.initial": "初始 JS（Brotli）", "pf.tiles.public": "公開 JS 總計（Brotli）",
    "pf.tiles.css": "CSS bundle（Brotli）", "pf.tiles.admin": "後台 JS（不計入公開）",
    "pf.budgets.t": "預算對照", "pf.budgets.actual": "實際", "pf.budgets.limit": "上限",
    "pf.routes.t": "各頁面額外下載", "pf.routes.d": "進入該頁時，除所有訪客都下載的初始 bundle 外，另需下載的模組（含該頁依賴）。",
    "pf.routes.path": "路由", "pf.routes.files": "模組數", "pf.routes.extra": "額外下載（Brotli）", "pf.routes.gzcol": "gzip",
    "pf.gzip": "gzip {n} KiB",
    "pf.ok": "全部預算通過；離線／零依賴檢查通過", "pf.over": "{n} 項預算超標",
    "pf.err": "無法載入效能數據"
  },
  en: {
    "pf.kicker": "PERFORMANCE", "pf.h1": "Public load dashboard",
    "pf.lead": "The JS and CSS a visitor actually downloads, measured live from public/ and checked against the same budgets the QA gate enforces. Owner-console code (downloaded only by the owner) is tracked separately and excluded from the public payload.",
    "pf.tiles.initial": "Initial JS (Brotli)", "pf.tiles.public": "Public JS total (Brotli)",
    "pf.tiles.css": "CSS bundle (Brotli)", "pf.tiles.admin": "Console JS (excluded)",
    "pf.budgets.t": "Budgets", "pf.budgets.actual": "Actual", "pf.budgets.limit": "Limit",
    "pf.routes.t": "Per-route downloads", "pf.routes.d": "Modules fetched when opening each route, on top of the initial bundle every visitor downloads (including the route's own imports).",
    "pf.routes.path": "Route", "pf.routes.files": "Modules", "pf.routes.extra": "Extra download (Brotli)", "pf.routes.gzcol": "gzip",
    "pf.gzip": "gzip {n} KiB",
    "pf.ok": "All budgets pass; the offline / zero-dependency check passes", "pf.over": "{n} budgets exceeded",
    "pf.err": "Could not load performance data"
  }
});

const KIB = 1024;
const kib = (n) => (n / KIB).toFixed(1);

function renderPerf(mount) {
  const root = h("div", { class: "container-wide page pf-page" }, loadingRow(t("common.loading")));
  mount.replaceChildren(root);

  get("/api/perf/budget").then((d) => {
    // The API spreads the report at the top level (no "report" wrapper).
    const report = { ok: d.ok, totals: d.totals || {}, budgets: d.budgets || [], routes: d.routes || [], violations: d.violations || [] };
    const totals = report.totals || {};
    const budgets = report.budgets || [];
    const routes = report.routes || [];
    const violations = report.violations || [];
    const ok = report.ok !== false;
    const show = (pair) => `${kib(pair.br)} KiB`;

    const budgetsOk = budgets.every((b) => b.ok);
    const tiles = [
      { k: "pf.tiles.initial", v: `${kib(totals.initialJs.br)} KiB`, s: t("pf.gzip", { n: kib(totals.initialJs.gz) }), ok: true },
      { k: "pf.tiles.public", v: `${kib(totals.initialJs.br + totals.publicLazyJs.br)} KiB`, s: t("pf.gzip", { n: kib(totals.initialJs.gz + totals.publicLazyJs.gz) }), ok: true },
      { k: "pf.tiles.css", v: `${kib(totals.css.br)} KiB`, s: t("pf.gzip", { n: kib(totals.css.gz) }), ok: true },
      { k: "pf.tiles.admin", v: `${kib(totals.adminJs.br)} KiB`, s: t("pf.gzip", { n: kib(totals.adminJs.gz) }), ok: true }
    ];
    const budgetRows = budgets.map((b) => h("tr", null,
      h("td", null, b.label),
      h("td", { class: "num mono" }, `${kib(b.actual)} KiB`),
      h("td", { class: "num mono muted" }, `${kib(b.limit)} KiB`),
      h("td", { class: "pf-bar-cell" },
        h("div", { class: "pf-bar-track", "aria-hidden": "true" },
          h("span", { class: `pf-bar-fill${b.ok ? "" : " over"}`, style: `width:${Math.min(100, b.usedPct)}%` })),
        h("span", { class: "pf-pct mono" }, `${b.usedPct}%`)
      ),
      h("td", null, h("span", { class: `badge ${b.ok ? "badge-ok" : "badge-danger"}` }, b.ok ? "PASS" : "FAIL"))
    ));
    const routeRows = routes.map((r) => h("tr", null,
      h("td", null, h("a", { href: `#${r.path}` }, `#${r.path}`)),
      h("td", { class: "num mono" }, String(r.files)),
      h("td", { class: "num mono" }, `${kib(r.extraBr)} KiB`),
      h("td", { class: "num mono muted" }, t("pf.gzip", { n: kib(r.extraGz) }))
    ));

    root.replaceChildren(
      h("p", { class: "kicker" }, t("pf.kicker")),
      h("h1", null, t("pf.h1")),
      h("p", { class: "lead" }, t("pf.lead")),
      h("div", { class: "pf-tiles" }, tiles.map((tl) => h("div", { class: `pf-tile${tl.ok ? "" : " pf-over"}` },
        h("span", null, t(tl.k)), h("b", null, tl.v), h("i", null, tl.s)
      ))),
      h("h2", { class: "pf-h" }, t("pf.budgets.t")),
      h("div", { class: "table-wrap" },
        h("table", { class: "data pf-table" },
          h("thead", null, h("tr", null,
            h("th", null, ""), h("th", { class: "num" }, t("pf.budgets.actual")),
            h("th", { class: "num" }, t("pf.budgets.limit")), h("th", null, ""), h("th", null, "")
          )),
          h("tbody", null, budgetRows)
        )
      ),
      h("h2", { class: "pf-h" }, t("pf.routes.t")),
      h("p", { class: "muted" }, t("pf.routes.d")),
      h("div", { class: "table-wrap" },
        h("table", { class: "data pf-table" },
          h("thead", null, h("tr", null,
            h("th", null, t("pf.routes.path")), h("th", { class: "num" }, t("pf.routes.files")),
            h("th", { class: "num" }, t("pf.routes.extra")), h("th", { class: "num" }, t("pf.routes.gzcol"))
          )),
          h("tbody", null, routeRows)
        )
      ),
      ok
        ? h("p", { class: "pf-ok-line" }, "✓ " + t("pf.ok"))
        : h("p", { class: "pf-ok-line pf-over-line" }, "✗ " + t("pf.over", { n: budgets.filter((b) => !b.ok).length })),
      violations.length ? h("p", { class: "tiny muted" }, violations.join("; ")) : null
    );
  }).catch((err) => {
    root.replaceChildren(
      h("p", { class: "kicker" }, t("pf.kicker")),
      h("h1", null, t("pf.h1")),
      errorBox(`${t("pf.err")}${errText(err) ? colon() + errText(err) : ""}`)
    );
  });
}

route("/perf", (ctx) => renderPerf(ctx.mount), { title: { zh: "公開載量儀表板", en: "Public load dashboard" } });
