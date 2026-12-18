// Lightweight product metrics: pageviews + named events kept in memory/JSON.

import { load, save } from "./store.mjs";
import { todayISO, uid } from "./util.mjs";

const MAX_RECORDS = 5000;
const store = () => load("metrics", { pageviews: [], events: [] });

function trim(arr) {
  if (arr.length > MAX_RECORDS) arr.splice(0, arr.length - MAX_RECORDS);
}

export function trackPageview(path, ref = "") {
  const s = store();
  s.pageviews.push({ t: Date.now(), path: String(path || "/").slice(0, 200), ref: String(ref || "").slice(0, 200) });
  trim(s.pageviews);
  save("metrics");
}

export function trackEvent(type, name = "", meta = {}) {
  const s = store();
  s.events.push({ id: uid("e"), t: Date.now(), type: String(type || "event").slice(0, 40), name: String(name || "").slice(0, 120), meta });
  trim(s.events);
  save("metrics");
}

export function interactionCount() {
  const s = store();
  return s.pageviews.length + s.events.length;
}

function dayKey(t) {
  return todayISO(new Date(t));
}

function lastDays(days) {
  const out = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    out.push(todayISO(d));
  }
  return out;
}

export function dashboard(days = 14, extra = {}) {
  const n = Math.max(1, Math.min(90, Number.isFinite(days) ? days : 14));
  const s = store();
  const keys = lastDays(n);
  const allowed = new Set(keys);
  const today = todayISO();
  const pv = s.pageviews.filter((p) => allowed.has(dayKey(p.t)));
  const ev = s.events.filter((e) => allowed.has(dayKey(e.t)));
  const seriesMap = Object.fromEntries(keys.map((k) => [k, { date: k, pageviews: 0, events: 0 }]));
  for (const p of pv) seriesMap[dayKey(p.t)].pageviews += 1;
  for (const e of ev) seriesMap[dayKey(e.t)].events += 1;
  const byPath = {}, byType = {}, byName = {};
  for (const p of pv) byPath[p.path] = (byPath[p.path] || 0) + 1;
  for (const e of ev) {
    byType[e.type] = (byType[e.type] || 0) + 1;
    const k = `${e.type}:${e.name}`;
    byName[k] = (byName[k] || 0) + 1;
  }
  const top = (obj, label) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => ({ [label]: k, count: v }));
  return {
    range: { days: n, from: keys[0], to: keys[keys.length - 1] },
    pageviews: {
      total: pv.length,
      today: s.pageviews.filter((p) => dayKey(p.t) === today).length,
      allTime: s.pageviews.length
    },
    events: { total: ev.length, allTime: s.events.length },
    series: keys.map((k) => seriesMap[k]),
    topPages: top(byPath, "path"),
    eventsByType: top(byType, "type"),
    topEvents: top(byName, "name"),
    users: extra.users || null,
    feedback: extra.feedback || null
  };
}

export function recentActivity(limit = 50) {
  const s = store();
  const n = Math.max(1, Math.min(200, limit));
  const items = [
    ...s.pageviews.map((p) => ({ kind: "pageview", t: p.t, path: p.path })),
    ...s.events.map((e) => ({ kind: "event", t: e.t, type: e.type, name: e.name, meta: e.meta }))
  ];
  items.sort((a, b) => b.t - a.t);
  return items.slice(0, n);
}
