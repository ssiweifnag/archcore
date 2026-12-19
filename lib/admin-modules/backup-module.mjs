// Admin module: backup & restore — stored snapshots in <ARCHCORE_DATA_DIR>/backups/.
// settings.json (API keys) is never included or overwritten. Every action is audited.

import { readJson } from "../http.mjs";
import { requireOwnerRuntime } from "../auth-runtime.mjs";
import { log } from "../log.mjs";
import {
  BACKUP_LIMITS, listBackups, createBackup, downloadBackup, getBackupBundle,
  restoreBundle, deleteBackup
} from "../backup.mjs";

export const backupModule = {
  id: "backup",
  title: { zh: "備份與還原", en: "Backup & restore" },
  description: {
    zh: "建立、下載、刪除與還原執行期資料快照（使用者、回饋、指標、歷史、自訂案例、課程、連結等）。settings.json 與 API 金鑰永遠不會被備份或覆蓋；每次還原前會自動建立安全快照，最多保留 50 份。",
    en: "Create, download, delete and restore runtime-data snapshots (users, feedback, metrics, history, custom cases, courses, links, …). settings.json and API keys are never backed up or overwritten; every restore takes a safety snapshot first, and the newest 50 backups are kept."
  },
  register(router) {
    router.get("/api/admin/backups", async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      return { success: true, ...listBackups(), limits: BACKUP_LIMITS };
    });

    router.post("/api/admin/backups", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const body = await readJson(ctx.req);
      const item = await createBackup({ by: owner.username, kind: "manual", note: body.note });
      log.info("audit", `backup created: ${item.id}`, { by: owner.username, stores: item.stores.length, size: item.size });
      return { success: true, item, ...listBackups(), limits: BACKUP_LIMITS };
    });

    // Restore from an uploaded bundle (the body is the backup JSON itself).
    router.post("/api/admin/backups/import", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const body = await readJson(ctx.req, BACKUP_LIMITS.maxImportBytes);
      const result = await restoreBundle(body, { by: owner.username, source: "upload" });
      log.info("audit", `backup imported: ${result.restored.join(", ")}`, { by: owner.username, restartRequired: result.restartRequired, safetyBackupId: result.safetyBackupId });
      return { success: true, ...result, ...listBackups(), limits: BACKUP_LIMITS };
    });

    router.get("/api/admin/backups/:id/download", async (ctx) => {
      await requireOwnerRuntime(ctx.req);
      const { fileName, buffer } = downloadBackup(ctx.params.id);
      const res = ctx.res;
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": buffer.length,
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store"
      });
      res.end(buffer);
      return undefined;
    });

    router.post("/api/admin/backups/:id/restore", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const bundle = getBackupBundle(ctx.params.id);
      const result = await restoreBundle(bundle, { by: owner.username, source: ctx.params.id });
      log.info("audit", `backup restored: ${ctx.params.id}`, { by: owner.username, restored: result.restored, restartRequired: result.restartRequired, safetyBackupId: result.safetyBackupId });
      return { success: true, ...result, ...listBackups(), limits: BACKUP_LIMITS };
    });

    router.delete("/api/admin/backups/:id", async (ctx) => {
      const owner = await requireOwnerRuntime(ctx.req);
      const result = deleteBackup(ctx.params.id);
      log.info("audit", `backup deleted: ${result.id}`, { by: owner.username });
      return { success: true, id: result.id, ...listBackups(), limits: BACKUP_LIMITS };
    });
  }
};
