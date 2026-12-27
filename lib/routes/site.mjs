// Site data for the climate tools: a cached Open-Meteo forecast proxy (the CSP
// keeps the browser on same-origin) and the optional Google Maps Embed key.

import { HttpError } from "../util.mjs";
import { rateLimit } from "../ratelimit.mjs";

const TTL_MS = 30 * 60 * 1000;
const MAX_ENTRIES = 500;
const cache = new Map();

function coord(value, limit) {
  const n = value === null || value.trim() === "" ? NaN : Number(value);
  if (!Number.isFinite(n) || Math.abs(n) > limit) throw new HttpError(400, "INVALID_COORDINATES", "Latitude or longitude out of range.");
  return n.toFixed(2); // about 1 km: enough for a forecast, coarse enough to share
}

async function forecast(lat, lon) {
  const key = `${lat},${lon}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.days;
  const base = process.env.ARCHCORE_WEATHER_URL || "https://api.open-meteo.com/v1/forecast";
  const url = `${base}?latitude=${lat}&longitude=${lon}&timezone=auto&forecast_days=7`
    + "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum";
  let days;
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(15000),
        headers: { "User-Agent": "ArchCore/1.0 (climate forecast proxy)" }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const d = (await res.json()).daily;
      days = d.time.map((date, i) => ({
        date, code: d.weather_code[i], max: d.temperature_2m_max[i], min: d.temperature_2m_min[i],
        pop: d.precipitation_probability_max[i], rain: d.precipitation_sum[i]
      }));
      lastError = null;
      break;
    } catch (err) {
      lastError = err;
      if (attempt === 0) await new Promise(r => setTimeout(r, 500));
    }
  }
  if (!days) {
    console.error("[site] weather upstream failed:", lastError && lastError.message);
    // Return stale cache if available, otherwise throw (the upstream status is
    // included so the failure reason is observable without server log access).
    const stale = cache.get(key);
    if (stale) return stale.days;
    const why = lastError && /HTTP \d+/.test(lastError.message) ? ` Upstream: ${lastError.message}.` : "";
    throw new HttpError(502, "WEATHER_UNAVAILABLE", `Weather service is temporarily unavailable. Forecast will retry shortly.${why}`);
  }
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value);
  cache.set(key, { at: Date.now(), days });
  return days;
}

export function registerSite(router) {
  // An Embed API key is visible in the iframe URL by design; restrict it by referrer.
  router.get("/api/site/map", () => ({ success: true, key: process.env.GOOGLE_MAPS_EMBED_KEY || "" }));

  router.get("/api/site/weather", async (ctx) => {
    if (!rateLimit(ctx.ip, "weather", 20, 60_000)) throw new HttpError(429, "RATE_LIMITED", "Too many requests.");
    const lat = coord(ctx.query.get("lat"), 90), lon = coord(ctx.query.get("lon"), 180);
    return { success: true, days: await forecast(lat, lon) };
  });
}