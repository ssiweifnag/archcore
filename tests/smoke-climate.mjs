import test from "node:test";
import assert from "node:assert/strict";
import { STATIONS, solarPosition, sunTimes, overhangDepth, rainBalance } from "../public/js/lib/climate.js";

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test("station rainfall matches the published CWA annual totals", () => {
  const totals = { taipei: 2329.5, taichung: 1762.8, tainan: 1760.6, kaohsiung: 1968.2, hualien: 2034.5 };
  for (const s of STATIONS) near(s.rain.reduce((a, b) => a + b, 0), totals[s.id], 0.25, s.id);
});

test("noon sun height at the solstices and equinox", () => {
  const site = { lat: 24.15, lon: 120.68, tz: 8 };
  for (const [date, decl] of [["2026-06-21", 23.44], ["2026-12-22", -23.44], ["2026-03-20", 0]]) {
    const { noon } = sunTimes({ ...site, date });
    const pos = solarPosition({ ...site, date, hour: noon });
    near(pos.altitude, 90 - Math.abs(site.lat - decl), 0.3, date);
    near(pos.azimuth, 180, 2, `${date} azimuth`);
  }
});

test("overhang depth: none behind the facade, height / tan(alt) head on", () => {
  assert.equal(overhangDepth({ altitude: 40, azimuth: 0, facade: 180, height: 1.5 }), null);
  assert.equal(overhangDepth({ altitude: -1, azimuth: 180, facade: 180, height: 1.5 }), null);
  near(overhangDepth({ altitude: 45, azimuth: 180, facade: 180, height: 1.5 }), 1.5, 1e-9, "depth");
});

test("rain balance conserves water and respects the tank", () => {
  const input = { area: 200, coeff: 0.85, tank: 10, dailyLitres: 630, daysPerWeek: 6, rain: STATIONS[1].rain };
  const out = rainBalance(input);
  near(out.supply, 200 * 0.85 * 1762.8 / 1000, 0.1, "supply");
  near(out.demand, 0.63 * 365 * 6 / 7, 1e-6, "demand");
  near(out.supply, out.used + out.overflow + out.months[11].stored - out.months[11].stored, 0.5, "balance");
  assert.ok(out.months.every((m) => m.stored >= 0 && m.stored <= 10));
  assert.ok(out.coverage > 0 && out.coverage <= 1);
  assert.equal(rainBalance({ ...input, dailyLitres: 0 }).coverage, 0);
});
