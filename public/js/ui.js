// Shared UI helpers: DOM builder, toasts, modals, lightbox, formatters.

import { getLang, localeCode, pick, t } from "./i18n.js";

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  let pendingValue;
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "dataset") Object.assign(el.dataset, v);
      else if (k === "style") { if (typeof v === "string") el.style.cssText = v; else Object.assign(el.style, v); }
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === "html") el.innerHTML = v;
      else if (k === "value") pendingValue = v;
      else if (k === "checked" || k === "disabled" || k === "selected" || k === "required" || k === "readOnly") el[k] = Boolean(v);
      else if (v === true) el.setAttribute(k, "");
      else el.setAttribute(k, String(v));
    }
  }
  append(el, children);
  if (pendingValue !== undefined) el.value = pendingValue;
  return el;
}

export function append(el, children) {
  for (const c of children) {
    if (c === null || c === undefined || c === false || c === "") continue;
    if (Array.isArray(c)) append(el, c);
    else if (c instanceof Node) el.appendChild(c);
    else el.appendChild(document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) { el.replaceChildren(); return el; }

export function svgIcon(paths, size = 20) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", size);
  svg.setAttribute("height", size);
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.7");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const d of [].concat(paths)) {
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
  }
  return svg;
}

export const ICONS = {
  search: ["M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z", "m21 21-4.3-4.3"],
  spark: ["M12 3v4", "M12 17v4", "M3 12h4", "M17 12h4", "m5.6 5.6 2.8 2.8", "m15.6 15.6 2.8 2.8", "m18.4 5.6-2.8 2.8", "m8.4 15.6-2.8 2.8"],
  graph: ["M6 6h5v5H6z", "M13 13h5v5h-5z", "M16 6h5v5h-5z", "M6 13h5v5H6z"],
  doc: ["M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z", "M14 3v5h5", "M9 13h6", "M9 17h6"],
  pen: ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"],
  globe: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M3 12h18", "M12 3a14 14 0 0 1 0 18", "M12 3a14 14 0 0 0 0 18"],
  image: ["M3 5h18v14H3z", "m3 16 5-5 4 4 3-3 6 6", "M15.5 9.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"],
  compare: ["M8 4h8a2 2 0 0 1 2 2v14l-6-3-6 3V6a2 2 0 0 1 2-2Z"],
  download: ["M12 3v12", "m7 10 5 5 5-5", "M5 21h14"],
  arrow: ["M5 12h14", "m13 6 6 6-6 6"],
  chat: ["M21 12a8 8 0 0 1-8 8H4l2-4a8 8 0 1 1 15-4Z"],
  book: ["M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2Z", "M4 19a2 2 0 0 0 2 2h13"],
  map: ["m9 4-6 2v14l6-2 6 2 6-2V4l-6 2Z", "M9 4v14", "M15 6v14"],
  clock: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M12 7v5l3 2"],
  trash: ["M4 7h16", "M10 11v6", "M14 11v6", "M6 7l1 13h10l1-13", "M9 7V4h6v3"],
  plus: ["M12 5v14", "M5 12h14"],
  check: ["m5 12 5 5 9-10"],
  pause: ["M8 5v14", "M16 5v14"],
  play: ["m7 5 12 7-12 7Z"],
  reset: ["M4 4v6h6", "M20 20v-6h-6", "M5.5 15a8 8 0 0 0 14-3", "M18.5 9a8 8 0 0 0-14 3"],
  cube: ["m12 3 8 4.5v9L12 21l-8-4.5v-9Z", "m4 7.5 8 4.5 8-4.5", "M12 12v9"]
};

export function fmtDate(iso, lang = getLang()) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  try {
    return new Intl.DateTimeFormat(localeCode(lang), { dateStyle: "medium", timeStyle: "short" }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

export function debounce(fn, ms = 250) {
  let timer = null;
  const wrapped = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
  wrapped.cancel = () => clearTimeout(timer);
  return wrapped;
}

// ── Toasts ──────────────────────────────────────────────────────
export function toast(message, type = "info", ms = 3400) {
  const root = document.getElementById("toasts");
  if (!root) return;
  const el = h("div", { class: `toast ${type}`, role: "status" }, message);
  root.appendChild(el);
  setTimeout(() => {
    el.classList.add("out");
    setTimeout(() => el.remove(), 280);
  }, ms);
}

// ── Modal ───────────────────────────────────────────────────────
export function openModal({ title, body, footer, wide, xwide, onClose, labelledBy }) {
  const root = document.getElementById("modal-root");
  const prevFocus = document.activeElement;
  const titleId = labelledBy || `modal-title-${Math.random().toString(36).slice(2, 8)}`;
  const closeBtn = h("button", { class: "modal-close", type: "button", "aria-label": t("common.close"), onClick: () => close() }, "×");
  const head = h("div", { class: "modal-head" }, h("h3", { id: titleId }, title || ""), closeBtn);
  const bodyEl = h("div", { class: "modal-body" }, body || null);
  const footEl = footer ? h("div", { class: "modal-foot" }, footer) : null;
  const modal = h("div", { class: `modal${wide ? " wide" : ""}${xwide ? " xwide" : ""}`, role: "dialog", "aria-modal": "true", "aria-labelledby": titleId }, head, bodyEl, footEl);
  const overlay = h("div", { class: "modal-overlay", onMousedown: (e) => { if (e.target === overlay) close(); } }, modal);
  let closed = false;
  function onKey(e) { if (e.key === "Escape") { e.stopPropagation(); close(); } }
  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener("keydown", onKey, true);
    overlay.remove();
    if (onClose) { try { onClose(); } catch (err) { console.error(err); } }
    if (prevFocus && typeof prevFocus.focus === "function") prevFocus.focus();
  }
  document.addEventListener("keydown", onKey, true);
  root.appendChild(overlay);
  const first = modal.querySelector("input, textarea, select, button:not(.modal-close), a[href]");
  if (first) setTimeout(() => first.focus(), 30); else closeBtn.focus();
  return { close, el: modal, body: bodyEl, footer: footEl, setTitle: (txt) => { const t = modal.querySelector("h3"); if (t) t.textContent = txt; } };
}

export function confirmDialog({ title, message, okLabel = t("common.ok"), cancelLabel = t("common.cancel"), danger = false }) {
  return new Promise((resolve) => {
    let result = false;
    const m = openModal({
      title,
      body: h("p", { class: "mb-0" }, message),
      footer: [
        h("button", { class: "btn btn-ghost", type: "button", onClick: () => m.close() }, cancelLabel),
        h("button", { class: `btn ${danger ? "btn-danger" : "btn-primary"}`, type: "button", onClick: () => { result = true; m.close(); } }, okLabel)
      ],
      onClose: () => resolve(result)
    });
  });
}

// ── Lightbox ────────────────────────────────────────────────────
let activeLightbox = null;
export function lightbox(url, caption = "") {
  closeLightbox();
  const root = document.getElementById("lightbox-root");
  const box = h("div", { class: "lightbox", role: "dialog", "aria-modal": "true", "aria-label": caption || t("common.imagePreview"), onClick: (e) => { if (e.target === box || e.target.closest(".lightbox-close")) closeLightbox(); } },
    h("button", { class: "lightbox-close", type: "button", "aria-label": t("common.close") }, "×"),
    h("div", { class: "lightbox-inner" },
      h("img", { src: url, alt: caption }),
      caption ? h("div", { class: "lightbox-cap" }, caption) : null
    )
  );
  const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); closeLightbox(); } };
  document.addEventListener("keydown", onKey, true);
  activeLightbox = { box, onKey };
  root.appendChild(box);
}
export function closeLightbox() {
  if (!activeLightbox) return;
  document.removeEventListener("keydown", activeLightbox.onKey, true);
  activeLightbox.box.remove();
  activeLightbox = null;
}

// ── Misc ────────────────────────────────────────────────────────
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fall through to legacy path */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed"; ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch { return false; }
}

export function downloadText(filename, text, mime = "text/markdown;charset=utf-8") {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function loadingRow(label = "") {
  return h("div", { class: "loading-row" }, h("span", { class: "spinner" }), h("span", null, label));
}

export function errorBox(message, onRetry) {
  return h("div", { class: "alert alert-danger", role: "alert" }, h("span", { class: "grow" }, message), onRetry ? h("button", { class: "btn btn-sm btn-outline", type: "button", onClick: onRetry }, "↻") : null);
}

// Numbers formatted with the current language's thousands separators.
const numFormats = new Map();
export function fmtNum(n) {
  const value = Number(n || 0);
  const loc = localeCode();
  let fmt = numFormats.get(loc);
  if (!fmt) {
    try { fmt = new Intl.NumberFormat(loc); } catch { fmt = new Intl.NumberFormat("en-US"); }
    numFormats.set(loc, fmt);
  }
  return fmt.format(value);
}

// Badge showing which generative engine produced a response ("nvidia" or "local").
export function engineChip(engine, model = null) {
  const nvidia = engine === "nvidia";
  return h("span", {
    class: `badge engine-chip ${nvidia ? "engine-nvidia" : "engine-local"}`,
    title: nvidia
      ? pick("由 NVIDIA NIM 模型生成", "Generated by an NVIDIA NIM model")
      : pick("由本地確定性引擎生成", "Generated by the local deterministic engine")
  }, nvidia ? `NVIDIA · ${model || "NIM"}` : pick("本地引擎", "Local engine"));
}
