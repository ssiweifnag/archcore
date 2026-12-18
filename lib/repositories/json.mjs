// Async JSON repository adapter used during the gradual store migration.
// Each key is atomically replaced on disk. It is process-local and must not be
// used as a multi-instance database; PostgreSQL is the production target.
import fs from "node:fs/promises";
import path from "node:path";

const KEY_RE = /^[a-z][a-z0-9_]{1,40}$/;

function validateKey(key) {
  if (!KEY_RE.test(String(key))) throw new Error("Invalid repository key.");
  return String(key);
}

export function createJsonRepository({ directory }) {
  if (!directory) throw new Error("JSON repository directory is required.");
  const root = path.resolve(directory);
  const locks = new Map();

  function fileFor(key) {
    return path.join(root, `${validateKey(key)}.json`);
  }

  async function serialize(key, work) {
    const previous = locks.get(key) || Promise.resolve();
    const current = previous.catch(() => {}).then(work);
    locks.set(key, current);
    try { return await current; }
    finally { if (locks.get(key) === current) locks.delete(key); }
  }

  return Object.freeze({
    driver: "json",
    async get(key, fallback = null) {
      try {
        return JSON.parse(await fs.readFile(fileFor(key), "utf8"));
      } catch (err) {
        if (err.code === "ENOENT") return fallback;
        throw new Error(`[repository:json] failed to read ${key}: ${err.message}`, { cause: err });
      }
    },
    async put(key, value) {
      return serialize(validateKey(key), async () => {
        const target = fileFor(key);
        const temp = `${target}.${process.pid}.${cryptoRandom()}.tmp`;
        try {
          await fs.mkdir(root, { recursive: true, mode: 0o700 });
          await fs.writeFile(temp, JSON.stringify(value), { encoding: "utf8", mode: 0o600, flag: "wx" });
          await fs.rename(temp, target);
          try { await fs.chmod(target, 0o600); } catch { /* best effort */ }
          return value;
        } catch (err) {
          try { await fs.unlink(temp); } catch { /* no temp file */ }
          throw new Error(`[repository:json] failed to write ${key}: ${err.message}`, { cause: err });
        }
      });
    },
    async update(key, updater, fallback = null) {
      if (typeof updater !== "function") throw new TypeError("Repository updater must be a function.");
      return serialize(validateKey(key), async () => {
        let current;
        try { current = JSON.parse(await fs.readFile(fileFor(key), "utf8")); }
        catch (err) {
          if (err.code !== "ENOENT") throw new Error(`[repository:json] failed to read ${key}: ${err.message}`, { cause: err });
          current = fallback;
        }
        const next = await updater(current);
        const target = fileFor(key);
        const temp = `${target}.${process.pid}.${cryptoRandom()}.tmp`;
        try {
          await fs.mkdir(root, { recursive: true, mode: 0o700 });
          await fs.writeFile(temp, JSON.stringify(next), { encoding: "utf8", mode: 0o600, flag: "wx" });
          await fs.rename(temp, target);
          try { await fs.chmod(target, 0o600); } catch { /* best effort */ }
          return next;
        } catch (err) {
          try { await fs.unlink(temp); } catch { /* no temp file */ }
          throw new Error(`[repository:json] failed to update ${key}: ${err.message}`, { cause: err });
        }
      });
    },
    async delete(key) {
      return serialize(validateKey(key), async () => {
        try { await fs.unlink(fileFor(key)); return true; }
        catch (err) { if (err.code === "ENOENT") return false; throw err; }
      });
    },
    async health() {
      await fs.mkdir(root, { recursive: true, mode: 0o700 });
      return { ok: true, driver: "json" };
    }
  });
}

function cryptoRandom() {
  return Math.random().toString(36).slice(2);
}
