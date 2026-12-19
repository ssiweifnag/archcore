// Guarded import of the FCU 114 architecture curriculum and owner overrides.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { COURSES, IMPORTANT_COURSES, PROGRAM } from "../data/courses.mjs";
import { RUNTIME_DIR } from "../lib/store.mjs";
import { getPool, closeDatabase } from "../lib/db/postgres.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FILE = path.join(RUNTIME_DIR, "courses.json");
const BASE = "fcu-114";
const IMPORT_ID = "fcu-114-p01";

async function readLegacy() {
  try {
    const raw = await fs.readFile(FILE);
    const value = JSON.parse(raw.toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("courses.json must contain a JSON object.");
    return { raw, value, exists: true };
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
    const raw = Buffer.from("{}");
    return { raw, value: {}, exists: false };
  }
}

function editable(record) {
  const out = { ...record };
  for (const key of ["category", "weekly", "prereq", "prereqNames", "next"]) delete out[key];
  return out;
}

function buildCourses(state) {
  const deleted = new Set(Array.isArray(state.deleted) ? state.deleted : []);
  const edits = state.edits && typeof state.edits === "object" ? state.edits : {};
  const result = [];
  for (const base of COURSES) {
    if (deleted.has(base.id)) continue;
    result.push({ ...editable(base), ...(edits[base.id] || {}), id: base.id });
  }
  for (const item of Array.isArray(state.added) ? state.added : []) {
    if (!item?.record || typeof item.record.id !== "string") continue;
    result.push({ ...item.record, id: item.record.id });
  }
  const ids = new Set(), names = new Set(), codes = new Set();
  for (const course of result) {
    if (!course.id || !course.name || !course.code) throw new Error("Every effective course must have id, name and code.");
    if (ids.has(course.id) || names.has(course.name) || codes.has(String(course.code).toLowerCase())) {
      throw new Error(`Duplicate course id/name/code detected: ${course.id} / ${course.name} / ${course.code}`);
    }
    ids.add(course.id); names.add(course.name); codes.add(String(course.code).toLowerCase());
    if (!Array.isArray(course.pre)) course.pre = [];
  }
  const byName = new Map(result.map((c) => [c.name, c.id]));
  for (const c of result) for (const name of c.pre) {
    if (!byName.has(name)) throw new Error(`Course ${c.name} references missing prerequisite: ${name}`);
    if (byName.get(name) === c.id) throw new Error(`Course ${c.name} cannot require itself.`);
  }
  return { courses: result, byName };
}

async function main() {
  const apply = process.argv.includes("--apply");
  if (apply && (process.env.ARCHCORE_DB_TARGET !== "staging" ||
      process.env.ARCHCORE_DB_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY" ||
      process.env.ARCHCORE_COURSE_IMPORT_TARGET !== "staging" ||
      process.env.ARCHCORE_COURSE_IMPORT_CONFIRM !== "I_UNDERSTAND_STAGING_ONLY" ||
      !process.env.ARCHCORE_DB_EXPECTED_NAME)) {
    throw new Error("Import blocked: explicit staging database and curriculum import confirmations are required.");
  }
  const legacy = await readLegacy();
  const checksumInput = Buffer.concat([legacy.raw, Buffer.from(JSON.stringify({ programme: PROGRAM, courses: COURSES, important: IMPORTANT_COURSES }))]);
  const checksum = crypto.createHash("sha256").update(checksumInput).digest("hex");
  const state = legacy.value.base === BASE ? legacy.value : { base: BASE, edits: {}, added: [], deleted: [], important: null, updatedAt: new Date().toISOString(), updatedBy: "migration" };
  const { courses, byName } = buildCourses(state);
  const important = Array.isArray(state.important) ? state.important : IMPORTANT_COURSES;
  const validNames = new Set(courses.map((c) => c.name));
  if (important.some((name) => !validNames.has(name))) throw new Error("Important-course list references a missing course.");
  const pool = getPool();
  const client = await pool.connect();
  try {
    const identity = await client.query("SELECT current_database() AS database");
    const database = identity.rows[0].database;
    if (apply && (database !== process.env.ARCHCORE_DB_EXPECTED_NAME || !/(staging|test|dev)/i.test(database))) {
      throw new Error("Refusing curriculum import: database name does not match the confirmed staging/test/dev target.");
    }
    const prior = await client.query("SELECT source_sha256, imported_courses FROM course_curriculum_imports WHERE id=$1", [IMPORT_ID]);
    if (prior.rowCount && prior.rows[0].source_sha256.trim() !== checksum) {
      throw new Error("A different curriculum snapshot was already imported; reconcile before retrying.");
    }
    console.log(JSON.stringify({
      database, mode: apply ? "apply" : "dry-run", source: FILE, sourceExists: legacy.exists,
      sourceSha256: checksum, curriculumBase: BASE, programme: PROGRAM.id,
      courses: courses.length, prerequisites: courses.reduce((n, c) => n + c.pre.length, 0),
      importantCourses: important.length, alreadyImported: Boolean(prior.rowCount)
    }, null, 2));
    if (!apply || prior.rowCount) return;
    await client.query("BEGIN");
    try {
      for (const c of courses) {
        await client.query(
          `INSERT INTO courses(id,title,title_en,programme_id,academic_year,credits,metadata,source_version,updated_at)
           VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,now())`,
          [c.id, c.name, c.en || c.name, PROGRAM.id, String(c.year || ""), Number(c.credits || 0), JSON.stringify(c), "archcore-fcu-114-v1"]
        );
      }
      for (const c of courses) for (const name of c.pre) {
        await client.query(
          "INSERT INTO course_prerequisites(course_id,prerequisite_course_id) VALUES($1,$2)",
          [c.id, byName.get(name)]
        );
      }
      await client.query(
        `INSERT INTO course_curriculum_state(id,programme_id,curriculum_base,important_courses,legacy_overrides)
         VALUES($1,$2,$3,$4::jsonb,$5::jsonb)`,
        [IMPORT_ID, PROGRAM.id, BASE, JSON.stringify(important), JSON.stringify(state)]
      );
      await client.query(
        "INSERT INTO course_curriculum_imports(id,source_sha256,imported_courses) VALUES($1,$2,$3)",
        [IMPORT_ID, checksum, courses.length]
      );
      await client.query("COMMIT");
      console.log(`Imported ${courses.length} courses and prerequisite links into staging PostgreSQL.`);
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }
  } finally {
    client.release();
  }
}

main().catch((err) => { console.error("[course-import] failed:", err.message); process.exitCode = 1; })
  .finally(() => closeDatabase().catch(() => {}));
