// Quarterly construction market rates smoke test (pure functions; uses a temp
// ARCHCORE_DATA_DIR so the real runtime data is never touched).
// Usage: node tests/smoke-cost-rates.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "archcore-costs-"));
process.env.ARCHCORE_DATA_DIR = DATA_DIR;

const {
  costRatesPayload, updateCostMeta, updateCostItem, rollCostQuarter, resetCostRates, costRatesCsv
} = await import("../lib/cost-rates.mjs");
const { COST_RATE_SECTIONS, COST_RATES_META } = await import("../data/cost-rates.mjs");

let failed = 0;
const check = (label, cond, extra = "") => {
  if (cond) console.log("  ok  ", label);
  else { failed += 1; console.log("  FAIL", label, extra); }
};
const PRICE_RE = /^\d[\d,]*(?:\.\d+)?(?:萬)?(?:-\d[\d,]*(?:\.\d+)?(?:萬)?)?$/;
const throwsCode = (fn, code) => {
  try { fn(); return false; } catch (err) { return err && err.code === code; }
};

// ── built-in dataset integrity (transcribed from the 115年Q4 PDF) ──
check("three sections published", COST_RATE_SECTIONS.length === 3, String(COST_RATE_SECTIONS.length));
const counts = Object.fromEntries(COST_RATE_SECTIONS.map((s) => [s.id, s.items.length]));
check("section item counts 42 / 68 / 5", counts.structural === 42 && counts.finish === 68 && counts.mep === 5, JSON.stringify(counts));
const allItems = COST_RATE_SECTIONS.flatMap((s) => s.items);
check("115 items in total", allItems.length === 115, String(allItems.length));
check("item ids unique", new Set(allItems.map((i) => i.id)).size === allItems.length);
check("every item carries no/name/unit", allItems.every((i) => Number.isInteger(i.no) && i.name && i.unit));
check("every price matches the range format", allItems.every((i) => PRICE_RE.test(i.previous) && PRICE_RE.test(i.current)),
  allItems.filter((i) => !PRICE_RE.test(i.current)).map((i) => `${i.id}:${i.current}`).slice(0, 4).join(" "));
check("item numbers are sequential within each section", COST_RATE_SECTIONS.every((s) => s.items.every((it, i) => it.no === i + 1)));
check("meta carries the published quarter", COST_RATES_META.labelZh.includes("115") && COST_RATES_META.published === "2026-11-19");

// ── public payload ─────────────────────────────────────────────────
const base = costRatesPayload();
check("payload exposes stats", base.stats.items === 115 && base.stats.sections === 3 && base.stats.edited === 0, JSON.stringify(base.stats));
check("payload mirrors the built-in meta", base.meta.labelZh === COST_RATES_META.labelZh && base.meta.sourceZh === COST_RATES_META.sourceZh);
check("payload JSON-safe", !/NaN|undefined/.test(JSON.stringify(base)));

// ── per-item edits ─────────────────────────────────────────────────
const edited = updateCostItem("st-21", { current: "19,000" });
const row21 = edited.sections.find((s) => s.id === "structural").items.find((i) => i.id === "st-21");
check("item edit updates the current range only", row21.current === "19,000" && row21.previous === "17,600" && row21.edited === true);
check("edited counter reflects the change", edited.stats.edited === 1, String(edited.stats.edited));
check("invalid price rejected", throwsCode(() => updateCostItem("st-21", { current: "abc" }), "INVALID_PRICE"));
check("unknown item rejected", throwsCode(() => updateCostItem("st-999", { current: "1" }), "ITEM_NOT_FOUND"));
check("empty patch rejected", throwsCode(() => updateCostItem("st-21", {}), "INVALID_INPUT"));
check("persisted to the data dir", fs.existsSync(path.join(DATA_DIR, "cost_rates.json")));

// ── metadata edits ─────────────────────────────────────────────────
const metaEdit = updateCostMeta({ published: "2026-11-20", noteZh: "測試備註" });
check("meta edit applies", metaEdit.meta.published === "2026-11-20" && metaEdit.meta.noteZh === "測試備註");
check("empty meta value rejected", throwsCode(() => updateCostMeta({ labelZh: "  " }), "INVALID_INPUT"));

// ── quarterly roll ─────────────────────────────────────────────────
const before = costRatesPayload().meta.labelZh;
const rolled = rollCostQuarter({ labelZh: "116 年第一季（測試）", labelEn: "2027 Q1 (test)", published: "2027-02-01" });
const rolled21 = rolled.sections.find((s) => s.id === "structural").items.find((i) => i.id === "st-21");
check("roll moves the current price into previous", rolled21.previous === "19,000" && rolled21.current === "19,000");
check("roll records the old label as previous", rolled.meta.prevLabelZh === before);
check("roll sets the new quarter label and date", rolled.meta.labelZh === "116 年第一季（測試）" && rolled.meta.published === "2027-02-01");
check("roll carries notes forward", rolled21.note === "11/16豐興開盤價");
check("untouched item carries the built-in price forward", rolled.sections[0].items.find((i) => i.id === "st-01").current === "2100-3000");

// ── reset ──────────────────────────────────────────────────────────
const reset = resetCostRates();
const reset21 = reset.sections.find((s) => s.id === "structural").items.find((i) => i.id === "st-21");
check("reset restores the built-in prices", reset21.current === "18,300" && reset21.previous === "17,600" && reset21.edited === false);
check("reset restores the built-in meta", reset.meta.labelZh === COST_RATES_META.labelZh && reset.meta.published === COST_RATES_META.published);
check("reset clears the edited counter", reset.stats.edited === 0);

// ── CSV export ─────────────────────────────────────────────────────
const csv = costRatesCsv("zh");
const csvLines = csv.replace(/^﻿/, "").split("\r\n").filter((l, i, arr) => !(l === "" && i === arr.length - 1));
check("csv: starts with a UTF-8 BOM", csv.charCodeAt(0) === 0xfeff);
check("csv: metadata block, blank separator, then the table header",
  csvLines[0].startsWith("工程市場行情參考,115 年第四季") && csvLines[1].startsWith("資料日期,") && csvLines[2].startsWith("資料來源,") && csvLines[3].startsWith("說明,") && csvLines[4] === "" && csvLines[5].startsWith("類別,項次,項目規格,單位,"),
  JSON.stringify(csvLines.slice(0, 6)));
check("csv: one row per item plus the metadata block", csvLines.length === 4 + 1 + 1 + 115, String(csvLines.length));
check("csv: values with commas are quoted", csvLines.some((l) => l.includes('"13,000"')), csvLines.find((l) => l.includes("13,000")) || "");
check("csv: quotes inside values are doubled", (() => {
  const tricky = updateCostItem("st-01", { note: 'a "quoted" note, with comma' });
  const out = costRatesCsv("zh");
  const ok = out.includes('"a ""quoted"" note, with comma"');
  resetCostRates();
  void tricky;
  return ok;
})());
check("csv: english variant uses English headers", costRatesCsv("en").split("\r\n")[5].startsWith("Section,No.,Item,Unit,"));
check("csv: CRLF line endings", csv.includes("\r\n"));
check("csv: JSON-safe (no NaN/undefined)", !/NaN|undefined/.test(csv));

try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch { /* best effort */ }
console.log(failed ? `\n${failed} check(s) FAILED` : "\nall checks passed");
process.exitCode = failed ? 1 : 0;