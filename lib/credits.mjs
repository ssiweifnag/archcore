// Credit prices. Defaults below ship with the platform; the owner can override any
// price from the admin console (persisted under the "credits" section of
// settings.json). Prices are REAL: every new account starts with SIGNUP_BONUS
// credits (200) on registration, and each AI action deducts its configured price
// (0 means free). The owner can top up balances through credit grants.

import { HttpError } from "./util.mjs";
import { readSection, writeSection } from "./runtime-settings.mjs";

const SECTION = "credits";
const MIN_COST = 0;
const MAX_COST = 999;

// Credits granted to every newly registered account.
export const SIGNUP_BONUS = 200;

export const CREDIT_COSTS = Object.freeze({
  planning_new: 10,
  planning_refine: 8,
  planning_summarize: 6,
  planning_ask: 4,
  summarize: 2,
  history_ask: 1,
  course_ask: 1
});

export const CREDIT_LABELS = Object.freeze({
  planning_new: "智能策劃・新建策劃書",
  planning_refine: "智能策劃・深化修訂",
  planning_summarize: "智能策劃・總結策劃書",
  planning_ask: "智能策劃・補充提問",
  summarize: "案例總結",
  history_ask: "時空鑑築・歷史問答",
  course_ask: "知築經緯・培養方案問答"
});

export const CREDIT_KEYS = Object.freeze(Object.keys(CREDIT_COSTS));

function intInRange(raw, key) {
  const n = typeof raw === "number" ? raw : Number(String(raw ?? "").trim());
  if (!Number.isInteger(n) || n < MIN_COST || n > MAX_COST) {
    throw new HttpError(
      400,
      "INVALID_CREDIT_COST",
      `Credit cost for "${key}" must be a whole number between ${MIN_COST} and ${MAX_COST}.`
    );
  }
  return n;
}

function savedCosts() {
  const section = readSection(SECTION);
  const src = section.costs && typeof section.costs === "object" && !Array.isArray(section.costs)
    ? section.costs
    : {};
  const out = {};
  for (const key of CREDIT_KEYS) {
    const v = src[key];
    out[key] = Number.isInteger(v) && v >= MIN_COST && v <= MAX_COST ? v : CREDIT_COSTS[key];
  }
  return out;
}

// Current effective prices (defaults merged with owner overrides).
export function creditCosts() {
  return savedCosts();
}

export function creditCost(action) {
  return savedCosts()[action];
}

export function creditCostsMeta() {
  const section = readSection(SECTION);
  return {
    updatedAt: typeof section.updatedAt === "string" ? section.updatedAt : "",
    updatedBy: typeof section.updatedBy === "string" ? section.updatedBy : ""
  };
}

// Owner-facing view: effective prices, defaults and labels in one object. No secrets.
export function creditCostsView() {
  return {
    costs: savedCosts(),
    defaults: { ...CREDIT_COSTS },
    labels: { ...CREDIT_LABELS },
    limits: { min: MIN_COST, max: MAX_COST },
    ...creditCostsMeta()
  };
}

// Patch one or more prices. Unknown keys are rejected so typos never silently
// create a useless setting.
export async function updateCreditCosts(body = {}, by = "owner") {
  const input = body && typeof body === "object" && body.costs && typeof body.costs === "object"
    ? body.costs
    : body;
  if (!input || typeof input !== "object" || Array.isArray(input) || !Object.keys(input).length) {
    throw new HttpError(400, "EMPTY_CREDIT_PATCH", "Provide at least one credit cost to update.");
  }
  const next = savedCosts();
  for (const [key, value] of Object.entries(input)) {
    if (!CREDIT_KEYS.includes(key)) {
      throw new HttpError(400, "UNKNOWN_CREDIT_KEY", `Unknown credit action "${key}".`);
    }
    next[key] = intInRange(value, key);
  }
  const saved = {
    costs: next,
    updatedAt: new Date().toISOString(),
    updatedBy: String(by || "owner").slice(0, 40)
  };
  await writeSection(SECTION, saved);
  return creditCostsView();
}

// Restore every price to the shipped default.
export async function resetCreditCosts(by = "owner") {
  await writeSection(SECTION, {
    costs: { ...CREDIT_COSTS },
    updatedAt: new Date().toISOString(),
    updatedBy: String(by || "owner").slice(0, 40)
  });
  return creditCostsView();
}
