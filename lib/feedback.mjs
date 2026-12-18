// Feedback inbox: public submissions, owner triage.

import { load, save } from "./store.mjs";
import { HttpError, uid } from "./util.mjs";

export const FEEDBACK_TYPES = ["功能建議", "問題反饋", "內容糾錯", "其他"];
export const FEEDBACK_STATUSES = ["待處理", "已處理", "已忽略"];

const list = () => load("feedback", []);

export function createFeedback(input) {
  const type = FEEDBACK_TYPES.includes(input.type) ? input.type : null;
  if (!type) throw new HttpError(400, "INVALID_TYPE", "Feedback type is not supported.");
  const content = typeof input.content === "string" ? input.content.trim() : "";
  if (content.length < 5 || content.length > 2000) {
    throw new HttpError(400, "INVALID_CONTENT", "Feedback content must be 5–2000 characters.");
  }
  const contact = typeof input.contact === "string" ? input.contact.trim().slice(0, 100) : "";
  const source = typeof input.source === "string" ? input.source.trim().slice(0, 120) : "";
  const lang = input.lang === "en" ? "en" : "zh";
  const now = new Date().toISOString();
  const item = { id: uid("fb"), type, content, contact, source, lang, status: "待處理", createdAt: now, updatedAt: now };
  const all = list();
  all.unshift(item);
  save("feedback");
  return item;
}

export function listFeedback({ status } = {}) {
  const all = list();
  const filtered = FEEDBACK_STATUSES.includes(status) ? all.filter((f) => f.status === status) : all;
  const counts = Object.fromEntries(FEEDBACK_STATUSES.map((s) => [s, all.filter((f) => f.status === s).length]));
  return { items: filtered, total: all.length, counts };
}

export function updateFeedback(id, patch) {
  const item = list().find((f) => f.id === id);
  if (!item) throw new HttpError(404, "NOT_FOUND", "Feedback entry not found.");
  if (patch.status !== undefined) {
    if (!FEEDBACK_STATUSES.includes(patch.status)) throw new HttpError(400, "INVALID_STATUS", "Unknown feedback status.");
    item.status = patch.status;
  }
  if (patch.note !== undefined) item.note = String(patch.note || "").slice(0, 500);
  item.updatedAt = new Date().toISOString();
  save("feedback");
  return item;
}

export function feedbackSummary() {
  const all = list();
  return { total: all.length, pending: all.filter((f) => f.status === "待處理").length };
}
