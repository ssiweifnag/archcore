// Client-side session state (current user + credits) with a tiny subscription list.

import { api, getToken, setToken } from "./api.js";

export const state = { user: null, credits: 0, ready: false };

const listeners = new Set();

export function onAuth(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  for (const fn of listeners) {
    try { fn(state); } catch (err) { console.error("[state] listener failed:", err); }
  }
}

export function isLoggedIn() { return Boolean(state.user); }
export function isOwner() { return Boolean(state.user && state.user.role === "owner"); }

export async function refreshMe() {
  if (!getToken()) {
    state.user = { id: "guest", username: "guest", role: "guest" };
    state.credits = 100;
    state.ready = true;
    emit();
    return;
  }
  try {
    const d = await api("/api/legacy/auth/me", { quiet401: true });
    state.user = d.user;
    state.credits = d.user.credits;
  } catch {
    setToken("");
    state.user = { id: "guest", username: "guest", role: "guest" };
    state.credits = 100;
  }
  state.ready = true;
  emit();
}

export function setSession(token, user) {
  setToken(token);
  state.user = user;
  state.credits = user.credits;
  state.ready = true;
  emit();
}

export function clearSession() {
  setToken("");
  state.user = { id: "guest", username: "guest", role: "guest" };
  state.credits = 100;
  emit();
}

export function setCredits(n) {
  if (n == null) return;
  const v = typeof n === "string" ? n : (Number.isFinite(n) ? n : null);
  if (v === null) return;
  state.credits = v;
  if (state.user) state.user.credits = v;
  emit();
}
