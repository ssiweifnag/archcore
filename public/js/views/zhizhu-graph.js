// Graph tab of ArchWeave: programme-scoped knowledge graph, node detail panel and curriculum Q&A.

import { t, pick, getLang, errText } from "../i18n.js";
import { h, svgIcon, ICONS, loadingRow, fmtNum, engineChip } from "../ui.js";
import { get, post, createIdempotencyKey } from "../api.js";
import { setCredits } from "../state.js";
import { mdToHtml } from "../markdown.js";
import { createGraph } from "../components/graph.js";
import { nodeDetail, neighborList } from "./zhizhu-detail.js";
import "./zhizhu-i18n.js";

const TAXONOMY_KINDS = new Set(["nature", "majorClass", "direction", "type", "category", "important"]);

export function createGraphTab(host, api) {
  const g = api.graph;
  const byId = api.byId;
  let disposed = false;
  let graph = null;
  let inited = false;
  const state = { selectedId: null, scopeId: api.state.programme || "p01" };
  const en = () => getLang() === "en";

  // ── graph panel ──────────────────────────────────────────────────
  const canvas = h("canvas", { class: "graph-canvas", role: "img", "aria-label": pick("課程關聯節點圖", "Curriculum knowledge graph") });
  const canvasWrap = h("div", { class: "graph-stage" }, canvas);
  const btn2d = h("button", { type: "button", class: "seg-btn on", onClick: () => setMode("2d") }, t("aw.tool.2d"));
  const btn3d = h("button", { type: "button", class: "seg-btn", onClick: () => setMode("3d") }, t("aw.tool.3d"));
  const btnPause = h("button", { type: "button", class: "graph-btn", title: t("aw.tool.pause") }, svgIcon(ICONS.pause, 15), h("span", null, t("aw.tool.pause")));
  const btnLabels = h("button", { type: "button", class: "graph-btn", "aria-pressed": "false" }, t("aw.tool.labels"));
  const scopeSelect = h("select", { class: "select aw-scope", "aria-label": t("aw.tool.scope"), onChange: (ev) => api.setProgramme(ev.target.value) },
    api.programmes.map((p) => h("option", { value: p.id }, en() ? p.shortNameEn : p.shortName)),
    h("option", { value: "all" }, t("aw.tool.scopeAll"))
  );
  scopeSelect.value = state.scopeId;

  const chosenKinds = new Set();
  const filterChips = h("div", { class: "graph-chips" });
  const allChip = h("button", { type: "button", class: "gchip on", onClick: () => { chosenKinds.clear(); syncKinds(); } }, t("aw.filter.all"));
  filterChips.appendChild(allChip);
  const countEls = {};
  const chipEls = g.groups.map((gr) => {
    const b = h("b", { class: "mono" }, "0");
    countEls[gr.kind] = b;
    const el = h("button", { type: "button", class: "gchip", dataset: { kind: gr.kind }, title: en() ? gr.labelEn : gr.label, onClick: () => {
      if (chosenKinds.has(gr.kind)) chosenKinds.delete(gr.kind); else chosenKinds.add(gr.kind);
      syncKinds();
    } },
      h("i", { style: `background:${gr.color}` }),
      h("span", null, en() ? gr.labelEn : gr.label),
      b
    );
    filterChips.appendChild(el);
    return el;
  });

  function syncKinds() {
    allChip.classList.toggle("on", chosenKinds.size === 0);
    chipEls.forEach((el) => el.classList.toggle("on", chosenKinds.has(el.dataset.kind)));
    if (graph) graph.setVisibleKinds(chosenKinds.size ? chosenKinds : null);
  }

  function setMode(m) {
    if (!graph) return;
    graph.setMode(m);
    btn2d.classList.toggle("on", m === "2d");
    btn3d.classList.toggle("on", m === "3d");
  }

  btnPause.addEventListener("click", () => {
    if (!graph) return;
    const p = graph.togglePause();
    btnPause.replaceChildren(svgIcon(p ? ICONS.play : ICONS.pause, 15), h("span", null, p ? t("aw.tool.play") : t("aw.tool.pause")));
  });
  btnLabels.addEventListener("click", () => {
    if (!graph) return;
    const on = btnLabels.getAttribute("aria-pressed") !== "true";
    btnLabels.setAttribute("aria-pressed", String(on));
    btnLabels.classList.toggle("on", on);
    graph.setShowAllLabels(on);
  });

  const graphPanel = h("section", { class: "graph-panel card" },
    h("div", { class: "graph-toolbar" },
      scopeSelect,
      h("div", { class: "seg", role: "group", "aria-label": "2D / 3D" }, btn2d, btn3d),
      h("button", { type: "button", class: "graph-btn", onClick: () => graph && graph.reset() }, svgIcon(ICONS.reset, 15), h("span", null, t("aw.tool.reset"))),
      btnPause,
      btnLabels,
      h("span", { class: "graph-hint" }, t("aw.tool.hint"))
    ),
    canvasWrap,
    h("div", { class: "graph-legend" }, h("span", { class: "tiny muted" }, t("aw.filter.title")), filterChips)
  );

  // ── scope: which nodes belong to the selected programme ──────────
  function scopeIdSet(pid) {
    if (!pid || pid === "all") return null;
    const keep = new Set(["college:fcu-arch", `program:${pid}`]);
    for (const n of g.nodes) {
      if (n.kind === "faculty") continue;
      if (n.kind === "intro") { if ((n.meta && n.meta.programmes || []).includes(pid)) keep.add(n.id); continue; }
      if (n.kind === "course") { if ((n.programme || "p01") === pid) keep.add(n.id); continue; }
      if (n.meta && n.meta.programme === pid) keep.add(n.id);
    }
    for (const id of [...keep]) {
      const n = byId.get(id);
      if (!n || n.kind !== "course") continue;
      for (const nb of api.neighbors(id)) if (TAXONOMY_KINDS.has(nb.kind)) keep.add(nb.id);
    }
    return keep;
  }

  function updateLegend(ids) {
    const counts = {};
    if (ids) {
      for (const id of ids) { const n = byId.get(id); if (n) counts[n.kind] = (counts[n.kind] || 0) + 1; }
    } else {
      Object.assign(counts, g.counts);
    }
    for (const gr of g.groups) {
      const n = counts[gr.kind] || 0;
      const el = countEls[gr.kind];
      el.textContent = String(n);
      el.parentElement.classList.toggle("is-empty", n === 0);
    }
  }

  function applyScope(pid) {
    state.scopeId = pid || "p01";
    scopeSelect.value = state.scopeId;
    const ids = scopeIdSet(state.scopeId);
    graph?.setVisibleNodes(ids ? [...ids] : null);
    updateLegend(ids);
  }

  // ── detail panel ─────────────────────────────────────────────────
  const detailBody = h("div", { class: "aw-detail-body" });
  const detailPanel = h("section", { class: "card card-pad aw-detail" },
    h("h2", { class: "panel-title" }, t("aw.detail.title")),
    detailBody
  );

  function showEmptyDetail() {
    const picks = ["college:fcu-arch", "program:p01", "course:c06"].filter((id) => byId.has(id));
    detailBody.replaceChildren(
      h("p", { class: "muted" }, t("aw.detail.empty")),
      h("div", { class: "aw-detail-suggest" }, picks.map((id) =>
        h("button", { type: "button", class: "chip chip-btn", onClick: () => selectNode(id) }, api.nodeLabel(byId.get(id)))))
    );
  }

  let detailSeq = 0;
  async function showNodeDetail(node) {
    if (!node) { showEmptyDetail(); return; }
    const seq = ++detailSeq;
    detailBody.replaceChildren(loadingRow(t("common.loading")));
    try {
      const parts = await nodeDetail(node, api);
      if (disposed || seq !== detailSeq) return;
      parts.push(h("div", { class: "aw-desc" }, h("h4", null, t("aw.detail.neighbors")), neighborList(node, api)));
      detailBody.replaceChildren(...parts);
    } catch (err) {
      if (disposed || seq !== detailSeq) return;
      detailBody.replaceChildren(h("div", { class: "alert alert-danger" }, errText(err)));
    }
  }

  function selectNode(id, { focus = false } = {}) {
    const node = byId.get(id);
    if (!node) return;
    state.selectedId = id;
    const related = [id, ...api.neighbors(id).map((n) => n.id)];
    if (graph) {
      graph.setHighlight(related);
      if (focus) graph.focus(id);
    }
    api.setNodeParam(id);
    showNodeDetail(node);
    if (host.offsetParent !== null) detailPanel.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  // ── chat panel ───────────────────────────────────────────────────
  const messages = h("div", { class: "chat-log", "aria-live": "polite" });
  const role = { value: "student" };
  const roleBtns = {};
  const roleToggle = h("div", { class: "seg", role: "group" }, ["student", "teacher"].map((r) => {
    const b = h("button", { type: "button", class: `seg-btn${r === "student" ? " on" : ""}`, onClick: () => { role.value = r; Object.entries(roleBtns).forEach(([k, el]) => el.classList.toggle("on", k === r)); } }, t(`aw.chat.role.${r}`));
    roleBtns[r] = b;
    return b;
  }));
  const input = h("input", { class: "input", type: "text", maxlength: 300, placeholder: t("aw.chat.ph"), "aria-label": t("aw.chat.title") });
  const sendBtn = h("button", { type: "submit", class: "btn btn-primary" }, t("aw.chat.send"));
  let sending = false;
  let qaCost = 1;
  const costNote = h("div", { class: "tiny muted mt-1" });
  const renderCostNote = () => { costNote.textContent = `${t("aw.chat.cost", { n: fmtNum(qaCost) })} · ${t("common.aiNote")}`; };
  renderCostNote();
  get("/api/legacy/credits/costs").then((res) => {
    if (disposed) return;
    const c = res && res.costs ? Number(res.costs.course_ask) : NaN;
    if (Number.isFinite(c) && c >= 0) { qaCost = c; renderCostNote(); }
  }).catch(() => { /* keep the default cost hint */ });

  function addMsg(who, content, extra) {
    const isUser = who === "user";
    const body = h("div", { class: "msg-body" });
    if (content instanceof Node) body.appendChild(content);
    else if (isUser) body.textContent = content;
    else body.innerHTML = mdToHtml(content);
    const el = h("div", { class: `msg ${isUser ? "user" : "bot"}` },
      h("div", { class: "msg-who" }, isUser ? t("aw.chat.you") : t("aw.chat.bot")),
      body,
      extra || null
    );
    messages.appendChild(el);
    messages.scrollTop = messages.scrollHeight;
    return { el, body };
  }

  function askAbout(course) {
    input.value = en() ? `Tell me about ${course.en} (${course.code})` : `${course.name}課程介紹`;
    chatForm.requestSubmit();
    if (host.offsetParent !== null) chatPanel.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function focusRelated(ids) {
    const related = Array.isArray(ids) ? ids.filter((id) => byId.has(id)) : [];
    if (!related.length) return;
    if (graph) graph.setHighlight(related);
    const first = related[0];
    state.selectedId = first;
    api.setNodeParam(first);
    showNodeDetail(byId.get(first));
  }

  async function askQuestion(question) {
    const q = String(question || "").trim();
    if (!q || sending) return;
    sending = true; sendBtn.disabled = true; input.disabled = true;
    addMsg("user", q);
    const pending = addMsg("bot", h("span", { class: "thinking" }, h("span", { class: "spinner" }), " ", t("aw.chat.thinking")));
    try {
      const res = await post("/api/zhizhu/qa", { question: q, lang: getLang(), role: role.value }, { idempotencyKey: createIdempotencyKey() });
      if (disposed) return;
      if (typeof res.credits === "number") setCredits(res.credits);
      pending.body.innerHTML = mdToHtml(res.answer || "");
      const extra = h("div", { class: "msg-extra" }, engineChip(res.engine, res.model));
      if (res.cost != null && Number(res.cost) > 0) extra.appendChild(h("span", { class: "tiny muted" }, t("aw.chat.used", { n: fmtNum(res.cost) })));
      const related = Array.isArray(res.related) ? res.related.filter((id) => byId.has(id)) : [];
      if (related.length) {
        extra.appendChild(h("button", { type: "button", class: "chip chip-btn", onClick: () => {
          if (graph) graph.setHighlight(related);
          if (related[0]) { state.selectedId = related[0]; api.setNodeParam(related[0]); showNodeDetail(byId.get(related[0])); }
        } }, t("aw.chat.jump")));
        related.slice(0, 6).forEach((id) => extra.appendChild(h("button", { type: "button", class: "chip chip-btn", onClick: () => selectNode(id) }, api.nodeLabel(byId.get(id)))));
      }
      pending.el.appendChild(extra);
      focusRelated(related);
    } catch (err) {
      if (disposed) return;
      pending.body.replaceChildren(h("div", { class: "alert alert-danger" }, errText(err)));
    } finally {
      sending = false; sendBtn.disabled = false; input.disabled = false;
      messages.scrollTop = messages.scrollHeight;
      input.focus();
    }
  }

  const suggestions = h("div", { class: "chat-suggest" }, ["s1", "s2", "s3", "s4", "s5", "s6"].map((k) =>
    h("button", { type: "button", class: "chip chip-btn", onClick: () => { input.value = t(`aw.chat.${k}`); chatForm.requestSubmit(); } }, t(`aw.chat.${k}`))));
  const chatForm = h("form", { class: "chat-form", onSubmit: (ev) => { ev.preventDefault(); const q = input.value.trim(); if (!q) return; input.value = ""; askQuestion(q); } },
    h("div", { class: "input-group" }, input, sendBtn)
  );
  const chatPanel = h("section", { class: "card card-pad aw-chat" },
    h("div", { class: "card-head" },
      h("h2", { class: "panel-title" }, svgIcon(ICONS.chat, 17), " ", t("aw.chat.title")),
      roleToggle
    ),
    h("div", { class: "tiny muted aw-chat-scope" }, t("aw.chat.scope")),
    messages,
    suggestions,
    chatForm,
    costNote
  );
  addMsg("bot", t("aw.chat.greeting"));

  host.replaceChildren(h("div", { class: "aw-grid" }, graphPanel, h("div", { class: "aw-side" }, detailPanel, chatPanel)));

  // ── lifecycle ────────────────────────────────────────────────────
  function initGraph() {
    if (inited) return;
    if (!canvas.clientWidth && !(canvas.parentElement && canvas.parentElement.clientWidth)) return; // tab still hidden: wait for activate()
    inited = true;
    graph = createGraph(canvas, {
      nodes: g.nodes, edges: g.edges, groups: g.groups, edgeLabels: g.edgeLabels,
      labelOf: (n) => api.nodeLabel(n),
      onSelect: (node) => selectNode(node.id)
    });
    applyScope(state.scopeId);
    syncKinds();
    graph.resize();
    showEmptyDetail();
  }

  return {
    activate() {
      if (!inited) initGraph();
      else if (graph) graph.resize();
      if (state.selectedId && detailBody.childElementCount === 0) showNodeDetail(byId.get(state.selectedId));
    },
    setScope(pid) { applyScope(pid); },
    selectNode(id, opts) { if (!inited) initGraph(); selectNode(id, opts); },
    askAbout,
    destroy() { disposed = true; if (graph) { graph.destroy(); graph = null; } }
  };
}
