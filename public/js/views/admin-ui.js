// Small presentational helpers shared by the admin console panels.

import { h } from "../ui.js";
import { errText } from "../i18n.js";

// Labelled form field: the control is wrapped in the <label> so it is associated implicitly.
export function field(label, control, hint, cls = "") {
  return h("label", { class: `field ${cls}`.trim() },
    h("span", { class: "label" }, label),
    control,
    hint ? h("span", { class: "hint" }, hint) : null);
}

// Localised error text; validation failures from the case library also show the server detail.
export function adminErr(err) {
  const base = errText(err);
  if (err && err.code === "INVALID_CASE" && err.message) return `${base} — ${err.message}`;
  return base;
}
