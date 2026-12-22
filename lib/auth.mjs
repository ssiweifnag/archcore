// Account, session token and credit handling.
// Every user holds a real numeric credit balance. Registration grants
// SIGNUP_BONUS credits (200); each AI action deducts its configured price
// (lib/credits.mjs) and is refused with 402 INSUFFICIENT_CREDITS when the
// balance is too low. Owners can top up balances through credit grants.
// Every balance change is recorded in a small per-user ledger (last 30 moves).

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { load, save, set, RUNTIME_DIR } from "./store.mjs";
import { HttpError, todayISO, uid } from "./util.mjs";
import { SIGNUP_BONUS } from "./credits.mjs";

const LEDGER_MAX = 30;
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const USERNAME_RE = /^[A-Za-z0-9_一-鿿]{3,20}$/;

let cachedSecret = null;

function secret() {
  if (cachedSecret) return cachedSecret;
  if (process.env.ARCHCORE_SECRET) {
    cachedSecret = process.env.ARCHCORE_SECRET;
    return cachedSecret;
  }
  try {
    const raw = fs.readFileSync(path.join(RUNTIME_DIR, "secret.key"), "utf8").trim();
    if (raw) { cachedSecret = raw; return cachedSecret; }
  } catch { /* first run */ }
  cachedSecret = crypto.randomBytes(32).toString("hex");
  try {
    fs.mkdirSync(RUNTIME_DIR, { recursive: true });
    fs.writeFileSync(path.join(RUNTIME_DIR, "secret.key"), cachedSecret, "utf8");
  } catch (err) {
    console.error("[auth] could not persist secret:", err.message);
  }
  return cachedSecret;
}

const users = () => load("users", []);

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

export function creditsOf(u) {
  const n = u && u.credits;
  return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
}

function withLedger(u, credits, entry) {
  const prev = Array.isArray(u.ledger) ? u.ledger : [];
  return { ...u, credits, ledger: [entry, ...prev].slice(0, LEDGER_MAX) };
}

export function publicUser(u) {
  return { id: u.id, username: u.username, role: u.role, credits: creditsOf(u), createdAt: u.createdAt };
}

export function ensureOwner() {
  const list = users();
  if (list.length > 0) return;
  const password = process.env.ARCHCORE_OWNER_PASSWORD || "owner-archcore";
  const salt = crypto.randomBytes(16).toString("hex");
  list.push({
    id: uid("u"), username: "owner", salt, hash: hashPassword(password, salt), role: "owner",
    createdAt: new Date().toISOString()
  });
  save("users");
  console.log("[auth] seeded owner account: username=owner (set ARCHCORE_OWNER_PASSWORD to override the default password)");
}

// True while the seeded owner account still accepts the built-in default password.
export function usesDefaultOwnerPassword() {
  const owner = users().find((u) => u.username === "owner" && u.role === "owner");
  if (!owner) return false;
  return hashPassword("owner-archcore", owner.salt) === owner.hash;
}

export function register(username, password) {
  if (!USERNAME_RE.test(username || "")) {
    throw new HttpError(400, "INVALID_USERNAME", "Username must be 3–20 characters (letters, digits, underscore or CJK).");
  }
  if (typeof password !== "string" || password.length < 6 || password.length > 72) {
    throw new HttpError(400, "INVALID_PASSWORD", "Password must be 6–72 characters.");
  }
  const list = users();
  if (list.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
    throw new HttpError(409, "USERNAME_TAKEN", "This username is already registered.");
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const now = new Date().toISOString();
  const user = {
    id: uid("u"), username, salt, hash: hashPassword(password, salt), role: "user",
    credits: SIGNUP_BONUS,
    ledger: [{ at: now, delta: SIGNUP_BONUS, reason: "signup", by: "system" }],
    createdAt: now
  };
  list.push(user);
  save("users");
  return user;
}

export function login(username, password) {
  const user = users().find((u) => u.username.toLowerCase() === String(username || "").toLowerCase());
  const supplied = Buffer.from(hashPassword(String(password || ""), user ? user.salt : "x"), "hex");
  const expected = Buffer.from(user ? user.hash : "0".repeat(128), "hex");
  const ok = user && supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
  if (!ok) throw new HttpError(401, "INVALID_CREDENTIALS", "Incorrect username or password.");
  if (user.disabled) throw new HttpError(403, "ACCOUNT_DISABLED", "This account has been disabled. Contact the administrator.");
  user.lastLoginAt = new Date().toISOString();
  save("users");
  return user;
}

export function countUsers() {
  return users().length;
}

export function userStats() {
  const list = users();
  const today = todayISO();
  const activeToday = list.filter((u) => {
    return u.lastLoginAt && todayISO(new Date(u.lastLoginAt)) === today;
  }).length;
  return { total: list.length, activeToday };
}

export function signToken(user) {
  const payload = Buffer.from(JSON.stringify({ uid: user.id, tv: user.tokenVersion || 0, exp: Date.now() + TOKEN_TTL_MS })).toString("base64url");
  const sig = crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyToken(token) {
  if (typeof token !== "string" || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expect = crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
  const a = Buffer.from(sig || ""), b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data.exp || Date.now() > data.exp) return null;
    const user = users().find((u) => u.id === data.uid);
    if (!user || user.disabled) return null;
    if ((data.tv || 0) !== (user.tokenVersion || 0)) return null;
    return user;
  } catch {
    return null;
  }
}

export function userFromRequest(req) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  return token ? verifyToken(token) : null;
}

export function requireUser(req) {
  const user = userFromRequest(req);
  if (!user) throw new HttpError(401, "UNAUTHORIZED", "Please sign in to continue.");
  return user;
}

export function requireOwner(req) {
  const user = requireUser(req);
  if (user.role !== "owner") throw new HttpError(403, "FORBIDDEN", "Owner access only.");
  return user;
}

export function balanceOf(user) {
  const fresh = users().find((u) => u.id === (user && user.id)) || user;
  return { credits: creditsOf(fresh), max: null, resetsAt: null };
}

// ── guest access: use AI features without an account ────────────────
// AI endpoints accept anonymous callers as guests: each client IP gets a
// daily credit allowance (GUEST_DAILY_CREDITS), renewed every day. When the
// allowance runs out the request fails with 402 GUEST_QUOTA_EXCEEDED and the
// visitor is invited to register. The IP is hashed with the server secret so
// no raw address is ever stored.
const GUEST_DAILY_CREDITS = 100;
const GUEST_LEDGER_MAX = 500;

function guestKey(req) {
  const trustProxy = Boolean(process.env.ARCHCORE_TRUST_PROXY);
  const xff = trustProxy ? String((req.headers && req.headers["x-forwarded-for"]) || "") : "";
  const ip = (xff.split(",")[0] || (req.socket && req.socket.remoteAddress) || "unknown").trim();
  return crypto.createHash("sha256").update(`${secret()}|${ip}`).digest("hex").slice(0, 24);
}

// Resolve the actor for AI endpoints: the signed-in user when a valid token
// is present, otherwise a per-IP guest actor.
export function resolveActor(req) {
  const user = userFromRequest(req);
  if (user) return user;
  return { id: "guest", username: "guest", role: "guest", gk: guestKey(req) };
}

function spendGuestCredits(actor, amount) {
  const day = todayISO();
  const list = load("guests", []);
  const entry = list.find((g) => g.key === actor.gk && g.day === day);
  const spent = entry ? entry.spent : 0;
  if (spent + amount > GUEST_DAILY_CREDITS) {
    throw new HttpError(
      402,
      "GUEST_QUOTA_EXCEEDED",
      `Today's guest allowance is used up (${GUEST_DAILY_CREDITS} credits per IP per day). Register a free account to get ${SIGNUP_BONUS} credits.`
    );
  }
  if (amount === 0) return GUEST_DAILY_CREDITS - spent;
  const next = spent + amount;
  const record = { key: actor.gk, day, spent: next };
  const nextList = entry
    ? list.map((g) => (g.key === actor.gk && g.day === day ? record : g))
    : [...list, record].slice(-GUEST_LEDGER_MAX);
  set("guests", nextList);
  return GUEST_DAILY_CREDITS - next;
}

// Deduct a price from the actor's balance. Real users spend their account
// credits; guests spend the per-IP daily allowance. Throws 402 when either
// cannot cover the cost. Returns the remaining balance.
export function spendCredits(user, cost) {
  const amount = Number.isFinite(cost) ? Math.max(0, Math.trunc(cost)) : 0;
  if (user && user.role === "guest") return spendGuestCredits(user, amount);
  const list = users();
  const cur = list.find((u) => u.id === (user && user.id));
  if (!cur) throw new HttpError(401, "UNAUTHORIZED", "Please sign in to continue.");
  const balance = creditsOf(cur);
  if (amount === 0) return balance;
  if (balance < amount) {
    throw new HttpError(
      402,
      "INSUFFICIENT_CREDITS",
      `Not enough credits: this action costs ${amount} and your balance is ${balance}.`
    );
  }
  const nextBalance = balance - amount;
  const entry = { at: new Date().toISOString(), delta: -amount, reason: "spend", by: cur.username };
  const next = list.map((u) => (u.id === cur.id ? withLedger(u, nextBalance, entry) : u));
  set("users", next);
  return nextBalance;
}

// Owner adjustment (credit grants). Positive deltas add credits, negative
// deltas reverse them; the balance never drops below zero.
export function adjustCredits(userId, delta, meta = {}) {
  const amount = Math.trunc(Number(delta) || 0);
  const list = users();
  const cur = list.find((u) => u.id === userId);
  if (!cur) throw new HttpError(404, "USER_NOT_FOUND", "User not found.");
  const nextBalance = Math.max(0, creditsOf(cur) + amount);
  const entry = {
    at: new Date().toISOString(),
    delta: amount,
    reason: String(meta.reason || "adjust").slice(0, 24),
    by: String(meta.by || "owner").slice(0, 40)
  };
  if (meta.note) entry.note = String(meta.note).slice(0, 200);
  const next = list.map((u) => (u.id === cur.id ? withLedger(u, nextBalance, entry) : u));
  set("users", next);
  return { credits: nextBalance, user: next.find((u) => u.id === cur.id) };
}

// ── owner admin: user management ────────────────────────────────────
const PASSWORD_HINT = "Password must be 6–72 characters.";

function adminView(u) {
  return {
    id: u.id,
    username: u.username,
    role: u.role,
    credits: creditsOf(u),
    disabled: Boolean(u.disabled),
    createdAt: u.createdAt || null,
    lastLoginAt: u.lastLoginAt || null,
    disabledAt: u.disabledAt || null,
    passwordResetAt: u.passwordResetAt || null
  };
}

// Safe list for the dashboard: never exposes salts or password hashes.
export function adminListUsers({ q = "", role = "" } = {}) {
  const needle = String(q || "").trim().toLowerCase();
  const roleFilter = String(role || "").trim();
  const all = users();
  const items = all
    .filter((u) => !needle || u.username.toLowerCase().includes(needle))
    .filter((u) => !roleFilter || u.role === roleFilter)
    .map(adminView)
    .sort((a, b) => {
      if (a.role !== b.role) return a.role === "owner" ? -1 : 1;
      return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
    });
  const stats = {
    ...userStats(),
    owners: all.filter((u) => u.role === "owner").length,
    disabled: all.filter((u) => u.disabled).length
  };
  return { items, stats };
}

export function findUserByUsername(username) {
  const name = String(username || "").trim().toLowerCase();
  if (!name) return null;
  return users().find((u) => u.username.toLowerCase() === name) || null;
}

function requireMutableUser(id, actor) {
  const user = users().find((u) => u.id === id);
  if (!user) throw new HttpError(404, "USER_NOT_FOUND", "User not found.");
  if (actor && user.id === actor.id) throw new HttpError(400, "CANNOT_MODIFY_SELF", "You cannot disable, delete or lock your own account here.");
  if (user.role === "owner") throw new HttpError(400, "CANNOT_MODIFY_OWNER", "Owner accounts cannot be disabled or deleted.");
  return user;
}

export function adminSetDisabled(id, disabled, actor) {
  if (typeof disabled !== "boolean") throw new HttpError(400, "INVALID_USER_PATCH", "Provide { disabled: true | false }.");
  const user = requireMutableUser(id, actor);
  const next = users().map((u) => {
    if (u.id !== user.id) return u;
    // Bumping tokenVersion revokes every outstanding session token.
    const bumped = { ...u, disabled, tokenVersion: (u.tokenVersion || 0) + 1 };
    if (disabled) {
      return { ...bumped, disabledAt: new Date().toISOString(), disabledBy: String((actor && actor.username) || "owner").slice(0, 40) };
    }
    delete bumped.disabledAt;
    delete bumped.disabledBy;
    return bumped;
  });
  set("users", next);
  return adminView(next.find((u) => u.id === id));
}

// Owners may reset their own password (and any regular user's); another owner's
// password cannot be reset. Every reset revokes existing sessions.
export function adminSetPassword(id, password, actor) {
  if (typeof password !== "string" || password.length < 6 || password.length > 72) {
    throw new HttpError(400, "INVALID_PASSWORD", PASSWORD_HINT);
  }
  const user = users().find((u) => u.id === id);
  if (!user) throw new HttpError(404, "USER_NOT_FOUND", "User not found.");
  if (user.role === "owner" && actor && user.id !== actor.id) {
    throw new HttpError(400, "CANNOT_MODIFY_OWNER", "Another owner's password cannot be reset here.");
  }
  const salt = crypto.randomBytes(16).toString("hex");
  let updated = null;
  const next = users().map((u) => {
    if (u.id !== id) return u;
    updated = {
      ...u, salt, hash: hashPassword(password, salt),
      tokenVersion: (u.tokenVersion || 0) + 1,
      passwordResetAt: new Date().toISOString(),
      passwordResetBy: String((actor && actor.username) || "owner").slice(0, 40)
    };
    return updated;
  });
  set("users", next);
  return { item: adminView(updated), token: actor && actor.id === id ? signToken(updated) : null };
}

export function adminDeleteUser(id, actor) {
  const user = requireMutableUser(id, actor);
  set("users", users().filter((u) => u.id !== user.id));
  return { id: user.id, username: user.username };
}
