import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { query, closeDatabase } from "../lib/db/postgres.mjs";
import { COURSES, IMPORTANT_COURSES, PROGRAM } from "../data/courses.mjs";

const expected = process.env.ARCHCORE_DB_EXPECTED_NAME;
if (process.env.ARCHCORE_DB_TARGET !== "staging" ||
    process.env.ARCHCORE_DB_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY" ||
    !expected || !/(staging|test|dev)/i.test(expected)) {
  throw new Error("Curriculum PostgreSQL test requires explicit staging/test database confirmation.");
}
const identity = await query("SELECT current_database() AS database");
if (identity.rows[0].database !== expected) throw new Error("Unexpected database target.");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "archcore-course-pg-"));
process.env.ARCHCORE_DATA_DIR = dir;
process.env.ARCHCORE_STORAGE_DRIVER = "postgres";
const state = { base: "fcu-114", edits: {}, added: [], deleted: [], important: null, updatedAt: new Date().toISOString(), updatedBy: "ci" };
const raw = Buffer.from(JSON.stringify(state));
try {
  fs.writeFileSync(path.join(dir, "courses.json"), raw);
  const storage = await import("../lib/course-storage-runtime.mjs");
  await assert.rejects(() => storage.assertPostgresCoursesReady(), (err) => err.message.includes("guarded import") && err.message.includes("courses.json") && err.message.includes("FCU p01 curriculum"));
  const checksumInput = Buffer.concat([raw, Buffer.from(JSON.stringify({ programme: PROGRAM, courses: COURSES, important: IMPORTANT_COURSES }))]);
  const sha = crypto.createHash("sha256").update(checksumInput).digest("hex");
  await query("INSERT INTO course_curriculum_state(id,programme_id,curriculum_base,important_courses,legacy_overrides) VALUES($1,$2,$3,$4::jsonb,$5::jsonb)",
    ["fcu-114-p01", "p01", "fcu-114", "null", JSON.stringify(state)]);
  await query("INSERT INTO course_curriculum_imports(id,source_sha256,imported_courses) VALUES($1,$2,0)", ["fcu-114-p01", sha]);
  assert.equal((await storage.assertPostgresCoursesReady()).imported, true);

  const courses = await import("../lib/courses-overrides.mjs");
  const init = await courses.initCourses();
  assert.ok(init.total > 0);
  await courses.setImportantCourses([courses.getCourses()[0].name], { by: "ci" });

  const makeCourse = (i) => ({
    code: "CI-PG-" + i, name: "CI PostgreSQL " + i, en: "CI PostgreSQL " + i,
    credits: 2, hours: 32, year: 1, term: "上學期", nature: "必修",
    majorClass: "理論課", direction: "人文類", type: "理論類", assessment: "考查", pre: []
  });
  const added = await courses.addCourse(makeCourse("one"), { by: "ci" });
  assert.equal(added.course.name, "CI PostgreSQL one");
  const row = await query("SELECT metadata->>'name' AS name FROM courses WHERE id=$1", [added.id]);
  assert.equal(row.rows[0].name, added.course.name);
  await courses.updateCourse(added.id, { teacher: "CI instructor" }, { by: "ci" });
  assert.equal(courses.getCourses().find((item) => item.id === added.id).teacher, "CI instructor");

  const concurrent = await Promise.all([0, 1, 2, 3].map((i) => courses.addCourse(makeCourse("batch-" + i), { by: "ci" })));
  assert.equal(new Set(concurrent.map((item) => item.id)).size, 4);
  for (const item of concurrent) await courses.removeCourse(item.id, { by: "ci" });
  await courses.removeCourse(added.id, { by: "ci" });
  assert.equal((await query("SELECT id FROM courses WHERE id=$1", [added.id])).rowCount, 0);

  fs.writeFileSync(path.join(dir, "courses.json"), Buffer.from(JSON.stringify({ ...state, changed: true })));
  await assert.rejects(() => storage.assertPostgresCoursesReady(), /courses.json changed after import/);
  console.log("[courses-postgres-runtime] guarded import, normalized persistence, CRUD and concurrent admin writes passed");
} finally {
  await query("DELETE FROM course_prerequisites WHERE course_id IN (SELECT id FROM courses WHERE programme_id='p01') OR prerequisite_course_id IN (SELECT id FROM courses WHERE programme_id='p01')");
  await query("DELETE FROM courses WHERE programme_id='p01'");
  await query("DELETE FROM course_curriculum_imports WHERE id='fcu-114-p01'");
  await query("DELETE FROM course_curriculum_state WHERE id='fcu-114-p01'");
  fs.rmSync(dir, { recursive: true, force: true });
  await closeDatabase();
}
