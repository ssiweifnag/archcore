// Default curriculum served by ArchCore 知築經緯: the official 114 academic-year
// curriculum of the Bachelor's Program of Architecture (建築學士學位學程),
// School of Architecture, Feng Chia University.
//
// All data is generated from the official FCU sources by
// data/fcu-research/build-data.mjs into data/fcu/*.mjs. Runtime edits made in
// the admin console live in lib/courses-overrides.mjs and never touch this file.

import { COLLEGE, PROGRAMMES, COURSES_BY_PROGRAMME, PROGRAMME_IMPORTANT, COURSE_META, COURSE_LABELS } from "./fcu/programmes.mjs";

export { COLLEGE, PROGRAMMES, COURSES_BY_PROGRAMME, PROGRAMME_IMPORTANT, COURSE_META, COURSE_LABELS };

const P = PROGRAMMES.find((p) => p.id === "p01");

// The platform's default programme profile (kept under its historical export name).
export const PROGRAM = {
  id: P.id,
  slug: P.slug,
  name: P.name,
  en: P.nameEn,
  code: P.code,
  years: P.yearsLabel,
  yearsEn: P.yearsEn,
  degree: P.degree,
  degreeEn: P.degreeEn,
  grade: P.grade,
  college: COLLEGE.name,
  collegeEn: COLLEGE.nameEn,
  url: P.pageUrl,
  tableUrl: P.tableUrl,
  tableSource: P.tableSource,
  tableTitle: P.tableTitle,
  gpaMin: "",
  gradCredits: P.creditRules.grad,
  creditRules: P.creditRules,
  practiceRatio: `${P.summary.practiceRatio}%`,
  intro: P.intro,
  introEn: P.introEn,
  goals: P.goals,
  requirements: P.outcomes,
  tracks: P.tracks
};

// Template for a blank course record (same shape as the editable fields).
export const D = {
  id: "", code: "", name: "", en: "",
  credits: 2, hours: 32, year: 1, term: "上學期", nature: "必修",
  majorClass: "理論課", direction: "人文類", type: "理論類",
  assessment: "考查", teacher: "建築專業學院師資",
  series: "", pre: [], core: false, abilities: [], books: [],
  desc: "", descEn: ""
};

// Default programme (p01) course list: 85 courses, 210 listed credits, 156 graduation credits.
export const COURSES = COURSES_BY_PROGRAMME.p01;

// Key courses of the default programme (editable in admin).
export const IMPORTANT_COURSES = PROGRAMME_IMPORTANT.p01 || [];
