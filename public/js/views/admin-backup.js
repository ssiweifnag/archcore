// Admin panel: backup & restore (stored snapshots under <RUNTIME_DIR>/backups + bundle import).
// API keys (settings.json) are never part of a backup; restores always take an automatic
// pre-restore safety snapshot first.

import { addDict, t, getLang, errText, colon } from "../i18n.js";
import { h, toast, fmtDate, fmtNum, confirmDialog } from "../ui.js";
import { get, post, del, getToken } from "../api.js";

addDict({
  zh: {
    "ad.backup.title": "備份與還原",
    "ad.backup.desc": "建立與管理資料快照（使用者帳號、連結、課程、自訂案例、回饋、指標等）。備份檔儲存在伺服器資料目錄的 backups 資料夾，最多保留 50 份。",
    "ad.backup.excludeNote": "API 金鑰與其他機密設定（settings.json）不會納入備份，還原時也不會被覆蓋。備份檔含有帳號密碼雜湊，請妥善保管。",
    "ad.backup.importRestartNote": "還原自訂案例或自動案例後需要重新啟動伺服器才會生效。",
    "ad.backup.createTitle": "建立新備份",
    "ad.backup.noteLabel": "備註（選填，最多 200 字）",
    "ad.backup.notePh": "例如：更新課程資料前",
    "ad.backup.create": "立即備份",
    "ad.backup.created": "已建立備份",
    "ad.backup.listTitle": "備份清單（{n}）",
    "ad.backup.statsLabel": "共 {n} 份 · 佔用 {size} · 上限 {max} 份",
    "ad.backup.empty": "尚未建立任何備份",
    "ad.backup.kind.manual": "手動",
    "ad.backup.kind.pre": "還原前自動快照",
    "ad.backup.kind.invalid": "檔案異常",
    "ad.backup.noNote": "（無備註）",
    "ad.backup.storesLabel": "包含資料",
    "ad.backup.by": "由 {name} 建立",
    "ad.backup.download": "下載",
    "ad.backup.restore": "還原",
    "ad.backup.del": "刪除",
    "ad.backup.downloadErr": "下載失敗",
    "ad.backup.restoreConfirm": "確定要還原 {time} 的這份備份嗎？備份中包含的資料會被覆蓋，還原前系統會自動建立一份「還原前快照」。",
    "ad.backup.restored": "已還原 {n} 項資料",
    "ad.backup.restartNote": "部分還原的資料（自訂案例／自動案例）需要重新啟動伺服器才會生效。",
    "ad.backup.deleted": "已刪除備份",
    "ad.backup.deleteConfirm": "確定要刪除 {time} 的這份備份嗎？此操作無法復原。",
    "ad.backup.importTitle": "從備份檔還原",
    "ad.backup.importDesc": "上傳先前下載的備份檔（JSON，最大 5 MB）即可還原。系統會先驗證格式，並自動建立還原前快照。",
    "ad.backup.importChoose": "選擇備份檔",
    "ad.backup.importDo": "上傳並還原",
    "ad.backup.chooseFile": "請先選擇備份檔",
    "ad.backup.tooBig": "備份檔超過大小上限（5 MB）",
    "ad.backup.badJson": "無法解析備份檔：不是有效的 JSON 備份",
    "ad.backup.importConfirm": "確定要從「{file}」還原嗎？檔案中包含 {n} 項資料，還原前系統會自動建立一份快照。",
    "ad.backup.importing": "還原中…"
  },
  en: {
    "ad.backup.title": "Backup & restore",
    "ad.backup.desc": "Create and manage data snapshots (user accounts, links, courses, custom cases, feedback, metrics …). Backup files live in the backups folder of the server data directory; the newest 50 are kept.",
    "ad.backup.excludeNote": "API keys and other secret settings (settings.json) are never included in a backup and are never overwritten by a restore. Backup files contain account password hashes — store them safely.",
    "ad.backup.importRestartNote": "Restoring custom cases or auto cases takes effect only after the server is restarted.",
    "ad.backup.createTitle": "Create a new backup",
    "ad.backup.noteLabel": "Note (optional, up to 200 characters)",
    "ad.backup.notePh": "e.g. before updating course data",
    "ad.backup.create": "Back up now",
    "ad.backup.created": "Backup created",
    "ad.backup.listTitle": "Backups ({n})",
    "ad.backup.statsLabel": "{n} backup|backups · {size} used · limit {max}",
    "ad.backup.empty": "No backups yet",
    "ad.backup.kind.manual": "Manual",
    "ad.backup.kind.pre": "Auto pre-restore snapshot",
    "ad.backup.kind.invalid": "Unreadable file",
    "ad.backup.noNote": "(no note)",
    "ad.backup.storesLabel": "Contains",
    "ad.backup.by": "created by {name}",
    "ad.backup.download": "Download",
    "ad.backup.restore": "Restore",
    "ad.backup.del": "Delete",
    "ad.backup.downloadErr": "Download failed",
    "ad.backup.restoreConfirm": "Restore the backup from {time}? The data it contains will be overwritten. A “pre-restore snapshot” is created automatically first.",
    "ad.backup.restored": "Restored {n} data store|data stores",
    "ad.backup.restartNote": "Some restored stores (custom cases / auto cases) take effect only after the server is restarted.",
    "ad.backup.deleted": "Backup deleted",
    "ad.backup.deleteConfirm": "Delete the backup from {time}? This cannot be undone.",
    "ad.backup.importTitle": "Restore from a backup file",
    "ad.backup.importDesc": "Upload a previously downloaded backup file (JSON, up to 5 MB) to restore it. The format is validated first and a pre-restore snapshot is created automatically.",
    "ad.backup.importChoose": "Choose backup file",
    "ad.backup.importDo": "Upload & restore",
    "ad.backup.chooseFile": "Choose a backup file first",
    "ad.backup.tooBig": "Backup file exceeds the size limit (5 MB)",
    "ad.backup.badJson": "Could not parse the file: not a valid JSON backup",
    "ad.backup.importConfirm": "Restore from “{file}”? It contains {n} data store|data stores; a snapshot is created automatically before restoring.",
    "ad.backup.importing": "Restoring…"
  }
});

const FALLBACK_MAX_IMPORT = 5 * 1024 * 1024;

export function loadBackups(st) {
  if (st.backupNote === undefined) st.backupNote = "";
  if (st.backupNotice === undefined) st.backupNotice = "";
  return get("/api/admin/backups").then((d) => {
    st.backups = d.items || [];
    st.backupStats = d.stats || {};
    st.backupLimits = d.limits || {};
  });
}

function fmtBytes(n) {
  const b = Number(n) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

export function createBackupPanel(ctx) {
  const { st } = ctx;
  const limits = st.backupLimits || {};

  function applyList(res) {
    st.backups = res.items || [];
    st.backupStats = res.stats || {};
    if (res.limits) st.backupLimits = res.limits;
  }

  function kindBadge(item) {
    if (item.invalid) return h("span", { class: "badge badge-danger" }, t("ad.backup.kind.invalid"));
    if (item.kind === "manual") return h("span", { class: "badge badge-info" }, t("ad.backup.kind.manual"));
    if (item.kind === "pre-restore") return h("span", { class: "badge badge-warn" }, t("ad.backup.kind.pre"));
    return h("span", { class: "badge" }, item.kind || "—");
  }

  async function create(ev) {
    ev.preventDefault();
    if (st.backupBusy) return;
    st.backupBusy = true;
    ctx.rerender();
    try {
      const res = await post("/api/admin/backups", { note: (st.backupNote || "").trim() });
      if (ctx.isDisposed()) return;
      applyList(res);
      st.backupNote = "";
      st.backupNotice = "";
      toast(t("ad.backup.created"), "ok", 2200);
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3600);
    } finally {
      st.backupBusy = false;
      ctx.rerender();
    }
  }

  async function download(item) {
    try {
      const res = await fetch(`/api/admin/backups/${encodeURIComponent(item.id)}/download`, {
        headers: { Authorization: "Bearer " + getToken() }
      });
      if (!res.ok) {
        let msg = res.statusText || `HTTP ${res.status}`;
        try {
          const data = await res.json();
          msg = data.message || data.error || msg;
        } catch { /* non-JSON error body */ }
        throw new Error(`${t("ad.backup.downloadErr")}: ${msg}`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${item.id}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) {
      if (!ctx.isDisposed()) toast((err && err.message) || String(err), "err", 3600);
    }
  }

  async function restore(item) {
    const ok = await confirmDialog({
      title: t("ad.backup.restore"),
      message: t("ad.backup.restoreConfirm", { time: fmtDate(item.createdAt, getLang()) }),
      okLabel: t("ad.backup.restore"), cancelLabel: t("common.cancel"), danger: true
    });
    if (!ok || ctx.isDisposed()) return;
    try {
      const res = await post(`/api/admin/backups/${encodeURIComponent(item.id)}/restore`, {});
      if (ctx.isDisposed()) return;
      applyList(res);
      st.backupNotice = res.restartRequired ? t("ad.backup.restartNote") : "";
      toast(t("ad.backup.restored", { n: fmtNum((res.restored || []).length) }), "ok", 3000);
      await ctx.refresh();
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3600);
    }
  }

  async function remove(item) {
    const ok = await confirmDialog({
      title: t("ad.backup.del"),
      message: t("ad.backup.deleteConfirm", { time: fmtDate(item.createdAt, getLang()) }),
      okLabel: t("ad.backup.del"), cancelLabel: t("common.cancel"), danger: true
    });
    if (!ok || ctx.isDisposed()) return;
    try {
      const res = await del(`/api/admin/backups/${encodeURIComponent(item.id)}`);
      if (ctx.isDisposed()) return;
      applyList(res);
      toast(t("ad.backup.deleted"), "ok", 2000);
      ctx.rerender();
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3400);
    }
  }

  async function importFromFile(fileInput) {
    const file = fileInput && fileInput.files && fileInput.files[0];
    if (!file) { toast(t("ad.backup.chooseFile"), "err", 2600); return; }
    const maxBytes = limits.maxImportBytes || FALLBACK_MAX_IMPORT;
    if (file.size > maxBytes) { toast(t("ad.backup.tooBig"), "err", 3000); return; }
    let bundle;
    try {
      bundle = JSON.parse(await file.text());
    } catch {
      if (!ctx.isDisposed()) toast(t("ad.backup.badJson"), "err", 3000);
      return;
    }
    if (!bundle || typeof bundle !== "object" || Array.isArray(bundle)) {
      toast(t("ad.backup.badJson"), "err", 3000);
      return;
    }
    const storeCount = bundle.stores && typeof bundle.stores === "object" ? Object.keys(bundle.stores).length : 0;
    const ok = await confirmDialog({
      title: t("ad.backup.importTitle"),
      message: t("ad.backup.importConfirm", { file: file.name, n: fmtNum(storeCount) }),
      okLabel: t("ad.backup.importDo"), cancelLabel: t("common.cancel"), danger: true
    });
    if (!ok || ctx.isDisposed()) return;
    try {
      const res = await post("/api/admin/backups/import", bundle);
      if (ctx.isDisposed()) return;
      applyList(res);
      st.backupNotice = res.restartRequired ? t("ad.backup.restartNote") : "";
      toast(t("ad.backup.restored", { n: fmtNum((res.restored || []).length) }), "ok", 3000);
      await ctx.refresh();
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3600);
    }
  }

  function renderItem(item) {
    const stores = item.stores || [];
    return h("li", { class: "link-item" },
      h("div", { class: "link-main" },
        h("div", { class: "link-head" },
          kindBadge(item),
          h("b", { class: "link-title mono" }, item.id),
          h("span", { class: "tiny muted" }, fmtDate(item.createdAt, getLang())),
          h("span", { class: "tiny muted mono" }, fmtBytes(item.size)),
          item.createdBy ? h("span", { class: "tiny muted" }, t("ad.backup.by", { name: item.createdBy })) : null),
        item.note ? h("p", { class: "tiny link-desc" }, item.note) : h("p", { class: "tiny muted link-desc" }, t("ad.backup.noNote")),
        h("div", { class: "tiny muted" },
          h("span", null, `${t("ad.backup.storesLabel")}${colon()}`),
          h("span", { class: "mono" }, stores.length ? stores.join(", ") : "—"))),
      h("div", { class: "link-actions" },
        h("button", { type: "button", class: "btn btn-sm btn-outline", disabled: Boolean(item.invalid), onClick: () => download(item) }, t("ad.backup.download")),
        h("button", { type: "button", class: "btn btn-sm btn-outline", disabled: Boolean(item.invalid), onClick: () => restore(item) }, t("ad.backup.restore")),
        h("button", { type: "button", class: "btn btn-sm btn-danger-soft", onClick: () => remove(item) }, t("ad.backup.del"))));
  }

  return {
    render() {
      const items = st.backups || [];
      const stats = st.backupStats || {};
      const maxNote = limits.maxNote || 200;
      const fileInput = h("input", { type: "file", accept: ".json,application/json", class: "input input-sm" });
      return h("div", { class: "admin-stack" },
        st.backupNotice ? h("div", { class: "alert alert-warn", role: "status" }, st.backupNotice) : null,
        h("section", { class: "card card-pad" },
          h("div", { class: "auto-head" },
            h("div", null,
              h("h2", { class: "panel-title mb-0" }, t("ad.backup.title")),
              h("p", { class: "tiny muted auto-desc" }, t("ad.backup.desc")))),
          h("form", { class: "admin-form", onSubmit: create, novalidate: true },
            h("div", { class: "admin-form-grid" },
              h("label", { class: "field" },
                h("span", { class: "label" }, t("ad.backup.noteLabel")),
                h("input", {
                  class: "input", type: "text", maxlength: String(maxNote), placeholder: t("ad.backup.notePh"),
                  value: st.backupNote || "", onInput: (e) => { st.backupNote = e.target.value; }
                }))),
            h("div", { class: "admin-form-actions" },
              h("button", { type: "submit", class: "btn btn-primary", disabled: Boolean(st.backupBusy) }, t("ad.backup.create")))),
          h("p", { class: "tiny muted auto-every" }, t("ad.backup.excludeNote"))),
        h("section", { class: "card card-pad" },
          h("div", { class: "auto-head" },
            h("h2", { class: "panel-title mb-0" }, t("ad.backup.listTitle", { n: fmtNum(items.length) })),
            h("span", { class: "tiny muted" }, t("ad.backup.statsLabel", {
              n: fmtNum(stats.count ?? items.length),
              size: fmtBytes(stats.totalBytes || 0),
              max: fmtNum(stats.maxBackups || limits.maxBackups || 50)
            }))),
          items.length
            ? h("ul", { class: "link-list" }, items.map(renderItem))
            : h("div", { class: "empty-soft" }, t("ad.backup.empty"))),
        h("section", { class: "card card-pad" },
          h("h2", { class: "panel-title" }, t("ad.backup.importTitle")),
          h("p", { class: "tiny muted" }, t("ad.backup.importDesc")),
          h("div", { class: "admin-toolbar" },
            fileInput,
            h("button", { type: "button", class: "btn btn-outline", onClick: () => importFromFile(fileInput) }, t("ad.backup.importDo"))),
          h("p", { class: "tiny muted auto-every" }, t("ad.backup.importRestartNote"))));
    }
  };
}
