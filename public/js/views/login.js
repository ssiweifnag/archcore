// Login / register page with tabs. Supports ?tab=register and ?next=/path.

import { addDict, t, pick, getLang, errText } from "../i18n.js";
import { h, toast } from "../ui.js";
import { post } from "../api.js";
import { state, setSession } from "../state.js";
import { route, navigate, buildHash } from "../router.js";

addDict({
  zh: {
    "login.tab.login": "登入",
    "login.tab.register": "註冊",
    "login.kicker": "ACCOUNT",
    "login.h1.login": "歡迎回來",
    "login.h1.register": "建立帳號",
    "login.lead.login": "登入後即可使用知築經緯、時空鑑築與繪真見築的全部功能。",
    "login.lead.register": "註冊即贈 200 積分，可用於 AI 問答、檢索總結與智能策劃。",
    "login.username": "使用者名稱",
    "login.username.hint": "3–24 個字元，可使用英文字母、數字、底線與連字號。",
    "login.username.ph": "例如 arch_student",
    "login.password": "密碼",
    "login.password.hint": "至少 8 個字元。",
    "login.password.ph": "請輸入密碼",
    "login.confirm": "確認密碼",
    "login.confirm.ph": "再輸入一次密碼",
    "login.submit.login": "登入",
    "login.submit.register": "註冊並登入",
    "login.busy": "處理中…",
    "login.switch.toRegister": "還沒有帳號？立即註冊",
    "login.switch.toLogin": "已有帳號？前往登入",
    "login.gift": "註冊即贈 200 積分",
    "login.err.mismatch": "兩次輸入的密碼不一致",
    "login.err.short": "密碼至少需要 8 個字元",
    "login.err.username": "使用者名稱需為 3–24 個字元，僅限英文字母、數字、底線與連字號",
    "login.welcome": "登入成功，歡迎",
    "login.registered": "註冊成功，已獲得 200 積分",
    "login.rule1": "註冊即贈 200 積分，使用各項 AI 功能時依價格扣點",
    "login.rule2": "積分用於 AI 問答（1）、檢索總結（2）、策劃書生成（10）等；餘額不足時可洽管理員發放",
    "login.rule3": "密碼以 scrypt 雜湊保存，平台不會儲存明文"
  },
  en: {
    "login.tab.login": "Sign in",
    "login.tab.register": "Register",
    "login.kicker": "ACCOUNT",
    "login.h1.login": "Welcome back",
    "login.h1.register": "Create an account",
    "login.lead.login": "Sign in to use every feature of ArchWeave, ChronoArch and ArchVista.",
    "login.lead.register": "Register and receive 200 credits for AI answers, search summaries and AI planning.",
    "login.username": "Username",
    "login.username.hint": "3–24 characters: letters, digits, underscore and hyphen.",
    "login.username.ph": "e.g. arch_student",
    "login.password": "Password",
    "login.password.hint": "At least 8 characters.",
    "login.password.ph": "Enter password",
    "login.confirm": "Confirm password",
    "login.confirm.ph": "Enter password again",
    "login.submit.login": "Sign in",
    "login.submit.register": "Register & sign in",
    "login.busy": "Working…",
    "login.switch.toRegister": "No account yet? Register now",
    "login.switch.toLogin": "Already have an account? Sign in",
    "login.gift": "200 credits on registration",
    "login.err.mismatch": "The two passwords do not match",
    "login.err.short": "Password must be at least 8 characters",
    "login.err.username": "Username must be 3–24 characters: letters, digits, underscore or hyphen",
    "login.welcome": "Signed in, welcome",
    "login.registered": "Registered — 200 credits added",
    "login.rule1": "200 credits on registration; each AI feature deducts its listed price",
    "login.rule2": "Credits are used for AI Q&A (1), search summaries (2), planning briefs (10) and more; the owner can top up balances",
    "login.rule3": "Passwords are stored as scrypt hashes; plaintext is never kept"
  }
});

const USERNAME_RE = /^[A-Za-z0-9_-]{3,24}$/;

function safeNext(raw) {
  if (!raw || typeof raw !== "string") return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  if (raw.startsWith("/login")) return null;
  return raw;
}

function renderLogin(mount, query) {
  const next = safeNext(query.get("next"));
  if (state.user) { navigate(next || "/home", { replace: true }); return undefined; }

  let tab = query.get("tab") === "register" ? "register" : "login";
  const wrap = h("div", { class: "container page login-page" });
  mount.replaceChildren(wrap);

  function draw() {
    const isReg = tab === "register";
    const errBox = h("div", { class: "form-error", role: "alert", hidden: true });
    const username = h("input", { class: "input", id: "auth-username", name: "username", type: "text", autocomplete: "username", required: true, maxlength: 24, placeholder: t("login.username.ph"), value: "" });
    const password = h("input", { class: "input", id: "auth-password", name: "password", type: "password", autocomplete: isReg ? "new-password" : "current-password", required: true, maxlength: 128, placeholder: t("login.password.ph") });
    const confirm = h("input", { class: "input", id: "auth-confirm", name: "confirm", type: "password", autocomplete: "new-password", maxlength: 128, placeholder: t("login.confirm.ph") });
    const btn = h("button", { type: "submit", class: "btn btn-primary btn-lg btn-block" }, isReg ? t("login.submit.register") : t("login.submit.login"));
    let busy = false;

    const form = h("form", { class: "card card-pad login-card", novalidate: true },
      h("div", { class: "tabs login-tabs", role: "tablist" },
        h("button", { type: "button", role: "tab", class: `tab${!isReg ? " on" : ""}`, "aria-selected": String(!isReg), onClick: () => { if (tab !== "login") { tab = "login"; draw(); } } }, t("login.tab.login")),
        h("button", { type: "button", role: "tab", class: `tab${isReg ? " on" : ""}`, "aria-selected": String(isReg), onClick: () => { if (tab !== "register") { tab = "register"; draw(); } } }, t("login.tab.register"))
      ),
      h("h1", { class: "login-h1" }, isReg ? t("login.h1.register") : t("login.h1.login")),
      h("p", { class: "muted" }, isReg ? t("login.lead.register") : t("login.lead.login")),
      h("div", { class: "field" },
        h("label", { class: "label", for: "auth-username" }, t("login.username")),
        username,
        h("div", { class: "hint" }, t("login.username.hint"))
      ),
      h("div", { class: "field" },
        h("label", { class: "label", for: "auth-password" }, t("login.password")),
        password,
        h("div", { class: "hint" }, t("login.password.hint"))
      ),
      isReg ? h("div", { class: "field" },
        h("label", { class: "label", for: "auth-confirm" }, t("login.confirm")),
        confirm
      ) : null,
      errBox,
      btn,
      h("div", { class: "login-switch" },
        h("a", { href: "#/login" + (isReg ? "" : "?tab=register") + (next && !isReg ? "" : ""), onClick: (ev) => { ev.preventDefault(); tab = isReg ? "login" : "register"; draw(); } },
          isReg ? t("login.switch.toLogin") : t("login.switch.toRegister"))
      )
    );

    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (busy) return;
      errBox.hidden = true;
      const u = username.value.trim();
      const p = password.value;
      if (!USERNAME_RE.test(u)) { errBox.textContent = t("login.err.username"); errBox.hidden = false; username.focus(); return; }
      if (p.length < 8) { errBox.textContent = t("login.err.short"); errBox.hidden = false; password.focus(); return; }
      if (isReg && confirm.value !== p) { errBox.textContent = t("login.err.mismatch"); errBox.hidden = false; confirm.focus(); return; }
      busy = true; btn.disabled = true; btn.textContent = t("login.busy");
      try {
        const res = isReg
          ? await post("/api/legacy/auth/register", { username: u, password: p })
          : await post("/api/legacy/auth/login", { username: u, password: p });
        setSession(res.token, res.user);
        toast(isReg ? t("login.registered") : `${t("login.welcome")} ${res.user.username}`, "ok");
        navigate(next || "/home");
      } catch (err) {
        errBox.textContent = errText(err); errBox.hidden = false;
        busy = false; btn.disabled = false; btn.textContent = isReg ? t("login.submit.register") : t("login.submit.login");
      }
    });

    wrap.replaceChildren(
      h("div", { class: "login-grid" },
        h("div", { class: "login-intro" },
          h("span", { class: "kicker" }, t("login.kicker")),
          h("h2", { class: "login-intro-title" }, pick("以智能體，", "Three agents,"), h("br"), h("em", null, pick("貫通建築之學", "one account"))),
          h("p", { class: "muted" }, pick(
            "登入後，三個智能體都在同一個帳號之下：課程圖譜、建築史問答與全球圖譜、案例檢索與智能策劃。",
            "Once signed in, all three agents sit under one account: the curriculum graph, history Q&A with the world atlas, and case retrieval with AI planning.")),
          h("ul", { class: "login-rules" },
            h("li", null, t("login.rule1")), h("li", null, t("login.rule2")), h("li", null, t("login.rule3")))
        ),
        form
      )
    );
    (username.focus ? username : btn).focus?.();
  }

  draw();
  return undefined;
}

route("/login", (ctx) => renderLogin(ctx.mount, ctx.query), { title: { zh: "登入", en: "Sign in" } });
