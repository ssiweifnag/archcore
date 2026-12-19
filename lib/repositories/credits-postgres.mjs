// Transactional PostgreSQL credit ledger.
// Every balance mutation locks the account row and writes its ledger entry in
// the same transaction. Idempotency keys make safe client retries possible.
import crypto from "node:crypto";
import { query, withTransaction } from "../db/postgres.mjs";
import { HttpError } from "../util.mjs";

const int = (value) => Number.isFinite(Number(value)) ? Math.trunc(Number(value)) : 0;
const newId = (prefix) => `${prefix}_${crypto.randomUUID().replaceAll("-", "")}`;

async function existingIdempotent(client, key, userId, expectedDelta) {
  if (!key) return null;
  const result = await client.query(
    "SELECT user_id, delta, balance_after FROM credit_ledger_entries WHERE idempotency_key = $1",
    [String(key)]
  );
  if (!result.rowCount) return null;
  const row = result.rows[0];
  if (row.user_id !== userId || Number(row.delta) !== expectedDelta) {
    throw new HttpError(409, "IDEMPOTENCY_CONFLICT", "This idempotency key was already used for a different credit operation.");
  }
  return true;
}

async function lockBalance(client, userId) {
  const result = await client.query(
    "SELECT balance FROM credit_accounts WHERE user_id = $1 FOR UPDATE",
    [String(userId)]
  );
  if (!result.rowCount) throw new HttpError(404, "CREDIT_ACCOUNT_NOT_FOUND", "Credit account not found.");
  return Number(result.rows[0].balance);
}

async function writeLedger(client, { userId, delta, balance, reason, actor, note, idempotencyKey }) {
  await client.query(
    `INSERT INTO credit_ledger_entries
     (id,user_id,delta,balance_after,reason,actor,note,idempotency_key)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [newId("cl"), userId, delta, balance, String(reason || "adjust").slice(0, 40),
      String(actor || "system").slice(0, 40), note ? String(note).slice(0, 200) : null,
      idempotencyKey || null]
  );
}

export function createCreditsRepository() {
  return Object.freeze({
    async balance(userId) {
      const result = await query("SELECT balance FROM credit_accounts WHERE user_id = $1", [String(userId)]);
      if (!result.rowCount) throw new HttpError(404, "CREDIT_ACCOUNT_NOT_FOUND", "Credit account not found.");
      return Number(result.rows[0].balance);
    },

    async spend({ userId, amount, reason = "spend", actor = "user", note = "", idempotencyKey = null }) {
      const cost = Math.max(0, int(amount));
      if (!cost) return { credits: await this.balance(userId), replayed: false };
      return withTransaction(async (client) => {
        const balance = await lockBalance(client, userId);
        const replay = await existingIdempotent(client, idempotencyKey, String(userId), -cost);
        if (replay) return { credits: balance, replayed: true };
        if (balance < cost) {
          throw new HttpError(402, "INSUFFICIENT_CREDITS", `Not enough credits: this action costs ${cost} and your balance is ${balance}.`);
        }
        const next = balance - cost;
        await client.query(
          "UPDATE credit_accounts SET balance = $2, updated_at = now() WHERE user_id = $1",
          [String(userId), next]
        );
        await writeLedger(client, {
          userId: String(userId), delta: -cost, balance: next, reason, actor, note,
          idempotencyKey: idempotencyKey || newId("spend")
        });
        return { credits: next, replayed: false };
      });
    },

    async adjust({ userId, delta, reason = "adjust", actor = "owner", note = "", idempotencyKey = null }) {
      const requested = int(delta);
      if (!requested) return { credits: await this.balance(userId), appliedDelta: 0, replayed: false };
      return withTransaction(async (client) => {
        const balance = await lockBalance(client, userId);
        const replay = await existingIdempotent(client, idempotencyKey, String(userId), requested);
        if (replay) return { credits: balance, appliedDelta: requested, replayed: true };
        if (requested < 0 && balance < Math.abs(requested)) {
          throw new HttpError(409, "INSUFFICIENT_CREDITS", "The adjustment would make the credit balance negative.");
        }
        const applied = requested;
        if (!applied) return { credits: balance, appliedDelta: 0, replayed: false };
        const next = balance + applied;
        if (!Number.isSafeInteger(next) || next > 2147483647) {
          throw new HttpError(400, "CREDIT_BALANCE_LIMIT", "The resulting credit balance exceeds the supported limit.");
        }
        await client.query(
          "UPDATE credit_accounts SET balance = $2, updated_at = now() WHERE user_id = $1",
          [String(userId), next]
        );
        await writeLedger(client, {
          userId: String(userId), delta: applied, balance: next, reason, actor, note,
          idempotencyKey: idempotencyKey || newId("adjust")
        });
        return { credits: next, appliedDelta: applied, replayed: false };
      });
    },

    async grant({ userId, amount, note = "", createdBy = "owner", idempotencyKey = null }) {
      const value = int(amount);
      if (value <= 0) throw new HttpError(400, "INVALID_AMOUNT", "Grant amount must be a positive integer.");
      return withTransaction(async (client) => {
        const balance = await lockBalance(client, userId);
        const replay = await existingIdempotent(client, idempotencyKey, String(userId), value);
        if (replay) return { credits: balance, replayed: true };
        const next = balance + value;
        if (!Number.isSafeInteger(next) || next > 2147483647) {
          throw new HttpError(400, "CREDIT_BALANCE_LIMIT", "The resulting credit balance exceeds the supported limit.");
        }
        const grantId = newId("g");
        const ledgerId = newId("cl");
        await client.query(
          "UPDATE credit_accounts SET balance = $2, updated_at = now() WHERE user_id = $1",
          [String(userId), next]
        );
        await client.query(
          "INSERT INTO credit_grants(id,user_id,amount,note,created_by) VALUES($1,$2,$3,$4,$5)",
          [grantId, String(userId), value, String(note || "").slice(0, 200), String(createdBy).slice(0, 40)]
        );
        await client.query(
          `INSERT INTO credit_ledger_entries
           (id,user_id,delta,balance_after,reason,actor,note,idempotency_key)
           VALUES($1,$2,$3,$4,'grant',$5,$6,$7)`,
          [ledgerId, String(userId), value, next, String(createdBy).slice(0, 40),
            String(note || `grant ${grantId}`).slice(0, 200), idempotencyKey || `grant:${grantId}`]
        );
        return { id: grantId, credits: next, amount: value, replayed: false };
      });
    },

    async listGrants({ limit = 100 } = {}) {
      const max = Math.max(1, Math.min(500, Number.parseInt(limit, 10) || 100));
      const result = await query(
        `SELECT g.id, g.user_id, u.username, g.amount, g.note, g.created_by,
                g.created_at, g.reversed_at
         FROM credit_grants g JOIN users u ON u.id = g.user_id
         WHERE g.reversed_at IS NULL ORDER BY g.created_at DESC LIMIT $1`,
        [max]
      );
      const total = await query("SELECT count(*)::int AS total, COALESCE(sum(amount),0)::int AS total_amount FROM credit_grants WHERE reversed_at IS NULL");
      return {
        items: result.rows.map((row) => ({
          id: row.id, userId: row.user_id, username: row.username,
          amount: Number(row.amount), note: row.note, by: row.created_by,
          createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
          reversedAt: row.reversed_at ? (row.reversed_at instanceof Date ? row.reversed_at.toISOString() : row.reversed_at) : null
        })),
        total: Number(total.rows[0].total),
        totalAmount: Number(total.rows[0].total_amount)
      };
    },

    async reverseGrant({ grantId, actor = "owner", idempotencyKey = null }) {
      return withTransaction(async (client) => {
        const grantResult = await client.query(
          "SELECT * FROM credit_grants WHERE id = $1 FOR UPDATE",
          [String(grantId)]
        );
        if (!grantResult.rowCount) throw new HttpError(404, "GRANT_NOT_FOUND", "Credit grant not found.");
        const grant = grantResult.rows[0];
        if (grant.reversed_at) throw new HttpError(409, "GRANT_ALREADY_REVERSED", "This grant has already been reversed.");
        const balance = await lockBalance(client, grant.user_id);
        const amount = Math.min(balance, Number(grant.amount));
        const next = balance - amount;
        let ledgerId = null;
        if (amount > 0) {
          ledgerId = newId("cl");
          await client.query(
            "UPDATE credit_accounts SET balance = $2, updated_at = now() WHERE user_id = $1",
            [grant.user_id, next]
          );
          await client.query(
            `INSERT INTO credit_ledger_entries
             (id,user_id,delta,balance_after,reason,actor,note,idempotency_key)
             VALUES($1,$2,$3,$4,'grant_reversed',$5,$6,$7)`,
            [ledgerId, grant.user_id, -amount, next, String(actor).slice(0, 40),
              `grant ${grant.id} reversed`.slice(0, 200), idempotencyKey || `grant_reverse:${grant.id}`]
          );
        }
        await client.query(
          "UPDATE credit_grants SET reversed_at = now(), reversal_ledger_id = $2 WHERE id = $1",
          [grant.id, ledgerId]
        );
        return { id: grant.id, credits: next, reversedAmount: amount };
      });
    }
  });
}
