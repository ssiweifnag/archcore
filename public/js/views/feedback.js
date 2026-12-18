// Public feedback form: posts to /api/feedback.

import { addDict, t, pick, getLang, errText } from "../i18n.js";
import { h } from "../ui.js";
import { post } from "../api.js";
import { route, getCurrent, buildHash } from "../router.js";

addDict({
  zh: {
    "feedback.title": "意見回饋",
    "feedback.kicker": "FEEDBACK",
    "feedback.h1": "意見回饋",
    "feedback.lead": "使用中遇到問題、發現內容錯誤，或有好用的小建議？請告訴我們，每一則回饋都會進入營運後台。",
    "feedback.type": "回饋類型",
    "feedback.content": "回饋內容",
    "feedback.content.ph": "請盡量描述具體情況：例如在哪個頁面、做了什麼操作、看到了什麼、期望是什麼（5–2000 字）。",
    "feedback.contact": "聯絡方式（選填）",
    "feedback.contact.ph": "電子郵件或其他聯絡方式，僅用於回覆本則回饋。",
    "feedback.source": "來源頁面",
    "feedback.submit": "送出回饋",
    "feedback.sending": "送出中…",
    "feedback.ok": "感謝您的回饋！我們已收到，編號",
    "feedback.again": "再填一則",
    "feedback.note": "送出即表示您同意我們僅將上述資訊用於處理本則回饋。",
    "feedback.err.len": "回饋內容需為 5–2000 字",
    "feedback.type.功能建議": "功能建議",
    "feedback.type.問題反饋": "問題回饋",
    "feedback.type.內容糾錯": "內容糾錯",
    "feedback.type.其他": "其他"
  },
  en: {
    "feedback.title": "Feedback",
    "feedback.kicker": "FEEDBACK",
    "feedback.h1": "Feedback",
    "feedback.lead": "Found a problem, spotted a content error, or have an idea? Tell us — every submission lands in the operator dashboard.",
    "feedback.type": "Type",
    "feedback.content": "Message",
    "feedback.content.ph": "Describe what happened: which page, what you did, what you saw and what you expected (5–2000 characters).",
    "feedback.contact": "Contact (optional)",
    "feedback.contact.ph": "Email or other contact, used only to reply to this feedback.",
    "feedback.source": "Source page",
    "feedback.submit": "Send feedback",
    "feedback.sending": "Sending…",
    "feedback.ok": "Thank you! Your feedback was received, reference",
    "feedback.again": "Send another",
    "feedback.note": "By sending you agree that we use the above only to handle this feedback.",
    "feedback.err.len": "Message must be 5–2000 characters",
    "feedback.type.功能建議": "Feature idea",
    "feedback.type.問題反饋": "Problem report",
    "feedback.type.內容糾錯": "Content correction",
    "feedback.type.其他": "Other"
  }
});

const TYPES = ["功能建議", "問題反饋", "內容糾錯", "其他"];

function renderFeedback(mount) {
  const cur = getCurrent();
  const nextParam = cur && cur.query ? cur.query.get("next") : null;
  const sourcePath = nextParam && nextParam.startsWith("/") ? nextParam : (cur && cur.path) || "/feedback";
  const typeSel = h("select", { class: "select", name: "type" }, TYPES.map((x) => h("option", { value: x }, t(`feedback.type.${x}`))));
  const content = h("textarea", { class: "textarea", name: "content", rows: 7, minlength: 5, maxlength: 2000, required: true, placeholder: t("feedback.content.ph") });
  const contact = h("input", { class: "input", name: "contact", type: "text", maxlength: 100, placeholder: t("feedback.contact.ph"), autocomplete: "email" });
  const source = h("input", { class: "input", name: "source", type: "text", maxlength: 120, value: sourcePath });
  const errBox = h("div", { class: "form-error", role: "alert", hidden: true });
  const okBox = h("div", { class: "form-ok", role: "status", hidden: true });
  const btn = h("button", { type: "submit", class: "btn btn-primary btn-lg" }, t("feedback.submit"));

  const form = h("form", { class: "card card-pad feedback-form", novalidate: true },
    h("div", { class: "field" }, h("label", { class: "label", for: "fb-type" }, t("feedback.type")), typeSel),
    h("div", { class: "field" }, h("label", { class: "label", for: "fb-content" }, t("feedback.content")), content,
      h("div", { class: "hint" }, h("span", { dataset: { counter: "1" } }, "0"), " / 2000")),
    h("div", { class: "field" }, h("label", { class: "label", for: "fb-contact" }, t("feedback.contact")), contact),
    h("div", { class: "field" }, h("label", { class: "label", for: "fb-source" }, t("feedback.source")), source),
    errBox, okBox,
    h("div", { class: "row row-between" },
      h("span", { class: "tiny muted" }, t("feedback.note")),
      btn
    )
  );
  typeSel.id = "fb-type"; content.id = "fb-content"; contact.id = "fb-contact"; source.id = "fb-source";
  content.addEventListener("input", () => { form.querySelector("[data-counter]").textContent = String(content.value.trim().length); });

  let busy = false;
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (busy) return;
    errBox.hidden = true; okBox.hidden = true;
    const text = content.value.trim();
    if (text.length < 5 || text.length > 2000) {
      errBox.textContent = t("feedback.err.len"); errBox.hidden = false; content.focus(); return;
    }
    busy = true; btn.disabled = true; btn.textContent = t("feedback.sending");
    try {
      const res = await post("/api/feedback", { type: typeSel.value, content: text, contact: contact.value.trim(), source: source.value.trim(), lang: getLang() });
      okBox.replaceChildren(h("span", null, t("feedback.ok"), " ", h("b", { class: "mono" }, res.id)), " ",
        h("button", { type: "button", class: "btn btn-sm btn-outline", onClick: () => { content.value = ""; contact.value = ""; okBox.hidden = true; form.querySelector("[data-counter]").textContent = "0"; } }, t("feedback.again")));
      okBox.hidden = false;
      content.value = ""; contact.value = "";
      form.querySelector("[data-counter]").textContent = "0";
      okBox.scrollIntoView({ block: "nearest", behavior: "smooth" });
    } catch (err) {
      errBox.textContent = errText(err); errBox.hidden = false;
    } finally {
      busy = false; btn.disabled = false; btn.textContent = t("feedback.submit");
    }
  });

  mount.replaceChildren(h("div", { class: "container page narrow-page" },
    h("header", { class: "page-head" },
      h("span", { class: "kicker" }, t("feedback.kicker")),
      h("h1", null, t("feedback.h1")),
      h("p", { class: "lead" }, t("feedback.lead"))
    ),
    form
  ));
  void buildHash;
}

route("/feedback", (ctx) => renderFeedback(ctx.mount), { title: { zh: "意見回饋", en: "Feedback" } });
