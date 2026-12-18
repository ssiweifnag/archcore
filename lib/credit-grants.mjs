// Credit grant ledger (owner admin console).
// Grants add real credits to a user's balance immediately (recorded in the
// user's ledger too). Deleting a grant record reverses the same amount.

import { load, set } from "./store.mjs";
import { HttpError, uid } from "./util.mjs";
import { adjustCredits } from "./auth.mjs";

const STORE_KEY = "credit_grants";
const MAX_GRANTS = 500;
const MIN_AMOUNT = 1;
const MAX_AMOUNT = 100000;
const MAX_NOTE = 200;

export const GRANT_LIMITS = Object.freeze({ min: MIN_AMOUNT, max: MAX_AMOUNT, maxNote: MAX_NOTE, maxRecords: MAX_GRANTS });

function readAll() {
  const s = load(STORE_KEY, []);
  return Array.isArray(s) ? s.filter((g) => g && typeof g.id === "string") : [];
}

export function listGrants(limit = 100) {
  const all = readAll();
  const max = Math.max(1, Math.min(MAX_GRANTS, Number.parseInt(limit, 10) || 100));
  const totalAmount = all.reduce((sum, g) => sum + (Number(g.amount) || 0), 0);
  return { items: all.slice(0, max), total: all.length, totalAmount };
}

export function createGrant(body, { by = "owner", user } = {}) {
  if (!user) throw new HttpError(404, "USER_NOT_FOUND", "User not found.");
  const raw = body && body.amount;
  const amount = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
  if (!Number.isInteger(amount) || amount < MIN_AMOUNT || amount > MAX_AMOUNT) {
    throw new HttpError(400, "INVALID_AMOUNT", `Amount must be an integer between ${MIN_AMOUNT} and ${MAX_AMOUNT}.`);
  }
  const note = typeof body.note === "string" ? body.note.trim().slice(0, MAX_NOTE) : "";
  const grant = {
    id: uid("g"),
    userId: user.id,
    username: user.username,
    amount,
    note,
    by: String(by || "owner").slice(0, 40),
    createdAt: new Date().toISOString()
  };
  const { credits } = adjustCredits(user.id, amount, { reason: "grant", by: grant.by, note: grant.note || `grant ${grant.id}` });
  const saved = { ...grant, balanceAfter: credits };
  set(STORE_KEY, [saved, ...readAll()].slice(0, MAX_GRANTS));
  return saved;
}

export function deleteGrant(id, { by = "owner" } = {}) {
  const all = readAll();
  const found = all.find((g) => g.id === id);
  if (!found) throw new HttpError(404, "GRANT_NOT_FOUND", "Grant record not found.");
  set(STORE_KEY, all.filter((g) => g.id !== id));
  let balance = null;
  try {
    balance = adjustCredits(found.userId, -Math.abs(Number(found.amount) || 0), {
      reason: "grant_reversed",
      by: String(by || "owner").slice(0, 40),
      note: `grant ${found.id} removed`
    }).credits;
  } catch (err) {
    // The user may have been deleted; the record is still removed.
    if (err.status !== 404) throw err;
  }
  return { id, balance };
}
