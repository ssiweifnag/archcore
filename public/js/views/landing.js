// Landing page: editorial cover centred on the FCU School of Architecture, title-block
// statistics, college atlas (five programmes · faculty · official introductions),
// scrollytelling path, editorial spread + agent dossiers, bento capabilities and CTA.
// Motion is dependency-free (lib/motion.js) and fully disabled under prefers-reduced-motion.

import { t, pick, isEn, getLang } from "../i18n.js";
import { h, svgIcon, ICONS, fmtNum } from "../ui.js";
import { get } from "../api.js";
import { route, buildHash } from "../router.js";
import "./landing-i18n.js";
import { BLUEPRINT, FIG_WEAVE, FIG_CHRONO, FIG_SHEET } from "./landing-art.js";
import {
  reducedMotion, animate, EASE, countUp, revealOnScroll, watchSteps, trackProgress, drawStrokes
} from "../lib/motion.js";

const SCROLL_STEPS = [
  { n: 1, href: "/zhizhu", fig: FIG_WEAVE },
  { n: 2, href: "/cross-history", fig: FIG_CHRONO },
  { n: 3, href: "/home", fig: FIG_SHEET }
];

const CAP_ICONS = [ICONS.search, ICONS.graph, ICONS.doc, ICONS.clock, ICONS.spark, ICONS.cube];
const PROGRAMME_IDS = ["p01", "p02", "p03", "p04", "p05"];
const JOB_EN = {
  "特約講座": "Distinguished Chair Professor",
  "專任教授": "Full-time Professor",
  "專任副教授": "Full-time Associate Professor",
  "專任助理教授": "Full-time Assistant Professor",
  "專任講師": "Full-time Lecturer",
  "兼任教授": "Adjunct Professor",
  "兼任副教授": "Adjunct Associate Professor",
  "兼任助理教授": "Adjunct Assistant Professor",
  "兼任講師": "Adjunct Lecturer"
};

function statCell(key, labelKey) {
  return h("div", { class: "stat-cell" },
    h("div", { class: "n", dataset: { stat: key } }, "—"),
    h("div", { class: "l" }, t(labelKey))
  );
}

function agentCard(cls, idx, prefix, bullets, href) {
  return h("a", { class: `agent-card ${cls}`, href: "#" + href, "data-reveal": true },
    h("div", { class: "idx" }, idx),
    h("h3", null, t(`landing.${prefix}.name`)),
    h("div", { class: "en" }, t(`landing.${prefix}.en`)),
    h("div", { class: "slogan" }, t(`landing.${prefix}.slogan`)),
    h("p", null, t(`landing.${prefix}.desc`)),
    h("ul", null, bullets.map((b) => h("li", null, t(b)))),
    h("span", { class: "go" }, t(`landing.${prefix}.cta`), h("span", { "aria-hidden": "true" }, "→"))
  );
}

function scrollStep(s) {
  const k = `landing.scroll.s${s.n}`;
  return h("li", { class: "scrolly-step", dataset: { step: String(s.n - 1) } },
    h("span", { class: "step-ghost", "aria-hidden": "true" }, String(s.n).padStart(2, "0")),
    h("div", { class: "step-kicker" }, t(`${k}.k`)),
    h("div", { class: "step-q" }, t(`${k}.q`)),
    h("h3", null, t(`${k}.t`)),
    h("p", null, t(`${k}.d`)),
    h("a", { class: "step-go", href: "#" + s.href }, t(`${k}.cta`), h("span", { "aria-hidden": "true" }, " →"))
  );
}

// Decorative mini-visuals for the bento tiles.
function bentoVisual(kind) {
  if (kind === "media") {
    const rows = [
      [pick("示意圖", "Illustration"), 86], [pick("圖紙", "Drawing"), 64], [pick("渲染", "Render"), 74]
    ];
    return h("div", { class: "bt-vis bt-media", "aria-hidden": "true" },
      rows.map(([label, w]) => h("div", { class: "bt-media-row" },
        h("span", { class: "bt-media-k mono" }, label),
        h("span", { class: "bt-media-bar" }, h("i", { style: `width:${w}%` }))
      ))
    );
  }
  if (kind === "graph") {
    return h("div", { class: "bt-vis bt-graph", "aria-hidden": "true", html: `
      <svg viewBox="0 0 180 84" focusable="false">
        <g stroke="#93b1f7" stroke-width="1.3" fill="none" opacity=".7">
          <path d="M28 46 L74 22" /><path d="M28 46 L74 64" /><path d="M74 22 L128 36" /><path d="M74 64 L128 36" /><path d="M128 36 L158 60" />
        </g>
        <g fill="#0a1f38" stroke="#93b1f7" stroke-width="1.6">
          <circle cx="28" cy="46" r="9" /><circle cx="74" cy="22" r="9" /><circle cx="74" cy="64" r="9" /><circle cx="128" cy="36" r="9" /><circle cx="158" cy="60" r="8" />
        </g>
        <circle cx="128" cy="36" r="4" fill="#ff9d85" /><circle cx="74" cy="64" r="4" fill="#ff9d85" />
      </svg>` });
  }
  if (kind === "stream") {
    return h("div", { class: "bt-vis bt-stream", "aria-hidden": "true" },
      [92, 70, 84, 54].map((w, i) => h("span", { class: "bt-stream-line", style: `width:${w}%`, dataset: { i: String(i) } })),
      h("span", { class: "bt-stream-caret" })
    );
  }
  if (kind === "open") {
    return h("div", { class: "bt-vis bt-open", "aria-hidden": "true" },
      h("span", { class: "bt-open-badge" }, pick("免帳號 · 直接試用", "No account · try it")),
      h("span", { class: "bt-open-line", "aria-hidden": "true" }),
      h("span", { class: "bt-open-badge dim" }, pick("訪客每日免費額度", "Free daily guest quota"))
    );
  }
  if (kind === "floor3d") {
    return h("div", { class: "bt-vis bt-floor3d", "aria-hidden": "true", html: `
      <svg viewBox="0 0 180 84" focusable="false">
        <g fill="none" stroke="#93b1f7" stroke-width="1.2" opacity=".75">
          <path d="M30 40 L90 12 L150 40" />
          <path d="M30 40 L30 62 L90 90 L150 62 L150 40" transform="translate(0,-18)" />
          <path d="M30 22 L90 -6 L150 22" transform="translate(0,18)" />
          <path d="M90 12 L90 30" />
        </g>
        <g fill="#0a1f38" stroke="#93b1f7" stroke-width="1.4" transform="translate(0,-8)">
          <path d="M60 44 L90 30 L120 44 L90 58 Z" />
        </g>
        <circle cx="90" cy="22" r="4" fill="#ff9d85" />
      </svg>` });
  }
  return h("div", { class: "bt-vis bt-globe", "aria-hidden": "true", html: `
    <svg viewBox="0 0 180 84" focusable="false">
      <g fill="none" stroke="#93b1f7" stroke-width="1.2" opacity=".8">
        <circle cx="90" cy="42" r="30" />
        <ellipse cx="90" cy="42" rx="30" ry="12" />
        <ellipse cx="90" cy="42" rx="12" ry="30" />
        <path d="M60 42 H120" />
      </g>
      <circle cx="104" cy="32" r="3.4" fill="#ff9d85" /><circle cx="76" cy="52" r="3.4" fill="#ff9d85" />
    </svg>` });
}

const BENTO = [
  { area: "a", key: "cap1", visual: "media", big: true },
  { area: "b", key: "cap2", visual: "graph" },
  { area: "c", key: "cap3", visual: "stream" },
  { area: "d", key: "cap4", visual: "open" },
  { area: "e", key: "cap5", visual: "floor3d" },
  { area: "f", key: "cap6", visual: "globe" }
];

function bentoTile(b, i) {
  // Map the visual back to an icon for the accessible heading context.
  const iconIndex = ["cap1", "cap2", "cap3", "cap4", "cap5", "cap6"].indexOf(b.key);
  return h("article", { class: `bt-tile bt-${b.area}${b.big ? " bt-big" : ""}`, "data-reveal": true },
    h("div", { class: "bt-top" },
      h("span", { class: "bt-ico", "aria-hidden": "true" }, svgIcon(CAP_ICONS[iconIndex], 20)),
      h("span", { class: "bt-tag mono" }, t(`landing.${b.key}.tag`)),
      h("span", { class: "bt-idx mono", "aria-hidden": "true" }, `0${i + 1}`)
    ),
    bentoVisual(b.visual),
    h("h3", null, t(`landing.${b.key}.t`)),
    h("p", null, t(`landing.${b.key}.d`))
  );
}

// ── College atlas helpers ────────────────────────────────────────────
function jobLabel(zh) { return pick(zh, JOB_EN[zh] || zh); }

function deanEducation(dean) {
  const ed = (dean && dean.education) || "";
  if (!isEn()) return ed;
  const m = new RegExp("[\\uFF08(]([^\\uFF09)]+)[\\uFF09)]").exec(ed);
  return m && !/[一-鿿]/.test(m[1]) ? m[1] : "";
}

function statItem(value, labelKey) {
  return h("div", { class: "pc-stat" },
    h("b", null, value),
    h("span", null, t(labelKey))
  );
}

function programmeCard(p, i) {
  const s = p.summary || {};
  return h("a", {
    class: "prog-card",
    href: "#" + buildHash("/zhizhu", { tab: "programmes", programme: p.id }),
    "data-reveal": true
  },
    h("div", { class: "pc-top" },
      h("span", { class: "pc-idx mono" }, String(i + 1).padStart(2, "0")),
      h("span", { class: "pc-code mono" }, p.code || "")
    ),
    h("h3", null, pick(p.name, p.nameEn)),
    h("div", { class: "pc-en mono" }, pick(p.nameEn, `${p.code || ""} · ${p.yearsEn || ""}`)),
    h("div", { class: "pc-tags" },
      h("span", { class: "pc-tag" }, pick(p.yearsLabel, p.yearsEn)),
      h("span", { class: "pc-tag pc-tag-deg" }, pick(p.degree, p.degreeEn || ""))
    ),
    h("div", { class: "pc-stats" },
      statItem(fmtNum(s.courses || 0), "landing.atlas.m.courses"),
      statItem(fmtNum(s.listedCredits || 0), "landing.atlas.m.credits"),
      statItem(fmtNum(s.hours || 0), "landing.atlas.m.hours"),
      statItem(`${s.practiceRatio || 0}%`, "landing.atlas.m.practice")
    ),
    h("span", { class: "pc-go" }, t("landing.atlas.open"), h("span", { "aria-hidden": "true" }, " →"))
  );
}

function collegeCard(col) {
  const dean = col.dean || {};
  const edu = deanEducation(dean);
  const contact = [dean.email, dean.phone].filter(Boolean).join(" · ");
  return h("div", { class: "atlas-dean" },
    h("span", { class: "ad-kicker mono" }, t("landing.atlas.dean")),
    h("div", { class: "ad-name" }, dean.name || ""),
    h("div", { class: "ad-title" }, pick(dean.title, dean.titleEn)),
    dean.expertise ? h("p", { class: "ad-row" }, h("b", null, t("landing.atlas.expertise")), pick(dean.expertise, dean.expertiseEn || dean.expertise)) : null,
    edu ? h("p", { class: "ad-row" }, h("b", null, t("landing.atlas.education")), edu) : null,
    contact ? h("p", { class: "ad-row" }, h("b", null, t("landing.atlas.contact")), contact) : null,
    col.since ? h("p", { class: "ad-row" }, h("b", null, t("landing.atlas.since")), pick(col.since, col.sinceEn || col.since)) : null,
    h("div", { class: "ad-motto" },
      h("div", { class: "ad-motto-en" }, col.motto || ""),
      isEn() ? null : h("div", { class: "ad-motto-zh" }, col.mottoZh || "")
    ),
    h("div", { class: "ad-pillars" }, (col.pillars || []).map((pl) =>
      h("span", { class: "ad-pillar" }, h("b", null, pl.code), " ", pick(pl.zh, pl.en))
    )),
    col.url ? h("a", { class: "ad-site", href: col.url, target: "_blank", rel: "noopener noreferrer" }, t("landing.atlas.site"), " ↗") : null
  );
}

function facultyPanel(col) {
  const st = col.stats || {};
  const jobs = Object.entries(st.facultyByJob || {}).sort((a, b) => b[1] - a[1]);
  return h("div", { class: "atlas-panel ap-faculty", "data-reveal": true },
    h("div", { class: "ap-big" }, fmtNum(st.faculty || 0), h("span", null, t("landing.atlas.people"))),
    h("h3", null, t("landing.atlas.faculty.title")),
    h("p", null, t("landing.atlas.faculty.desc")),
    h("div", { class: "ap-split" },
      h("span", null, t("landing.atlas.fulltime"), " ", h("b", null, fmtNum(st.facultyFullTime || 0))),
      h("span", null, t("landing.atlas.adjunct"), " ", h("b", null, fmtNum(st.facultyAdjunct || 0)))
    ),
    h("div", { class: "ap-jobs" }, jobs.map(([zh, n]) =>
      h("span", { class: "ap-job" }, jobLabel(zh), " ", h("b", null, fmtNum(n)))
    )),
    h("a", { class: "ap-link", href: "#/zhizhu?tab=faculty" }, t("landing.atlas.faculty.link"), " →")
  );
}

function introsPanel(col) {
  const intros = col.intros || [];
  const counts = intros.reduce((m, it) => { m[it.category] = (m[it.category] || 0) + 1; return m; }, {});
  return h("div", { class: "atlas-panel ap-intros", "data-reveal": true },
    h("div", { class: "ap-big" }, fmtNum(intros.length), h("span", null, t("landing.atlas.pages"))),
    h("h3", null, t("landing.atlas.intros.title")),
    h("p", null, t("landing.atlas.intros.desc")),
    h("div", { class: "ap-cats" }, (col.categories || []).map((c) =>
      h("span", { class: "ap-cat" }, pick(c.zh, c.en), " ", h("b", null, fmtNum(counts[c.id] || 0)))
    )),
    h("a", { class: "ap-link", href: "#/zhizhu?tab=intros" }, t("landing.atlas.intros.link"), " →")
  );
}

function renderAtlas(body, progData, colData) {
  const programmes = progData.programmes || [];
  const col = Object.assign({}, colData.college, {
    stats: colData.stats,
    intros: colData.intros,
    categories: colData.categories
  });
  body.replaceChildren(
    h("div", { class: "atlas-top" },
      h("div", { class: "progs-block" },
        h("div", { class: "progs-head" },
          h("span", { class: "kicker" }, t("landing.atlas.progs.kicker")),
          h("h3", null, t("landing.atlas.progs.title")),
          h("p", null, t("landing.atlas.progs.lead"))
        ),
        h("div", { class: "progs-grid" }, programmes.map(programmeCard))
      ),
      h("aside", { class: "atlas-side" }, collegeCard(col), facultyPanel(col), introsPanel(col))
    ),
    h("p", { class: "atlas-source mono" }, t("landing.atlas.source"))
  );
}

function renderLanding(mount) {
  const awCard = agentCard("aw", "01", "aw", ["landing.aw.b1", "landing.aw.b2", "landing.aw.b3"], "/zhizhu");
  const caCard = agentCard("ca", "02", "ca", ["landing.ca.b1", "landing.ca.b2", "landing.ca.b3"], "/cross-history");
  const avCard = agentCard("av", "03", "av", ["landing.av.b1", "landing.av.b2", "landing.av.b3"], "/home");

  // ── 1 · Cover ──────────────────────────────────────────────────
  const blueprintBox = h("div", { class: "blueprint-svg", html: BLUEPRINT });
  const bpSvg = blueprintBox.querySelector("svg");
  if (bpSvg) bpSvg.setAttribute("aria-label", pick("學院立面藍圖", "Architectural elevation blueprint"));

  const hero = h("section", { class: "hero" },
    h("div", { class: "container" },
      h("div", { class: "hero-grid" },
        h("div", { class: "hero-copy" },
          h("div", { class: "hero-eyebrow" }, h("i"), t("landing.eyebrow")),
          h("h1", { class: "hero-title" }, t("landing.h1a"), h("br"), h("em", null, t("landing.h1b"))),
          h("p", { class: "hero-lead" }, t("landing.lead")),
          h("div", { class: "hero-actions" },
            h("a", { class: "btn btn-primary btn-lg", href: "#/zhizhu" }, t("landing.cta.aw"), " →"),
            h("a", { class: "btn btn-on-dark btn-lg", href: "#/cross-history" }, t("landing.cta.ca")),
            h("a", { class: "btn btn-ghost on-dark", href: "#/home", style: "color:var(--gold-300)" }, t("landing.cta.av"), " →")
          ),
          h("div", { class: "hero-motto" },
            h("span", { class: "hm-motto" }, t("landing.motto")),
            isEn() ? null : h("span", { class: "hm-sep", "aria-hidden": "true" }, "·"),
            isEn() ? null : h("span", { class: "hm-zh" }, t("landing.mottozh")),
            h("span", { class: "hm-pillars", "aria-label": t("landing.pillarsLabel") },
              ["s", "c", "i"].map((k) => h("i", null, t(`landing.pillar.${k}`)))
            )
          ),
          h("div", { class: "hero-progs" },
            h("span", { class: "hp-label mono" }, t("landing.progs.label")),
            h("div", { class: "hp-list" }, PROGRAMME_IDS.map((id) =>
              h("a", { href: "#" + buildHash("/zhizhu", { tab: "programmes", programme: id }) }, t(`landing.progs.${id}`))
            ))
          ),
          h("div", { class: "hero-agents" },
            h("a", { href: "#/zhizhu" }, h("b", null, pick("知築經緯", "ArchWeave")), " · ", t("landing.hero.aw")),
            h("a", { href: "#/cross-history" }, h("b", null, pick("時空鑑築", "ChronoArch")), " · ", t("landing.hero.ca")),
            h("a", { href: "#/home" }, h("b", null, pick("繪真見築", "ArchVista")), " · ", t("landing.hero.av"))
          )
        ),
        h("div", { class: "hero-art" },
          h("div", { class: "blueprint" },
            h("div", { class: "blueprint-head" }, h("span", null, "FCU · SCHOOL OF ARCHITECTURE · FIG. 01"), h("span", null, t("landing.hero.plate"))),
            blueprintBox,
            h("div", { class: "blueprint-foot" }, h("span", null, "S · C · I — SUSTAINABLE · CULTURE · INTELLIGENT"), h("span", null, "AY 114 · 2025-2026"))
          ),
          h("div", { class: "float-stat fs1" }, h("div", { class: "n", dataset: { stat: "floatEntries" } }, "—"), h("div", { class: "l" }, t("landing.float1"))),
          h("div", { class: "float-stat fs2" }, h("div", { class: "n", dataset: { stat: "floatFaculty" } }, "—"), h("div", { class: "l" }, t("landing.float2")))
        )
      ),
      h("div", { class: "hero-folio" },
        h("span", null, t("landing.folio")),
        h("span", { class: "folio-rule", "aria-hidden": "true" }),
        h("span", null, t("landing.hero.scroll"), " ↓")
      )
    )
  );

  // ── 2 · Title-block statistics ─────────────────────────────────
  const band = h("section", { class: "stat-band", "aria-label": pick("學院數據", "College statistics") },
    h("div", { class: "container" },
      h("div", { class: "stat-band-inner" },
        statCell("programmes", "landing.stat.programmes"),
        statCell("courseEntries", "landing.stat.entries"),
        statCell("distinctCourses", "landing.stat.distinct"),
        statCell("faculty", "landing.stat.faculty"),
        statCell("intros", "landing.stat.intros"),
        statCell("gradCredits", "landing.stat.credits")
      )
    )
  );

  // ── 3 · College atlas (paper break) ────────────────────────────
  const atlasBody = h("div", { class: "atlas-body" },
    h("div", { class: "atlas-loading mono" }, t("landing.atlas.loading"))
  );
  const atlas = h("section", { class: "landing-section landing-paper atlas", id: "college", "aria-labelledby": "atlas-title" },
    h("div", { class: "container" },
      h("div", { class: "atlas-head", "data-reveal": true },
        h("span", { class: "kicker" }, t("landing.atlas.kicker")),
        h("h2", { id: "atlas-title" }, t("landing.atlas.title")),
        h("p", null, t("landing.atlas.lead"))
      ),
      atlasBody
    )
  );

  // ── 4 · Scrollytelling ─────────────────────────────────────────
  const scrolly = h("section", { class: "landing-section scrolly", id: "path", "aria-labelledby": "scrolly-title" },
    h("div", { class: "container" },
      h("div", { class: "section-head" },
        h("span", { class: "kicker" }, t("landing.scroll.kicker")),
        h("h2", { id: "scrolly-title" }, t("landing.scroll.title")),
        h("p", null, t("landing.scroll.lead"))
      ),
      h("div", { class: "scrolly-grid" },
        h("div", { class: "scrolly-sticky" },
          h("div", { class: "scrolly-plate" },
            h("div", { class: "plate-head" }, h("span", null, "ARCHCORE · PLATES"), h("span", { "data-plate-no": true }, "01 / 03")),
            h("div", { class: "scrolly-figs" },
              SCROLL_STEPS.map((s, i) => h("div", { class: `sc-fig${i === 0 ? " is-active" : ""}`, dataset: { fig: String(i) }, html: s.fig }))
            ),
            h("div", { class: "plate-caption", "data-caption": true }, t("landing.scroll.s1.cap"))
          ),
          h("div", { class: "scrolly-progress", "aria-hidden": "true" }, h("i", { "data-progress": true }))
        ),
        h("ol", { class: "scrolly-steps" }, SCROLL_STEPS.map(scrollStep))
      )
    )
  );

  // ── 5 · Editorial spread + agent dossiers (paper break) ────────
  const paper = h("section", { class: "landing-section landing-paper editorial", id: "agents", "aria-labelledby": "ed-title" },
    h("div", { class: "container" },
      h("div", { class: "ed-grid" },
        h("div", { class: "ed-main", "data-reveal": true },
          h("span", { class: "kicker" }, t("landing.note.kicker")),
          h("h2", { id: "ed-title", class: "ed-title" }, t("landing.note.title")),
          h("div", { class: "ed-cols" },
            h("p", { class: "ed-drop" }, t("landing.note.p1")),
            h("p", null, t("landing.note.p2"))
          ),
          h("blockquote", { class: "ed-pull" }, t("landing.note.pull")),
          h("div", { class: "ed-sign" }, t("landing.note.sign"))
        ),
        h("aside", { class: "ed-margin", "aria-label": pick("目錄", "Contents"), "data-reveal": true },
          [1, 2, 3].map((i) => h("a", { class: "ed-ref", href: "#" + ["/zhizhu", "/cross-history", "/home"][i - 1] },
            h("span", { class: "ed-ref-k mono" }, t(`landing.note.m${i}.k`)),
            h("span", { class: "ed-ref-v" }, t(`landing.note.m${i}.v`)),
            h("span", { class: "ed-ref-arrow", "aria-hidden": "true" }, "→")
          )),
          h("div", { class: "ed-fig-note mono" }, t("landing.note.fig"))
        )
      ),
      h("div", { class: "agents-head", "data-reveal": true },
        h("span", { class: "kicker" }, t("landing.agents.kicker")),
        h("div", { class: "agents-head-copy" },
          h("h2", null, t("landing.agents.title")),
          h("p", null, t("landing.agents.lead"))
        )
      ),
      h("div", { class: "agents-grid" }, awCard, caCard, avCard)
    )
  );

  // ── 6 · Bento capabilities ─────────────────────────────────────
  const caps = h("section", { class: "landing-section bento-section", id: "capabilities", "aria-labelledby": "cap-title" },
    h("div", { class: "container" },
      h("div", { class: "section-head" },
        h("span", { class: "kicker" }, t("landing.cap.kicker")),
        h("h2", { id: "cap-title" }, t("landing.cap.title")),
        h("p", null, t("landing.cap.lead"))
      ),
      h("div", { class: "bento" }, BENTO.map(bentoTile))
    )
  );

  // ── 7 · Live demo: generate a 3D floor plan right here ─────────
  const demoImg = h("img", { class: "demo-fig", alt: pick("剖切式 3D 平面圖", "Cutaway 3D floor plan") });
  const demoBuildingSites = [
    ["default", pick("一般街廓", "Standard block")], ["slope", pick("坡地", "Slope")],
    ["water", pick("水岸", "Waterfront")], ["urban", pick("都會", "Urban")],
    ["oldtown", pick("舊城", "Old town")], ["nature", pick("自然", "Nature")]
  ];
  const demoInteriorSites = {
    "residential-unit": [["corner", pick("邊間 · 雙面採光", "Corner · dual aspect")], ["mid", pick("中間戶 · 單面採光", "Mid unit · single aspect")]],
    "office-partition": [["full-floor", pick("整層辦公", "Full floor")], ["partial", pick("局部隔間", "Partial floor")]],
    storefront: [["arcade", pick("騎樓店面", "Arcade front")], ["mall", pick("百貨樓層", "Mall floor")]],
  };
  const demoProg = h("select", { class: "demo-select", "aria-label": t("landing.demo.prog") });
  [
    ["school", pick("學校", "School")], ["library", pick("圖書館", "Library")],
    ["culture", pick("文化館", "Culture centre")], ["housing", pick("住宅", "Housing")],
    ["renewal", pick("都市更新", "Urban renewal")], ["exhibition", pick("展覽館", "Exhibition")],
    ["generic", pick("綜合大樓", "Mixed-use")]
  ].forEach(([v, l]) => demoProg.appendChild(h("option", { value: v }, l)));
  const demoInteriorLabels = {
    "residential-unit": pick("住宅單元", "Residential unit"),
    "office-partition": pick("辦公隔間", "Office partition"),
    storefront: pick("店面", "Storefront"),
  };
  demoProg.appendChild(h("optgroup", { label: pick("室內類型", "Interior types") },
    Object.keys(demoInteriorSites).map((v) => h("option", { value: v }, demoInteriorLabels[v]))));
  const demoSite = h("select", { class: "demo-select", "aria-label": t("landing.demo.site") });
  const refreshDemoSites = () => {
    const prev = demoSite.value;
    const sites = demoInteriorSites[demoProg.value] || demoBuildingSites;
    demoSite.replaceChildren(...sites.map(([v, l]) => h("option", { value: v }, l)));
    if (sites.some(([v]) => v === prev)) demoSite.value = prev;
  };
  refreshDemoSites();
  const demoSeed = h("input", { class: "demo-seed mono", type: "number", min: "1", max: "9999", value: "42", "aria-label": t("landing.demo.seed") });
  const demoGltf = h("a", { class: "btn btn-outline btn-sm", target: "_blank", rel: "noopener noreferrer" }, t("landing.demo.gltf"), " ↓");
  // INT-06: room schedule (names + areas) under the figure, from floorplan.json.
  const demoSchedule = h("div", { class: "demo-schedule", "aria-live": "polite" });
  let demoSchedSeq = 0;
  const fmtArea = (n) => fmtNum(Number.isInteger(n) ? n : Math.round(n * 10) / 10);
  const renderDemoSchedule = (schedule) => {
    if (!schedule || !Array.isArray(schedule.floors) || !schedule.floors.length) { demoSchedule.replaceChildren(); return; }
    const multi = schedule.floors.length > 1;
    const rows = [];
    schedule.floors.forEach((f) => {
      if (multi) rows.push(h("tr", { class: "demo-sched-floor" }, h("td", { colspan: "2" }, `${t("landing.demo.sched.floor")} ${f.floor}`)));
      (f.rooms || []).forEach((r) => rows.push(h("tr", null,
        h("td", null, r.name),
        h("td", { class: "num" }, fmtArea(r.area))
      )));
    });
    const tot = schedule.totals || {};
    demoSchedule.replaceChildren(
      h("div", { class: "demo-sched-head" },
        h("span", { class: "demo-k mono" }, t("landing.demo.sched.title")),
        h("span", { class: "demo-sched-total" }, t("landing.demo.sched.total", {
          n: fmtNum(tot.rooms || 0),
          net: fmtArea(tot.netArea || 0),
          gfa: fmtArea(tot.floorArea || 0),
          eff: Math.round((tot.efficiency || 0) * 100)
        }))
      ),
      h("div", { class: "demo-sched-wrap" },
        h("table", { class: "demo-sched" },
          h("thead", null, h("tr", null,
            h("th", null, t("landing.demo.sched.room")),
            h("th", { class: "num" }, t("landing.demo.sched.area"))
          )),
          h("tbody", null, rows)
        )
      )
    );
  };
  const loadDemoSchedule = async (q) => {
    const seq = ++demoSchedSeq;
    try {
      const d = await get(`/api/legacy/planning/floorplan.json?${q}`);
      if (seq === demoSchedSeq) renderDemoSchedule(d && d.schedule);
    } catch {
      if (seq === demoSchedSeq) demoSchedule.replaceChildren();
    }
  };
  const demoParams = () => {
    const q = `prog=${demoProg.value}&site=${demoSite.value}&seed=${Math.max(1, Math.min(9999, Number(demoSeed.value) || 1))}&lang=${getLang()}`;
    demoImg.src = `/api/legacy/planning/figure.svg?type=plan3d&mode=cutaway&${q}`;
    demoImg.alt = `${pick("剖切式 3D 平面圖", "Cutaway 3D floor plan")} · ${demoProg.value} / ${demoSite.value} / ${demoSeed.value}`;
    demoGltf.href = `/api/legacy/planning/floorplan.gltf?${q}`;
    loadDemoSchedule(q);
  };
  demoProg.addEventListener("change", () => { refreshDemoSites(); demoParams(); });
  demoSite.addEventListener("change", demoParams);
  demoSeed.addEventListener("change", demoParams);
  demoParams();
  const demo = h("section", { class: "landing-section landing-paper demo-section", id: "demo", "aria-labelledby": "demo-title" },
    h("div", { class: "container" },
      h("div", { class: "section-head", "data-reveal": true },
        h("span", { class: "kicker" }, t("landing.demo.kicker")),
        h("h2", { id: "demo-title" }, t("landing.demo.title")),
        h("p", null, t("landing.demo.lead"))
      ),
      h("div", { class: "demo-grid", "data-reveal": true },
        h("div", { class: "demo-controls" },
          h("label", { class: "demo-field" }, h("span", { class: "demo-k mono" }, t("landing.demo.prog")), demoProg),
          h("label", { class: "demo-field" }, h("span", { class: "demo-k mono" }, t("landing.demo.site")), demoSite),
          h("label", { class: "demo-field" }, h("span", { class: "demo-k mono" }, t("landing.demo.seed")), demoSeed),
          h("div", { class: "demo-actions" },
            h("button", { type: "button", class: "btn btn-primary", onClick: demoParams }, t("landing.demo.regen")),
            demoGltf
          ),
          h("p", { class: "demo-note mono" }, t("landing.demo.note"))
        ),
        h("figure", { class: "demo-stage" },
          demoImg,
          h("figcaption", { class: "demo-cap mono" }, t("landing.demo.note")),
          demoSchedule
        )
      ),
      h("div", { class: "demo-foot" },
        h("a", { class: "btn btn-primary", href: "#/planning" }, t("landing.demo.open"), " →")
      )
    )
  );

  // ── 8 · Colophon CTA ───────────────────────────────────────────
  const cta = h("section", { class: "landing-section landing-cta" },
    h("div", { class: "container" },
      h("div", { class: "cta-band", "data-reveal": true },
        h("div", null, h("h2", null, t("landing.cta.title")), h("p", null, t("landing.cta.desc"))),
        h("div", { class: "row" },
          h("a", { class: "btn btn-primary btn-lg", href: "#/planning" }, t("landing.cta.try"), " →"),
          h("a", { class: "btn btn-on-dark btn-lg", href: "#/login?tab=register" }, t("landing.cta.register")),
          h("a", { class: "btn btn-ghost btn-lg on-dark", href: "#/atlas", style: "color:var(--gold-300)" }, t("landing.cta.atlas"))
        )
      )
    )
  );

  const root = h("div", { class: "landing" }, hero, band, atlas, scrolly, paper, caps, demo, cta);
  mount.replaceChildren(root);

  // ── Motion (progressive enhancement; all no-ops under reduced motion) ──
  const cleanups = [];
  if (!reducedMotion()) {
    const intro = [
      [".hero-eyebrow", 0], [".hero-title", 90], [".hero-lead", 200], [".hero-actions", 290], [".hero-motto", 340], [".hero-progs", 380], [".hero-agents", 420]
    ];
    intro.forEach(([sel, delay]) => {
      animate(root.querySelector(sel), [{ opacity: 0, transform: "translate3d(0, 18px, 0)" }, { opacity: 1, transform: "none" }],
        { duration: 820, delay, easing: EASE.outExpo });
    });
    drawStrokes(bpSvg, { duration: 850, stagger: 20, delay: 320 });
    root.querySelectorAll(".float-stat").forEach((el, i) => {
      animate(el, [{ opacity: 0, transform: "translate3d(0, 10px, 0) scale(.96)" }, { opacity: 1, transform: "none" }],
        { duration: 620, delay: 760 + i * 150, easing: EASE.outBack });
    });
    // Subtle cover parallax: the plate drifts as the cover scrolls away.
    const heroArt = root.querySelector(".hero-art");
    let praf = 0;
    const onScroll = () => {
      if (praf) return;
      praf = requestAnimationFrame(() => {
        praf = 0;
        const y = Math.min(1, Math.max(0, (window.scrollY || 0) / 700));
        heroArt.style.transform = `translate3d(0, ${(y * 30).toFixed(1)}px, 0)`;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    cleanups.push(() => { cancelAnimationFrame(praf); window.removeEventListener("scroll", onScroll); });
  }
  cleanups.push(revealOnScroll(root));

  // Scrollytelling: active step ↔ plate swap + progress rail.
  const scrollyEl = root.querySelector(".scrolly");
  if (scrollyEl) {
    const figs = [...scrollyEl.querySelectorAll(".sc-fig")];
    const steps = [...scrollyEl.querySelectorAll(".scrolly-step")];
    const caption = scrollyEl.querySelector("[data-caption]");
    const plateNo = scrollyEl.querySelector("[data-plate-no]");
    const captions = [1, 2, 3].map((n) => t(`landing.scroll.s${n}.cap`));
    let active = -1;
    const setActive = (idx) => {
      if (idx === active || idx < 0 || idx >= steps.length) return;
      active = idx;
      steps.forEach((el, i) => el.classList.toggle("is-active", i === idx));
      figs.forEach((el, i) => el.classList.toggle("is-active", i === idx));
      if (caption) caption.textContent = captions[idx] || "";
      if (plateNo) plateNo.textContent = `${String(idx + 1).padStart(2, "0")} / ${String(steps.length).padStart(2, "0")}`;
    };
    setActive(0);
    cleanups.push(watchSteps(scrollyEl, ".scrolly-step", setActive));
    const bar = scrollyEl.querySelector("[data-progress]");
    if (bar) {
      cleanups.push(trackProgress(scrollyEl, (p) => {
        bar.style.transform = `scaleX(${reducedMotion() ? 1 : Math.max(0.03, p).toFixed(4)})`;
      }));
    }
  }

  // Live numbers from the college data (best-effort; placeholders stay as "—" on failure).
  let cancelled = false;
  Promise.all([get("/api/programmes"), get("/api/college")]).then(([pr, col]) => {
    if (cancelled) return;
    const stats = (pr.college && pr.college.stats) || {};
    const p01 = (pr.programmes || []).find((p) => p.id === "p01");
    const values = {
      programmes: stats.programmes,
      courseEntries: stats.courseEntries,
      distinctCourses: stats.distinctCourses,
      faculty: stats.faculty,
      intros: stats.intros,
      gradCredits: p01 && p01.creditRules ? p01.creditRules.grad : undefined,
      floatEntries: stats.courseEntries,
      floatFaculty: stats.faculty
    };
    const els = [...root.querySelectorAll("[data-stat]")];
    const valueOf = (el) => values[el.dataset.stat];
    els.filter((el) => el.closest(".hero-art")).forEach((el) => {
      const v = valueOf(el);
      if (Number.isFinite(v)) el.textContent = fmtNum(v);
    });
    const bandEls = els.filter((el) => el.closest(".stat-band"));
    const show = (el, animated) => {
      const v = valueOf(el);
      if (!Number.isFinite(v)) return;
      if (animated) countUp(el, v, { duration: 1100, format: (n) => fmtNum(Math.round(n)) });
      else el.textContent = fmtNum(v);
    };
    if (reducedMotion() || typeof IntersectionObserver === "undefined") {
      bandEls.forEach((el) => show(el, false));
    } else {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((en) => {
          if (!en.isIntersecting) return;
          io.unobserve(en.target);
          show(en.target, true);
        });
      }, { threshold: 0.35 });
      bandEls.forEach((el) => io.observe(el));
      cleanups.push(() => io.disconnect());
    }
    renderAtlas(atlasBody, pr, col);
    if (!reducedMotion()) revealOnScroll(atlasBody);
  }).catch(() => {
    if (cancelled) return;
    atlasBody.replaceChildren(h("div", { class: "atlas-loading mono" }, t("landing.atlas.loadFail")));
  });

  return () => {
    cancelled = true;
    cleanups.forEach((fn) => { try { fn(); } catch { /* cleanup is best-effort */ } });
  };
}

route("/", (ctx) => renderLanding(ctx.mount), { dark: true, title: { zh: "首頁", en: "Home" } });
