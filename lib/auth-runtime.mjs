// Async runtime authentication boundary for the staged JSON -> PostgreSQL cutover.
// JSON remains the default. PostgreSQL sessions use random opaque bearer tokens;
// only SHA-256 token hashes are persisted.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { HttpError, uid, todayISO } from "./util.mjs";
import {
  register as registerJson, login as loginJson, signToken,
  requireUser as requireJsonUser,
  balanceOf as balanceJson, spendCredits as spendJson,
  adminListUsers as adminListUsersJson, adminSetDisabled as adminSetDisabledJson,
  adminSetPassword as adminSetPasswordJson, adminDeleteUser as adminDeleteUserJson,
  userStats as userStatsJson, findUserByUsername as findUserByUsernameJson
} from "./auth.mjs";
import { listGrants as listGrantsJson, createGrant as createGrantJson, deleteGrant as deleteGrantJson } from "./credit-grants.mjs";
import { SIGNUP_BONUS } from "./credits.mjs";
import { RUNTIME_DIR } from "./store.mjs";

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const USERNAME_RE = /^[A-Za-z0-9_一-鿿]{3,20}$/;
let usersRepo;
let creditsRepo;

export function storageDriver() {
  return String(process.env.ARCHCORE_STORAGE_DRIVER || "json").trim().toLowerCase();
}

async function postgresRepos() {
  if (!usersRepo) {
    const [{ createUsersRepository }, { createCreditsRepository }] = await Promise.all([
      import("./repositories/users-postgres.mjs"),
      import("./repositories/credits-postgres.mjs")
    ]);
    usersRepo = createUsersRepository();
    creditsRepo = createCreditsRepository();
  }
  return { usersRepo, creditsRepo };
}

function passwordHash(password, salt) {
  return crypto.scryptSync(String(password), String(salt), 64).toString("hex");
}

async function issuePostgresSession(user, req) {
  const { usersRepo: repo } = await postgresRepos();
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const now = Date.now();
  await repo.createSession({
    id: uid("s"),
    userId: user.id,
    tokenHash,
    expiresAt: new Date(now + TOKEN_TTL_MS).toISOString(),
    userAgent: String(req?.headers?.["user-agent"] || "").slice(0, 300) || null
  });
  return token;
}

export async function initializeAuthRuntime() {
  const driver = storageDriver();
  if (driver === "json") return { driver };
  if (driver !== "postgres") throw new Error(`Unsupported ARCHCORE_STORAGE_DRIVER: ${driver}`);
  const { usersRepo: repo } = await postgresRepos();
  const owners = await repo.list({ role: "owner" });
  if (!owners.length) {
    throw new Error("[auth] PostgreSQL mode requires an imported/created owner account. Refusing to seed JSON identity into a PostgreSQL runtime.");
  }
  // If a legacy users.json is still present, require its exact imported
  // checksum and row count before allowing PostgreSQL startup. This prevents
  // silently booting against stale or partially imported identity data.
  const legacyUsersFile = path.join(RUNTIME_DIR, "users.json");
  let legacyUsersRaw = null;
  try {
    legacyUsersRaw = await fs.readFile(legacyUsersFile);
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  if (legacyUsersRaw !== null) {
    const legacyUsers = JSON.parse(legacyUsersRaw.toString("utf8"));
    if (!Array.isArray(legacyUsers)) {
      throw new Error("[storage] users.json must contain an array before PostgreSQL startup.");
    }
    const sourceSha256 = crypto.createHash("sha256").update(legacyUsersRaw).digest("hex");
    const status = await repo.legacyImportStatus(sourceSha256);
    if (status.imported !== legacyUsers.length || status.matching !== legacyUsers.length) {
      throw new Error(
        `[storage] users.json identity import mismatch: source users=${legacyUsers.length}, imported rows=${status.imported}, matching checksum rows=${status.matching}. Re-run the guarded staging identity import and reconcile before startup.`
      );
    }
  }
  const { assertPostgresHistoryStoresReady } = await import("./domain-store-runtime.mjs");
  await assertPostgresHistoryStoresReady();
  const { assertPostgresMetricsReady } = await import("./metrics.mjs");
  await assertPostgresMetricsReady();
  return { driver, ownerCount: owners.length };
}

export async function registerAccount(username, password, req) {
  if (storageDriver() === "json") {
    const user = registerJson(username, password);
    return { user, token: signToken(user) };
  }
  if (!USERNAME_RE.test(username || "")) {
    throw new HttpError(400, "INVALID_USERNAME", "Username must be 3–20 characters (letters, digits, underscore or CJK).");
  }
  if (typeof password !== "string" || password.length < 6 || password.length > 72) {
    throw new HttpError(400, "INVALID_PASSWORD", "Password must be 6–72 characters.");
  }
  const { usersRepo: repo } = await postgresRepos();
  if (await repo.findByUsername(username)) {
    throw new HttpError(409, "USERNAME_TAKEN", "This username is already registered.");
  }
  const salt = crypto.randomBytes(16).toString("hex");
  let user;
  try {
    user = await repo.create({
      id: uid("u"), username, salt, hash: passwordHash(password, salt),
      role: "user", createdAt: new Date().toISOString(), tokenVersion: 0
    }, { initialCredits: SIGNUP_BONUS });
  } catch (err) {
    if (err.code === "23505") throw new HttpError(409, "USERNAME_TAKEN", "This username is already registered.");
    throw err;
  }
  const token = await issuePostgresSession(user, req);
  return { user, token };
}

export async function loginAccount(username, password, req) {
  if (storageDriver() === "json") {
    const user = loginJson(username, password);
    return { user, token: signToken(user) };
  }
  const { usersRepo: repo } = await postgresRepos();
  const user = await repo.findByUsername(username);
  const salt = user?.salt || "archcore-dummy-salt";
  const supplied = Buffer.from(passwordHash(String(password || ""), salt), "hex");
  const expected = Buffer.from(user?.hash || "0".repeat(128), "hex");
  const valid = supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
  if (!user || !valid) throw new HttpError(401, "INVALID_CREDENTIALS", "Incorrect username or password.");
  if (user.disabled) throw new HttpError(403, "ACCOUNT_DISABLED", "This account has been disabled. Contact the administrator.");
  await repo.touchLastLogin(user.id);
  const token = await issuePostgresSession(user, req);
  return { user: { ...user, lastLoginAt: new Date().toISOString() }, token };
}

export async function requireUserRuntime(req) {
  if (storageDriver() === "json") return requireJsonUser(req);
  const header = req?.headers?.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!/^[A-Za-z0-9_-]{40,100}$/.test(token)) {
    throw new HttpError(401, "UNAUTHORIZED", "Please sign in to continue.");
  }
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const { usersRepo: repo } = await postgresRepos();
  const session = await repo.findActiveSession(hash);
  if (!session) throw new HttpError(401, "UNAUTHORIZED", "Please sign in to continue.");
  return session.user;
}

export async function requireOwnerRuntime(req) {
  const user = await requireUserRuntime(req);
  if (user.role !== "owner") throw new HttpError(403, "FORBIDDEN", "Owner access only.");
  return user;
}

export async function balanceRuntime(user) {
  if (storageDriver() === "json") return balanceJson(user);
  const { creditsRepo: repo } = await postgresRepos();
  return { credits: await repo.balance(user.id), max: null, resetsAt: null };
}

export async function spendCreditsRuntime(user, cost, reason = "spend", idempotencyKey = null) {
  if (storageDriver() === "json") return spendJson(user, cost);
  const { creditsRepo: repo } = await postgresRepos();
  const suppliedKey = idempotencyKey == null || idempotencyKey === "" ? null : String(idempotencyKey);
  if (suppliedKey !== null && !/^[A-Za-z0-9._:-]{8,128}$/.test(suppliedKey)) {
    throw new HttpError(400, "INVALID_IDEMPOTENCY_KEY", "Idempotency-Key must be 8–128 characters using letters, numbers, dot, underscore, colon or hyphen.");
  }
  const result = await repo.spend({
    userId: user.id, amount: cost, reason,
    actor: user.username, idempotencyKey: suppliedKey || `request:${crypto.randomUUID()}`
  });
  return result.credits;
}

function adminUserView(user) {
  return {
    id: user.id, username: user.username, role: user.role,
    credits: Number(user.credits) || 0, disabled: Boolean(user.disabled),
    createdAt: user.createdAt || null, lastLoginAt: user.lastLoginAt || null,
    disabledAt: user.disabledAt || null, passwordResetAt: user.passwordResetAt || null
  };
}

export async function userStatsRuntime() {
  if (storageDriver() === "json") return userStatsJson();
  const { usersRepo: repo } = await postgresRepos();
  const list = await repo.list();
  const today = todayISO();
  return {
    total: list.length,
    activeToday: list.filter((u) => u.lastLoginAt && todayISO(new Date(u.lastLoginAt)) === today).length
  };
}

export async function adminListUsersRuntime(filters = {}) {
  if (storageDriver() === "json") return adminListUsersJson(filters);
  const { usersRepo: repo } = await postgresRepos();
  const [list, all] = await Promise.all([repo.list(filters), repo.list()]);
  const today = todayISO();
  return {
    items: list.map(adminUserView),
    stats: {
      total: all.length,
      activeToday: all.filter((u) => u.lastLoginAt && todayISO(new Date(u.lastLoginAt)) === today).length,
      owners: all.filter((u) => u.role === "owner").length,
      disabled: all.filter((u) => u.disabled).length
    }
  };
}

export async function findUserByUsernameRuntime(username) {
  if (storageDriver() === "json") return findUserByUsernameJson(username);
  const { usersRepo: repo } = await postgresRepos();
  return repo.findByUsername(username);
}

async function mutablePostgresUser(id, actor) {
  const { usersRepo: repo } = await postgresRepos();
  const user = await repo.findById(id);
  if (!user) throw new HttpError(404, "USER_NOT_FOUND", "User not found.");
  if (actor && user.id === actor.id) throw new HttpError(400, "CANNOT_MODIFY_SELF", "You cannot disable, delete or lock your own account here.");
  if (user.role === "owner") throw new HttpError(400, "CANNOT_MODIFY_OWNER", "Owner accounts cannot be disabled or deleted.");
  return { repo, user };
}

export async function adminSetDisabledRuntime(id, disabled, actor) {
  if (storageDriver() === "json") return adminSetDisabledJson(id, disabled, actor);
  if (typeof disabled !== "boolean") throw new HttpError(400, "INVALID_USER_PATCH", "Provide { disabled: true | false }.");
  const { repo, user } = await mutablePostgresUser(id, actor);
  if (!await repo.setDisabled(user.id, disabled)) throw new HttpError(404, "USER_NOT_FOUND", "User not found.");
  return adminUserView(await repo.findById(user.id));
}

export async function adminSetPasswordRuntime(id, password, actor) {
  if (storageDriver() === "json") return adminSetPasswordJson(id, password, actor);
  if (typeof password !== "string" || password.length < 6 || password.length > 72) {
    throw new HttpError(400, "INVALID_PASSWORD", "Password must be 6–72 characters.");
  }
  const { usersRepo: repo } = await postgresRepos();
  const user = await repo.findById(id);
  if (!user) throw new HttpError(404, "USER_NOT_FOUND", "User not found.");
  if (user.role === "owner" && actor && user.id !== actor.id) {
    throw new HttpError(400, "CANNOT_MODIFY_OWNER", "Another owner's password cannot be reset here.");
  }
  const salt = crypto.randomBytes(16).toString("hex");
  if (!await repo.setPassword(id, salt, passwordHash(password, salt))) {
    throw new HttpError(404, "USER_NOT_FOUND", "User not found.");
  }
  const updated = await repo.findById(id);
  const token = actor && actor.id === id ? await issuePostgresSession(updated, null) : null;
  return { item: adminUserView(updated), token };
}

export async function adminDeleteUserRuntime(id, actor) {
  if (storageDriver() === "json") return adminDeleteUserJson(id, actor);
  throw new HttpError(409, "USER_DELETE_UNAVAILABLE", "PostgreSQL account deletion is disabled until retention and ledger archival rules are configured. Disable the account instead.");
}

export async function listGrantsRuntime(limit = 100) {
  if (storageDriver() === "json") return listGrantsJson(limit);
  const { creditsRepo: repo } = await postgresRepos();
  return repo.listGrants({ limit });
}

export async function createGrantRuntime(body, { by = "owner", user } = {}) {
  if (storageDriver() === "json") return createGrantJson(body, { by, user });
  if (!user) throw new HttpError(404, "USER_NOT_FOUND", "User not found.");
  const raw = body && body.amount;
  const amount = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
  if (!Number.isInteger(amount) || amount < 1 || amount > 100000) {
    throw new HttpError(400, "INVALID_AMOUNT", "Amount must be an integer between 1 and 100000.");
  }
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) : "";
  const { creditsRepo: repo } = await postgresRepos();
  const result = await repo.grant({ userId: user.id, amount, note, createdBy: String(by || "owner").slice(0, 40) });
  return {
    id: result.id, userId: user.id, username: user.username, amount,
    note, by: String(by || "owner").slice(0, 40),
    createdAt: new Date().toISOString(), balanceAfter: result.credits
  };
}

export async function deleteGrantRuntime(id, { by = "owner" } = {}) {
  if (storageDriver() === "json") return deleteGrantJson(id, { by });
  const { creditsRepo: repo } = await postgresRepos();
  const result = await repo.reverseGrant({ grantId: id, actor: by });
  return { id: result.id, balance: result.credits };
}
