// Storage boundary for the owner-editable FCU curriculum.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { load, set, RUNTIME_DIR } from "./store.mjs";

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
  if (!fs.existsSync(file)) return { ok: true, driver: "postgres", legacyFile: false };
  const raw = fs.readFileSync(file);
  const sha = crypto.createHash("sha256").update(raw).digest("hex");
  const status = await (await repository()).importStatus();
  if (!status) throw new Error(`[storage] PostgreSQL mode requires guarded import of courses.json because ${file} exists.`);
  if (status.sourceSha256 !== sha) throw new Error("[storage] courses.json changed after import; re-run curriculum reconciliation before PostgreSQL startup.");
  return { ok: true, driver: "postgres", legacyFile: true, imported: true, importedCourses: status.importedCourses };
}
