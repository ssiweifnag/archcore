// CLS — class-mode helpers (pure, no DOM / i18n).
// A "class" is a programme × year pair: filter that year's courses, group
// them by semester and total the credits. Imported by views/class.js and by
// tests/smoke-class-mode.mjs so the filtering rules stay verified.

export const TERMS = ["上學期", "下學期"];
export const OTHER_TERM = "其他";

export function yearsOf(programme) {
  const n = Math.floor(Number(programme && programme.years));
  const years = Math.max(1, Math.min(10, Number.isFinite(n) ? n : 1));
  return Array.from({ length: years }, (_, i) => i + 1);
}

// Normalise a year from the URL / UI against the programme's own year list.
export function parseYear(raw, years) {
  const list = Array.isArray(years) && years.length ? years : [1];
  const n = Math.floor(Number(raw));
  return list.includes(n) ? n : list[0];
}

export function coursesForYear(courses, year) {
  const y = Number(year);
  return (Array.isArray(courses) ? courses : []).filter((c) => Number(c.year) === y);
}

// Term groups in teaching order; empty terms are dropped, unknown terms go
// to a final bucket so no course is ever silently lost.
export function groupByTerm(courses) {
  const buckets = TERMS.map((term) => ({ term, courses: [] }));
  const other = { term: OTHER_TERM, courses: [] };
  for (const c of Array.isArray(courses) ? courses : []) {
    const bucket = buckets.find((b) => b.term === c.term) || other;
    bucket.courses.push(c);
  }
  const groups = buckets.filter((b) => b.courses.length);
  if (other.courses.length) groups.push(other);
  return groups;
}

export function yearSummary(courses) {
  const list = Array.isArray(courses) ? courses : [];
  const sum = (arr) => arr.reduce((s, c) => s + (Number(c.credits) || 0), 0);
  const required = list.filter((c) => c.nature === "必修");
  const elective = list.filter((c) => c.nature === "選修");
  return {
    courses: list.length,
    credits: sum(list),
    hours: list.reduce((s, c) => s + (Number(c.hours) || 0), 0),
    required: { courses: required.length, credits: sum(required) },
    elective: { courses: elective.length, credits: sum(elective) }
  };
}
