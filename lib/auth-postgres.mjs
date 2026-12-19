// PostgreSQL-backed authentication service.
// This module is deliberately not selected by the live routes until the
// complete API/admin cutover is finished. Tokens are opaque random secrets;
// only SHA-256 hashes are persisted in the sessions table.
import crypto from "node:crypto";
import { HttpError, uid } from "./util.mjs";
import { SIGNUP_BONUS } from "./credits.mjs";

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const USERNAME_RE = /^[A-Za-z0-9_一-鿿]{3,20}$/;
const DUMMY_SALT = "archcore-auth-dummy-salt";
const DUMMY_HASH = crypto.scryptSync("not-a-real-password", DUMMY_SALT, 64).toString("hex");

function passwordHash(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function passwordMatches(password, user) {
  const salt = user?.salt || DUMMY_SALT;
  const expectedHex = user?.hash || DUMMY_HASH;
  const actual = Buffer.from(passwordHash(password, salt), "hex");
  const expected = Buffer.from(expectedHex, "hex");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export function publicPostgresUser(user) {
  return {
    id: user.id, username: user.username, role: user.role,
    credits: Math.max(0, Math.trunc(Number(user.credits) || 0)),
    createdAt: user.createdAt
  };
}

export function createPostgresAuthService({
  users,
  signupBonus = SIGNUP_BONUS,
  tokenTtlMs = TOKEN_TTL_MS,
  now = () => Date.now()
}) {
  if (!users) throw new TypeError("A PostgreSQL users repository is required.");

  async function issueSession(user, metadata = {}) {
    const token = crypto.randomBytes(32).toString("base64url");
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const expiresAt = new Date(now() + tokenTtlMs).toISOString();
    await users.createSession({
      id: uid("ses"), userId: user.id, tokenHash, expiresAt,
      userAgent: String(metadata.userAgent || "").slice(0, 300) || null,
      ipHash: metadata.ipHash || null
    });
    return { token, expiresAt };
  }

  return Object.freeze({
    async register(username, password, metadata = {}) {
      const name = typeof username === "string" ? username.trim() : "";
      if (!USERNAME_RE.test(name)) {
        throw new HttpError(400, "INVALID_USERNAME", "Username must be 3–20 characters (letters, digits, underscore or CJK).");
      }
      if (typeof password !== "string" || password.length < 6 || password.length > 72) {
        throw new HttpError(400, "INVALID_PASSWORD", "Password must be 6–72 characters.");
      }
      const salt = crypto.randomBytes(16).toString("hex");
      const user = {
        id: uid("u"), username: name, salt, hash: passwordHash(password, salt),
        role: "user", createdAt: new Date(now()).toISOString(), tokenVersion: 0
      };
      let created;
      try {
        created = await users.create(user, { initialCredits: signupBonus });
      } catch (err) {
        if (err?.code === "23505") {
          throw new HttpError(409, "USERNAME_TAKEN", "This username is already registered.");
        }
        throw err;
      }
      const session = await issueSession(created, metadata);
      return { token: session.token, expiresAt: session.expiresAt, user: publicPostgresUser(created), bonus: signupBonus };
    },

    async login(username, password, metadata = {}) {
      const user = await users.findByUsername(String(username || "").trim());
      const suppliedPassword = typeof password === "string" ? password : "";
      const valid = passwordMatches(suppliedPassword, user);
      if (!user || !valid) {
        throw new HttpError(401, "INVALID_CREDENTIALS", "Incorrect username or password.");
      }
      if (user.disabled) {
        throw new HttpError(403, "ACCOUNT_DISABLED", "This account has been disabled. Contact the administrator.");
      }
      await users.touchLastLogin(user.id, new Date(now()).toISOString());
      const fresh = await users.findById(user.id) || user;
      const session = await issueSession(fresh, metadata);
      return { token: session.token, expiresAt: session.expiresAt, user: publicPostgresUser(fresh) };
    },

    async authenticate(token) {
      if (typeof token !== "string" || token.length < 32 || token.length > 256) return null;
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
      const session = await users.findActiveSession(tokenHash);
      return session?.user || null;
    },

    async logout(token) {
      if (typeof token !== "string" || token.length < 32 || token.length > 256) return false;
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
      const session = await users.findActiveSession(tokenHash);
      return session ? users.revokeSession(session.sessionId) : false;
    }
  });
}
