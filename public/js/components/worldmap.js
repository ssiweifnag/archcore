// Canvas world map + orthographic 3D globe renderer for the global architecture atlas.
// Schematic land outlines come from lib/world-land.js (original simplified polygons).

import { LAND, densifyRing } from "../lib/world-land.js";

const RAD = Math.PI / 180;
const TAU = Math.PI * 2;
const DENSE = LAND.map((ring) => densifyRing(ring, 3));
const UNIT = DENSE.map((ring) => ring.map(([lon, lat]) => unit(lon, lat)));

function unit(lonDeg, latDeg) {
  const lon = lonDeg * RAD, lat = latDeg * RAD;
  const cl = Math.cos(lat);
  return [cl * Math.cos(lon), cl * Math.sin(lon), Math.sin(lat)];
}
function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

export function createWorldMap(canvas, options = {}) {
  const ctx = canvas.getContext("2d");
  const colorOf = options.colorOf || (() => "#93b1f7");
  const onPick = options.onPick || (() => {});
  const onHover = options.onHover || (() => {});
  const reduceMotion = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // flat map state
  let mapW = 0, mapH = 0;
  // globe state (radians)
  const GLOBE_MIN_Z = 0.55, GLOBE_MAX_Z = 3.2, MAP_MAX_Z = 8;

  const state = {
    mode: "map",
    zoom: 1, panX: 0, panY: 0,
    lon0: 32 * RAD, lat0: 24 * RAD, gZoom: 1,
    autoRotate: !reduceMotion
  };

  let W = 0, H = 0, dpr = 1;
  let cases = [];
  let visibleFn = () => true;
  let selectedId = null;
  let hovered = null;
  let pointer = null;
  let raf = 0, destroyed = false, dirty = true;

  const COLORS = {
    land: "#22334f", landEdge: "rgba(132, 164, 214, 0.55)",
    grid: "rgba(147, 177, 247, 0.08)", frame: "rgba(147, 177, 247, 0.22)",
    ocean: "rgba(16, 25, 42, 0.65)", globeA: "#1d2c47", globeB: "#0b1322"
  };

  // ── sizing ────────────────────────────────────────────────────────
  function resize() {
    const parent = canvas.parentElement;
    const w = Math.max(1, Math.round(canvas.clientWidth || (parent ? parent.clientWidth : 0)));
    const h = Math.max(1, Math.round(canvas.clientHeight || (parent ? parent.clientHeight : 0)));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w === W && h === H) return;
    W = w; H = h;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const s = Math.min((W - 28) / 360, (H - 28) / 180);
    mapW = Math.max(10, 360 * s); mapH = Math.max(5, 180 * s);
    schedule();
  }

  // ── flat map projection ──────────────────────────────────────────
  function mapXY(lon, lat) {
    return {
      x: W / 2 + state.panX + ((lon + 180) / 360 - 0.5) * mapW * state.zoom,
      y: H / 2 + state.panY + ((90 - lat) / 180 - 0.5) * mapH * state.zoom
    };
  }
  function clampPan() {
    const maxX = Math.max(0, (mapW * state.zoom - mapW) / 2);
    const maxY = Math.max(0, (mapH * state.zoom - mapH) / 2);
    state.panX = clamp(state.panX, -maxX, maxX);
    state.panY = clamp(state.panY, -maxY, maxY);
  }

  // ── globe projection ─────────────────────────────────────────────
  function basis() {
    const cl = Math.cos(state.lon0), sl = Math.sin(state.lon0), cp = Math.cos(state.lat0), sp = Math.sin(state.lat0);
    return {
      e1: [-sl, cl, 0],
      e2: [-sp * cl, -sp * sl, cp],
      e3: [cp * cl, cp * sl, sp]
    };
  }
  function globeRadius() { return Math.min(W, H) * 0.41 * state.gZoom; }

  function globePos(lon, lat) {
    const b = basis();
    const u = unit(lon, lat);
    const R = globeRadius();
    return {
      x: W / 2 + R * dot3(u, b.e1),
      y: H / 2 - R * dot3(u, b.e2),
      cosc: dot3(u, b.e3),
      R
    };
  }
  function projVec(u, b, R) {
    return { x: W / 2 + R * dot3(u, b.e1), y: H / 2 - R * dot3(u, b.e2) };
  }
  function crossing(a, b, e3) {
    // bisect between a (visible) and b (invisible) on the unit sphere
    let lo = 0, hi = 1;
    for (let i = 0; i < 16; i += 1) {
      const mid = (lo + hi) / 2;
      const p = [a[0] + (b[0] - a[0]) * mid, a[1] + (b[1] - a[1]) * mid, a[2] + (b[2] - a[2]) * mid];
      const len = Math.hypot(p[0], p[1], p[2]) || 1;
      p[0] /= len; p[1] /= len; p[2] /= len;
      if (dot3(p, e3) > 0) lo = mid; else hi = mid;
    }
    const f = (lo + hi) / 2;
    const p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    const len = Math.hypot(p[0], p[1], p[2]) || 1;
    return [p[0] / len, p[1] / len, p[2] / len];
  }

  // ── drawing: markers ─────────────────────────────────────────────
  function visibleCases() {
    const out = [];
    for (const c of cases) if (visibleFn(c)) out.push(c);
    return out;
  }

  function drawMarker(c, x, y, baseR) {
    const sel = c.id === selectedId;
    const hov = hovered && hovered.id === c.id;
    const r = baseR + (sel ? 1.6 : 0) + (hov ? 0.8 : 0);
    const col = colorOf(c);
    if (sel || hov) {
      ctx.beginPath();
      ctx.arc(x, y, r + 5, 0, TAU);
      ctx.fillStyle = sel ? "rgba(191, 211, 255, 0.16)" : "rgba(255, 255, 255, 0.10)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, r + 3.2, 0, TAU);
      ctx.strokeStyle = sel ? "rgba(191, 211, 255, 0.95)" : "rgba(255, 255, 255, 0.7)";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(8, 12, 20, 0.85)";
    ctx.stroke();
  }

  function drawMarkersMap(list) {
    for (const c of list) {
      const p = mapXY(c.lon, c.lat);
      if (p.x < -10 || p.y < -10 || p.x > W + 10 || p.y > H + 10) continue;
      drawMarker(c, p.x, p.y, 4.3);
    }
  }
  function drawMarkersGlobe(list) {
    const R = globeRadius();
    const k = clamp(R / 230, 0.75, 1.7);
    const sorted = [];
    for (const c of list) {
      const p = globePos(c.lon, c.lat);
      if (p.cosc > 0.01) sorted.push({ c, p });
    }
    sorted.sort((a, b) => a.p.cosc - b.p.cosc);
    for (const { c, p } of sorted) drawMarker(c, p.x, p.y, 4.3 * k);
  }

  // ── drawing: flat map ────────────────────────────────────────────
  function drawMap(list) {
    const x0 = W / 2 + state.panX - (mapW * state.zoom) / 2;
    const y0 = H / 2 + state.panY - (mapH * state.zoom) / 2;
    const mw = mapW * state.zoom, mh = mapH * state.zoom;

    // ocean frame
    ctx.fillStyle = COLORS.ocean;
    ctx.fillRect(x0, y0, mw, mh);

    // graticule
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let lon = -180; lon <= 180; lon += 30) {
      const x = mapXY(lon, 0).x;
      ctx.moveTo(x, y0); ctx.lineTo(x, y0 + mh);
    }
    for (let lat = -90; lat <= 90; lat += 30) {
      const y = mapXY(0, lat).y;
      ctx.moveTo(x0, y); ctx.lineTo(x0 + mw, y);
    }
    ctx.stroke();
    // equator + prime meridian slightly stronger
    ctx.strokeStyle = "rgba(147, 177, 247, 0.16)";
    ctx.beginPath();
    const eq = mapXY(0, 0).y; ctx.moveTo(x0, eq); ctx.lineTo(x0 + mw, eq);
    const pm = mapXY(0, 0).x; ctx.moveTo(pm, y0); ctx.lineTo(pm, y0 + mh);
    ctx.stroke();

    // land
    ctx.fillStyle = COLORS.land;
    ctx.strokeStyle = COLORS.landEdge;
    ctx.lineWidth = 0.8;
    ctx.lineJoin = "round";
    for (const ring of DENSE) {
      ctx.beginPath();
      for (let i = 0; i < ring.length; i += 1) {
        const p = mapXY(ring[i][0], ring[i][1]);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // tidy frame + corner ticks
    ctx.strokeStyle = COLORS.frame;
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 + 0.5, y0 + 0.5, mw - 1, mh - 1);
    ctx.strokeStyle = "rgba(147, 177, 247, 0.5)";
    ctx.lineWidth = 1.4;
    const tick = 12;
    [[x0, y0, 1, 1], [x0 + mw, y0, -1, 1], [x0, y0 + mh, 1, -1], [x0 + mw, y0 + mh, -1, -1]].forEach(([cx, cy, sx, sy]) => {
      ctx.beginPath();
      ctx.moveTo(cx + sx * tick, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + sy * tick);
      ctx.stroke();
    });

    drawMarkersMap(list);
  }

  // ── drawing: globe ───────────────────────────────────────────────
  function strokeGlobeLine(points, b, R) {
    // points: array of unit vectors (open polyline)
    ctx.beginPath();
    let pen = false;
    let prevVisible = false, prev = null;
    for (const u of points) {
      const c = dot3(u, b.e3);
      const vis = c > 0;
      const p = projVec(u, b, R);
      if (vis) {
        if (!pen) {
          if (prev && !prevVisible) {
            const cr = projVec(crossing(u, prev, b.e3), b, R);
            ctx.moveTo(cr.x, cr.y);
            ctx.lineTo(p.x, p.y);
          } else {
            ctx.moveTo(p.x, p.y);
          }
          pen = true;
        } else {
          ctx.lineTo(p.x, p.y);
        }
      } else if (pen) {
        if (prev && prevVisible) {
          const cr = projVec(crossing(prev, u, b.e3), b, R);
          ctx.lineTo(cr.x, cr.y);
        }
        pen = false;
      }
      prevVisible = vis; prev = u;
    }
    ctx.stroke();
  }

  function fillGlobeRing(vecs, b, R) {
    const n = vecs.length;
    const vis = new Array(n);
    let any = false, all = true;
    for (let i = 0; i < n; i += 1) { vis[i] = dot3(vecs[i], b.e3) > 0; if (vis[i]) any = true; else all = false; }
    if (!any) return;
    if (all) {
      ctx.beginPath();
      for (let i = 0; i < n; i += 1) {
        const p = projVec(vecs[i], b, R);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      return;
    }
    let idx = -1;
    for (let k = 0; k < n; k += 1) { if (vis[k] && !vis[(k + n - 1) % n]) { idx = k; break; } }
    if (idx < 0) return;
    const runs = [];
    let cur = null;
    for (let k = 0; k < n; k += 1) {
      const i = (idx + k) % n, prev = (idx + k - 1 + n) % n;
      if (vis[i]) {
        if (!cur) { cur = { pts: [], entry: projVec(crossing(vecs[prev], vecs[i], b.e3), b, R) }; }
        cur.pts.push(projVec(vecs[i], b, R));
      } else if (cur) {
        cur.exit = projVec(crossing(vecs[prev], vecs[i], b.e3), b, R);
        runs.push(cur); cur = null;
      }
    }
    if (cur) {
      cur.exit = projVec(crossing(vecs[(idx + n - 1) % n], vecs[idx], b.e3), b, R);
      runs.push(cur);
    }
    const cx = W / 2, cy = H / 2;
    const norm = (a) => ((a % TAU) + TAU) % TAU;
    for (const run of runs) {
      // open polyline for stroking
      ctx.beginPath();
      ctx.moveTo(run.entry.x, run.entry.y);
      for (const p of run.pts) ctx.lineTo(p.x, p.y);
      ctx.lineTo(run.exit.x, run.exit.y);
      // closed path along the limb for filling
      const aExit = Math.atan2(run.exit.y - cy, run.exit.x - cx);
      const aEntry = Math.atan2(run.entry.y - cy, run.entry.x - cx);
      let mx = 0, my = 0;
      for (const p of run.pts) { mx += p.x - cx; my += p.y - cy; }
      const aMid = Math.atan2(my, mx);
      const ccw = norm(aMid - aExit) < norm(aEntry - aExit);
      ctx.lineTo(run.exit.x, run.exit.y);
      ctx.arc(cx, cy, R, aExit, aEntry, ccw);
      ctx.closePath();
      ctx.fill();
      // stroke only the interior boundary (not the limb arc)
      ctx.beginPath();
      ctx.moveTo(run.entry.x, run.entry.y);
      for (const p of run.pts) ctx.lineTo(p.x, p.y);
      ctx.lineTo(run.exit.x, run.exit.y);
      ctx.stroke();
    }
  }

  function drawGlobe(list) {
    const b = basis();
    const R = globeRadius();
    const cx = W / 2, cy = H / 2;

    // globe disc
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.closePath();
    const g = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R * 1.05);
    g.addColorStop(0, COLORS.globeA);
    g.addColorStop(1, COLORS.globeB);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.clip();

    // graticule
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    for (let lat = -60; lat <= 60; lat += 30) {
      const pts = [];
      for (let lon = -180; lon <= 180; lon += 4) pts.push(unit(lon, lat));
      strokeGlobeLine(pts, b, R);
    }
    for (let lon = -180; lon < 180; lon += 30) {
      const pts = [];
      for (let lat = -84; lat <= 84; lat += 4) pts.push(unit(lon, lat));
      strokeGlobeLine(pts, b, R);
    }
    // equator accent
    ctx.strokeStyle = "rgba(147, 177, 247, 0.2)";
    const eq = [];
    for (let lon = -180; lon <= 180; lon += 4) eq.push(unit(lon, 0));
    strokeGlobeLine(eq, b, R);

    // land
    ctx.fillStyle = COLORS.land;
    ctx.strokeStyle = COLORS.landEdge;
    ctx.lineWidth = 0.8;
    ctx.lineJoin = "round";
    for (let r = 0; r < UNIT.length; r += 1) fillGlobeRing(UNIT[r], b, R);

    // soft shading toward the limb
    const shade = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.5, cx, cy, R);
    shade.addColorStop(0, "rgba(5, 9, 16, 0)");
    shade.addColorStop(1, "rgba(5, 9, 16, 0.55)");
    ctx.fillStyle = shade;
    ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    ctx.restore();

    // limb
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.strokeStyle = "rgba(147, 177, 247, 0.38)";
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, R + 5, 0, TAU);
    ctx.strokeStyle = "rgba(147, 177, 247, 0.10)";
    ctx.lineWidth = 1;
    ctx.stroke();

    drawMarkersGlobe(list);
  }

  // ── frame loop ───────────────────────────────────────────────────
  function schedule() {
    if (raf || destroyed) return;
    raf = requestAnimationFrame(frame);
  }
  function frame() {
    raf = 0;
    if (destroyed) return;
    if (W > 4 && H > 4) {
      if (state.mode === "globe" && state.autoRotate && !(pointer && pointer.moved)) {
        state.lon0 += 0.0022;
        dirty = true;
      }
      if (dirty) {
        dirty = false;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);
        const list = visibleCases();
        if (state.mode === "map") drawMap(list); else drawGlobe(list);
      }
    }
    if (state.mode === "globe" && state.autoRotate) schedule();
  }

  // ── hit testing ──────────────────────────────────────────────────
  function markerAt(sx, sy) {
    let best = null, bestD = Infinity;
    const list = visibleCases();
    if (state.mode === "map") {
      for (const c of list) {
        const p = mapXY(c.lon, c.lat);
        const d = Math.hypot(p.x - sx, p.y - sy);
        if (d < 11 && d < bestD) { bestD = d; best = c; }
      }
    } else {
      const R = globeRadius();
      const k = clamp(R / 230, 0.75, 1.7);
      for (const c of list) {
        const p = globePos(c.lon, c.lat);
        if (p.cosc <= 0.01) continue;
        const d = Math.hypot(p.x - sx, p.y - sy);
        if (d < 12 * k && d < bestD) { bestD = d; best = c; }
      }
    }
    return best;
  }

  // ── pointer events ───────────────────────────────────────────────
  function local(ev) {
    const r = canvas.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  }
  function onDown(ev) {
    if (ev.button !== undefined && ev.button !== 0) return;
    const p = local(ev);
    canvas.setPointerCapture && canvas.setPointerCapture(ev.pointerId);
    pointer = {
      id: ev.pointerId, startX: p.x, startY: p.y, lastX: p.x, lastY: p.y, moved: false,
      hit: markerAt(p.x, p.y),
      startPanX: state.panX, startPanY: state.panY, startLon: state.lon0, startLat: state.lat0
    };
    canvas.style.cursor = "grabbing";
    ev.preventDefault();
  }
  function onMove(ev) {
    const p = local(ev);
    if (!pointer || pointer.id !== ev.pointerId) {
      const hit = markerAt(p.x, p.y);
      if (hit !== hovered) {
        hovered = hit || null;
        canvas.style.cursor = hit ? "pointer" : "grab";
        onHover(hovered, p);
        dirty = true; schedule();
      } else if (hit && onHover) {
        onHover(hit, p);
      }
      return;
    }
    const dx = p.x - pointer.startX, dy = p.y - pointer.startY;
    if (Math.hypot(dx, dy) > 4) pointer.moved = true;
    if (pointer.moved) {
      if (hovered) { hovered = null; onHover(null, p); }
      if (state.mode === "map") {
        state.panX = pointer.startPanX + dx;
        state.panY = pointer.startPanY + dy;
        clampPan();
      } else {
        state.lon0 = pointer.startLon - dx * 0.006;
        state.lat0 = clamp(pointer.startLat + dy * 0.006, -78 * RAD, 78 * RAD);
      }
      dirty = true; schedule();
    }
    pointer.lastX = p.x; pointer.lastY = p.y;
  }
  function onUp(ev) {
    if (!pointer || pointer.id !== ev.pointerId) return;
    const p = pointer;
    pointer = null;
    canvas.style.cursor = p.hit ? "pointer" : "grab";
    if (!p.moved) {
      const hit = markerAt(p.startX, p.startY);
      onPick(hit || null, { x: p.startX, y: p.startY });
    }
    schedule();
  }
  function onLeave() {
    if (hovered) { hovered = null; onHover(null, { x: 0, y: 0 }); dirty = true; schedule(); }
  }
  function onWheel(ev) {
    ev.preventDefault();
    const p = local(ev);
    const factor = Math.exp(-ev.deltaY * 0.0014);
    if (state.mode === "map") {
      const next = clamp(state.zoom * factor, 1, MAP_MAX_Z);
      const ratio = next / state.zoom;
      state.panX = p.x - W / 2 - (p.x - W / 2 - state.panX) * ratio;
      state.panY = p.y - H / 2 - (p.y - H / 2 - state.panY) * ratio;
      state.zoom = next;
      clampPan();
    } else {
      state.gZoom = clamp(state.gZoom * factor, GLOBE_MIN_Z, GLOBE_MAX_Z);
    }
    dirty = true; schedule();
  }

  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.style.touchAction = "none";
  canvas.style.cursor = "grab";

  let ro = null;
  if (typeof ResizeObserver !== "undefined") {
    ro = new ResizeObserver(() => resize());
    ro.observe(canvas.parentElement || canvas);
  }
  resize();

  return {
    setCases(list) { cases = list || []; dirty = true; schedule(); },
    setFilter(fn) { visibleFn = typeof fn === "function" ? fn : () => true; dirty = true; schedule(); },
    setSelected(id) { selectedId = id || null; dirty = true; schedule(); },
    setMode(mode) {
      if (mode !== "map" && mode !== "globe") return;
      state.mode = mode;
      hovered = null;
      dirty = true; schedule();
    },
    getMode() { return state.mode; },
    setAutoRotate(v) { state.autoRotate = Boolean(v) && !reduceMotion; if (state.autoRotate) schedule(); return state.autoRotate; },
    getAutoRotate() { return state.autoRotate; },
    setZoom(z, mode) {
      if (mode === "map" || (!mode && state.mode === "map")) { state.zoom = clamp(z, 1, MAP_MAX_Z); clampPan(); }
      else state.gZoom = clamp(z, GLOBE_MIN_Z, GLOBE_MAX_Z);
      dirty = true; schedule();
    },
    focus(lat, lon) {
      state.lat0 = clamp(lat * RAD, -70 * RAD, 70 * RAD);
      state.lon0 = lon * RAD;
      dirty = true; schedule();
    },
    resetView() {
      state.zoom = 1; state.panX = 0; state.panY = 0;
      state.gZoom = 1; state.lon0 = 32 * RAD; state.lat0 = 24 * RAD;
      dirty = true; schedule();
    },
    resize,
    schedule,
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("wheel", onWheel);
    }
  };
}
