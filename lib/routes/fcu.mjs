// Feng Chia University School of Architecture (逢甲大學建築專業學院) endpoints:
// college profile + intros, the five programmes, and the faculty directory.

import { programmeListPayload, programmeDetail, collegePayload, facultyListPayload, facultyPayload } from "../fcu.mjs";

export function registerFcu(router) {
  router.get("/api/college", () => ({ success: true, ...collegePayload() }));
  router.get("/api/programmes", () => ({ success: true, ...programmeListPayload() }));
  router.get("/api/programmes/:id", (ctx) => ({ success: true, programme: programmeDetail(ctx.params.id) }));
  router.get("/api/faculty", () => ({ success: true, ...facultyListPayload() }));
  router.get("/api/faculty/:id", (ctx) => ({ success: true, ...facultyPayload(ctx.params.id) }));
}
