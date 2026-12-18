// Admin panel: user management (list, search, disable/enable, reset password, delete).

import { addDict, t, getLang, errText } from "../i18n.js";
import { h, toast, fmtDate, fmtNum, confirmDialog, openModal } from "../ui.js";
import { get, patch, del, setToken } from "../api.js";
import { state } from "../state.js";

addDict({
  zh: {
    "ad.users.title": "使用者管理",
    "ad.users.desc": "檢視所有已註冊帳號，可停用／啟用、重設密碼（會立即登出該帳號的舊工作階段）或刪除一般使用者。管理員帳號與自己的帳號受保護，無法在此停用或刪除。",
    "ad.users.count": "{n} 位使用者",
    "ad.users.stat.total": "註冊用戶",
    "ad.users.stat.active": "今日活躍",
    "ad.users.stat.owners": "管理員",
    "ad.users.stat.disabled": "已停用",
    "ad.users.searchPh": "搜尋使用者名稱或角色…",
    "ad.users.col.user": "使用者",
    "ad.users.col.role": "角色",
    "ad.users.col.status": "狀態",
    "ad.users.col.created": "註冊時間",
    "ad.users.col.lastLogin": "最後登入",
    "ad.users.col.actions": "操作",
    "ad.users.role.owner": "管理員",
    "ad.users.role.user": "一般使用者",
    "ad.users.on": "啟用中",
    "ad.users.off": "已停用",
    "ad.users.never": "尚未登入",
    "ad.users.self": "（你）",
    "ad.users.lockedHint": "管理員帳號與自己的帳號受保護，無法在此停用或刪除。",
    "ad.users.disable": "停用",
    "ad.users.enable": "啟用",
    "ad.users.reset": "重設密碼",
    "ad.users.del": "刪除",
    "ad.users.empty": "沒有符合的使用者",
    "ad.users.disableConfirm": "確定要停用「{name}」嗎？該使用者將無法登入，現有工作階段也會立即失效。",
    "ad.users.deleteConfirm": "確定要刪除使用者「{name}」嗎？此操作無法復原。",
    "ad.users.disabledDone": "已停用使用者",
    "ad.users.enabledDone": "已重新啟用使用者",
    "ad.users.deletedDone": "已刪除使用者",
    "ad.users.pwTitle": "重設密碼：{name}",
    "ad.users.pwLabel": "新密碼（6–72 個字元）",
    "ad.users.pwHint": "重設後該使用者的舊工作階段會立即失效。",
    "ad.users.pwSubmit": "重設密碼",
    "ad.users.pwDone": "密碼已重設",
    "ad.users.pwSelfDone": "密碼已重設，並已更新你的登入權杖"
  },
  en: {
    "ad.users.title": "Users",
    "ad.users.desc": "Inspect every registered account, disable or re-enable it, reset its password (which signs out existing sessions) or delete regular users. Owner accounts and your own account are protected and cannot be disabled or deleted here.",
    "ad.users.count": "{n} user|users",
    "ad.users.stat.total": "Registered users",
    "ad.users.stat.active": "Active today",
    "ad.users.stat.owners": "Owners",
    "ad.users.stat.disabled": "Disabled",
    "ad.users.searchPh": "Search by username or role…",
    "ad.users.col.user": "User",
    "ad.users.col.role": "Role",
    "ad.users.col.status": "Status",
    "ad.users.col.created": "Joined",
    "ad.users.col.lastLogin": "Last sign-in",
    "ad.users.col.actions": "Actions",
    "ad.users.role.owner": "Owner",
    "ad.users.role.user": "User",
    "ad.users.on": "Active",
    "ad.users.off": "Disabled",
    "ad.users.never": "Never signed in",
    "ad.users.self": "(you)",
    "ad.users.lockedHint": "Owner accounts and your own account are protected and cannot be disabled or deleted here.",
    "ad.users.disable": "Disable",
    "ad.users.enable": "Enable",
    "ad.users.reset": "Reset password",
    "ad.users.del": "Delete",
    "ad.users.empty": "No matching users",
    "ad.users.disableConfirm": "Disable “{name}”? The account will no longer be able to sign in and existing sessions are revoked immediately.",
    "ad.users.deleteConfirm": "Delete the user “{name}”? This cannot be undone.",
    "ad.users.disabledDone": "User disabled",
    "ad.users.enabledDone": "User re-enabled",
    "ad.users.deletedDone": "User deleted",
    "ad.users.pwTitle": "Reset password: {name}",
    "ad.users.pwLabel": "New password (6–72 characters)",
    "ad.users.pwHint": "Existing sessions for this user are revoked immediately after the reset.",
    "ad.users.pwSubmit": "Reset password",
    "ad.users.pwDone": "Password reset",
    "ad.users.pwSelfDone": "Password reset — your session token has been refreshed"
  }
});

export function loadUsers(st) {
  return get("/api/admin/users").then((d) => {
    st.users = d.items || [];
    st.userStats = d.stats || {};
  });
}

function statTile(label, value) {
  return h("div", { class: "kpi card card-pad" },
    h("span", { class: "kpi-label" }, label),
    h("b", { class: "kpi-value" }, fmtNum(value || 0)));
}

export function createUsersPanel(ctx) {
  const { st } = ctx;
  if (st.userQuery === undefined) st.userQuery = "";
  const myId = state.user && state.user.id;

  async function toggleDisabled(u) {
    const disabling = !u.disabled;
    if (disabling) {
      const ok = await confirmDialog({
        title: t("ad.users.disable"),
        message: t("ad.users.disableConfirm", { name: u.username }),
        okLabel: t("ad.users.disable"), cancelLabel: t("common.cancel"), danger: true
      });
      if (!ok || ctx.isDisposed()) return;
    }
    try {
      await patch(`/api/admin/users/${encodeURIComponent(u.id)}/disable`, { disabled: disabling });
      if (ctx.isDisposed()) return;
      toast(t(disabling ? "ad.users.disabledDone" : "ad.users.enabledDone"), "ok", 2000);
      await ctx.refresh();
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3600);
    }
  }

  function openReset(u) {
    const input = h("input", {
      class: "input", type: "password", autocomplete: "new-password",
      maxlength: "72", placeholder: t("ad.users.pwLabel")
    });
    const errLine = h("div", { class: "tiny", style: "color:var(--danger); min-height:1.2em" });
    let modal;
    async function submit() {
      const pw = input.value;
      if (pw.length < 6 || pw.length > 72) {
        errLine.textContent = t("ad.users.pwHint");
        input.focus();
        return;
      }
      try {
        const res = await patch(`/api/admin/users/${encodeURIComponent(u.id)}/password`, { password: pw });
        if (res.token) setToken(res.token);
        modal.close();
        if (ctx.isDisposed()) return;
        toast(t(res.token ? "ad.users.pwSelfDone" : "ad.users.pwDone"), "ok", 2400);
        await ctx.refresh();
      } catch (err) {
        errLine.textContent = errText(err);
      }
    }
    modal = openModal({
      title: t("ad.users.pwTitle", { name: u.username }),
      body: h("div", { class: "admin-form" },
        h("label", { class: "field" },
          h("span", { class: "label" }, t("ad.users.pwLabel")),
          input,
          h("span", { class: "hint" }, t("ad.users.pwHint"))),
        errLine),
      footer: [
        h("button", { type: "button", class: "btn btn-ghost", onClick: () => modal.close() }, t("common.cancel")),
        h("button", { type: "button", class: "btn btn-primary", onClick: submit }, t("ad.users.pwSubmit"))
      ]
    });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } });
  }

  async function remove(u) {
    const ok = await confirmDialog({
      title: t("ad.users.del"),
      message: t("ad.users.deleteConfirm", { name: u.username }),
      okLabel: t("ad.users.del"), cancelLabel: t("common.cancel"), danger: true
    });
    if (!ok || ctx.isDisposed()) return;
    try {
      await del(`/api/admin/users/${encodeURIComponent(u.id)}`);
      if (ctx.isDisposed()) return;
      toast(t("ad.users.deletedDone"), "ok", 2000);
      await ctx.refresh();
    } catch (err) {
      if (!ctx.isDisposed()) toast(errText(err), "err", 3600);
    }
  }

  function row(u) {
    const isSelf = u.id === myId;
    const locked = u.role === "owner" || isSelf;
    const lockedTitle = locked ? t("ad.users.lockedHint") : "";
    return h("tr", null,
      h("td", null,
        h("b", null, u.username),
        isSelf ? h("span", { class: "tiny muted" }, ` ${t("ad.users.self")}`) : null),
      h("td", null, h("span", { class: `badge ${u.role === "owner" ? "badge-gold" : "badge-info"}` }, t(`ad.users.role.${u.role}`))),
      h("td", null, h("span", { class: `badge ${u.disabled ? "badge-danger" : "badge-ok"}` }, t(u.disabled ? "ad.users.off" : "ad.users.on"))),
      h("td", { class: "tiny muted" }, fmtDate(u.createdAt, getLang())),
      h("td", { class: "tiny muted" }, u.lastLoginAt ? fmtDate(u.lastLoginAt, getLang()) : t("ad.users.never")),
      h("td", null, h("div", { class: "link-actions" },
        h("button", { type: "button", class: "btn btn-sm btn-outline", disabled: locked, title: lockedTitle, onClick: () => toggleDisabled(u) }, t(u.disabled ? "ad.users.enable" : "ad.users.disable")),
        h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => openReset(u) }, t("ad.users.reset")),
        h("button", { type: "button", class: "btn btn-sm btn-danger-soft", disabled: locked, title: lockedTitle, onClick: () => remove(u) }, t("ad.users.del")))));
  }

  return {
    render() {
      const items = st.users || [];
      const stats = st.userStats || {};
      const tbody = h("tbody", null);
      const countEl = h("span", { class: "badge badge-info" });
      function draw() {
        const q = (st.userQuery || "").trim().toLowerCase();
        const list = items.filter((u) => !q || u.username.toLowerCase().includes(q) || String(u.role || "").toLowerCase().includes(q));
        countEl.textContent = t("ad.users.count", { n: list.length });
        if (list.length) tbody.replaceChildren(...list.map(row));
        else tbody.replaceChildren(h("tr", null, h("td", { colspan: "6", class: "tiny muted" }, t("ad.users.empty"))));
      }
      const search = h("input", {
        class: "input input-sm", type: "search", placeholder: t("ad.users.searchPh"), value: st.userQuery || "",
        onInput: (e) => { st.userQuery = e.target.value; draw(); }
      });
      draw();
      return h("div", { class: "admin-stack" },
        h("section", { class: "card card-pad" },
          h("div", { class: "auto-head" },
            h("div", null,
              h("h2", { class: "panel-title mb-0" }, t("ad.users.title")),
              h("p", { class: "tiny muted auto-desc" }, t("ad.users.desc"))),
            h("span", { class: "badge badge-info" }, t("ad.users.count", { n: items.length }))),
          h("div", { class: "kpi-grid" },
            statTile(t("ad.users.stat.total"), stats.total),
            statTile(t("ad.users.stat.active"), stats.activeToday),
            statTile(t("ad.users.stat.owners"), stats.owners),
            statTile(t("ad.users.stat.disabled"), stats.disabled)),
          h("div", { class: "admin-toolbar" }, search, h("span", { class: "grow" }), countEl),
          h("div", { class: "table-wrap" },
            h("table", { class: "data" },
              h("thead", null, h("tr", null,
                ["user", "role", "status", "created", "lastLogin", "actions"].map((k) => h("th", null, t(`ad.users.col.${k}`))))),
              tbody))));
    }
  };
}
