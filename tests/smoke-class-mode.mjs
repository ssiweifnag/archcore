// CLS class-mode smoke test (pure functions, no server needed).
// Usage: node tests/smoke-class-mode.mjs
// Why: the class page maps a programme × year onto that class's semester
// courses and credit totals; these rules must stay verified, and every
// published programme must expose a complete year/term structure.

import { TERMS, OTHER_TERM, yearsOf, parseYear, coursesForYear, groupByTerm, yearSummary } from "../public/js/lib/class-plan.js";
import { PROGRAMMES, COURSES_BY_PROGRAMME } from "../data/fcu/programmes.mjs";

let failed = 0;
const check = (label, cond, extra = "") => {
  if (cond) console.log("  ok  ", label);
  else { failed += 1; console.log("  FAIL", label, extra); }
};

// ── year helpers ───────────────────────────────────────────────────
check("yearsOf honours programme length", JSON.stringify(yearsOf({ years: 5 })) === "[1,2,3,4,5]");
check("yearsOf defaults to one year", JSON.stringify(yearsOf({})) === "[1]" && JSON.stringify(yearsOf(null)) === "[1]");
check("yearsOf caps absurd input", yearsOf({ years: 99 }).length === 10);
check("parseYear keeps a valid year", parseYear("3", [1, 2, 3]) === 3 && parseYear(2, [1, 2, 3]) === 2);
check("parseYear falls back to the first year", parseYear("9", [1, 2, 3]) === 1 && parseYear("abc", [1, 2, 3]) === 1 && parseYear(null, [1, 2]) === 1);
check("parseYear survives an empty year list", parseYear("2", []) === 1);

// ── filtering / grouping ───────────────────────────────────────────
const sample = [
  { id: "a", year: 1, term: "下學期", credits: 2, hours: 32, nature: "選修" },
  { id: "b", year: 1, term: "上學期", credits: 3, hours: 48, nature: "必修" },
  { id: "c", year: 2, term: "上學期", credits: 2, hours: 32, nature: "必修" },
  { id: "d", year: 1, term: "學年", credits: 1, hours: 16, nature: "必修" }
];
check("coursesForYear keeps only that year", JSON.stringify(coursesForYear(sample, 1).map((c) => c.id)) === '["a","b","d"]');
check("coursesForYear tolerates junk", coursesForYear(null, 1).length === 0 && coursesForYear("x", 1).length === 0);
const groups = groupByTerm(coursesForYear(sample, 1));
check("groupByTerm orders semesters", groups[0].term === TERMS[0] && groups[0].courses.some((c) => c.id === "b"));
check("groupByTerm drops empty terms", !groups.some((g) => g.term === TERMS[1] && g.courses.length === 0));
check("groupByTerm keeps unknown terms in a final bucket", groups.at(-1).term === OTHER_TERM && groups.at(-1).courses.some((c) => c.id === "d"));
const s1 = yearSummary(coursesForYear(sample, 1));
check("yearSummary totals credits and hours", s1.courses === 3 && s1.credits === 6 && s1.hours === 96, JSON.stringify(s1));
check("yearSummary splits required and elective", s1.required.courses === 2 && s1.required.credits === 4 && s1.elective.courses === 1 && s1.elective.credits === 2, JSON.stringify(s1));
check("yearSummary tolerates junk", yearSummary(null).courses === 0 && yearSummary(undefined).credits === 0);
check("every course lands in exactly one group", groupByTerm(sample).reduce((n, g) => n + g.courses.length, 0) === sample.length);

// ── real curriculum data ───────────────────────────────────────────
check("five programmes published", PROGRAMMES.length === 5, String(PROGRAMMES.length));
for (const p of PROGRAMMES) {
  const courses = COURSES_BY_PROGRAMME[p.id] || [];
  const years = yearsOf(p);
  check(`${p.id}: every course year is inside the programme length`, courses.every((c) => years.includes(Number(c.year))), [...new Set(courses.map((c) => c.year))].join(","));
  // 0-credit courses are real (ethics seminars, master's thesis); credits must
  // still be a non-negative finite number so totals never go NaN.
  check(`${p.id}: every course has a bilingual name and numeric credits`, courses.every((c) => c.name && c.en && Number.isFinite(Number(c.credits)) && Number(c.credits) >= 0));
  const perYear = years.map((y) => coursesForYear(courses, y));
  check(`${p.id}: every year has courses`, perYear.every((list) => list.length > 0), perYear.map((l) => l.length).join(","));
  check(`${p.id}: per-year credits sum to the programme total`, perYear.reduce((n, list) => n + yearSummary(list).credits, 0) === yearSummary(courses).credits);
  check(`${p.id}: real data uses only the two semesters`, courses.every((c) => TERMS.includes(c.term)));
  check(`${p.id}: required + elective covers every course`, perYear.every((list) => {
    const sum = yearSummary(list);
    return sum.required.courses + sum.elective.courses === sum.courses;
  }));
}

console.log(failed ? `\n${failed} check(s) FAILED` : "\nall checks passed");
process.exitCode = failed ? 1 : 0;
