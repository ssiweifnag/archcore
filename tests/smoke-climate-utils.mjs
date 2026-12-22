import test from "node:test";
import assert from "node:assert/strict";

// Import the parsePlace and sky functions from climate.js view
// We need to extract them for testing. Since they're not exported, we'll test the logic directly here.

// Replicate parsePlace from climate.js
function parsePlace(text) {
  const m = text.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*[,，]\s*([+-]?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]), lon = Number(m[2]);
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lon };
}

// Replicate sky from climate.js
function sky(code) {
  if (code === 0) return "☀️";
  if ([1, 2, 3].includes(code)) return "⛅";
  if ([45, 48].includes(code)) return "🌫️";
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return "🌧️";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "🌨️";
  if ([95, 96, 99].includes(code)) return "⛈️";
  return "❓";
}

test("parsePlace: valid coordinates with comma", () => {
  const result = parsePlace("24.123, 120.456");
  assert.ok(result !== null);
  assert.equal(result.lat, 24.123);
  assert.equal(result.lon, 120.456);
});

test("parsePlace: valid coordinates with Chinese comma", () => {
  const result = parsePlace("24.123，120.456");
  assert.ok(result !== null);
  assert.equal(result.lat, 24.123);
  assert.equal(result.lon, 120.456);
});

test("parsePlace: valid coordinates without space", () => {
  const result = parsePlace("24.123,120.456");
  assert.ok(result !== null);
  assert.equal(result.lat, 24.123);
  assert.equal(result.lon, 120.456);
});

test("parsePlace: negative coordinates", () => {
  const result = parsePlace("-33.8688, 151.2093");
  assert.ok(result !== null);
  assert.equal(result.lat, -33.8688);
  assert.equal(result.lon, 151.2093);
});

test("parsePlace: integer coordinates", () => {
  const result = parsePlace("24, 120");
  assert.ok(result !== null);
  assert.equal(result.lat, 24);
  assert.equal(result.lon, 120);
});

test("parsePlace: invalid format - missing comma", () => {
  const result = parsePlace("24.123 120.456");
  assert.equal(result, null);
});

test("parsePlace: invalid format - too many values", () => {
  const result = parsePlace("24.123, 120.456, 100");
  assert.equal(result, null);
});

test("parsePlace: latitude out of range (>90)", () => {
  const result = parsePlace("91, 120");
  assert.equal(result, null);
});

test("parsePlace: latitude out of range (<-90)", () => {
  const result = parsePlace("-91, 120");
  assert.equal(result, null);
});

test("parsePlace: longitude out of range (>180)", () => {
  const result = parsePlace("24, 181");
  assert.equal(result, null);
});

test("parsePlace: longitude out of range (<-180)", () => {
  const result = parsePlace("24, -181");
  assert.equal(result, null);
});

test("parsePlace: empty string", () => {
  const result = parsePlace("");
  assert.equal(result, null);
});

test("parsePlace: whitespace only", () => {
  const result = parsePlace("   ");
  assert.equal(result, null);
});

test("sky: clear sky (code 0)", () => {
  assert.equal(sky(0), "☀️");
});

test("sky: mainly clear (codes 1, 2, 3)", () => {
  assert.equal(sky(1), "⛅");
  assert.equal(sky(2), "⛅");
  assert.equal(sky(3), "⛅");
});

test("sky: fog (codes 45, 48)", () => {
  assert.equal(sky(45), "🌫️");
  assert.equal(sky(48), "🌫️");
});

test("sky: drizzle and rain (codes 51-67, 80-82)", () => {
  const rainCodes = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82];
  for (const code of rainCodes) {
    assert.equal(sky(code), "🌧️", `code ${code} should be rain`);
  }
});

test("sky: snow (codes 71-77, 85-86)", () => {
  const snowCodes = [71, 73, 75, 77, 85, 86];
  for (const code of snowCodes) {
    assert.equal(sky(code), "🌨️", `code ${code} should be snow`);
  }
});

test("sky: thunderstorm (codes 95, 96, 99)", () => {
  assert.equal(sky(95), "⛈️");
  assert.equal(sky(96), "⛈️");
  assert.equal(sky(99), "⛈️");
});

test("sky: unknown code returns question mark", () => {
  assert.equal(sky(100), "❓");
  assert.equal(sky(-1), "❓");
  assert.equal(sky(999), "❓");
});