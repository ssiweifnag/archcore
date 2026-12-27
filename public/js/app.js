// Application shell: top navigation, footer, route rendering, global error handling.

import { t, getLang, setLang, onLangChange, errText } from "./i18n.js";
import { state, refreshMe, onAuth, clearSession, isLoggedIn, isOwner } from "./state.js";
import { onUnauthorized, post } from "./api.js";
import { h, toast, fmtNum } from "./ui.js";
import { startRouter, rerender, navigate, buildHash, activePath, getCurrent, lazyRoute } from "./router.js";

// The landing view is the only view bundled on first paint. Every other view
// (and its components/panels) is imported on demand by lazyRoute — the meta
// passed here mirrors the view's own route() meta so auth/owner guards, the
// page title and dark mode apply before the chunk arrives.
import "./views/landing.js";

lazyRoute("/about", () => import("./views/about.js"), { title: { zh: "關於平台", en: "About" } });
lazyRoute("/feedback", () => import("./views/feedback.js"), { title: { zh: "意見回饋", en: "Feedback" } });
lazyRoute("/login", () => import("./views/login.js"), { title: { zh: "登入", en: "Sign in" } });
lazyRoute("/home", () => import("./views/archvista-home.js"), { title: { zh: "繪真見築", en: "ArchVista" } });
lazyRoute("/search", () => import("./views/search.js"), { title: { zh: "案例檢索", en: "Case search" } });
lazyRoute("/planning", () => import("./views/planning.js"), { title: { zh: "智能策劃", en: "AI planning" } });
lazyRoute("/tools/climate", () => import("./views/climate.js"), { title: { zh: "基地氣候工具", en: "Site climate tools" } });
lazyRoute("/estimate", () => import("./views/estimate.js"), { title: { zh: "造價估算工具", en: "Cost estimate tool" } });
lazyRoute("/perf", () => import("./views/perf.js"), { title: { zh: "公開載量儀表板", en: "Public load dashboard" } });
lazyRoute("/class", () => import("./views/class.js"), { title: { zh: "班級模式", en: "Class mode" } });
lazyRoute("/zhizhu", () => import("./views/zhizhu.js"), { title: { zh: "知築經緯", en: "ArchWeave" } });
lazyRoute("/cross-history", () => import("./views/cross-history.js"), { title: { zh: "時空鑑築", en: "ChronoArch" } });
lazyRoute("/history", () => import("./views/history.js"), { title: { zh: "歷史智能問答", en: "History Q&A" } });
lazyRoute("/atlas", () => import("./views/atlas.js"), { title: { zh: "全球建築圖譜", en: "World atlas" }, dark: false });
lazyRoute("/admin/stats", () => import("./views/admin.js"), {
  auth: true,
  owner: true,
  title: { zh: "營運後台", en: "Admin console" }
});

const BRAND_MARK = `
<svg class="brand-mark" viewBox="0 0 64 64" aria-hidden="true">
  <rect width="64" height="64" rx="10" fill="#0e2743"/>
  <rect x="4" y="4" width="56" height="56" rx="7" fill="none" stroke="#93b1f7" stroke-opacity=".35"/>
  <path d="M32 11 53 25H11Z" fill="#f1f4fa"/>
  <rect x="17" y="29" width="5" height="20" fill="#f1f4fa"/>
  <rect x="42" y="29" width="5" height="20" fill="#f1f4fa"/>
  <rect x="26" y="29" width="4" height="20" fill="#93b1f7"/>
  <rect x="34" y="29" width="4" height="20" fill="#93b1f7"/>
  <rect x="11" y="50" width="42" height="4" rx="1" fill="#ff7a5c"/>
  <circle cx="32" cy="25" r="3" fill="#0e2743"/>
</svg>`;

function navItems() {
  const p = activePath();
  const inGroup = (list) => list.some((x) => p === x || p.startsWith(x + "/"));
  return [
    { href: "/", label: t("nav.home"), active: p === "/", dot: "" },
    { href: "/zhizhu", label: t("nav.aw"), active: inGroup(["/zhizhu"]), dot: "d1" },
    { href: "/cross-history", label: t("nav.ca"), active: inGroup(["/cross-history", "/history"]), dot: "d2" },
    { href: "/atlas", label: t("nav.atlas"), active: inGroup(["/atlas"]), dot: "d2" },
    { href: "/home", label: t("nav.av"), active: inGroup(["/home", "/search", "/planning", "/tools", "/estimate", "/class"]), dot: "d3" },
    { href: "/perf", label: t("nav.perf"), active: inGroup(["/perf"]), dot: "d2" }
  ];
}

function renderTopbar() {
  const bar = document.getElementById("topbar");
  if (!bar) return;
  const lang = getLang();
  const link = (it) => h("a", { class: `nav-link${it.active ? " active" : ""}`, href: "#" + it.href, "aria-current": it.active ? "page" : null },
    it.dot ? h("i", { class: `nav-dot ${it.dot}` }) : null, it.label);

  const brand = h("a", { class: "brand", href: "#/", "aria-label": t("brand.name") + " " + t("brand.sub") },
    h("span", { html: BRAND_MARK }),
    h("span", null, h("span", { class: "brand-name" }, t("brand.name")), h("span", { class: "brand-sub" }, t("brand.sub")))
  );

  const navToggle = h("button", { type: "button", class: "nav-toggle", "aria-label": t("nav.toggleLabel"), "aria-expanded": "false", "aria-controls": "main-nav", onClick: () => {
    const nav = document.querySelector(".nav");
    const open = nav?.classList.toggle("open") ?? false;
    navToggle.setAttribute("aria-expanded", String(open));
    const bars = navToggle.querySelectorAll(".bar");
    if (bars.length === 3) {
      bars[0].style.transform = open ? "rotate(45deg) translate(4px, 4px)" : "";
      bars[1].style.opacity = open ? "0" : "1";
      bars[2].style.transform = open ? "rotate(-45deg) translate(4px, -4px)" : "";
    }
  } }, h("span", { class: "bar" }), h("span", { class: "bar" }), h("span", { class: "bar" }));

  const nav = h("nav", { class: "nav", id: "main-nav", "aria-label": t("nav.mainLabel") }, navItems().map(link));

  const langToggle = h("div", { class: "lang-toggle", role: "group", "aria-label": t("nav.langLabel") },
    h("button", { type: "button", class: lang === "zh" ? "on" : "", "aria-pressed": lang === "zh", onClick: () => setLang("zh") }, t("lang.zh")),
    h("button", { type: "button", class: lang === "en" ? "on" : "", "aria-pressed": lang === "en", onClick: () => setLang("en") }, t("lang.en"))
  );

  const right = [langToggle];
  if (isLoggedIn()) {
    right.push(h("span", { class: "chip-credits", title: t("credits.title") }, t("credits.chip"), " ", h("b", null, fmtNum(Number(state.credits) || 0))));
    right.push(h("a", { class: `icon-btn${activePath() === "/feedback" ? " active" : ""}`, href: "#/feedback", title: t("nav.feedback"), "aria-label": t("nav.feedback") },
      h("span", { style: "font-size:.82rem;padding:0 4px" }, t("nav.feedback"))));
    if (isOwner()) right.push(h("a", { class: "btn-nav-ghost", href: "#/admin/stats" }, t("nav.admin")));
    const initial = (state.user.username || "?").slice(0, 1).toUpperCase();
    right.push(h("span", { class: "user-menu", title: state.user.username },
      h("span", { class: "avatar", "aria-hidden": "true" }, initial),
      h("span", { class: "uname" }, state.user.username)
    ));
    right.push(h("button", { type: "button", class: "icon-btn", title: t("nav.logout"), "aria-label": t("nav.logout"), style: "font-size:.82rem;padding:6px 8px", onClick: () => {
      clearSession();
      toast(t("nav.logout"), "info");
      const cur = getCurrent();
      if (!cur || cur.meta.auth) navigate("/");
    } }, t("nav.logout")));
  } else {
    right.push(h("a", { class: "icon-btn", href: "#/feedback", title: t("nav.feedback"), "aria-label": t("nav.feedback"), style: "font-size:.82rem;padding:6px 8px" }, t("nav.feedback")));
    right.push(h("a", { class: "btn-nav-ghost", href: "#/login" }, t("nav.login")));
  }

  bar.replaceChildren(h("div", { class: "topbar-inner" }, brand, navToggle, nav, h("div", { class: "topbar-right" }, right)));
}

function renderFooter() {
  const f = document.getElementById("footer");
  if (!f) return;
  // h2 keeps the heading outline sequential on every page (h1 → h2 → footer columns) for screen readers.
  const col = (title, links) => h("div", null, h("h2", null, title), links.map((l) => h("a", { href: "#" + l.href }, l.label)));
  f.replaceChildren(
    h("div", { class: "footer-inner" },
      h("div", null,
        h("div", { class: "footer-brand" }, pickName()),
        h("p", null, t("footer.tagline"))
      ),
      col(t("footer.col.agents"), [
        { href: "/zhizhu", label: t("footer.agent.aw") },
        { href: "/cross-history", label: t("footer.agent.ca") },
        { href: "/home", label: t("footer.agent.av") },
        { href: "/atlas", label: t("nav.atlas") }
      ]),
      col(t("footer.col.platform"), [
        { href: "/", label: t("nav.home") },
        { href: "/atlas", label: t("nav.atlas") },
        { href: "/tools/climate", label: t("footer.link.climate") },
        { href: "/class", label: t("footer.link.class") },
        { href: "/perf", label: t("footer.link.perf") },
        { href: "/about", label: t("footer.about") },
        { href: "/feedback", label: t("nav.feedback") }
      ]),
      col(t("footer.col.account"), isLoggedIn()
        ? [{ href: "/search", label: t("footer.link.search") }, { href: "/planning", label: t("footer.link.planning") }, { href: "/zhizhu", label: t("nav.aw") }]
        : [{ href: "/login", label: t("nav.login") }, { href: "/login?tab=register", label: t("footer.link.register") }]
      )
    ),
    h("div", { class: "footer-bottom" }, h("div", { class: "container" }, h("span", null, t("footer.disclaimer")), h("span", null, t("footer.langnote"))))
  );
}

function pickName() {
  return t("brand.full");
}

function renderShell() {
  // Localize static shell text that lives in index.html (skip link, meta description).
  const sk = document.querySelector(".skip-link");
  if (sk) sk.textContent = t("skip");
  const md = document.querySelector('meta[name="description"]');
  if (md) md.setAttribute("content", t("meta.description"));
  renderTopbar();
  renderFooter();
}

async function renderRoute(ctx) {
  const view = document.getElementById("view");
  const meta = ctx.meta || {};

  if (meta.auth && !state.user) {
    navigate(buildHash("/login", { next: buildHash(ctx.path, ctx.query) }), { replace: true });
    return undefined;
  }
  if (meta.owner && !isOwner()) {
    toast(t("err.FORBIDDEN"), "err");
    navigate("/home", { replace: true });
    return undefined;
  }

  renderTopbar();
  view.className = "view" + (meta.dark ? " view-dark" : "");
  view.replaceChildren();
  const m = meta.title;
  const brandTitle = t("brand.docTitle");
  document.title = m ? `${getLang() === "en" ? m.en : m.zh} · ${brandTitle}` : brandTitle;
  window.scrollTo({ top: 0, behavior: "auto" });

  if (!ctx.handler) {
    view.appendChild(h("div", { class: "container page" }, h("div", { class: "empty" },
      h("div", { class: "big", style: "font-size:3rem;font-family:var(--font-serif)" }, "404"),
      h("p", null, t("notFound.body")),
      h("a", { class: "btn btn-primary", href: "#/" }, t("nav.home"))
    )));
    return undefined;
  }

  if (!ctx.isRefresh) {
    post("/api/legacy/metrics/pageview", { path: ctx.path, ref: document.referrer || "" }).catch(() => { /* analytics are best-effort */ });
  }

  try {
    return await ctx.handler({ ...ctx, mount: view });
  } catch (err) {
    console.error("[app] view failed:", err);
    view.appendChild(h("div", { class: "container page" }, h("div", { class: "alert alert-danger", role: "alert" }, errText(err))));
    return undefined;
  }
}

onLangChange(() => {
  renderShell();
  rerender();
});

onAuth(() => { renderTopbar(); });

onUnauthorized(() => {
  const was = isLoggedIn();
  clearSession();
  if (was) toast(t("err.UNAUTHORIZED"), "err");
  const cur = getCurrent();
  if (cur && cur.meta && cur.meta.auth) {
    navigate(buildHash("/login", { next: buildHash(cur.path, cur.query) }), { replace: true });
  }
});

async function boot() {
  renderShell();
  await refreshMe();
  startRouter(renderRoute);
}

boot();
