// Site data for the climate tools: a cached weather forecast proxy (Open-Meteo
// with a met.no fallback; the CSP keeps the browser on same-origin) and the
// optional Google Maps Embed key.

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

const UA = "ArchCore/1.0 (github.com/ssiweifnag/archcore)";
const OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast";

async function openMeteoForecast(base, lat, lon) {
  const url = `${base}?latitude=${lat}&longitude=${lon}&timezone=auto&forecast_days=7`
    + "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum";
  let days;
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { "User-Agent": UA } });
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
  if (!days) throw lastError || new Error("no forecast");
  return days;
}

// met.no symbols → WMO-ish codes understood by the frontend emoji map.
function symbolToWmo(code) {
  const base = String(code).split("_")[0];
  if (base === "clearsky") return 0;
  if (base === "fair") return 1;
  if (base === "partlycloudy") return 2;
  if (base === "cloudy") return 3;
  if (base === "fog") return 45;
  if (base.includes("thunder")) return 95;
  if (base.includes("snow")) return 71;
  if (base.includes("sleet")) return 66;
  if (base.includes("rainshowers")) return 80;
  if (base.includes("rain")) return 61;
  return 3;
}

// Fallback provider (keyless): met.no Locationforecast. Days are grouped in the
// tz offset supplied by the client, since met.no only returns UTC timestamps.
async function metNoForecast(lat, lon, tz) {
  const url = `https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${lat}&lon=${lon}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const ts = (await res.json()).properties?.timeseries;
  if (!Array.isArray(ts) || ts.length === 0) throw new Error("empty timeseries");
  const groups = new Map();
  for (const step of ts) {
    const day = Math.floor((Date.parse(step.time) + tz * 3_600_000) / 86_400_000);
    const g = groups.get(day) || { temps: [], max: null, min: null, rain: 0, pops: [], code: null };
    const d = step.data || {};
    const temp = d.instant?.details?.air_temperature;
    if (typeof temp === "number") g.temps.push(temp);
    const n6 = d.next_6_hours || {};
    if (typeof n6.details?.air_temperature_max === "number" && (g.max === null || n6.details.air_temperature_max > g.max)) g.max = n6.details.air_temperature_max;
    if (typeof n6.details?.air_temperature_min === "number" && (g.min === null || n6.details.air_temperature_min < g.min)) g.min = n6.details.air_temperature_min;
    if (typeof n6.details?.precipitation_amount === "number") g.rain += n6.details.precipitation_amount;
    if (g.code === null && n6.summary?.symbol_code) g.code = symbolToWmo(n6.summary.symbol_code);
    const n1 = d.next_1_hours || {};
    const pop = n1.details?.probability_of_precipitation;
    if (typeof pop === "number") g.pops.push(pop * 100);
    if (g.code === null && n1.summary?.symbol_code) g.code = symbolToWmo(n1.summary.symbol_code);
    groups.set(day, g);
  }
  return [...groups.entries()].sort((a, b) => a[0] - b[0]).slice(0, 7).map(([day, g]) => {
    const temps = g.temps.length > 0 ? g.temps : [0];
    return {
      date: new Date(day * 86_400_000).toISOString().slice(0, 10),
      code: g.code ?? 3,
      max: g.max !== null ? g.max : Math.max(...temps),
      min: g.min !== null ? g.min : Math.min(...temps),
      pop: g.pops.length > 0 ? Math.round(Math.max(...g.pops)) : 0,
      rain: Math.round(g.rain * 10) / 10
    };
  });
}

async function forecast(lat, lon, tz) {
  const key = `${lat},${lon}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.days;
  // An explicit ARCHCORE_WEATHER_URL replaces the whole chain (self-hosted or test stubs).
  const providers = process.env.ARCHCORE_WEATHER_URL
    ? [() => openMeteoForecast(process.env.ARCHCORE_WEATHER_URL, lat, lon)]
    : [() => openMeteoForecast(OPEN_METEO_URL, lat, lon), () => metNoForecast(lat, lon, tz)];
  let days = null;
  let lastError = null;
  for (const provider of providers) {
    try { days = await provider(); break; } catch (err) { lastError = err; }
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
    const tzRaw = Number(ctx.query.get("tz"));
    const tz = Number.isFinite(tzRaw) ? Math.max(-12, Math.min(14, Math.round(tzRaw))) : 0;
    return { success: true, days: await forecast(lat, lon, tz) };
  });
}