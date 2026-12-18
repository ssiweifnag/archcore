// Accept-Encoding negotiation shared by static serving and JSON responses.
// Picks the best encoding from an Accept-Encoding header (q-values honoured; br preferred).
export function negotiateEncoding(header) {
  if (!header) return "identity";
  const accepted = new Map();
  for (const part of String(header).split(",")) {
    const [nameRaw, ...params] = part.trim().toLowerCase().split(";");
    const name = nameRaw.trim();
    if (!name) continue;
    let q = 1;
    for (const p of params) {
      const m = /^\s*q\s*=\s*([0-9.]+)\s*$/.exec(p);
      if (m) q = Number.parseFloat(m[1]);
    }
    accepted.set(name, Number.isFinite(q) ? q : 0);
  }
  const qOf = (n) => (accepted.has(n) ? accepted.get(n) : accepted.has("*") ? accepted.get("*") : 0);
  const br = qOf("br");
  const gzip = qOf("gzip");
  if (br > 0 && br >= gzip) return "br";
  if (gzip > 0) return "gzip";
  return "identity";
}
