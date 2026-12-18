// Sketch pad: a small pointer-driven drawing canvas with brush size, undo and clear.
// The internal resolution stays fixed (480×320, 3:2) so exported features are stable.

import { h } from "../ui.js";

export const SKETCH_W = 480;
export const SKETCH_H = 320;
const MAX_UNDO = 12;

export function createSketchpad(canvas, { onChange } = {}) {
  canvas.width = SKETCH_W;
  canvas.height = SKETCH_H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let size = 4;
  let drawing = false;
  let last = null;
  let strokes = 0;
  const undoStack = [];

  function resetSurface() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, SKETCH_W, SKETCH_H);
    // faint guide grid so the sheet reads as a drafting pad
    ctx.strokeStyle = "rgba(30,60,100,0.07)";
    ctx.lineWidth = 1;
    for (let x = 40; x < SKETCH_W; x += 40) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, SKETCH_H); ctx.stroke(); }
    for (let y = 40; y < SKETCH_H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(SKETCH_W, y + 0.5); ctx.stroke(); }
  }
  resetSurface();

  function toLocal(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / Math.max(1, r.width)) * SKETCH_W,
      y: ((e.clientY - r.top) / Math.max(1, r.height)) * SKETCH_H
    };
  }

  function pushUndo() {
    try {
      undoStack.push(ctx.getImageData(0, 0, SKETCH_W, SKETCH_H));
      if (undoStack.length > MAX_UNDO) undoStack.shift();
    } catch { /* getImageData unavailable: undo simply disabled */ }
  }

  function paint(from, to) {
    ctx.strokeStyle = "#0b1f36";
    ctx.fillStyle = "#0b1f36";
    ctx.lineWidth = size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(to.x, to.y, size / 2, 0, Math.PI * 2);
    ctx.fill();
  }

  function onDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    pushUndo();
    drawing = true;
    last = toLocal(e);
    try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    paint(last, { x: last.x + 0.01, y: last.y + 0.01 });
    strokes += 1;
    if (onChange) onChange(true);
  }
  function onMove(e) {
    if (!drawing) return;
    e.preventDefault();
    const pt = toLocal(e);
    paint(last, pt);
    last = pt;
  }
  function onUp(e) {
    if (!drawing) return;
    drawing = false;
    last = null;
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (onChange) onChange(true);
  }

  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);

  return {
    getCanvas: () => canvas,
    setSize(n) { size = Math.max(1, Math.min(40, Number(n) || 4)); },
    getSize: () => size,
    isEmpty: () => strokes === 0,
    strokeCount: () => strokes,
    undo() {
      const prev = undoStack.pop();
      if (!prev) return false;
      ctx.putImageData(prev, 0, 0);
      if (strokes > 0) strokes -= 1;
      if (strokes === 0 && undoStack.length === 0) { resetSurface(); }
      if (onChange) onChange(strokes > 0);
      return true;
    },
    clear() {
      strokes = 0;
      undoStack.length = 0;
      resetSurface();
      if (onChange) onChange(false);
    },
    destroy() {
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
    }
  };
}

// Convenience builder used by the search view: returns { el, pad } where el is the framed pad.
export function buildSketchpad(t, onChange) {
  const canvas = h("canvas", { class: "sketch-canvas", role: "img", "aria-label": t("sr.sketch.canvas") });
  const pad = createSketchpad(canvas, { onChange });
  const sizeInput = h("input", { type: "range", min: "2", max: "24", value: "4", class: "sketch-size", "aria-label": t("sr.sketch.brush") });
  sizeInput.addEventListener("input", () => pad.setSize(Number(sizeInput.value)));
  const btnUndo = h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => pad.undo() }, "↶ ", t("sr.sketch.undo"));
  const btnClear = h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => pad.clear() }, t("sr.sketch.clear"));
  const el = h("div", { class: "sketch-wrap" },
    h("div", { class: "sketch-frame" }, canvas),
    h("div", { class: "sketch-tools" },
      h("label", { class: "sketch-tool" }, h("span", { class: "tiny muted" }, t("sr.sketch.brush")), sizeInput),
      h("span", { class: "grow" }),
      btnUndo, btnClear
    )
  );
  return { el, pad, canvas, clear: () => pad.clear() };
}
