// Admin module: editable curriculum for ArchWeave (知築經緯).
// Owner changes apply immediately to /api/courses, the knowledge graph and the
// curriculum Q&A, and persist in <ARCHCORE_DATA_DIR>/courses.json.

import { readJson } from "../http.mjs";
import { requireOwnerRuntime } from "../auth-runtime.mjs";
import { coursesAdminView, addCourse, updateCourse, removeCourse, setImportantCourses, resetCourses, exportCurriculum, replaceCurriculum } from "../courses-overrides.mjs";

export const coursesModule = {
  id: "courses",
  title: { zh: "知築經緯課程", en: "Curriculum" },
  description: {
    zh: "編輯知築經緯的課程內容：新增、修改、刪除課程，調整重要課程清單，或一鍵還原內建培養方案。",
    en: "Edit ArchWeave curriculum content: add, update and delete courses, curate the key-course list, or restore the built-in programme."
  },
  register(router) {
    router.get("/api/admin/courses", async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      return { success: true, ...coursesAdminView() };
    });

    router.get("/api/admin/courses/export", async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      return { success: true, export: exportCurriculum() };
    });

    router.post("/api/admin/courses", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const body = await readJson(ctx.req);
      const out = await addCourse(body, { by: owner.username });
      return { success: true, id: out.id, course: out.course, view: coursesAdminView() };
    });

    // Specific routes before the parameterised :id routes.
    router.post("/api/admin/courses/import", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const body = await readJson(ctx.req);
      const out = await replaceCurriculum(body, { by: owner.username });
      return { success: true, imported: out.count, view: coursesAdminView() };
    });

    router.post("/api/admin/courses/important", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const body = await readJson(ctx.req);
      await setImportantCourses(body && body.names, { by: owner.username });
      return { success: true, view: coursesAdminView() };
    });

    router.post("/api/admin/courses/reset", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      await resetCourses({ by: owner.username });
      return { success: true, view: coursesAdminView() };
    });

    router.patch("/api/admin/courses/:id", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const body = await readJson(ctx.req);
      const out = await updateCourse(ctx.params.id, body, { by: owner.username });
      return { success: true, id: out.id, course: out.course, view: coursesAdminView() };
    });

    router.delete("/api/admin/courses/:id", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const out = await removeCourse(ctx.params.id, { by: owner.username });
      return { success: true, id: out.id, name: out.name, view: coursesAdminView() };
    });
  }
};
