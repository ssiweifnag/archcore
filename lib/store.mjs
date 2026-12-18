// Tiny JSON-file persistence layer. Runtime data lives in data/runtime/*.json.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "..");
export const PUBLIC_DIR = path.join(ROOT, "public");
// Runtime data directory. Override with ARCHCORE_DATA_DIR to keep state on a
// mounted volume (Docker, PaaS) instead of inside the source tree.
export const RUNTIME_DIR = process.env.ARCHCORE_DATA_DIR
  ? path.resolve(process.env.ARCHCORE_DATA_DIR)
  : path.join(ROOT, "data", "runtime");

const cache = new Map();

function fileFor(name) {
  return path.join(RUNTIME_DIR, `${name}.json`);
}

export function load(name, fallback) {
  if (cache.has(name)) return cache.get(name);
  let value = fallback;
  try {
    const raw = fs.readFileSync(fileFor(name), "utf8");
    value = JSON.parse(raw);
  } catch (err) {
    if (err.code !== "ENOENT") console.error(`[store] failed to read ${name}:`, err.message);
  }
  cache.set(name, value);
  return value;
}

// Replace a stored value and flush it to disk in one step.
export function set(name, value) {
  cache.set(name, value);
  save(name);
}

export function save(name) {
  if (!cache.has(name)) return;
  try {
    fs.mkdirSync(RUNTIME_DIR, { recursive: true });
    const target = fileFor(name);
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(cache.get(name), null, 2), "utf8");
    fs.renameSync(tmp, target);
  } catch (err) {
    console.error(`[store] failed to write ${name}:`, err.message);
  }
}
