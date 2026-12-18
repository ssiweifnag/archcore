// Feng Chia University School of Architecture (逢甲大學建築專業學院) data access.
// Serves the five programmes, all 26 official introductions and the 145 faculty
// records; the default programme's courses come from courses-overrides so owner
// edits are reflected everywhere.

import { COLLEGE, PROGRAMMES, COURSES_BY_PROGRAMME, PROGRAMME_IMPORTANT, COURSE_LABELS, COURSE_META } from "../data/fcu/programmes.mjs";
import { INTROS, INTRO_CATEGORIES } from "../data/fcu/college.mjs";
import { FACULTY, FACULTY_JOBS, FACULTY_STATS } from "../data/fcu/faculty.mjs";
import { getCourses, getImportantCourses } from "./courses-overrides.mjs";
import { HttpError } from "./util.mjs";

export { COLLEGE, PROGRAMMES, COURSES_BY_PROGRAMME, PROGRAMME_IMPORTANT, COURSE_LABELS, COURSE_META, INTROS, INTRO_CATEGORIES, FACULTY, FACULTY_JOBS, FACULTY_STATS };

const PROGRAMME_BY_ID = new Map(PROGRAMMES.map((p) => [p.id, p]));
const PROGRAMME_BY_SLUG = new Map(PROGRAMMES.map((p) => [p.slug, p]));
const FACULTY_BY_ID = new Map(FACULTY.map((f) => [f.id, f]));
const INTRO_BY_SLUG = new Map(INTROS.map((i) => [i.slug, i]));
const FACULTY_BY_NAME = new Map();
for (const f of FACULTY) {
  const n = String(f.name || "").trim();
  if (n && !FACULTY_BY_NAME.has(n)) FACULTY_BY_NAME.set(n, f);
}

export function findProgramme(idOrSlug) {
  return PROGRAMME_BY_ID.get(idOrSlug) || PROGRAMME_BY_SLUG.get(idOrSlug) || null;
}

export function effectiveCourses(pid) {
  return pid === "p01" ? getCourses() : (COURSES_BY_PROGRAMME[pid] || []);
}

export function effectiveImportant(pid) {
  return pid === "p01" ? getImportantCourses() : (PROGRAMME_IMPORTANT[pid] || []);
}

// Resolve a course's 授課教師 string into per-name records linked to the
// faculty directory (matched by exact name). Teachers from outside the
// college (通識/外語/體育 etc.) keep faculty: null; a course with no
// directory match at all gets no teacherLinks field, so the UI falls back
// to the plain teacher string.
function teacherLinksOf(teacher) {
  const names = String(teacher || "").split(/[,，、;；]/).map((s) => s.trim()).filter(Boolean);
  if (!names.length) return null;
  const links = names.map((name) => {
    let f = FACULTY_BY_NAME.get(name);
    // Aggregated strings truncate to 「某某等N位教師」 — the leading name
    // before the suffix is still a real, linkable teacher.
    if (!f) {
      const bare = name.replace(/等\d+位教師$/, "").trim();
      if (bare && bare !== name) f = FACULTY_BY_NAME.get(bare);
    }
    return f ? { name, faculty: f.id, job: f.job } : { name, faculty: null, job: "" };
  });
  return links.some((l) => l.faculty) ? links : null;
}

// Never mutates the cached course records: linked courses are shallow copies.
function withTeacherLinks(courses) {
  return courses.map((c) => {
    const teacherLinks = teacherLinksOf(c.teacher);
    return teacherLinks ? { ...c, teacherLinks } : c;
  });
}

function summarise(courses) {
  const sum = (arr) => arr.reduce((s, c) => s + c.credits, 0);
  const req = courses.filter((c) => c.nature === "必修");
  const ele = courses.filter((c) => c.nature === "選修");
  const practice = courses.filter((c) => c.category === "集中實踐環節");
  const total = sum(courses);
  return {
    courses: courses.length,
    required: { courses: req.length, credits: sum(req) },
    elective: { courses: ele.length, credits: sum(ele) },
    listedCredits: total,
    hours: courses.reduce((s, c) => s + c.hours, 0),
    practiceCredits: sum(practice),
    practiceCount: practice.length,
    practiceRatio: total ? Math.round((sum(practice) / total) * 1000) / 10 : 0
  };
}

function profileOf(p) {
  const courses = effectiveCourses(p.id);
  const important = effectiveImportant(p.id);
  return {
    id: p.id, slug: p.slug, name: p.name, alias: p.alias, nameEn: p.nameEn, nameEnOfficial: p.nameEnOfficial,
    shortName: p.shortName, shortNameEn: p.shortNameEn, code: p.code, coursePrefix: p.coursePrefix,
    years: p.years, yearsLabel: p.yearsLabel, yearsEn: p.yearsEn, degree: p.degree, degreeEn: p.degreeEn, grade: p.grade,
    pageUrl: p.pageUrl, tableUrl: p.tableUrl, tableSource: p.tableSource, tableTitle: p.tableTitle,
    intro: p.intro, introEn: p.introEn, highlights: p.highlights,
    creditRules: p.creditRules, creditRulesNote: p.creditRulesNote, creditRulesNoteEn: p.creditRulesNoteEn,
    summary: p.id === "p01" ? summarise(courses) : p.summary,
    goals: p.goals, outcomes: p.outcomes, tracks: p.tracks, important
  };
}

export function programmeSummaries() {
  return PROGRAMMES.map(profileOf);
}

export function programmeDetail(idOrSlug) {
  const p = findProgramme(idOrSlug);
  if (!p) throw new HttpError(404, "PROGRAMME_NOT_FOUND", "Programme not found.");
  const courses = withTeacherLinks(effectiveCourses(p.id));
  return {
    ...profileOf(p),
    footnotes: p.footnotes,
    courses,
    courseCount: courses.length
  };
}

export function programmeListPayload() {
  return {
    college: COLLEGE,
    programmes: programmeSummaries(),
    meta: { labels: COURSE_LABELS }
  };
}

export function introBySlug(slug) {
  return INTRO_BY_SLUG.get(slug) || null;
}

export function collegePayload() {
  return {
    college: COLLEGE,
    categories: INTRO_CATEGORIES,
    intros: INTROS,
    stats: {
      ...COLLEGE.stats,
      facultyFullTime: FACULTY_STATS.fullTime,
      facultyAdjunct: FACULTY_STATS.adjunct,
      facultyByJob: FACULTY_STATS.byJob,
      introBlocks: INTROS.reduce((s, i) => s + i.blocks.length, 0)
    }
  };
}

// Compact faculty card used by the directory (full records come from facultyDetail).
function facultyCard(f) {
  return {
    id: f.id, order: f.order, name: f.name, job: f.job, jobEn: f.jobEn, fullTime: f.fullTime,
    profileUrl: f.profileUrl, listExpertise: f.listExpertise, listEducation: f.listEducation,
    skills: f.skills, counts: f.counts
  };
}

export function facultyListPayload() {
  return {
    total: FACULTY.length,
    stats: FACULTY_STATS,
    jobs: FACULTY_JOBS,
    faculty: FACULTY.map(facultyCard)
  };
}

export function facultyDetail(idOrAny) {
  const f = FACULTY_BY_ID.get(String(idOrAny || ""));
  if (!f) return null;
  return f;
}

export function facultyPayload(idOrAny) {
  const f = facultyDetail(idOrAny);
  if (!f) throw new HttpError(404, "FACULTY_NOT_FOUND", "Faculty member not found.");
  return { faculty: f };
}
