// Dependency-free motion toolkit — a tiny GSAP-style layer built on the Web Animations API,
// IntersectionObserver and requestAnimationFrame. Keeps the strict CSP (`script-src 'self'`)
// and zero-dependency policy intact. Every helper degrades to "content visible, no motion"
// when the visitor prefers reduced motion.

export const EASE = {
  outExpo: "cubic-bezier(0.16, 1, 0.3, 1)",
  outCubic: "cubic-bezier(0.33, 1, 0.68, 1)",
  inOutCubic: "cubic-bezier(0.65, 0, 0.35, 1)",
  outBack: "cubic-bezier(0.34, 1.56, 0.64, 1)"
};

const reduceQuery = typeof window !== "undefined" && typeof window.matchMedia === "function"
  ? window.matchMedia("(prefers-reduced-motion: reduce)")
  : null;

/** True when the visitor asked the OS to reduce motion. */
export function reducedMotion() {
  return Boolean(reduceQuery && reduceQuery.matches);
}

function canAnimate() {
  return typeof Element !== "undefined" && typeof Element.prototype.animate === "function";
}

/**
 * GSAP-style numeric tween over requestAnimationFrame.
 * Returns a cancel function.
 */
export function tween({
  from = 0, to = 1, duration = 700, delay = 0,
  easing = (t) => 1 - Math.pow(1 - t, 3),
  onUpdate, onComplete
} = {}) {
  if (reducedMotion()) {
    if (onUpdate) onUpdate(to);
    if (onComplete) onComplete();
    return () => {};
  }
  let raf = 0;
  let timer = 0;
  let start = 0;
  let cancelled = false;
  const step = (now) => {
    if (cancelled) return;
    if (!start) start = now;
    const t = Math.min(1, (now - start) / Math.max(1, duration));
    if (onUpdate) onUpdate(from + (to - from) * easing(t));
    if (t < 1) raf = requestAnimationFrame(step);
    else if (onComplete) onComplete();
  };
  const begin = () => { raf = requestAnimationFrame(step); };
  if (delay > 0) timer = setTimeout(begin, delay);
  else begin();
  return () => { cancelled = true; cancelAnimationFrame(raf); clearTimeout(timer); };
}

/**
 * One-shot keyframe animation via the Web Animations API (no-op under reduced motion).
 * Returns the Animation object or null.
 */
export function animate(el, keyframes, { duration = 600, delay = 0, easing = EASE.outExpo, fill = "backwards" } = {}) {
  if (!el || reducedMotion() || !canAnimate()) return null;
  return el.animate(keyframes, { duration, delay, easing, fill });
}

/** Count an element's text from 0 up to a target number. Returns a cancel function. */
export function countUp(el, to, { duration = 1100, delay = 0, format = (n) => String(Math.round(n)) } = {}) {
  if (!el) return () => {};
  if (reducedMotion() || !Number.isFinite(to)) {
    el.textContent = format(Number.isFinite(to) ? to : 0);
    return () => {};
  }
  return tween({ from: 0, to, duration, delay, onUpdate: (v) => { el.textContent = format(v); } });
}

/**
 * Reveal descendants when they scroll into view: a short fade + rise, staggered per batch.
 * Uses WAAPI (not CSS classes) so hover transforms on the same element keep working, and
 * does nothing at all when motion is reduced (content simply stays visible).
 */
export function revealOnScroll(root, { selector = "[data-reveal]", stagger = 70, distance = 22, duration = 800 } = {}) {
  const items = [...root.querySelectorAll(selector)];
  if (!items.length) return () => {};
  if (reducedMotion() || typeof IntersectionObserver === "undefined" || !canAnimate()) return () => {};
  // CSS hides `[data-reveal]` inside `.js-reveal`; each item gets `.is-revealed` once its
  // animation finishes, so a cancelled or completed animation never leaves content hidden.
  root.classList.add("js-reveal");
  const running = new Map();
  const settle = (el) => {
    const anim = running.get(el);
    if (anim) { running.delete(el); anim.cancel(); }
    el.classList.add("is-revealed");
  };
  const io = new IntersectionObserver((entries) => {
    const hits = entries
      .filter((e) => e.isIntersecting)
      .sort((a, b) => (a.boundingClientRect.top - b.boundingClientRect.top) || (a.boundingClientRect.left - b.boundingClientRect.left));
    hits.forEach((entry, i) => {
      const el = entry.target;
      io.unobserve(el);
      if (el.dataset.revealed) return;
      el.dataset.revealed = "1";
      const anim = el.animate(
        [{ opacity: 0, transform: `translate3d(0, ${distance}px, 0)` }, { opacity: 1, transform: "translate3d(0, 0, 0)" }],
        { duration, delay: Math.min(i, 6) * stagger, easing: EASE.outExpo, fill: "both" }
      );
      running.set(el, anim);
      anim.onfinish = () => settle(el);
    });
  }, { rootMargin: "0px 0px -6% 0px", threshold: 0.06 });
  items.forEach((el) => io.observe(el));
  return () => {
    io.disconnect();
    running.forEach((_, el) => settle(el));
    items.forEach((el) => el.classList.add("is-revealed"));
  };
}

/**
 * Watch "step" elements and report the index of the step crossing the viewport's middle band.
 * Used by scrollytelling sections. Returns a disconnect function.
 */
export function watchSteps(root, selector, onChange, { band = "-42% 0px -42% 0px" } = {}) {
  const steps = [...root.querySelectorAll(selector)];
  if (!steps.length) return () => {};
  if (typeof IntersectionObserver === "undefined") {
    onChange(0);
    return () => {};
  }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const idx = steps.indexOf(e.target);
      if (idx >= 0) onChange(idx);
    }
  }, { rootMargin: band, threshold: 0 });
  steps.forEach((el) => io.observe(el));
  return () => io.disconnect();
}

/**
 * Report how far the viewport has travelled through an element: 0 → 1.
 * rAF-throttled scroll/resize listener; returns a cleanup function.
 */
export function trackProgress(el, onProgress) {
  if (!el) return () => {};
  let raf = 0;
  const compute = () => {
    raf = 0;
    const r = el.getBoundingClientRect();
    const vh = window.innerHeight || 1;
    const total = r.height - vh;
    const p = total <= 0 ? (r.top <= 0 ? 1 : 0) : Math.min(1, Math.max(0, -r.top / total));
    onProgress(p);
  };
  const request = () => { if (!raf) raf = requestAnimationFrame(compute); };
  compute();
  window.addEventListener("scroll", request, { passive: true });
  window.addEventListener("resize", request);
  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener("scroll", request);
    window.removeEventListener("resize", request);
  };
}

/**
 * "Plotter" draw-on: animate SVG strokes (path/line/rect/circle) from hidden to drawn,
 * one after another. No-op under reduced motion. Returns the Animation list.
 */
export function drawStrokes(svg, { duration = 900, stagger = 22, delay = 0 } = {}) {
  if (!svg || reducedMotion() || !canAnimate()) return [];
  const shapes = [...svg.querySelectorAll("path, line, rect, circle")];
  const anims = [];
  shapes.forEach((el, i) => {
    let len = 0;
    try { len = typeof el.getTotalLength === "function" ? el.getTotalLength() : 0; } catch { len = 0; }
    if (!len) return;
    el.style.strokeDasharray = `${len}`;
    const a = el.animate(
      [{ strokeDashoffset: len }, { strokeDashoffset: 0 }],
      { duration, delay: delay + i * stagger, easing: EASE.outCubic, fill: "backwards" }
    );
    a.onfinish = () => { el.style.strokeDasharray = ""; el.style.strokeDashoffset = ""; };
    anims.push(a);
  });
  return anims;
}
