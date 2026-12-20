// PostgreSQL repository for the FCU architecture curriculum and owner overrides.
import { query, withTransaction } from "../db/postgres.mjs";

const STATE_ID = "fcu-114-p01";
const PROGRAMME_ID = "p01";

export function createCoursesRepository() {
  return Object.freeze({
    async readState() {
      const result = await query("SELECT legacy_overrides FROM course_curriculum_state WHERE id=$1", [STATE_ID]);
      return result.rowCount ? result.rows[0].legacy_overrides : null;
    },
    async importStatus() {
      const result = await query("SELECT source_sha256, imported_courses FROM course_curriculum_imports WHERE id=$1", [STATE_ID]);
      if (!result.rowCount) return null;
      return { sourceSha256: result.rows[0].source_sha256.trim(), importedCourses: result.rows[0].imported_courses };
    },
    async saveState(state, courses) {
      if (!Array.isArray(courses)) throw new TypeError("Effective curriculum courses must be an array.");
      return withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["archcore:curriculum:fcu-114-p01"]);
        await client.query(
          `INSERT INTO course_curriculum_state(id,programme_id,curriculum_base,important_courses,legacy_overrides,updated_at)
           VALUES($1,$2,$3,$4::jsonb,$5::jsonb,now())
           ON CONFLICT(id) DO UPDATE SET important_courses=EXCLUDED.important_courses,
             legacy_overrides=EXCLUDED.legacy_overrides, updated_at=now()`,
          [STATE_ID, PROGRAMME_ID, "fcu-114", JSON.stringify(state.important), JSON.stringify(state)]
        );
        await client.query(`DELETE FROM course_prerequisites WHERE course_id IN (SELECT id FROM courses WHERE programme_id=$1) OR prerequisite_course_id IN (SELECT id FROM courses WHERE programme_id=$1)`, [PROGRAMME_ID]);
        await client.query("DELETE FROM courses WHERE programme_id=$1", [PROGRAMME_ID]);
        for (const course of courses) {
          await client.query(
            `INSERT INTO courses(id,title,title_en,programme_id,academic_year,credits,metadata,source_version,updated_at)
             VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,now())`,
            [course.id, course.name, course.en || course.name, PROGRAMME_ID, String(course.year || ""), Number(course.credits || 0), JSON.stringify(course), "archcore-fcu-114-v1"]
          );
        }
        await client.query("DELETE FROM course_prerequisites WHERE course_id IN (SELECT id FROM courses WHERE programme_id=$1)", [PROGRAMME_ID]);
        for (const course of courses) {
          for (const prerequisiteName of (Array.isArray(course.pre) ? course.pre : [])) {
            const prerequisite = courses.find((item) => item.name === prerequisiteName);
            if (!prerequisite || prerequisite.id === course.id) throw new Error(`Unknown or self prerequisite course: ${prerequisiteName}`);
            await client.query("INSERT INTO course_prerequisites(course_id,prerequisite_course_id) VALUES($1,$2)", [course.id, prerequisite.id]);
          }
        }
        await client.query("UPDATE course_curriculum_imports SET imported_courses=$2 WHERE id=$1", [STATE_ID, courses.length]);
        return { saved: true, courses: courses.length };
      });
    }
  });
}
