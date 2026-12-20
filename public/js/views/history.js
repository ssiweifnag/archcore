// 時空鑑築 · ChronoArch (/history): history knowledge-graph Q&A with linked case cards.

import { addDict, t, pick, getLang, errText, colon } from "../i18n.js";
import { h, svgIcon, ICONS, toast, lightbox, openModal, loadingRow, errorBox, fmtNum, engineChip } from "../ui.js";
import { get, post, createIdempotencyKey } from "../api.js";
import { setCredits } from "../state.js";
import { mdToHtml } from "../markdown.js";
import { createGraph } from "../components/graph.js";
import { route } from "../router.js";

addDict({
  zh: {
    "hi.title": "歷史智能問答",
    "hi.kicker": "CHRONOARCH · 建築史智能體",
    "hi.h1": "看建築 · 問歷史 · 連空間",
    "hi.lead": "用自然語言向本地建築史知識圖譜提問。每個回答都附上案例卡片與可回溯的圖譜節點，並在左側畫布高亮關聯。",
    "hi.tool.2d": "2D",
    "hi.tool.3d": "3D",
    "hi.tool.reset": "重置佈局",
    "hi.tool.pause": "暫停",
    "hi.tool.play": "繼續",
    "hi.tool.labels": "全部標籤",
    "hi.tool.hint": "點選案例節點查看詳情 · 點選屬性節點可組成問題 · 滾輪縮放",
    "hi.nodes": "節點",
    "hi.edges": "關係",
    "hi.chat.title": "建築史問答",
    "hi.chat.ph": "例如：哪些伊斯蘭建築使用穹頂？",
    "hi.chat.send": "提問",
    "hi.chat.cost": "免費",
    "hi.chat.thinking": "正在檢索時空知識圖譜…",
    "hi.chat.greeting": "你好！我是時空鑑築建築史智能體。可以問我某類建築的特徵、材料或部位，某個時期或國家的建築，也可以問「哪些建築和萬神殿有相似特徵？」。",
    "hi.chat.you": "你",
    "hi.chat.bot": "時空鑑築",
    "hi.chat.samples": "建議問題",
    "hi.chat.cases": "相關案例",
    "hi.chat.hl": "在圖譜中高亮",
    "hi.chat.related": "圖譜節點",
    "hi.case.more": "查看詳情",
    "hi.modal.arch": "建築師／營造者",
    "hi.modal.period": "歷史分期",
    "hi.modal.chapter": "章節",
    "hi.modal.type": "建築類型",
    "hi.modal.scale": "尺度",
    "hi.modal.mat": "材料",
    "hi.modal.feat": "特徵",
    "hi.modal.part": "建築部位",
    "hi.modal.loc": "所在地",
    "hi.modal.gallery": "示意圖集（程序生成，僅供演示）",
    "hi.modal.close": "關閉",
    "hi.err.load": "無法載入建築史資料",
    "hi.loading": "載入中…"
  },
  en: {
    "hi.title": "History Q&A",
    "hi.kicker": "CHRONOARCH · ARCHITECTURAL HISTORY AGENT",
    "hi.h1": "See buildings · Ask history · Link space",
    "hi.lead": "Ask the local architectural-history knowledge graph in natural language. Every answer comes with case cards and traceable graph nodes highlighted on the canvas.",
    "hi.tool.2d": "2D",
    "hi.tool.3d": "3D",
    "hi.tool.reset": "Reset layout",
    "hi.tool.pause": "Pause",
    "hi.tool.play": "Resume",
    "hi.tool.labels": "All labels",
    "hi.tool.hint": "Click a case node for details · click an attribute node to draft a question · scroll to zoom",
    "hi.nodes": "Nodes",
    "hi.edges": "Edges",
    "hi.chat.title": "History Q&A",
    "hi.chat.ph": "e.g. Which Islamic buildings have domes?",
    "hi.chat.send": "Ask",
    "hi.chat.cost": "Free",
    "hi.chat.thinking": "Searching the spatio-temporal knowledge graph…",
    "hi.chat.greeting": "Hello! I am the ChronoArch history agent. Ask about features, materials or parts of a building type, buildings from a period or country, or “Which buildings are similar to Pantheon?”.",
    "hi.chat.you": "You",
    "hi.chat.bot": "ChronoArch",
    "hi.chat.samples": "Suggested questions",
    "hi.chat.cases": "Related cases",
    "hi.chat.hl": "Highlight in graph",
    "hi.chat.related": "Graph nodes",
    "hi.case.more": "View details",
    "hi.modal.arch": "Architect / builder",
    "hi.modal.period": "Period",
    "hi.modal.chapter": "Chapter",
    "hi.modal.type": "Building type",
    "hi.modal.scale": "Scale",
    "hi.modal.mat": "Materials",
    "hi.modal.feat": "Features",
    "hi.modal.part": "Parts",
    "hi.modal.loc": "Location",
    "hi.modal.gallery": "Indicative gallery (procedural, for demonstration only)",
    "hi.modal.close": "Close",
    "hi.err.load": "Could not load history data",
    "hi.loading": "Loading…"
  }
});

export function openCaseModal(id, legend) {
  const en = getLang() === "en";
  const body = h("div", { class: "case-modal" }, loadingRow(t("hi.loading")));
  const modal = openModal({ title: t("hi.case.more"), body, xwide: true });
  get(`/api/history/cases/${encodeURIComponent(id)}`).then((res) => {
    const c = res.case;
    const rel = legend || {};
    const map = (arr, dict) => (arr || []).map((x) => (en ? (dict && dict[x]) || x : x));
    const imgs = [0, 1, 2].map((i) => `/api/legacy/cases/${c.id}/image/${i}`);
    const head = h("div", { class: "case-modal-head" },
      h("div", null,
        h("h3", null, en ? c.en : c.name),
        h("div", { class: "tiny muted" }, en ? c.name : c.en),
        h("div", { class: "row gap-sm mt-2" },
          h("span", { class: "badge badge-gold" }, c.year),
          h("span", { class: "badge badge-info" }, en ? (rel.periodEn && rel.periodEn[c.period]) || c.period : c.period),
          h("span", { class: "badge badge-ok" }, en ? (rel.typeEn && rel.typeEn[c.type]) || c.type : c.type)))
    );
    const kv = (k, v) => h("div", { class: "kv-row" }, h("div", { class: "kv-k" }, k), h("div", { class: "kv-v" }, v));
    const info = h("div", { class: "kv case-modal-kv" },
      kv(t("hi.modal.loc"), `${c.country} · ${c.place} (${c.lat.toFixed(2)}, ${c.lon.toFixed(2)})`),
      kv(t("hi.modal.arch"), c.arch),
      kv(t("hi.modal.period"), `${en ? (rel.periodEn && rel.periodEn[c.period]) || c.period : c.period} · ${c.chapter}`),
      kv(t("hi.modal.type"), `${en ? (rel.typeEn && rel.typeEn[c.type]) || c.type : c.type} · ${en ? (rel.scaleEn && rel.scaleEn[c.scale]) || c.scale : c.scale}`),
      kv(t("hi.modal.mat"), map(c.mat, rel.materialEn).join(en ? ", " : "、")),
      kv(t("hi.modal.feat"), map(c.feat, rel.featureEn).join(en ? ", " : "、")),
      kv(t("hi.modal.part"), map(c.part, rel.partEn).join(en ? ", " : "、"))
    );
    const main = h("img", { class: "case-modal-main", src: imgs[0], alt: en ? c.en : c.name, loading: "lazy" });
    main.addEventListener("click", () => lightbox(imgs[0], en ? c.en : c.name));
    const gallery = h("div", { class: "case-modal-gallery" }, imgs.map((u, i) => {
      const im = h("img", { src: u, alt: `${en ? c.en : c.name} ${i + 1}`, loading: "lazy" });
      im.addEventListener("click", () => lightbox(u, `${en ? c.en : c.name} · ${i + 1}/3`));
      return im;
    }));
    body.replaceChildren(
      h("div", { class: "case-modal-grid" },
        h("div", { class: "case-modal-media" },
          main,
          h("div", { class: "tiny muted mt-2" }, t("hi.modal.gallery")),
          gallery
        ),
        h("div", { class: "case-modal-info" }, head, h("p", { class: "case-modal-desc" }, en ? c.descEn : c.desc), info)
      )
    );
    modal.setTitle(en ? c.en : c.name);
  }).catch((err) => {
    body.replaceChildren(errorBox(errText(err)));
  });
}

function renderHistory(mount, query) {
  let disposed = false;
  let graph = null;
  let graphData = null;
  let legend = null;
  const en = () => getLang() === "en";

  const root = h("div", { class: "container-wide page hi-page" }, loadingRow(t("common.loading")));
  mount.replaceChildren(root);

  Promise.all([get("/api/history/graph"), get("/api/history/cases"), get("/api/atlas/cases")]).then(([g, casesRes, atlas]) => {
    if (disposed) return;
    graphData = g;
    legend = atlas.legend || {};
    build(g, casesRes);
  }).catch((err) => {
    if (disposed) return;
    root.replaceChildren(errorBox(`${t("hi.err.load")}${colon()}${errText(err)}`));
  });

  function build(g, casesRes) {
    const byId = new Map(g.nodes.map((n) => [n.id, n]));
    const adj = new Map();
    for (const e of g.edges) {
      if (!adj.has(e.source)) adj.set(e.source, []);
      if (!adj.has(e.target)) adj.set(e.target, []);
      adj.get(e.source).push(e.target);
      adj.get(e.target).push(e.source);
    }
    const groupByKind = {};
    g.groups.forEach((gr) => { groupByKind[gr.kind] = gr; });
    const kindLabel = (k) => { const gr = groupByKind[k]; return gr ? (en() ? gr.labelEn : gr.label) : k; };
    const nodeLabel = (n) => (en() ? (n.labelEn || n.label) : n.label);

    // ── header ─────────────────────────────────────────────────────
    const head = h("header", { class: "hi-head" },
      h("div", null,
        h("span", { class: "kicker" }, t("hi.kicker")),
        h("h1", null, t("hi.h1")),
        h("p", { class: "lead" }, t("hi.lead"))
      ),
      h("div", { class: "hi-counts" },
        h("div", { class: "ca-stat" }, h("div", { class: "n" }, fmtNum(g.nodes.length)), h("div", { class: "l" }, t("hi.nodes"))),
        h("div", { class: "ca-stat" }, h("div", { class: "n" }, fmtNum(g.edges.length)), h("div", { class: "l" }, t("hi.edges"))),
        h("div", { class: "ca-stat" }, h("div", { class: "n" }, fmtNum((g.counts && g.counts.case) || 0)), h("div", { class: "l" }, pick("建築案例", "Cases")))
      )
    );

    // ── graph panel ────────────────────────────────────────────────
    const canvas = h("canvas", { class: "graph-canvas", role: "img", "aria-label": pick("建築史知識圖譜", "History knowledge graph") });
    const btn2d = h("button", { type: "button", class: "seg-btn on", onClick: () => setMode("2d") }, t("hi.tool.2d"));
    const btn3d = h("button", { type: "button", class: "seg-btn", onClick: () => setMode("3d") }, t("hi.tool.3d"));
    const btnPause = h("button", { type: "button", class: "graph-btn" }, svgIcon(ICONS.pause, 15), h("span", null, t("hi.tool.pause")));
    const btnLabels = h("button", { type: "button", class: "graph-btn", "aria-pressed": "false" }, t("hi.tool.labels"));
    const chosenKinds = new Set();
    const allChip = h("button", { type: "button", class: "gchip on", onClick: () => { chosenKinds.clear(); syncKinds(); } }, pick("全部", "All"));
    const filterChips = h("div", { class: "graph-chips" }, allChip);
    const chipEls = g.groups.map((gr) => {
      const el = h("button", { type: "button", class: "gchip", dataset: { kind: gr.kind }, onClick: () => {
        if (chosenKinds.has(gr.kind)) chosenKinds.delete(gr.kind); else chosenKinds.add(gr.kind);
        syncKinds();
      } }, h("i", { style: `background:${gr.color}` }), h("span", null, kindLabel(gr.kind)), h("b", { class: "mono" }, String(g.counts[gr.kind] || 0)));
      filterChips.appendChild(el);
      return el;
    });
    function syncKinds() {
      allChip.classList.toggle("on", chosenKinds.size === 0);
      chipEls.forEach((el) => el.classList.toggle("on", chosenKinds.has(el.dataset.kind)));
      graph?.setVisibleKinds(chosenKinds.size ? chosenKinds : null);
    }
    function setMode(m) {
      graph?.setMode(m);
      btn2d.classList.toggle("on", m === "2d");
      btn3d.classList.toggle("on", m === "3d");
    }
    btnPause.addEventListener("click", () => {
      if (!graph) return;
      const p = graph.togglePause();
      btnPause.replaceChildren(svgIcon(p ? ICONS.play : ICONS.pause, 15), h("span", null, p ? t("hi.tool.play") : t("hi.tool.pause")));
    });
    btnLabels.addEventListener("click", () => {
      if (!graph) return;
      const on = btnLabels.getAttribute("aria-pressed") !== "true";
      btnLabels.setAttribute("aria-pressed", String(on));
      btnLabels.classList.toggle("on", on);
      graph.setShowAllLabels(on);
    });

    const graphPanel = h("section", { class: "graph-panel card hi-graph" },
      h("div", { class: "graph-toolbar" },
        h("div", { class: "seg" }, btn2d, btn3d),
        h("button", { type: "button", class: "graph-btn", onClick: () => graph?.reset() }, svgIcon(ICONS.reset, 15), h("span", null, t("hi.tool.reset"))),
        btnPause, btnLabels,
        h("span", { class: "graph-hint" }, t("hi.tool.hint"))
      ),
      h("div", { class: "graph-stage" }, canvas),
      h("div", { class: "graph-legend" }, filterChips)
    );

    // ── draft question for an attribute node ───────────────────────
    function questionForNode(n) {
      const zh = { feature: `哪些建築具有${n.label}特徵？`, material: `哪些建築使用${n.label}？`, part: `查詢建築部位：${n.label}`, period: `有哪些${n.label}的建築？`, type: `有哪些${n.label}？`, place: `介紹${n.label}的建築` };
      const eng = { feature: `Which buildings have the ${n.labelEn} feature?`, material: `Which buildings use ${n.labelEn}?`, part: `architectural part: ${n.labelEn}`, period: `Show buildings from the ${n.labelEn} period`, type: `Show ${n.labelEn} buildings`, place: `Buildings in ${n.labelEn || n.label}` };
      return en() ? (eng[n.kind] || nodeLabel(n)) : (zh[n.kind] || n.label);
    }

    function onSelectNode(node) {
      const id = node.id;
      if (node.kind === "case") {
        const cid = id.replace(/^case:/, "");
        graph?.setHighlight([id, ...(adj.get(id) || [])]);
        openCaseModal(cid, legend);
        return;
      }
      graph?.setHighlight([id, ...(adj.get(id) || [])]);
      input.value = questionForNode(node);
      input.focus();
      toast(pick("已填入建議問題，按「提問」送出", "Draft question filled — press Ask to send"), "info", 2200);
    }

    // ── chat ───────────────────────────────────────────────────────
    const messages = h("div", { class: "chat-log", "aria-live": "polite" });
    const input = h("input", { class: "input", type: "text", maxlength: 300, placeholder: t("hi.chat.ph"), "aria-label": t("hi.chat.title") });
    const sendBtn = h("button", { type: "submit", class: "btn btn-primary" }, t("hi.chat.send"));
    let sending = false;

    function caseCard(c) {
      const img = h("img", { src: c.image_url, alt: en() ? c.project_name_en : c.project_name, loading: "lazy" });
      img.addEventListener("click", (ev) => { ev.stopPropagation(); lightbox(c.image_url, en() ? c.project_name_en : c.project_name); });
      return h("button", { type: "button", class: "hcard", onClick: () => { graph?.setHighlight([`case:${c.project_id}`, ...(adj.get(`case:${c.project_id}`) || [])]); openCaseModal(c.project_id, legend); } },
        h("div", { class: "hcard-img" }, img, h("span", { class: "hcard-sim mono" }, `${c.similarity}%`)),
        h("div", { class: "hcard-body" },
          h("div", { class: "hcard-name" }, en() ? c.project_name_en : c.project_name),
          h("div", { class: "tiny muted" }, en() ? `${c.location_en} · ${c.type_en}` : `${c.location} · ${c.type}`),
          h("div", { class: "tiny muted" }, c.year_label_en && en() ? c.year_label_en : c.year_label)
        )
      );
    }

    function addMsg(who, content) {
      const isUser = who === "user";
      const body = h("div", { class: "msg-body" });
      if (content instanceof Node) body.appendChild(content);
      else if (isUser) body.textContent = content;
      else body.innerHTML = mdToHtml(content);
      const el = h("div", { class: `msg ${isUser ? "user" : "bot"}` },
        h("div", { class: "msg-who" }, isUser ? t("hi.chat.you") : t("hi.chat.bot")), body);
      messages.appendChild(el);
      messages.scrollTop = messages.scrollHeight;
      return { el, body };
    }

    async function ask(question) {
      const q = String(question || "").trim();
      if (!q || sending) return;
      sending = true; sendBtn.disabled = true; input.disabled = true;
      addMsg("user", q);
      const pending = addMsg("bot", h("span", { class: "thinking" }, h("span", { class: "spinner" }), " ", t("hi.chat.thinking")));
      try {
        const res = await post("/api/rag/search", { question: q, lang: getLang() }, { idempotencyKey: createIdempotencyKey() });
        if (disposed) return;
        if (typeof res.credits === "number" || typeof res.credits === "string") setCredits(res.credits);
        const ids = Array.isArray(res.node_ids) ? res.node_ids : [];
        if (ids.length) graph?.setHighlight(ids);
        pending.body.innerHTML = mdToHtml(res.answer || "");
        // remove inline markdown images from the bubble? keep them; they link to case images.
        const cases = Array.isArray(res.cases) ? res.cases : [];
        if (cases.length) {
          pending.el.appendChild(h("div", { class: "hcards-label" }, t("hi.chat.cases")));
          pending.el.appendChild(h("div", { class: "hcards" }, cases.slice(0, 8).map(caseCard)));
        }
        const extra = h("div", { class: "msg-extra" }, engineChip(res.engine, res.model), h("span", { class: "tiny muted" }, t("hi.chat.cost")));
        if (ids.length) {
          extra.appendChild(h("button", { type: "button", class: "chip chip-btn", onClick: () => graph?.setHighlight(ids) }, t("hi.chat.hl")));
          ids.filter((id) => byId.has(id)).slice(0, 8).forEach((id) => {
            const n = byId.get(id);
            extra.appendChild(h("span", { class: "chip chip-static" }, h("i", { class: "dot", style: `background:${groupByKind[n.kind]?.color || "#93b1f7"}` }), nodeLabel(n)));
          });
        }
        pending.el.appendChild(extra);
      } catch (err) {
        if (disposed) return;
        pending.body.replaceChildren(h("div", { class: "alert alert-danger" }, errText(err)));
      } finally {
        sending = false; sendBtn.disabled = false; input.disabled = false;
        messages.scrollTop = messages.scrollHeight;
        input.focus();
      }
    }

    const suggested = casesRes.suggested || { zh: [], en: [] };
    const qList = (en() ? suggested.en : suggested.zh) || [];
    const sampleBox = h("div", { class: "chat-suggest" },
      h("span", { class: "tiny muted" }, t("hi.chat.samples") + colon()),
      qList.map((q) => h("button", { type: "button", class: "chip chip-btn", onClick: () => { input.value = q; ask(q); } }, q)));
    const chatForm = h("form", { class: "chat-form hi-chat-form", onSubmit: (ev) => { ev.preventDefault(); const q = input.value.trim(); if (!q) return; input.value = ""; ask(q); } },
      h("div", { class: "input-group" }, input, sendBtn));
    const chatPanel = h("section", { class: "card card-pad aw-chat hi-chat" },
      h("div", { class: "card-head" }, h("h2", { class: "panel-title" }, svgIcon(ICONS.chat, 17), " ", t("hi.chat.title")), h("span", { class: "tiny muted" }, t("hi.chat.cost"))),
      messages, sampleBox, chatForm
    );
    addMsg("bot", t("hi.chat.greeting"));

    root.replaceChildren(h("div", { class: "hi-wrap" }, head,
      h("div", { class: "hi-grid" }, graphPanel, chatPanel)));

    graph = createGraph(canvas, {
      nodes: g.nodes, edges: g.edges, groups: g.groups, edgeLabels: g.edgeLabels, labelOf: nodeLabel,
      onSelect: onSelectNode
    });
    graph.resize();

    const q0 = query.get("q");
    if (q0) { input.value = q0; setTimeout(() => { if (!disposed && !sending) { const q = q0; input.value = ""; ask(q); } }, 60); }
  }

  return () => { disposed = true; if (graph) { graph.destroy(); graph = null; } };
}

route("/history", (ctx) => renderHistory(ctx.mount, ctx.query), { auth: true, title: { zh: "歷史智能問答", en: "History Q&A" } });
