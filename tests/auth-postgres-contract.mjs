import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createPostgresAuthService } from "../lib/auth-postgres.mjs";

const rows = new Map();
const sessions = new Map();
const users = {
  async create(user, { initialCredits }) {
    if ([...rows.values()].some((x) => x.username.toLowerCase() === user.username.toLowerCase())) {
      const error = new Error("duplicate username"); error.code = "23505"; throw error;
    }
    const saved = { ...user, credits: initialCredits, disabled: false };
    rows.set(user.id, saved);
    return saved;
  },
  async findByUsername(name) {
    return [...rows.values()].find((x) => x.username.toLowerCase() === name.toLowerCase()) || null;
  },
  async findById(id) { return rows.get(id) || null; },
  async touchLastLogin(id, at) { const u = rows.get(id); if (!u) return false; u.lastLoginAt = at; return true; },
  async createSession(session) { sessions.set(session.tokenHash, { ...session, sessionId: session.id }); },
  async findActiveSession(hash) {
    const s = sessions.get(hash);
    if (!s || s.revokedAt || Date.parse(s.expiresAt) <= Date.now()) return null;
    const user = rows.get(s.userId);
    return user && !user.disabled ? { sessionId: s.sessionId, user } : null;
  },
  async revokeSession(id) {
    for (const s of sessions.values()) if (s.id === id && !s.revokedAt) { s.revokedAt = new Date().toISOString(); return true; }
    return false;
  }
};

const service = createPostgresAuthService({ users, signupBonus: 200 });
const registered = await service.register("arch_test", "correct horse", { userAgent: "unit-test" });
assert.equal(registered.user.credits, 200);
assert.equal(await service.authenticate(registered.token).then((u) => u.id), registered.user.id);
const tokenHash = crypto.createHash("sha256").update(registered.token).digest("hex");
assert.equal(sessions.has(tokenHash), true);
assert.equal(sessions.get(tokenHash).tokenHash, tokenHash);
await assert.rejects(() => service.register("ARCH_TEST", "another-pass"), (e) => e.code === "USERNAME_TAKEN");
await assert.rejects(() => service.login("arch_test", "wrong password"), (e) => e.code === "INVALID_CREDENTIALS");
const loggedIn = await service.login("arch_test", "correct horse");
assert.equal((await service.authenticate(loggedIn.token)).id, registered.user.id);
assert.equal(await service.logout(loggedIn.token), true);
assert.equal(await service.authenticate(loggedIn.token), null);
await assert.rejects(() => service.register("ab", "short"), (e) => e.code === "INVALID_USERNAME");
console.log("[auth-postgres-contract] registration, login, opaque token hashing, duplicate handling and logout passed");
