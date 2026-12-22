// Pure climate calculations: solar position (NOAA equations) and a monthly
// rainwater balance. No DOM access, so tests/smoke-climate.mjs can import it.

const RAD = Math.PI / 180;
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// Monthly rainfall normals in mm, 1991–2020, Central Weather Administration (Taiwan).
export const STATIONS = [
  { id: "taipei", lat: 25.04, lon: 121.51, tz: 8, rain: [90.5, 143.2, 157.2, 152.5, 239.9, 345.0, 226.1, 337.8, 315.2, 150.2, 83.2, 88.7] },
  { id: "taichung", lat: 24.15, lon: 120.68, tz: 8, rain: [36.6, 63.0, 86.9, 126.8, 249.6, 329.0, 303.3, 340.8, 147.5, 25.0, 23.8, 30.5] },
  { id: "tainan", lat: 22.99, lon: 120.20, tz: 8, rain: [20.7, 21.6, 30.4, 69.8, 165.6, 370.5, 374.6, 466.1, 170.5, 30.8, 23.8, 16.2] },
  { id: "kaohsiung", lat: 22.62, lon: 120.31, tz: 8, rain: [19.1, 17.7, 32.3, 68.4, 202.2, 416.2, 377.2, 512.4, 224.5, 53.4, 25.6, 19.2] },
  { id: "hualien", lat: 23.98, lon: 121.60, tz: 8, rain: [57.6, 74.7, 76.7, 76.6, 186.9, 165.5, 198.5, 258.8, 329.9, 350.6, 175.1, 83.6] }
];

// Declination (deg) and equation of time (min) for a UTC instant.
function sunGeometry(utcMs) {
  const c = (utcMs / 86400000 + 2440587.5 - 2451545) / 36525;
  const l0 = (280.46646 + c * (36000.76983 + c * 0.0003032)) % 360;
  const m = 357.52911 + c * (35999.05029 - 0.0001537 * c);
  const e = 0.016708634 - c * (0.000042037 + 0.0000001267 * c);
  const centre = Math.sin(m * RAD) * (1.914602 - c * (0.004817 + 0.000014 * c))
    + Math.sin(2 * m * RAD) * (0.019993 - 0.000101 * c) + Math.sin(3 * m * RAD) * 0.000289;
  const omega = (125.04 - 1934.136 * c) * RAD;
  const lambda = (l0 + centre - 0.00569 - 0.00478 * Math.sin(omega)) * RAD;
  const eps = (23 + (26 + (21.448 - c * (46.815 + c * (0.00059 - c * 0.001813))) / 60) / 60 + 0.00256 * Math.cos(omega)) * RAD;
  const decl = Math.asin(Math.sin(eps) * Math.sin(lambda)) / RAD;
  const y = Math.tan(eps / 2) ** 2;
  const eot = 4 / RAD * (y * Math.sin(2 * l0 * RAD) - 2 * e * Math.sin(m * RAD)
    + 4 * e * y * Math.sin(m * RAD) * Math.cos(2 * l0 * RAD)
    - 0.5 * y * y * Math.sin(4 * l0 * RAD) - 1.25 * e * e * Math.sin(2 * m * RAD));
  return { decl, eot };
}

// date "YYYY-MM-DD", hour = local clock time. Azimuth is clockwise from north.
export function solarPosition({ date, hour, lat, lon, tz }) {
  const [y, mo, d] = date.split("-").map(Number);
  const { decl, eot } = sunGeometry(Date.UTC(y, mo - 1, d) + (hour - tz) * 3600000);
  const trueMin = (((hour * 60 + eot + 4 * lon - 60 * tz) % 1440) + 1440) % 1440;
  const ha = (trueMin / 4 - 180) * RAD;
  const phi = lat * RAD, dec = decl * RAD;
  const sinAlt = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha);
  const altitude = Math.asin(Math.max(-1, Math.min(1, sinAlt))) / RAD;
  const azimuth = (Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) / RAD + 540) % 360;
  return { altitude, azimuth, decl, eot };
}

// Sunrise, sunset (local hours) and day length; null times for polar day/night.
export function sunTimes({ date, lat, lon, tz }) {
  const [y, mo, d] = date.split("-").map(Number);
  const { decl, eot } = sunGeometry(Date.UTC(y, mo - 1, d) + (12 - tz) * 3600000);
  const cosHa = Math.cos(90.833 * RAD) / (Math.cos(lat * RAD) * Math.cos(decl * RAD)) - Math.tan(lat * RAD) * Math.tan(decl * RAD);
  const noon = (720 - 4 * lon - eot + 60 * tz) / 60;
  if (cosHa > 1 || cosHa < -1) return { sunrise: null, sunset: null, noon, daylight: cosHa < -1 ? 24 : 0 };
  const half = Math.acos(cosHa) / RAD / 15;
  return { sunrise: noon - half, sunset: noon + half, noon, daylight: 2 * half };
}

// Horizontal overhang depth that shades a window of the given height at this
// sun position; null when the sun is down or behind the facade.
export function overhangDepth({ altitude, azimuth, facade, height }) {
  const facing = Math.cos((azimuth - facade) * RAD);
  if (altitude <= 0 || facing <= 1e-6) return null;
  return height * facing / Math.tan(altitude * RAD);
}

// Monthly tank balance, run for three years so the starting level settles.
// Water may be used in the month it falls, so the result is an upper bound.
export function rainBalance({ area, coeff, tank, dailyLitres, daysPerWeek, rain }) {
  let stored = 0, months = [];
  for (let year = 0; year < 3; year += 1) {
    months = rain.map((mm, i) => {
      const supply = area * coeff * mm / 1000;
      const demand = dailyLitres * MONTH_DAYS[i] * daysPerWeek / 7 / 1000;
      const available = stored + supply;
      const used = Math.min(demand, available);
      const overflow = Math.max(0, available - used - tank);
      stored = available - used - overflow;
      return { supply, demand, used, overflow, stored };
    });
  }
  const sum = (key) => months.reduce((a, m) => a + m[key], 0);
  const demand = sum("demand");
  return { months, supply: sum("supply"), demand, used: sum("used"), overflow: sum("overflow"), coverage: demand > 0 ? sum("used") / demand : 0 };
}
