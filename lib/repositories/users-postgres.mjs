// Normalized PostgreSQL identity and session repository.
// All mutating operations use transactions; credit ledger operations are
// intentionally implemented in the dedicated credit repository phase.
import { query, withTransaction } from "../db/postgres.mjs";

function normalizedName(value) {
  return String(value || "").trim().toLowerCase();
}

function mapUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    role: row.role,
    salt: row.password_salt,
    hash: row.password_hash,
    disabled: row.disabled,
    tokenVersion: row.token_version,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    lastLoginAt: row.last_login_at ? (row.last_login_at instanceof Date ? row.last_login_at.toISOString() : row.last_login_at) : null,
    disabledAt: row.disabled_at ? (row.disabled_at instanceof Date ? row.disabled_at.toISOString() : row.disabled_at) : null,
    passwordResetAt: row.password_reset_at ? (row.password_reset_at instanceof Date ? row.password_reset_at.toISOString() : row.password_reset_at) : null,
    credits: Number(row.balance ?? 0)
  };
}

export function createUsersRepository() {
  return Object.freeze({
    async legacyImportStatus(sourceSha256) {
      const result = await query(
        `SELECT count(*) FILTER (WHERE legacy_metadata ? 'migration_source_sha256')::int AS imported,
                count(*) FILTER (WHERE legacy_metadata->>'migration_source_sha256' = $1)::int AS matching
         FROM users`,
        [String(sourceSha256)]
      );
      return {
        imported: Number(result.rows[0].imported),
        matching: Number(result.rows[0].matching)
      };
    },

    async findById(id) {
      const result = await query(
        `SELECT u.*, COALESCE(c.balance, 0) AS balance
         FROM users u LEFT JOIN credit_accounts c ON c.user_id = u.id
         WHERE u.id = $1 LIMIT 1`,
        [String(id)]
      );
      return mapUser(result.rows[0]);
    },

    async findByUsername(username) {
      const result = await query(
        `SELECT u.*, COALESCE(c.balance, 0) AS balance
         FROM users u LEFT JOIN credit_accounts c ON c.user_id = u.id
         WHERE u.username_normalized = $1 LIMIT 1`,
        [normalizedName(username)]
      );
      return mapUser(result.rows[0]);
    },

    async create(user, { initialCredits = 0 } = {}) {
      const credits = Math.max(0, Math.trunc(Number(initialCredits) || 0));
      return withTransaction(async (client) => {
        const result = await client.query(
          `INSERT INTO users
           (id, username, username_normalized, password_salt, password_hash, role,
            disabled, token_version, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,false,$7,$8)
           RETURNING *`,
          [
            user.id, user.username, normalizedName(user.username), user.salt, user.hash,
            user.role || "user", Math.max(0, Math.trunc(Number(user.tokenVersion) || 0)),
            user.createdAt || new Date().toISOString()
          ]
        );
        await client.query(
          "INSERT INTO credit_accounts(user_id, balance) VALUES ($1, $2)",
          [user.id, credits]
        );
        if (credits > 0) {
          await client.query(
            `INSERT INTO credit_ledger_entries
             (id, user_id, delta, balance_after, reason, actor, idempotency_key)
             VALUES ($1,$2,$3,$3,'signup','system',$4)`,
            [`signup_${user.id}`, user.id, credits, `signup:${user.id}`]
          );
        }
        return mapUser({ ...result.rows[0], balance: credits });
      });
    },

    async touchLastLogin(id, at = new Date().toISOString()) {
      const result = await query(
        "UPDATE users SET last_login_at = $2 WHERE id = $1 RETURNING id",
        [String(id), at]
      );
      return result.rowCount === 1;
    },

    // Session revocation and token-version bump are atomic. This prevents a
    // concurrent request from observing a disabled/password-changed account
    // while an old database session remains active.
    async setDisabled(id, disabled, at = new Date().toISOString()) {
      return withTransaction(async (client) => {
        const result = await client.query(
          `UPDATE users SET disabled = $2,
           disabled_at = CASE WHEN $2 THEN $3::timestamptz ELSE NULL END,
           token_version = token_version + 1 WHERE id = $1 RETURNING id`,
          [String(id), Boolean(disabled), at]
        );
        if (result.rowCount !== 1) return false;
        await client.query(
          "UPDATE sessions SET revoked_at = $2 WHERE user_id = $1 AND revoked_at IS NULL",
          [String(id), at]
        );
        return true;
      });
    },

    async setPassword(id, salt, hash, at = new Date().toISOString()) {
      return withTransaction(async (client) => {
        const result = await client.query(
          `UPDATE users SET password_salt = $2, password_hash = $3,
           password_reset_at = $4, token_version = token_version + 1
           WHERE id = $1 RETURNING id`,
          [String(id), String(salt), String(hash), at]
        );
        if (result.rowCount !== 1) return false;
        await client.query(
          "UPDATE sessions SET revoked_at = $2 WHERE user_id = $1 AND revoked_at IS NULL",
          [String(id), at]
        );
        return true;
      });
    },

    async list({ q = "", role = "" } = {}) {
      const result = await query(
        `SELECT u.*, COALESCE(c.balance, 0) AS balance
         FROM users u LEFT JOIN credit_accounts c ON c.user_id = u.id
         WHERE ($1 = '' OR u.username_normalized LIKE '%' || $1 || '%')
           AND ($2 = '' OR u.role = $2)
         ORDER BY CASE WHEN u.role = 'owner' THEN 0 ELSE 1 END, u.created_at DESC`,
        [normalizedName(q), String(role || "")]
      );
      return result.rows.map(mapUser);
    },

    async createSession({ id, userId, tokenHash, expiresAt, userAgent = null, ipHash = null }) {
      await query(
        `INSERT INTO sessions(id,user_id,token_hash,expires_at,user_agent,ip_hash)
         VALUES($1,$2,$3,$4,$5,$6)`,
        [id, userId, tokenHash, expiresAt, userAgent, ipHash]
      );
      return true;
    },

    async findActiveSession(tokenHash) {
      const result = await query(
        `SELECT s.id AS session_id, s.expires_at, u.*, COALESCE(c.balance,0) AS balance
         FROM sessions s JOIN users u ON u.id = s.user_id
         LEFT JOIN credit_accounts c ON c.user_id = u.id
         WHERE s.token_hash = $1 AND s.revoked_at IS NULL
           AND s.expires_at > now() AND u.disabled = false LIMIT 1`,
        [tokenHash]
      );
      return result.rows[0] ? { sessionId: result.rows[0].session_id, user: mapUser(result.rows[0]) } : null;
    },

    async revokeSession(id, at = new Date().toISOString()) {
      const result = await query(
        "UPDATE sessions SET revoked_at = $2 WHERE id = $1 AND revoked_at IS NULL",
        [String(id), at]
      );
      return result.rowCount > 0;
    },

    async revokeAllSessions(userId, at = new Date().toISOString()) {
      const result = await query(
        "UPDATE sessions SET revoked_at = $2 WHERE user_id = $1 AND revoked_at IS NULL",
        [String(userId), at]
      );
      return result.rowCount;
    }
  });
}
