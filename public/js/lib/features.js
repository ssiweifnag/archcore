// Client-side 15-dim feature extraction for image / sketch similarity search.
// Dimension order mirrors lib/imaging.mjs featureVectorFor():
// [meanR, meanG, meanB, darkRatio, edgeDensity, horizRatio, vertRatio, diagRatio,
//  avgSat, aspect, centerInk, warmRatio, contrast, lightRatio, inkAmount]  (all 0..1)
// NOTE: these are heuristic visual descriptors computed in the browser; the server only
// consumes the 15-number vector, so no image ever leaves the device.

export const FEATURE_DIMS = 15;

const SAMPLE_W = 96;
const SAMPLE_H = 64;
const PLAN_ASPECT = 480 / (480 + 320);
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const r3 = (x) => Math.round(clamp01(x) * 1000) / 1000;

function clamp01(x) {
  return Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0;
}

function makeSampler() {
  const c = document.createElement("canvas");
  c.width = SAMPLE_W;
  c.height = SAMPLE_H;
  return c;
}

// Draw `source` stretched over a white backdrop and return the sampled pixels.
function sampleSource(source, sw, sh) {
  let canvas;
  if (typeof document !== "undefined") canvas = makeSampler();
  else canvas = new OffscreenCanvas(SAMPLE_W, SAMPLE_H);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, SAMPLE_W, SAMPLE_H);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(source, 0, 0, sw || SAMPLE_W, sh || SAMPLE_H);
  const img = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H);
  return { data: img.data, w: SAMPLE_W, h: SAMPLE_H };
}

function gradients(lum, w, h) {
  let edges = 0, horiz = 0, vert = 0, diag = 0;
  let centerE = 0, centerN = 0, outerE = 0, outerN = 0;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      const gx = ((lum[i - w + 1] + 2 * lum[i + 1] + lum[i + w + 1]) - (lum[i - w - 1] + 2 * lum[i - 1] + lum[i + w - 1])) / 4;
      const gy = ((lum[i + w - 1] + 2 * lum[i + w] + lum[i + w + 1]) - (lum[i - w - 1] + 2 * lum[i - w] + lum[i - w + 1])) / 4;
      const mag = Math.abs(gx) + Math.abs(gy);
      const cx = (x / (w - 1) - 0.5) * 2;
      const cy = (y / (h - 1) - 0.5) * 2;
      if (Math.abs(cx) < 0.5 && Math.abs(cy) < 0.55) {
        centerN += 1;
        centerE += Math.min(1, mag * 2.2);
      } else {
        outerN += 1;
        outerE += Math.min(1, mag * 2.2);
      }
      if (mag > 0.09) {
        edges += 1;
        if (Math.abs(gy) > 2 * Math.abs(gx)) horiz += 1;
        else if (Math.abs(gx) > 2 * Math.abs(gy)) vert += 1;
        else diag += 1;
      }
    }
  }
  const total = horiz + vert + diag;
  const orientation = total >= 8
    ? { hr: horiz / total, vr: vert / total, dr: diag / total }
    : { hr: 0.42, vr: 0.33, dr: 0.25 };
  const ce = centerE / Math.max(1, centerN);
  const oe = outerE / Math.max(1, outerN);
  const concentration = ce / (oe + 0.02);
  return {
    edgeDensity: clamp01((edges / (w * h)) * 4.5),
    ...orientation,
    centerInk: clamp01(0.28 + 0.22 * concentration)
  };
}

function analyzeImagePixels(data, w, h, aspect) {
  const n = w * h;
  const lum = new Float32Array(n);
  let sr = 0, sg = 0, sb = 0, sat = 0, dark = 0, light = 0;
  for (let i = 0; i < n; i += 1) {
    const r = data[i * 4] / 255, g = data[i * 4 + 1] / 255, b = data[i * 4 + 2] / 255;
    sr += r; sg += g; sb += b;
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    lum[i] = l;
    if (l < 0.3) dark += 1;
    if (l > 0.72) light += 1;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    sat += mx <= 0 ? 0 : (mx - mn) / mx;
  }
  const meanR = sr / n, meanG = sg / n, meanB = sb / n;
  const meanLum = 0.299 * meanR + 0.587 * meanG + 0.114 * meanB;
  let varSum = 0;
  for (let i = 0; i < n; i += 1) { const d = lum[i] - meanLum; varSum += d * d; }
  const std = Math.sqrt(varSum / n);
  const g = gradients(lum, w, h);
  return [
    r3(meanR), r3(meanG), r3(meanB),
    r3(dark / n), r3(g.edgeDensity),
    r3(g.hr), r3(g.vr), r3(g.dr),
    r3(sat / n), r3(aspect),
    r3(g.centerInk), r3((meanR - meanB) * 0.5 + 0.5),
    r3(std * 2.4 + 0.05), r3(light / n), r3((1 - meanLum) * 1.3 + g.edgeDensity * 0.25)
  ];
}

// Feature vector for a photo / render-like image (HTMLImageElement, canvas, ImageBitmap).
export function featuresFromImage(source, { aspect } = {}) {
  const sw = source.naturalWidth || source.videoWidth || source.width || SAMPLE_W;
  const sh = source.naturalHeight || source.videoHeight || source.height || SAMPLE_H;
  const ratio = aspect !== undefined ? aspect : sw / (sw + sh || 1);
  const { data, w, h } = sampleSource(source, SAMPLE_W, SAMPLE_H);
  return analyzeImagePixels(data, w, h, ratio);
}

// Feature vector for a hand-drawn sketch. The library "drawing" vectors describe light line
// work on a dark navy sheet, so the sketch (dark ink on white) is mapped into that space:
// orientation mix, line density and centrality carry the matching signal.
export function featuresFromSketch(canvas) {
  const { data, w, h } = sampleSource(canvas, SAMPLE_W, SAMPLE_H);
  const n = w * h;
  const lum = new Float32Array(n);
  let ink = 0;
  for (let i = 0; i < n; i += 1) {
    const l = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255;
    lum[i] = l;
    if (l < 0.62) ink += 1;
  }
  const coverage = ink / n;
  const g = gradients(lum, w, h);
  return [
    0.42, 0.5, 0.59,
    r3(coverage * 1.15 + 0.05), r3(0.3 + g.edgeDensity * 0.45),
    r3(g.hr), r3(g.vr), r3(g.dr),
    0.29, r3(PLAN_ASPECT),
    r3(Math.max(0.15, Math.min(0.95, g.centerInk))), 0.415,
    0.5, 0.5, 0.82
  ];
}

// Validate + load a user-selected image file into an HTMLImageElement.
export function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) { reject(new Error("NO_FILE")); return; }
    if (!/^image\//.test(file.type)) { reject(new Error("NOT_IMAGE")); return; }
    if (file.size > MAX_FILE_BYTES) { reject(new Error("TOO_LARGE")); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("DECODE_FAILED")); };
    img.src = url;
  });
}

// Load a same-origin image URL (used for sample cases) into an HTMLImageElement.
export function loadImageUrl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("DECODE_FAILED"));
    img.src = url;
  });
}
