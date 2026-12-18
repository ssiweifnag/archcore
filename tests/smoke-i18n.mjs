// Static + runtime i18n test: dictionary integrity, translation coverage and
// locale-aware formatting helpers, with no server or network required.
//   - every addDict()/i18n dict literal evaluates; zh and en have identical key sets
//   - no duplicate keys, no empty values, identical {placeholder} sets per key
//   - English values contain no CJK punctuation (and CJK only in a small allowlist)
//   - every literal t("key") reference resolves in both languages
//   - dynamic key families (t(`prefix.${x}`)) and finite enumerations exist in both
//   - rendered UI code outside dictionaries no longer contains fullwidth ： or （）
//   - i18n.js helpers: t(), errText(), pick(), localeCode(), colon(), parens(), setLang()
// Usage: node tests/smoke-i18n.mjs

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const JS_DIR = path.join(ROOT, "public", "js");

let failed = 0;
let checks = 0;
const check = (label, cond, extra = "") => {
  checks += 1;
  if (cond) console.log("  ok  ", label);
  else { failed += 1; console.log("  FAIL", label, extra); }
};
const rel = (f) => path.relative(ROOT, f).replace(/\\/g, "/");

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (p.endsWith(".js")) out.push(p);
  }
  return out;
}

// Find the balanced "(" or "{" group starting at startIdx, skipping strings/comments.
function findBalanced(src, startIdx) {
  const open = src[startIdx];
  const close = { "{": "}", "(": ")", "[": "]" }[open];
  let depth = 0, q = null, esc = false;
  for (let k = startIdx; k < src.length; k++) {
    const c = src[k];
    if (q) {
      if (esc) { esc = false; continue; }
      if (c === "\\") { esc = true; continue; }
      if (c === q) q = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") { q = c; continue; }
    if (c === "/" && src[k + 1] === "/") { while (k < src.length && src[k] !== "\n") k++; continue; }
    if (c === "/" && src[k + 1] === "*") { k = src.indexOf("*/", k + 2) + 1; continue; }
    if (c === open) depth++;
    else if (c === close) { depth--; if (depth === 0) return k; }
  }
  return -1;
}

// Return the dictionary object-literal expression from a file, or null.
function dictExpr(src, file) {
  if (path.basename(file) === "i18n.js") {
    const i = src.indexOf("const dict = {");
    if (i < 0) return null;
    const s = src.indexOf("{", i);
    const e = findBalanced(src, s);
    return e < 0 ? null : src.slice(s, e + 1);
  }
  const m = src.match(/\baddDict\(/);
  if (!m) return null;
  const p = m.index + m[0].length - 1;
  const e = findBalanced(src, p);
  return e < 0 ? null : src.slice(p + 1, e);
}

// Blank out dictionary literals (preserving line numbers) for code scans.
function stripDicts(src, file) {
  if (path.basename(file) === "i18n.js") {
    const i = src.indexOf("const dict = {");
    if (i < 0) return src;
    const s = src.indexOf("{", i);
    const e = findBalanced(src, s);
    return e < 0 ? src : src.slice(0, s) + src.slice(s, e + 1).replace(/[^\n]/g, " ") + src.slice(e + 1);
  }
  let out = src, i;
  while ((i = out.indexOf("addDict(")) >= 0) {
    const p = i + "addDict(".length - 1;
    const e = findBalanced(out, p);
    if (e < 0) break;
    out = out.slice(0, p) + out.slice(p, e + 1).replace(/[^\n]/g, " ") + out.slice(e + 1);
  }
  return out;
}

const files = walk(JS_DIR);
const all = { zh: new Map(), en: new Map() };
const problems = [];
const dupKeys = [];
const emptyVals = [];
const phMismatch = [];
const enCjk = [];
const enFullwidthPunct = [];
let dictFiles = 0;

// ── A. Dictionary integrity ────────────────────────────────────────────────
for (const f of files) {
  const src = fs.readFileSync(f, "utf8");
  const expr = dictExpr(src, f);
  if (!expr) continue;
  dictFiles += 1;
  let obj;
  try { obj = vm.runInNewContext("(" + expr + ")", Object.create(null), { timeout: 1000 }); }
  catch (err) { problems.push(`${rel(f)}: cannot evaluate dict: ${err.message}`); continue; }
  if (!obj || typeof obj !== "object") { problems.push(`${rel(f)}: dict is not an object`); continue; }

  // Duplicate-key scan on the raw literal: split the object into its zh and en halves.
  const splitAt = expr.search(/\ben\s*:\s*\{/);
  const halves = splitAt > 0 ? { zh: expr.slice(0, splitAt), en: expr.slice(splitAt) } : { zh: expr, en: "" };
  for (const l of ["zh", "en"]) {
    const raw = [...halves[l].matchAll(/[{,\s]"([^"]+)"\s*:/g)].map((m) => m[1]);
    const seen = new Set();
    for (const k of raw) {
      if (seen.has(k)) dupKeys.push(`${rel(f)} ${l}: "${k}"`);
      seen.add(k);
    }
    const evaluated = Object.keys(obj[l] || {});
    if (raw.length !== evaluated.length) problems.push(`${rel(f)} ${l}: raw key count ${raw.length} vs evaluated ${evaluated.length}`);
  }

  const zh = obj.zh || {}, en = obj.en || {};
  for (const l of ["zh", "en"]) {
    for (const [k, v] of Object.entries(obj[l] || {})) {
      if (all[l].has(k)) problems.push(`${rel(f)}: duplicate key "${k}" (also in ${all[l].get(k).file})`);
      all[l].set(k, { v, file: rel(f) });
      if (typeof v !== "string" || !v.trim()) emptyVals.push(`${l}:${k}`);
      if (l === "en" && typeof v === "string") {
        if (/[㐀-鿿]/.test(v)) enCjk.push(`${k}=${JSON.stringify(v)}`);
        if (/[：，。；！？（）「」『』、]/.test(v)) enFullwidthPunct.push(`${k}=${JSON.stringify(v)}`);
      }
    }
  }
  for (const k of Object.keys(zh)) {
    if (!(k in en)) continue;
    const ph = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
    if (ph(zh[k]) !== ph(en[k])) phMismatch.push(`${k}: zh{${ph(zh[k])}} vs en{${ph(en[k])}}`);
  }
}

console.log("── dictionaries ───────────────────────────────────────────");
check("dictionary files found (>= 24)", dictFiles >= 24, `found ${dictFiles}`);
check("every dictionary literal is evaluable", problems.length === 0, problems.join("; "));
const zhOnly = [...all.zh.keys()].filter((k) => !all.en.has(k));
const enOnly = [...all.en.keys()].filter((k) => !all.zh.has(k));
check(`zh/en key parity (${all.zh.size} zh, ${all.en.size} en)`, zhOnly.length === 0 && enOnly.length === 0, `zhOnly=${zhOnly.slice(0, 5)} enOnly=${enOnly.slice(0, 5)}`);
check("no keys missing in zh", zhOnly.length === 0, zhOnly.join(", "));
check("no keys missing in en", enOnly.length === 0, enOnly.join(", "));
check("no duplicate keys within any dictionary", dupKeys.length === 0, dupKeys.join("; "));
check("no duplicate keys across dictionaries", problems.filter((p) => p.includes("duplicate key")).length === 0);
check("no empty or non-string values", emptyVals.length === 0, emptyVals.join(", "));
check("zh/en placeholder sets match for every key", phMismatch.length === 0, phMismatch.slice(0, 5).join("; "));
check("no CJK punctuation in English values", enFullwidthPunct.length === 0, enFullwidthPunct.slice(0, 8).join(" | "));
const cjkAllow = new Set(["footer.langnote", "lang.zh", "landing.aw.en", "landing.ca.en", "landing.av.en"]);
const cjkUnexpected = enCjk.filter((s) => !cjkAllow.has(s.split("=")[0]));
check("CJK inside English values only for intentional language labels", cjkUnexpected.length === 0, cjkUnexpected.join(" | "));

// ── B. Reference coverage ─────────────────────────────────────────────────
console.log("\n── references ─────────────────────────────────────────────");
const refMissing = [];
let refTotal = 0;
for (const f of files) {
  const src = fs.readFileSync(f, "utf8");
  for (const m of src.matchAll(/\bt\(\s*(["'])([^"'`]+)\1/g)) {
    const k = m[2];
    if (!/^[a-zA-Z]/.test(k) || k.includes(" ")) continue;
    refTotal += 1;
    const ln = src.slice(0, m.index).split("\n").length;
    if (!all.zh.has(k) || !all.en.has(k)) refMissing.push(`${rel(f)}:${ln} t("${k}")`);
  }
}
check(`literal t() references resolve in both languages (${refTotal})`, refTotal >= 1000 && refMissing.length === 0, refMissing.slice(0, 8).join("; "));

const famMissing = [];
const famSeen = new Set();
for (const f of files) {
  const src = fs.readFileSync(f, "utf8");
  for (const m of src.matchAll(/\bt\(\s*`([A-Za-z0-9_.-]+)\.\$\{/g)) {
    const prefix = m[1];
    famSeen.add(prefix);
    const has = (map) => [...map.keys()].some((k) => k.startsWith(prefix + "."));
    if (!has(all.zh) || !has(all.en)) famMissing.push(prefix);
  }
}
check(`dynamic key family prefixes exist in both languages (${famSeen.size} prefixes)`, famSeen.size >= 10 && famMissing.length === 0, famMissing.join(", "));

const enums = {
  "ad.days": ["7", "14", "30"],
  "ad.status": ["待處理", "已處理", "已忽略"],
  "av.flow": ["s1", "s2", "s3", "s4"],
  "sr.media": ["MediaPicture", "MediaPlan", "MediaRender", "all"],
  "feedback.type": ["功能建議", "問題反饋", "內容糾錯", "其他"],
  "pl.mode": ["new", "refine", "summarize", "ask"],
  "aw.chat.role": ["student", "teacher"],
  "aw.term": ["上學期", "下學期"],
  "ad.logs.level": ["all", "debug", "info", "warn", "error"],
  "ad.ai.source": ["admin", "env", "none"],
  "ad.se.source": ["admin", "env", "none", "keyless"]
};
const enumMissing = [];
for (const [prefix, vals] of Object.entries(enums)) {
  for (const v of vals) for (const l of ["zh", "en"]) if (!all[l].has(`${prefix}.${v}`)) enumMissing.push(`${l}:${prefix}.${v}`);
}
check("finite dynamic enumerations exist in both languages", enumMissing.length === 0, enumMissing.join(", "));

// ── C. Rendered code has no leaked fullwidth punctuation ──────────────────
console.log("\n── code punctuation ───────────────────────────────────────");
// pick("zh", "en") pairs legitimately carry zh punctuation in their first argument;
// mask those calls (preserving line numbers) before scanning the remaining code.
function maskPick(src) {
  let out = src, i;
  while ((i = out.indexOf("pick(")) >= 0) {
    const p = i + "pick(".length - 1;
    const e = findBalanced(out, p);
    if (e < 0) break;
    out = out.slice(0, p) + out.slice(p, e + 1).replace(/[^\n]/g, " ") + out.slice(e + 1);
  }
  return out;
}
const punctHits = [];
for (const f of files) {
  const src = maskPick(stripDicts(fs.readFileSync(f, "utf8"), f));
  src.split("\n").forEach((ln, idx) => {
    const t = ln.trim();
    if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*")) return;
    if (!/[：（）]/.test(ln)) return;
    const r = rel(f);
    // Allowed: the helper definitions themselves, and the zh-only suggestion templates.
    if (r === "public/js/i18n.js" && /export function (colon|parens)\(/.test(ln)) return;
    if (r === "public/js/views/history.js" && t.startsWith("const zh = {")) return;
    punctHits.push(`${r}:${idx + 1}: ${t.slice(0, 120)}`);
  });
}
check("no fullwidth ：/（） left in rendered code outside dictionaries", punctHits.length === 0, punctHits.slice(0, 6).join(" | "));

const uiSrc = fs.readFileSync(path.join(JS_DIR, "ui.js"), "utf8");
const appSrc = fs.readFileSync(path.join(JS_DIR, "app.js"), "utf8");
check("ui.js has no hardcoded Close/Image preview aria labels", !/"aria-label":\s*"Close"/.test(uiSrc) && !/caption \|\| "Image preview"/.test(uiSrc));
check("ui.js confirmDialog defaults come from the dictionary", /okLabel = t\("common\.ok"\), cancelLabel = t\("common\.cancel"\)/.test(uiSrc));
check("app.js nav/lang aria labels and footer agent labels use dictionary keys", /t\("nav\.mainLabel"\)/.test(appSrc) && /t\("nav\.langLabel"\)/.test(appSrc) && /t\("footer\.agent\.aw"\)/.test(appSrc) && /t\("footer\.agent\.ca"\)/.test(appSrc) && /t\("footer\.agent\.av"\)/.test(appSrc));
const idxHtml = fs.readFileSync(path.join(ROOT, "public", "index.html"), "utf8");
check("index.html boot + noscript text is bilingual", /載入中… · Loading…/.test(idxHtml) && /requires JavaScript to run/.test(idxHtml) && /此平台需要啟用 JavaScript 才能使用/.test(idxHtml));
check("no raw en-US number/date formatting left in views", !files.some((f) => { const s = stripDicts(fs.readFileSync(f, "utf8"), f); return /toLocaleString\("en-US"\)|toLocaleDateString\(en \?|toLocaleString\("en-US"\)/.test(s) || (rel(f) !== "public/js/ui.js" && /new Intl\.(NumberFormat|DateTimeFormat)\("en-US"/.test(s)); }));

// ── D. Runtime helpers (stubbed DOM) ──────────────────────────────────────
console.log("\n── helpers ────────────────────────────────────────────────");
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.document = { documentElement: {} };
let i18n = null;
try { i18n = await import(pathToFileURL(path.join(JS_DIR, "i18n.js")).href); }
catch (err) { problems.push(`i18n.js import failed: ${err.message}`); }
check("i18n.js imports in a bare JS runtime", Boolean(i18n));
if (i18n) {
  check("default language is zh", i18n.getLang() === "zh" && !i18n.isEn());
  check("zh: localeCode() = zh-TW", i18n.localeCode() === "zh-TW");
  check("zh: colon() uses fullwidth colon", i18n.colon() === "：");
  check("zh: parens(3) uses fullwidth brackets", i18n.parens(3) === "（3）");
  check("zh: pick() returns the zh string", i18n.pick("甲", "A") === "甲");
  check("zh: t() returns Traditional Chinese value", i18n.t("common.ok") === "確定");

  i18n.setLang("en");
  check("setLang('en') switches language and <html lang>", i18n.getLang() === "en" && document.documentElement.lang === "en");
  check("en: localeCode() = en-GB", i18n.localeCode() === "en-GB");
  check("en: colon() uses ASCII colon + space", i18n.colon() === ": ");
  check("en: parens(3) uses ASCII brackets", i18n.parens(3) === " (3)");
  check("en: pick() returns the en string", i18n.pick("甲", "A") === "A");
  check("en: t() returns English value", i18n.t("common.ok") === "OK");
  check("en: footer agent labels are not duplicated", i18n.t("footer.agent.aw") === "ArchWeave" && i18n.t("footer.agent.ca") === "ChronoArch" && i18n.t("footer.agent.av") === "ArchVista");
  check("en: 404 body is English", i18n.t("notFound.body") === "This page could not be found.");
  check("en: skip link is English", i18n.t("skip") === "Skip to main content");
  i18n.addDict({ zh: { "test.ph": "共 {n} 門 · {c} 學分" }, en: { "test.ph": "{n} courses · {c} credits" } });
  check("addDict() merges view dictionaries into both languages", i18n.t("test.ph", { n: 3, c: 9 }) === "3 courses · 9 credits", i18n.t("test.ph", { n: 3, c: 9 }));
  i18n.addDict({ zh: { "test.pl": "共 {n} 筆 · {c} 學分" }, en: { "test.pl": "{n} case|cases · {c} credit|credits" } });
  check("en plural: 1 item", i18n.t("test.pl", { n: "1", c: "1" }) === "1 case · 1 credit", i18n.t("test.pl", { n: "1", c: "1" }));
  check("en plural: 2 items", i18n.t("test.pl", { n: "2", c: "3" }) === "2 cases · 3 credits", i18n.t("test.pl", { n: "2", c: "3" }));
  check("en plural: comma-grouped number still singular", i18n.t("test.pl", { n: "1,200", c: "1" }) === "1,200 cases · 1 credit", i18n.t("test.pl", { n: "1,200", c: "1" }));
  check("en plural: missing var falls back to plural form", i18n.t("test.pl", { n: "1" }) === "1 case ·  credits", i18n.t("test.pl", { n: "1" }));
  i18n.setLang("zh");
  check("placeholders substitute in zh", i18n.t("test.ph", { n: 3, c: 9 }) === "共 3 門 · 9 學分", i18n.t("test.ph", { n: 3, c: 9 }));
  i18n.setLang("en");
  check("unknown key falls back to the key itself", i18n.t("no.such.key") === "no.such.key");
  check("errText maps known codes to localized text", i18n.errText({ code: "NETWORK" }) === i18n.t("err.NETWORK"));
  check("errText falls back to the server message for unknown codes", i18n.errText({ code: "WEIRD", message: "boom" }) === "boom");

  // Number and date formatting follow the active locale.
  check("en: Intl number format via localeCode groups thousands", new Intl.NumberFormat(i18n.localeCode()).format(3024) === "3,024");
  i18n.setLang("zh");
  check("setLang('zh') restores zh-Hant <html lang>", i18n.getLang() === "zh" && document.documentElement.lang === "zh-Hant");
  check("zh: Intl number format via localeCode groups thousands", new Intl.NumberFormat(i18n.localeCode()).format(3024) === "3,024");
}

if (problems.length) console.log("\nproblems:", problems.join("\n  "));
console.log(`\n${failed === 0 ? "PASS" : "FAIL"} — ${checks} checks, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
