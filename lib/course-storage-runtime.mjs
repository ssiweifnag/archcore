// Storage boundary for the owner-editable FCU curriculum.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { load, set, RUNTIME_DIR } from "./store.mjs";
import { COURSES, IMPORTANT_COURSES, PROGRAM } from "../data/courses.mjs";

const driver = () => String(process.env.ARCHCORE_STORAGE_DRIVER || "json").trim().toLowerCase();
let pg;
async function repository() {
  if (!pg) {
    const { createCoursesRepository } = await import("./repositories/courses-postgres.mjs");
    pg = createCoursesRepository();
  }
  return pg;
}

export async function readCourseState() {
  if (driver() === "json") return load("courses", {});
  if (driver() !== "postgres") throw new Error(`Unsupported ARCHCORE_STORAGE_DRIVER: ${driver()}`);
  const repo = await repository();
  return (await repo.readState()) || {};
}

export async function saveCourseState(state, effectiveCourses) {
  if (driver() === "json") { set("courses", state); return state; }
  if (driver() !== "postgres") throw new Error(`Unsupported ARCHCORE_STORAGE_DRIVER: ${driver()}`);
  await (await repository()).saveState(state, effectiveCourses);
  return state;
}

export async function assertPostgresCoursesReady() {
  if (driver() !== "postgres") return { ok: true, driver: driver() };
  const file = path.join(RUNTIME_DIR, "courses.json");
  const exists = fs.existsSync(file);
  const raw = exists ? fs.readFileSync(file) : Buffer.from("{}");
  const checksumInput = Buffer.concat([
    raw,
    Buffer.from(JSON.stringify({ programme: PROGRAM, courses: COURSES, important: IMPORTANT_COURSES }))
  ]);
  const sha = crypto.createHash("sha256").update(checksumInput).digest("hex");
  const status = await (await repository()).importStatus();
  if (!status) throw new Error("[storage] PostgreSQL mode requires a guarded import of courses.json and a guarded import of the FCU p01 curriculum before startup.");
  if (status.sourceSha256 !== sha) throw new Error("[storage] courses.json changed after import, or the built-in curriculum changed; re-run curriculum reconciliation before PostgreSQL startup.");
  return { ok: true, driver: "postgres", legacyFile: exists, imported: true, importedCourses: status.importedCourses };
}
