// Transitional JSON persistence adapter. PostgreSQL repositories are being
// introduced domain-by-domain; this adapter remains the active runtime store
// until each caller has been converted and verified.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "..");
export const PUBLIC_DIR = path.join(ROOT, "public");
export const RUNTIME_DIR = process.env.ARCHCORE_DATA_DIR
  ? path.resolve(process.env.ARCHCORE_DATA_DIR)
  : path.join(ROOT, "data", "runtime");

const cache = new Map();

function fileFor(name) {
  if (!/^[a-z][a-z0-9_]{1,40}$/.test(String(name))) {
    throw new Error("Invalid store name.");
  }
  return path.join(RUNTIME_DIR, `${name}.json`);
}

export function load(name, fallback) {
  if (cache.has(name)) return cache.get(name);
  let value = fallback;
  try {
    value = JSON.parse(fs.readFileSync(fileFor(name), "utf8"));
  } catch (err) {
    if (err.code !== "ENOENT") console.error(`[store] failed to read ${name}:`, err.message);
  }
  cache.set(name, value);
  return value;
}

// set/save throw on persistence errors so callers cannot return a false success.
// On failure, discard the mutated cache value and restore the last disk snapshot.
export function set(name, value) {
  cache.set(name, value);
  save(name);
}

export function save(name) {
  if (!cache.has(name)) return;
  const target = fileFor(name);
  const tmp = `${target}.${process.pid}.tmp`;
  try {
    fs.mkdirSync(RUNTIME_DIR, { recursive: true, mode: 0o700 });
    fs.writeFileSync(tmp, JSON.stringify(cache.get(name), null, 2), { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmp, target);
    try { fs.chmodSync(target, 0o600); } catch { /* best effort on non-POSIX filesystems */ }
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* no temporary file to clean */ }
    try {
      cache.set(name, JSON.parse(fs.readFileSync(target, "utf8")));
    } catch {
      cache.delete(name);
    }
    throw new Error(`[store] failed to write ${name}: ${err.message}`, { cause: err });
  }
}
