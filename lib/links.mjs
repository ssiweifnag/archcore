// Owner-managed external links shown on the public About page.
// Persisted in <ARCHCORE_DATA_DIR>/links.json; only http(s) URLs are accepted.

import { load, set } from "./store.mjs";
import { HttpError, uid } from "./util.mjs";
import { readLinksState, saveLinksState, assertPostgresLinksReady, exportLinksState } from "./links-storage-runtime.mjs";

const STORE_KEY = "links";
const MAX_LINKS = 100;
const MAX_URL = 500;
let postgresItems = null;
let mutationTail = Promise.resolve();
const isPostgres = () => String(process.env.ARCHCORE_STORAGE_DRIVER || "json").trim().toLowerCase() === "postgres";
function withMutationLock(work) { const current = mutationTail.then(work, work); mutationTail = current.then(() => undefined, () => undefined); return current; }

function readState() {
  const s = isPostgres() ? { items: postgresItems || [] } : load(STORE_KEY, { items: [] });
  return { items: Array.isArray(s.items) ? s.items : [] };
}

async function write(items) {
  if (isPostgres()) {
    await saveLinksState(items);
    postgresItems = items;
  } else {
    set(STORE_KEY, { items });
  }
}

function text(v, max) {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function normalizeUrl(raw) {
  const s = String(raw ?? "").trim();
  if (s.length < 8 || s.length > MAX_URL) {
    throw new HttpError(400, "INVALID_URL", `URL must be 8–${MAX_URL} characters.`);
  }
  let u;
  try { u = new URL(s); } catch { throw new HttpError(400, "INVALID_URL", "URL is not valid."); }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new HttpError(400, "INVALID_URL", "URL must start with http:// or https://.");
  }
  if (u.username || u.password) {
    throw new HttpError(400, "INVALID_URL", "URL must not contain credentials.");
  }
  return u.toString();
}

function sortItems(items) {
  return [...items].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.createdAt).localeCompare(String(b.createdAt)));
}

function toPublic(item) {
  return { id: item.id, titleZh: item.titleZh, titleEn: item.titleEn, descZh: item.descZh, descEn: item.descEn, url: item.url };
}

export function publicLinks() {
  return sortItems(readState().items.filter((x) => x.enabled !== false)).map(toPublic);
}

export function listLinks() {
  return sortItems(readState().items);
}

function cleanOrder(v, fallback) {
  if (v === undefined || v === null || v === "") return fallback;
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? Math.max(0, Math.min(9999, n)) : fallback;
}

function validateFields(input, base) {
  const titleZh = input.titleZh !== undefined ? text(input.titleZh, 120) : base.titleZh;
  const titleEn = input.titleEn !== undefined ? text(input.titleEn, 120) : base.titleEn;
  if (!titleZh && !titleEn) throw new HttpError(400, "INVALID_LINK", "A title in Traditional Chinese or English is required.");
  const url = input.url !== undefined ? normalizeUrl(input.url) : base.url;
  return {
    titleZh,
    titleEn,
    url,
    descZh: input.descZh !== undefined ? text(input.descZh, 300) : base.descZh,
    descEn: input.descEn !== undefined ? text(input.descEn, 300) : base.descEn,
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : base.enabled,
    order: cleanOrder(input.order, base.order)
  };
}

async function createLinkInternal(input, { by = "owner" } = {}) {
  const body = input && typeof input === "object" ? input : {};
  const state = readState();
  if (state.items.length >= MAX_LINKS) {
    throw new HttpError(409, "LINK_LIMIT", `At most ${MAX_LINKS} links can be stored.`);
  }
  const base = { titleZh: "", titleEn: "", url: "", descZh: "", descEn: "", enabled: true, order: 100 };
  if (body.url === undefined) throw new HttpError(400, "INVALID_URL", "URL is required.");
  const fields = validateFields(body, base);
  const item = {
    id: uid("l"), ...fields,
    createdAt: new Date().toISOString(), createdBy: String(by || "owner").slice(0, 40)
  };
  await write([...state.items, item]);
  return item;
}

async function updateLinkInternal(id, input, { by = "owner" } = {}) {
  const body = input && typeof input === "object" ? input : {};
  const state = readState();
  const current = state.items.find((x) => x.id === id);
  if (!current) throw new HttpError(404, "LINK_NOT_FOUND", "Link not found.");
  const fields = validateFields(body, current);
  const updated = {
    ...current, ...fields,
    updatedAt: new Date().toISOString(), updatedBy: String(by || "owner").slice(0, 40)
  };
  await write(state.items.map((x) => (x.id === id ? updated : x)));
  return updated;
}

async function deleteLinkInternal(id) {
  const state = readState();
  if (!state.items.some((x) => x.id === id)) throw new HttpError(404, "LINK_NOT_FOUND", "Link not found.");
  await write(state.items.filter((x) => x.id !== id));
  return { id };
}


export async function initLinks() {
  if (isPostgres()) {
    await assertPostgresLinksReady();
    postgresItems = await readLinksState();
  }
  return { total: readState().items.length };
}

export const createLink = (...args) => withMutationLock(() => createLinkInternal(...args));
export const updateLink = (...args) => withMutationLock(() => updateLinkInternal(...args));
export const deleteLink = (...args) => withMutationLock(() => deleteLinkInternal(...args));

export function exportLinksSnapshot() {
  return exportLinksState(readState().items);
}

export async function restoreLinksSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot) || !Array.isArray(snapshot.items)) {
    throw new HttpError(400, "INVALID_LINKS_BACKUP", "Links backup must contain an items array.");
  }
  await write(snapshot.items);
  return { total: snapshot.items.length };
}
