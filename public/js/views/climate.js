// Site climate tools: sun path with shading depth, and rainwater harvesting.
// Runs entirely in the browser; no API calls and no credits.

import { addDict, t } from "../i18n.js";
import { h, fmtNum } from "../ui.js";
import { route } from "../router.js";
import { get } from "../api.js";
import { STATIONS, solarPosition, sunTimes, overhangDepth, rainBalance } from "../lib/climate.js";

addDict({
  zh: {
    "cl.kicker": "SITE CLIMATE", "cl.h1": "基地氣候工具", "cl.lead": "輸入基地位置與屋頂條件，估算日照軌跡、遮陽深度與雨水回收量。免登入、不扣積分。",
    "cl.site": "基地", "cl.city": "城市", "cl.custom": "自訂", "cl.lat": "緯度", "cl.lon": "經度", "cl.tz": "時區 UTC",
    "cl.city.taipei": "臺北", "cl.city.taichung": "臺中", "cl.city.tainan": "臺南", "cl.city.kaohsiung": "高雄", "cl.city.hualien": "花蓮",
    "cl.sun": "日照軌跡", "cl.date": "日期", "cl.time": "時間", "cl.alt": "太陽高度角", "cl.az": "方位角", "cl.rise": "日出與日落", "cl.day": "日照時數", "cl.hours": "{n} 小時",
    "cl.facade": "開窗朝向", "cl.win": "窗高 m", "cl.depth": "水平遮陽深度", "cl.nosun": "此時無直射", "cl.chart": "太陽軌跡圖，上方為北", "cl.legend": "紅線為所選日期，灰線為夏至、春分與冬至。圓心是天頂，外圈是地平線。",
    "cl.n": "北", "cl.e": "東", "cl.s": "南", "cl.w": "西", "cl.ne": "東北", "cl.se": "東南", "cl.sw": "西南", "cl.nw": "西北",
    "cl.rain": "雨水回收", "cl.area": "集水面積 m²", "cl.coeff": "逕流係數", "cl.tank": "水槽容量 m³", "cl.people": "每日使用人數", "cl.per": "每人每日 L", "cl.other": "其他每日 L", "cl.week": "每週使用天數",
    "cl.monthly": "各月雨量 mm", "cl.harvest": "年收集量", "cl.demand": "年需求量", "cl.cover": "雨水供應比例", "cl.over": "年溢流量",
    "cl.month": "{n} 月", "cl.barLabel": "各月收集量與需求量長條圖", "cl.supply": "收集", "cl.need": "需求",
    "cl.note": "雨量為中央氣象署 1991–2020 年月平均值，可逐月修改。按月結算並假設當月雨水可當月使用，結果應視為上限，不能取代逐日模擬。太陽位置採 NOAA 公式，未計入周邊遮蔽。",
    "cl.invalid": "請輸入範圍內的數值", "cl.open": "基地氣候工具",
    "cl.paste": "貼上座標（緯度, 經度）", "cl.badPaste": "格式錯誤，請輸入「緯度, 經度」（如 24.123, 120.456）",
    "cl.gmaps": "Google Maps 嵌入", "cl.map": "地圖", "cl.weather": "7 天天氣預報", "cl.wFail": "天氣載入失敗",
    "cl.pop": "附近人口", "cl.wNote": "資料來源：Open-Meteo（免費、無 API 金鑰）",
    "cl.w0": "今日", "cl.w1": "明天", "cl.w2": "後天", "cl.w3": "3 天後", "cl.w4": "4 天後", "cl.w5": "5 天後", "cl.w6": "6 天後"
  },
  en: {
    "cl.kicker": "SITE CLIMATE", "cl.h1": "Site climate tools", "cl.lead": "Enter a site and roof to estimate the sun path, shading depth and rainwater yield. No sign-in, no credits.",
    "cl.site": "Site", "cl.city": "City", "cl.custom": "Custom", "cl.lat": "Latitude", "cl.lon": "Longitude", "cl.tz": "UTC offset",
    "cl.city.taipei": "Taipei", "cl.city.taichung": "Taichung", "cl.city.tainan": "Tainan", "cl.city.kaohsiung": "Kaohsiung", "cl.city.hualien": "Hualien",
    "cl.sun": "Sun path", "cl.date": "Date", "cl.time": "Time", "cl.alt": "Altitude", "cl.az": "Azimuth", "cl.rise": "Sunrise and sunset", "cl.day": "Daylight", "cl.hours": "{n} h",
    "cl.facade": "Window faces", "cl.win": "Window height m", "cl.depth": "Overhang depth", "cl.nosun": "No direct sun", "cl.chart": "Sun path diagram, north at the top", "cl.legend": "Red is the chosen date; grey lines are the June solstice, March equinox and December solstice. The centre is the zenith and the rim is the horizon.",
    "cl.n": "N", "cl.e": "E", "cl.s": "S", "cl.w": "W", "cl.ne": "NE", "cl.se": "SE", "cl.sw": "SW", "cl.nw": "NW",
    "cl.rain": "Rainwater harvest", "cl.area": "Catchment m²", "cl.coeff": "Runoff coefficient", "cl.tank": "Tank m³", "cl.people": "People per day", "cl.per": "Litres per person", "cl.other": "Other litres per day", "cl.week": "Days in use per week",
    "cl.monthly": "Monthly rainfall mm", "cl.harvest": "Annual harvest", "cl.demand": "Annual demand", "cl.cover": "Demand met by rain", "cl.over": "Annual overflow",
    "cl.month": "M{n}", "cl.barLabel": "Monthly harvest and demand bar chart", "cl.supply": "Harvest", "cl.need": "Demand",
    "cl.note": "Rainfall is the Central Weather Administration 1991–2020 monthly normal and can be edited. The balance is monthly and lets rain be used in the month it falls, so read it as an upper bound, not a daily simulation. Sun positions use the NOAA equations and ignore surrounding obstructions.",
    "cl.invalid": "Enter values within range", "cl.open": "Site climate tools",
    "cl.paste": "Paste coordinates (lat, lng)", "cl.badPaste": "Invalid format — use “lat, lng” (e.g. 24.123, 120.456)",
    "cl.gmaps": "Google Maps embed", "cl.map": "Map", "cl.weather": "7-day weather", "cl.wFail": "Weather load failed",
    "cl.pop": "Nearby population", "cl.wNote": "Source: Open-Meteo (free, no API key)",
    "cl.w0": "Today", "cl.w1": "Tomorrow", "cl.w2": "Day after tomorrow", "cl.w3": "In 3 days", "cl.w4": "In 4 days", "cl.w5": "In 5 days", "cl.w6": "In 6 days"
  }
});

const FACADES = [["n", 0], ["ne", 45], ["e", 90], ["se", 135], ["s", 180], ["sw", 225], ["w", 270], ["nw", 315]];
const NS = "http://www.w3.org/2000/svg";

function svg(tag, attrs, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v));
  for (const c of children) el.append(c);
  return el;
}

const clock = (x) => {
  if (x === null) return "—";
  const m = Math.round((((x % 24) + 24) % 24) * 60);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

function num(label, value, min, max, step = "any") {
  const input = h("input", { class: "input", type: "number", value: String(value), min: String(min), max: String(max), step: String(step) });
  return { input, field: h("label", { class: "field" }, h("span", { class: "label" }, label), input), read: () => (input.value !== "" && input.validity.valid ? Number(input.value) : null) };
}

const select = (label, options) => {
  const input = h("select", { class: "select" }, options.map(([v, text]) => h("option", { value: v }, text)));
  return { input, field: h("label", { class: "field" }, h("span", { class: "label" }, label), input) };
};

function stats(keys) {
  const values = keys.map(() => h("b", null, "—"));
  const el = h("div", { class: "cl-stats", "aria-live": "polite" }, keys.map((k, i) => h("div", { class: "cl-stat" }, h("span", null, t(k)), values[i])));
  return { el, set: (list) => list.forEach((v, i) => { values[i].textContent = v; }) };
}

// Polar diagram: radius is the zenith angle, angle is azimuth from north.
function sunChart(site, date, pos) {
  const R = 130;
  const point = (p) => {
    const r = R * (90 - p.altitude) / 90, a = p.azimuth * Math.PI / 180;
    return [160 + r * Math.sin(a), 160 - r * Math.cos(a)];
  };
  const path = (day, cls) => {
    let d = "", pen = "M";
    for (let hour = 0; hour <= 24; hour += 1 / 6) {
      const p = solarPosition({ ...site, date: day, hour });
      if (p.altitude < 0) { pen = "M"; continue; }
      const [x, y] = point(p);
      d += `${pen}${x.toFixed(1)} ${y.toFixed(1)}`;
      pen = "L";
    }
    return svg("path", { d, class: cls });
  };
  const year = date.slice(0, 4);
  const el = svg("svg", { viewBox: "0 0 320 320", class: "cl-chart", role: "img", "aria-label": t("cl.chart") });
  for (const alt of [0, 30, 60]) el.append(svg("circle", { cx: 160, cy: 160, r: R * (90 - alt) / 90, class: "cl-ring" }));
  for (const [k, x, y] of [["n", 160, 20], ["e", 305, 164], ["s", 160, 309], ["w", 15, 164]]) el.append(svg("text", { x, y, class: "cl-dir" }, t(`cl.${k}`)));
  for (const md of ["06-21", "03-20", "12-21"]) el.append(path(`${year}-${md}`, "cl-ref"));
  el.append(path(date, "cl-day"));
  if (pos && pos.altitude > 0) {
    const [cx, cy] = point(pos);
    el.append(svg("circle", { cx, cy, r: 6, class: "cl-sun" }));
  }
  return el;
}

function barChart(months) {
  const max = Math.max(1, ...months.map((m) => Math.max(m.supply, m.demand)));
  const el = svg("svg", { viewBox: "0 0 360 170", class: "cl-bars", role: "img", "aria-label": t("cl.barLabel") });
  months.forEach((m, i) => {
    const x = 6 + i * 29.5;
    for (const [value, cls, dx, key] of [[m.supply, "cl-in", 0, "cl.supply"], [m.demand, "cl-out", 12, "cl.need"]]) {
      const height = 130 * value / max;
      el.append(svg("rect", { x: x + dx, y: 145 - height, width: 11, height, class: cls }, svg("title", null, `${t("cl.month", { n: i + 1 })} · ${t(key)} ${value.toFixed(1)} m³`)));
    }
    el.append(svg("text", { x: x + 11, y: 162, class: "cl-dir" }, String(i + 1)));
  });
  return el;
}

function renderClimate(ctx) {
  const query = ctx.query;
  const start = STATIONS.find((s) => s.id === query.get("city")) || STATIONS[1];
  const city = select(t("cl.city"), [...STATIONS.map((s) => [s.id, t(`cl.city.${s.id}`)]), ["custom", t("cl.custom")]]);
  city.input.value = start.id;
  const lat = num(t("cl.lat"), start.lat, -66, 66), lon = num(t("cl.lon"), start.lon, -180, 180), tz = num(t("cl.tz"), start.tz, -12, 14);

  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const date = h("input", { class: "input", type: "date", value: today });
  const hour = h("input", { type: "range", min: "0", max: "24", step: "0.25", value: "10" });
  const hourText = h("b", null, "10:00");
  const facade = select(t("cl.facade"), FACADES.map(([k]) => [k, t(`cl.${k}`)]));
  facade.input.value = "s";
  const win = num(t("cl.win"), 1.5, 0.1, 20, 0.1);
  const sunStats = stats(["cl.alt", "cl.az", "cl.rise", "cl.day", "cl.depth"]);
  const chartSlot = h("div", { class: "cl-figure" });
  const sunError = h("div", { class: "form-error", role: "alert", hidden: true }, t("cl.invalid"));

  function updateSun() {
    const site = { lat: lat.read(), lon: lon.read(), tz: tz.read() };
    const height = win.read();
    hourText.textContent = clock(Number(hour.value) % 24);
    const bad = Object.values(site).includes(null) || height === null || !date.value;
    sunError.hidden = !bad;
    if (bad) { sunStats.set(["—", "—", "—", "—", "—"]); chartSlot.replaceChildren(); return; }
    const pos = solarPosition({ ...site, date: date.value, hour: Number(hour.value) });
    const times = sunTimes({ ...site, date: date.value });
    const depth = overhangDepth({ ...pos, facade: FACADES.find(([k]) => k === facade.input.value)[1], height });
    sunStats.set([
      `${pos.altitude.toFixed(1)}°`, `${pos.azimuth.toFixed(1)}°`, `${clock(times.sunrise)} – ${clock(times.sunset)}`,
      t("cl.hours", { n: times.daylight.toFixed(1) }), depth === null ? t("cl.nosun") : `${depth.toFixed(2)} m`
    ]);
    chartSlot.replaceChildren(sunChart(site, date.value, pos));
  }

  const area = num(t("cl.area"), query.get("area") || 200, 1, 1000000);
  const coeff = num(t("cl.coeff"), 0.85, 0.1, 1, 0.05);
  const tank = num(t("cl.tank"), 10, 0, 100000);
  const people = num(t("cl.people"), 80, 0, 100000);
  const per = num(t("cl.per"), 6, 0, 1000);
  const other = num(t("cl.other"), 150, 0, 1000000);
  const week = num(t("cl.week"), 6, 1, 7, 1);
  const rain = start.rain.map((mm, i) => num(t("cl.month", { n: i + 1 }), mm, 0, 5000));
  const rainStats = stats(["cl.harvest", "cl.demand", "cl.cover", "cl.over"]);
  const barSlot = h("div", { class: "cl-figure" });
  const rainError = h("div", { class: "form-error", role: "alert", hidden: true }, t("cl.invalid"));

  function updateRain() {
    const values = [area, coeff, tank, people, per, other, week].map((f) => f.read());
    const monthly = rain.map((f) => f.read());
    const bad = values.includes(null) || monthly.includes(null);
    rainError.hidden = !bad;
    if (bad) { rainStats.set(["—", "—", "—", "—"]); barSlot.replaceChildren(); return; }
    const [a, c, v, n, litres, extra, days] = values;
    const out = rainBalance({ area: a, coeff: c, tank: v, dailyLitres: n * litres + extra, daysPerWeek: days, rain: monthly });
    const m3 = (x) => `${fmtNum(Math.round(x))} m³`;
    rainStats.set([m3(out.supply), m3(out.demand), `${Math.round(out.coverage * 100)}%`, m3(out.overflow)]);
    barSlot.replaceChildren(barChart(out.months));
  }

  city.input.addEventListener("change", () => {
    const s = STATIONS.find((x) => x.id === city.input.value);
    if (!s) return;
    lat.input.value = s.lat; lon.input.value = s.lon; tz.input.value = s.tz;
    s.rain.forEach((mm, i) => { rain[i].input.value = mm; });
    updateSun(); updateRain();
  });
  // Hand-edited coordinates no longer describe the chosen city.
  for (const f of [lat, lon, tz]) f.input.addEventListener("input", () => { city.input.value = "custom"; updateSun(); });
  for (const el of [date, hour, facade.input, win.input]) el.addEventListener("input", updateSun);
  for (const f of [area, coeff, tank, people, per, other, week, ...rain]) f.input.addEventListener("input", updateRain);

  // ---- Location panel (v2) ----
  const locationPanel = h("div", { class: "cl-location" });
  let siteState = { lat: lat.read(), lon: lon.read() };

  function renderLocation() {
    const [latVal, lonVal] = [siteState.lat, siteState.lon];
    locationPanel.replaceChildren(
      h("div", { class: "cl-loc-row" },
        h("label", { class: "field" },
          h("span", { class: "label" }, t("cl.map")),
          h("input", { class: "input", type: "text", placeholder: t("cl.paste"), value: `${latVal.toFixed(4)}, ${lonVal.toFixed(4)}`, id: "cl-paste" })
        ),
        h("button", { class: "btn", type: "button", onclick: handlePaste }, t("cl.gmaps"))
      ),
      h("div", { class: "cl-map-wrap" },
        h("iframe", { class: "cl-map", id: "cl-gmaps", src: "", allowFullscreen: true, loading: "lazy", referrerPolicy: "no-referrer-when-downgrade", title: t("cl.map") })
      ),
      h("div", { class: "cl-weather", id: "cl-weather", role: "region", "aria-label": t("cl.weather") },
        h("p", { class: "tiny muted" }, t("cl.wNote"))
      )
    );
    updateMapEmbed();
    fetchWeather();
  }

  function parsePlace(text) {
    const m = text.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*[,，]\s*([+-]?\d+(?:\.\d+)?)$/);
    if (!m) return null;
    const lat = Number(m[1]), lon = Number(m[2]);
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
    return { lat, lon };
  }

  function handlePaste() {
    const txt = document.getElementById("cl-paste")?.value || "";
    const p = parsePlace(txt);
    if (!p) { alert(t("cl.badPaste")); return; }
    siteState = p;
    lat.input.value = p.lat.toFixed(4);
    lon.input.value = p.lon.toFixed(4);
    city.input.value = "custom";
    updateSun();
    updateMapEmbed();
    fetchWeather();
  }

  let mapKey = null; // null = not fetched yet, "" = no Embed key configured
  async function updateMapEmbed() {
    const frame = document.getElementById("cl-gmaps");
    if (!frame) return;
    if (mapKey === null) {
      try { mapKey = (await get("/api/site/map")).key || ""; } catch { mapKey = ""; }
    }
    if (!mapKey) return; // no Embed key: leave the frame blank instead of a broken URL
    const { lat, lon } = siteState;
    frame.src = `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(mapKey)}&q=${lat},${lon}&zoom=16&maptype=satellite`;
  }

  async function fetchWeather() {
    const wrap = document.getElementById("cl-weather");
    if (!wrap) return;
    const { lat, lon } = siteState;
    try {
      const data = await get(`/api/site/weather?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`);
      renderWeather(data);
    } catch {
      wrap.replaceChildren(h("p", { class: "form-error", role: "alert" }, t("cl.wFail")));
    }
  }

  function sky(code) {
    // WMO weather codes → emoji
    if (code === 0) return "☀️";
    if ([1, 2, 3].includes(code)) return "⛅";
    if ([45, 48].includes(code)) return "🌫️";
    if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return "🌧️";
    if ([71, 73, 75, 77, 85, 86].includes(code)) return "🌨️";
    if ([95, 96, 99].includes(code)) return "⛈️";
    return "❓";
  }

  function renderWeather(data) {
    const wrap = document.getElementById("cl-weather");
    if (!wrap) return;
    const days = (data.days || []).map((d, i) => {
      const label = i === 0 ? t("cl.w0") : i === 1 ? t("cl.w1") : i === 2 ? t("cl.w2") : t(`cl.w${i}`);
      return h("div", { class: "cl-wday" },
        h("b", null, label),
        h("span", { class: "cl-wicon" }, sky(d.code)),
        h("span", null, `${d.max}° / ${d.min}°C`),
        h("span", null, `💧 ${d.pop}%`)
      );
    });
    if (!days.length) throw new Error("no forecast days");
    wrap.replaceChildren(h("p", { class: "tiny muted" }, t("cl.wNote")), ...days);
  }

  // Initialize location panel with current coords
  siteState = { lat: lat.read(), lon: lon.read() };

  ctx.mount.replaceChildren(h("div", { class: "container page cl-page" },
    h("header", { class: "page-head" }, h("div", null,
      h("span", { class: "kicker" }, t("cl.kicker")), h("h1", null, t("cl.h1")), h("p", { class: "lead" }, t("cl.lead")))),
    h("section", { class: "card card-pad" }, h("h2", { class: "panel-title" }, t("cl.site")),
      h("div", { class: "cl-form" }, city.field, lat.field, lon.field, tz.field)),
    h("section", { class: "card card-pad" }, h("h2", { class: "panel-title" }, t("cl.site") + " " + t("cl.map")),
      locationPanel),
    h("div", { class: "cl-cols" },
      h("section", { class: "card card-pad" }, h("h2", { class: "panel-title" }, t("cl.sun")),
        h("div", { class: "cl-form" }, h("label", { class: "field" }, h("span", { class: "label" }, t("cl.date")), date), facade.field, win.field),
        h("label", { class: "field" }, h("span", { class: "label" }, t("cl.time"), " ", hourText), hour),
        sunError, sunStats.el, chartSlot, h("p", { class: "tiny muted" }, t("cl.legend"))),
      h("section", { class: "card card-pad" }, h("h2", { class: "panel-title" }, t("cl.rain")),
        h("div", { class: "cl-form" }, [area, coeff, tank, people, per, other, week].map((f) => f.field)),
        rainError, rainStats.el, barSlot,
        h("details", null, h("summary", null, t("cl.monthly")), h("div", { class: "cl-form cl-months" }, rain.map((f) => f.field))))),
    h("p", { class: "tiny muted" }, t("cl.note"))
  ));
  // Mount first so #cl-gmaps and #cl-weather exist before the location panel fills them.
  renderLocation();
  updateSun();
  updateRain();
}

route("/tools/climate", renderClimate, { title: { zh: "基地氣候工具", en: "Site climate tools" } });
