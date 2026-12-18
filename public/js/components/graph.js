// Force-directed canvas graph with 2D / 3D views, drag, zoom, pan, highlight and filters.
// Used by 知築經緯 (curriculum graph) and 時空鑑築 (history graph).

const TAU = Math.PI * 2;
const FOCAL = 1000;
const CAM_DIST = 520;
const MIN_ALPHA = 0.02;
const REPULSION = 2600;
const SPRING_K = 0.016;
const SPRING_REST = 66;
const GRAVITY = 0.0035;
const DAMPING = 0.8;
const MAX_SPEED = 14;
const FONT = '11px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif';

function hash01(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 100000) / 100000;
}

function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{nodes:Array, edges:Array, groups:Array, edgeLabels:Object, onSelect?:Function, onHover?:Function}} data
 */
export function createGraph(canvas, data) {
  const ctx = canvas.getContext("2d");
  const colorByKind = {};
  (data.groups || []).forEach((g) => { colorByKind[g.kind] = g.color || "#93b1f7"; });

  const nodes = (data.nodes || []).map((n, i) => ({
    id: n.id, label: n.label || n.id, labelEn: n.labelEn || n.label || n.id,
    kind: n.kind || "node", degree: n.degree || 0, raw: n,
    color: colorByKind[n.kind] || "#93b1f7",
    r: 5 + Math.min(9, Math.sqrt(n.degree || 1) * 1.5),
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0
  }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = (data.edges || []).map((e) => ({ a: byId.get(e.source), b: byId.get(e.target), kind: e.kind })).filter((e) => e.a && e.b);

  let W = 0, H = 0, dpr = 1;
  let mode = "2d";
  let scale = 1, panX = 0, panY = 0, yaw = -0.5, pitch = 0.32;
  let alpha = 1, paused = false, raf = 0, destroyed = false;
  let highlight = null;      // Set of ids or null
  let visibleKinds = null;   // Set of kinds or null
  let visibleNodes = null;   // Set of node ids or null (programme scope)
  let edgeKinds = null;      // Set of edge kinds or null
  let hovered = null, dragging = null, pointer = null;
  let showAllLabels = false;

  function initialLayout() {
    const n = nodes.length || 1;
    nodes.forEach((node, i) => {
      const rx = hash01(node.id + "x") - 0.5;
      const ry = hash01(node.id + "y") - 0.5;
      const rz = hash01(node.id + "z") - 0.5;
      if (mode === "3d") {
        const radius = 150 + 90 * hash01(node.id + "r");
        const theta = (i / n) * TAU * 7 + rx;
        const phi = Math.acos(clamp(2 * hash01(node.id + "p") - 1, -1, 1));
        node.x = radius * Math.sin(phi) * Math.cos(theta);
        node.y = radius * Math.cos(phi) * 0.8;
        node.z = radius * Math.sin(phi) * Math.sin(theta);
      } else {
        const radius = 28 * Math.sqrt(i + 1);
        const angle = i * 2.39996 + rx * 0.25;
        node.x = Math.cos(angle) * radius + rx * 12;
        node.y = Math.sin(angle) * radius + ry * 12;
        node.z = rz * 20;
      }
      node.vx = 0; node.vy = 0; node.vz = 0;
    });
  }

  function resize() {
    const parent = canvas.parentElement;
    const w = Math.max(1, canvas.clientWidth || (parent ? parent.clientWidth : 0));
    const h = Math.max(1, canvas.clientHeight || (parent ? parent.clientHeight : 0));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w === W && h === H) return;
    W = w; H = h;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    schedule();
  }

  function tick() {
    const dim = mode === "3d" ? 3 : 2;
    const n = nodes.length;
    // repulsion
    for (let i = 0; i < n; i += 1) {
      const a = nodes[i];
      for (let j = i + 1; j < n; j += 1) {
        const b = nodes[j];
        let dx = a.x - b.x, dy = a.y - b.y, dz = dim === 3 ? a.z - b.z : 0;
        let d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 1) { dx = (hash01(a.id + b.id) - 0.5) * 2; dy = (hash01(b.id + a.id) - 0.5) * 2; d2 = dx * dx + dy * dy + 0.01; }
        const d = Math.sqrt(d2);
        const f = (REPULSION / Math.max(d2, 64)) * alpha;
        const fx = (dx / d) * f, fy = (dy / d) * f, fz = dim === 3 ? (dz / d) * f : 0;
        a.vx += fx; a.vy += fy; if (dim === 3) a.vz += fz;
        b.vx -= fx; b.vy -= fy; if (dim === 3) b.vz -= fz;
      }
    }
    // springs
    for (const e of edges) {
      const a = e.a, b = e.b;
      const dx = b.x - a.x, dy = b.y - a.y, dz = dim === 3 ? b.z - a.z : 0;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.01;
      const f = (d - SPRING_REST) * SPRING_K * alpha;
      const fx = (dx / d) * f, fy = (dy / d) * f, fz = dim === 3 ? (dz / d) * f : 0;
      a.vx += fx; a.vy += fy; if (dim === 3) a.vz += fz;
      b.vx -= fx; b.vy -= fy; if (dim === 3) b.vz -= fz;
    }
    // gravity + integrate
    for (const node of nodes) {
      if (node === dragging) { node.vx = 0; node.vy = 0; node.vz = 0; continue; }
      node.vx -= node.x * GRAVITY * alpha;
      node.vy -= node.y * GRAVITY * alpha;
      if (dim === 3) node.vz -= node.z * GRAVITY * alpha;
      node.vx *= DAMPING; node.vy *= DAMPING; node.vz *= DAMPING;
      const sp = Math.hypot(node.vx, node.vy, dim === 3 ? node.vz : 0);
      if (sp > MAX_SPEED) { const k = MAX_SPEED / sp; node.vx *= k; node.vy *= k; node.vz *= k; }
      node.x += node.vx; node.y += node.vy; if (dim === 3) node.z += node.vz;
    }
    alpha *= 0.984;
  }

  function project(node) {
    if (mode === "2d") {
      return { x: W / 2 + panX + node.x * scale, y: H / 2 + panY + node.y * scale, depth: 0, k: 1 };
    }
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const x1 = node.x * cy - node.z * sy;
    const z1 = node.x * sy + node.z * cy;
    const y2 = node.y * cp - z1 * sp;
    const z2 = node.y * sp + z1 * cp;
    const k = FOCAL / Math.max(220, FOCAL + z2 + CAM_DIST);
    return { x: W / 2 + panX + x1 * k * scale, y: H / 2 + panY + y2 * k * scale, depth: z2, k };
  }

  function isVisibleKind(node) {
    if (visibleKinds && !visibleKinds.has(node.kind)) return false;
    if (visibleNodes && !visibleNodes.has(node.id)) return false;
    return true;
  }

  function nodeDim(node) {
    if (!isVisibleKind(node)) return 0.14;
    if (highlight && highlight.size) return highlight.has(node.id) ? 1 : 0.14;
    return 1;
  }

  function draw() {
    if (!W || !H) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // project all nodes once
    const proj = new Map();
    for (const node of nodes) proj.set(node, project(node));
    const anyHighlight = Boolean(highlight && highlight.size);

    // edges
    ctx.lineCap = "round";
    for (const e of edges) {
      if (edgeKinds && !edgeKinds.has(e.kind)) continue;
      const a = e.a, b = e.b;
      const pa = proj.get(a), pb = proj.get(b);
      const vis = isVisibleKind(a) && isVisibleKind(b);
      let strong = false, faint = !vis;
      if (anyHighlight) {
        strong = highlight.has(a.id) && highlight.has(b.id);
        if (!strong && !(highlight.has(a.id) || highlight.has(b.id))) faint = true;
      }
      if (edgeKinds) strong = strong || (vis && !anyHighlight && edgeKinds.size <= 2);
      let stroke, width;
      if (strong) { stroke = "rgba(47, 97, 220, 0.72)"; width = 1.5; }
      else if (faint) { stroke = "rgba(30, 50, 90, 0.05)"; width = 0.8; }
      else { stroke = "rgba(30, 50, 90, 0.16)"; width = 0.9; }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }

    // nodes sorted by depth (far first in 3D)
    const order = nodes.slice().sort((a, b) => (mode === "3d" ? proj.get(b).depth - proj.get(a).depth : 0));
    ctx.textBaseline = "middle";
    ctx.font = FONT;
    const labelQueue = [];

    for (const node of order) {
      const p = proj.get(node);
      const dimAlpha = nodeDim(node);
      const r = mode === "3d" ? node.r * p.k * 1.15 : node.r;
      const isHi = anyHighlight && highlight.has(node.id);
      const isHover = node === hovered;
      if (p.x < -80 || p.y < -80 || p.x > W + 80 || p.y > H + 80) continue;

      ctx.globalAlpha = dimAlpha;
      if (isHi || isHover) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 5, 0, TAU);
        ctx.strokeStyle = "rgba(47, 97, 220, 0.88)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, TAU);
      ctx.fillStyle = node.color;
      ctx.fill();
      ctx.lineWidth = isHi || isHover ? 1.8 : 1.1;
      ctx.strokeStyle = isHover ? "#0b1f36" : "rgba(18, 22, 30, 0.72)";
      ctx.stroke();
      ctx.globalAlpha = 1;

      const wantLabel = isHi || isHover || showAllLabels || dimAlpha === 1 && (
        node.kind === "year" || node.kind === "program" || node.kind === "important" || node.kind === "course" && node.degree >= 5 ||
        node.kind === "goal" || node.kind === "req" || node.kind === "track" || node.kind === "period" || node.kind === "type" || node.kind === "material" || node.kind === "place" && node.degree >= 3 || node.r >= 8.2
      );
      if (wantLabel && dimAlpha > 0.5) labelQueue.push({ p, r, node, isHi, isHover });
    }

    // labels on top
    for (const { p, r, node, isHi, isHover } of labelQueue) {
      const text = data.labelOf ? data.labelOf(node) : node.label;
      const strong = isHi || isHover;
      ctx.font = strong ? `600 ${FONT}` : FONT;
      const tw = ctx.measureText(text).width;
      let lx = p.x + r + 4, ly = p.y;
      if (lx + tw > W - 6) lx = p.x - r - 4 - tw;
      if (ly < 10) ly = 10; if (ly > H - 10) ly = H - 10;
      if (strong) {
        ctx.fillStyle = "rgba(9, 28, 50, 0.94)";
        roundRect(ctx, lx - 5, ly - 9, tw + 10, 18, 5);
        ctx.fill();
        ctx.fillStyle = "#dbe6ff";
      } else {
        ctx.fillStyle = "rgba(16, 38, 66, 0.88)";
      }
      ctx.fillText(text, lx, ly);
    }
    ctx.globalAlpha = 1;
  }

  function loop() {
    raf = 0;
    if (destroyed) return;
    const wasActive = alpha > MIN_ALPHA;
    if (wasActive && !paused) {
      const iters = alpha > 0.35 ? 2 : 1;
      for (let i = 0; i < iters && alpha > MIN_ALPHA; i += 1) tick();
    }
    draw();
    if (!paused && alpha > MIN_ALPHA) schedule();
  }

  function schedule() {
    if (raf || destroyed) return;
    raf = requestAnimationFrame(loop);
  }

  function hitTest(sx, sy) {
    let best = null, bestScore = Infinity;
    for (const node of nodes) {
      if (!isVisibleKind(node)) continue;
      const p = project(node);
      const r = (mode === "3d" ? node.r * p.k * 1.15 : node.r) + 5;
      const d = Math.hypot(p.x - sx, p.y - sy);
      if (d <= r) {
        const score = d + (mode === "3d" ? p.depth * 0.05 : 0);
        if (score < bestScore) { bestScore = score; best = { node, p }; }
      }
    }
    return best;
  }

  function localPoint(ev) {
    const rect = canvas.getBoundingClientRect();
    return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
  }

  function onPointerDown(ev) {
    if (ev.button !== undefined && ev.button !== 0) return;
    const pt = localPoint(ev);
    canvas.setPointerCapture?.(ev.pointerId);
    const hit = hitTest(pt.x, pt.y);
    pointer = { id: ev.pointerId, startX: pt.x, startY: pt.y, lastX: pt.x, lastY: pt.y, moved: false, hit, startYaw: yaw, startPitch: pitch, startPanX: panX, startPanY: panY };
    if (hit && mode === "2d") {
      dragging = hit.node;
      alpha = Math.max(alpha, 0.32);
      const p = project(dragging);
      pointer.nodeDX = p.x - pt.x; pointer.nodeDY = p.y - pt.y;
    } else if (hit && mode === "3d") {
      dragging = null;
    }
    ev.preventDefault();
  }

  function onPointerMove(ev) {
    const pt = localPoint(ev);
    if (!pointer || pointer.id !== ev.pointerId) {
      const hit = hitTest(pt.x, pt.y);
      const next = hit ? hit.node : null;
      if (next !== hovered) {
        hovered = next;
        canvas.style.cursor = next ? "pointer" : "grab";
        if (data.onHover) data.onHover(next ? next.raw : null);
        schedule();
      }
      return;
    }
    const dx = pt.x - pointer.lastX, dy = pt.y - pointer.lastY;
    if (Math.hypot(pt.x - pointer.startX, pt.y - pointer.startY) > 4) pointer.moved = true;
    if (dragging && mode === "2d") {
      const sx = pt.x + pointer.nodeDX, sy = pt.y + pointer.nodeDY;
      dragging.x = (sx - W / 2 - panX) / scale;
      dragging.y = (sy - H / 2 - panY) / scale;
      alpha = Math.max(alpha, 0.3);
    } else if (pointer.moved) {
      if (mode === "3d") {
        yaw = pointer.startYaw + (pt.x - pointer.startX) * 0.008;
        pitch = clamp(pointer.startPitch + (pt.y - pointer.startY) * 0.006, -1.35, 1.35);
      } else {
        panX = pointer.startPanX + (pt.x - pointer.startX);
        panY = pointer.startPanY + (pt.y - pointer.startY);
      }
    }
    pointer.lastX = pt.x; pointer.lastY = pt.y;
    schedule();
  }

  function onPointerUp(ev) {
    if (!pointer || pointer.id !== ev.pointerId) return;
    const p = pointer;
    pointer = null; dragging = null;
    if (!p.moved && p.hit && data.onSelect) data.onSelect(p.hit.node.raw);
    schedule();
  }

  function onWheel(ev) {
    ev.preventDefault();
    const pt = localPoint(ev);
    const factor = Math.exp(-ev.deltaY * 0.0012);
    const next = clamp(scale * factor, 0.25, 5);
    if (mode === "2d") {
      // keep the point under the cursor fixed
      const wx = (pt.x - W / 2 - panX) / scale, wy = (pt.y - H / 2 - panY) / scale;
      panX = pt.x - W / 2 - wx * next;
      panY = pt.y - H / 2 - wy * next;
    } else {
      const cx = pt.x - W / 2 - panX, cy = pt.y - H / 2 - panY;
      const ratio = next / scale;
      panX += cx - cx * ratio;
      panY += cy - cy * ratio;
    }
    scale = next;
    schedule();
  }

  function onLeave() {
    if (hovered) { hovered = null; if (data.onHover) data.onHover(null); schedule(); }
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.style.touchAction = "none";
  canvas.style.cursor = "grab";

  let ro = null;
  if (typeof ResizeObserver !== "undefined") {
    ro = new ResizeObserver(() => resize());
    ro.observe(canvas.parentElement || canvas);
  }

  initialLayout();
  resize();

  return {
    setMode(next) {
      if (next !== "2d" && next !== "3d") return;
      if (next === mode) return;
      mode = next;
      panX = 0; panY = 0; scale = 1;
      if (mode === "3d") {
        nodes.forEach((n) => { n.z = (hash01(n.id + "z") - 0.5) * 240 + n.x * 0.25; });
      }
      alpha = Math.max(alpha, 0.55);
      schedule();
      resize();
    },
    getMode() { return mode; },
    setHighlight(ids) {
      highlight = ids && ids.length ? new Set(ids) : null;
      schedule();
    },
    setVisibleKinds(kinds) {
      visibleKinds = kinds && kinds.size ? new Set(kinds) : null;
      schedule();
    },
    setVisibleNodes(ids) {
      visibleNodes = ids && ids.length ? new Set(ids) : null;
      schedule();
    },
    setEdgeKinds(kinds) {
      edgeKinds = kinds && kinds.size ? new Set(kinds) : null;
      schedule();
    },
    togglePause() {
      paused = !paused;
      if (!paused) schedule();
      return paused;
    },
    isPaused() { return paused; },
    setShowAllLabels(v) { showAllLabels = Boolean(v); schedule(); },
    reset() {
      initialLayout();
      panX = 0; panY = 0; scale = 1; yaw = -0.5; pitch = 0.32;
      alpha = 1;
      schedule();
    },
    focus(id) {
      const node = byId.get(id);
      if (!node) return;
      if (mode === "2d") { panX = -node.x * scale; panY = -node.y * scale; }
      schedule();
    },
    resize,
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("wheel", onWheel);
    }
  };
}
