// Feedback inbox: public submissions, owner triage.
// All mutations use the serialized async domain store to support JSON and PostgreSQL.
import { readDomainStore, updateDomainStore } from "./domain-store-runtime.mjs";
import { HttpError, uid } from "./util.mjs";

export const FEEDBACK_TYPES = ["功能建議", "問題反饋", "內容糾錯", "其他"];
export const FEEDBACK_STATUSES = ["待處理", "已處理", "已忽略"];

async function list() {
  const value = await readDomainStore("feedback", []);
  return Array.isArray(value) ? value : [];
}

export async function createFeedback(input) {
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
  await updateDomainStore("feedback", (all) => {
    if (!Array.isArray(all)) all = [];
    all.unshift(item);
    return all;
  }, []);
  return item;
}

export async function listFeedback({ status } = {}) {
  const all = await list();
  const filtered = FEEDBACK_STATUSES.includes(status) ? all.filter((f) => f.status === status) : all;
  const counts = Object.fromEntries(FEEDBACK_STATUSES.map((s) => [s, all.filter((f) => f.status === s).length]));
  return { items: filtered, total: all.length, counts };
}

export async function updateFeedback(id, patch) {
  if (patch.status !== undefined && !FEEDBACK_STATUSES.includes(patch.status)) {
    throw new HttpError(400, "INVALID_STATUS", "Unknown feedback status.");
  }
  let updated = null;
  await updateDomainStore("feedback", (all) => {
    if (!Array.isArray(all)) all = [];
    const item = all.find((f) => f.id === id);
    if (!item) return all;
    if (patch.status !== undefined) item.status = patch.status;
    if (patch.note !== undefined) item.note = String(patch.note || "").slice(0, 500);
    item.updatedAt = new Date().toISOString();
    updated = structuredClone(item);
    return all;
  }, []);
  if (!updated) throw new HttpError(404, "NOT_FOUND", "Feedback entry not found.");
  return updated;
}

export async function feedbackSummary() {
  const all = await list();
  return { total: all.length, pending: all.filter((f) => f.status === "待處理").length };
}
