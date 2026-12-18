// Small, safe-by-construction Markdown → HTML renderer for the subset our content uses.
// Raw HTML in the source is escaped; only generated tags reach innerHTML.

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function renderInline(text) {
  const codes = [];
  let s = String(text).replace(/`([^`]+)`/g, (_, c) => {
    codes.push(c);
    return `\u0000${codes.length - 1}\u0000`;
  });
  s = escapeHtml(s);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, url) => {
    const safe = /^(https?:\/\/|\/|#)/i.test(url) ? url : "#";
    const ext = /^https?:/i.test(safe) ? ' target="_blank" rel="noopener noreferrer"' : "";
    return `<a href="${safe}"${ext}>${label}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, "$1<em>$2</em>");
  s = s.replace(/(^|[^\w])_([^_\s][^_]*?)_(?=[^\w]|$)/g, "$1<em>$2</em>");
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${escapeHtml(codes[Number(i)])}</code>`);
  return s;
}

const RE_HEADING = /^(#{1,4})\s+(.*)$/;
const RE_HR = /^\s*(-{3,}|\*{3,})\s*$/;
const RE_IMG = /^!\[([^\]]*)\]\(([^)\s]+)\)\s*$/;
const RE_UL = /^\s*[-*+]\s+(.*)$/;
const RE_OL = /^\s*\d+[.)]\s+(.*)$/;
const RE_TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((c) => c.trim());
}

function figureHtml(alt, url) {
  const safe = /^(https?:\/\/|\/|data:image\/)/i.test(url) ? url : "";
  if (!safe) return "";
  return `<figure class="md-fig"><img src="${escapeHtml(safe)}" alt="${escapeHtml(alt)}" loading="lazy"><figcaption>${escapeHtml(alt)}</figcaption></figure>`;
}

/**
 * Render markdown to HTML.
 * @param {string} src
 * @param {{ gallery?: boolean }} [opts] When gallery is true, consecutive images under the
 *   final level-1 heading ("6. …") are grouped into a responsive gallery grid.
 */
export function mdToHtml(src, opts = {}) {
  const lines = String(src || "").replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let i = 0;
  let galleryMode = false;
  let galleryBuf = [];

  const flushGallery = () => {
    if (galleryBuf.length) {
      out.push(`<div class="md-gallery">${galleryBuf.join("")}</div>`);
      galleryBuf = [];
    }
  };

  while (i < lines.length) {
    const line = lines[i];

    // fenced code
    if (/^\s*```/.test(line)) {
      flushGallery();
      const buf = [];
      i += 1;
      while (i < lines.length && !/^\s*```/.test(lines[i])) { buf.push(lines[i]); i += 1; }
      i += 1;
      out.push(`<pre><code>${escapeHtml(buf.join("\n"))}</code></pre>`);
      continue;
    }

    if (!line.trim()) { flushGallery(); i += 1; continue; }

    const img = RE_IMG.exec(line);
    if (img) {
      const f = figureHtml(img[1], img[2]);
      if (f) { if (galleryMode) galleryBuf.push(f); else out.push(f); }
      i += 1;
      continue;
    }
    flushGallery();

    const hd = RE_HEADING.exec(line);
    if (hd) {
      const level = hd[1].length;
      const text = hd[2].trim();
      if (level === 1 && opts.gallery && (/^6[.、\s]/.test(text) || /圖片集|image gallery/i.test(text))) galleryMode = true;
      out.push(`<h${level}>${renderInline(text)}</h${level}>`);
      i += 1;
      continue;
    }

    if (RE_HR.test(line)) { out.push("<hr>"); i += 1; continue; }

    if (/^\s*>\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) { buf.push(lines[i].replace(/^\s*>\s?/, "")); i += 1; }
      out.push(`<blockquote><p>${buf.map((b) => renderInline(b)).join("<br>")}</p></blockquote>`);
      continue;
    }

    // table: header row followed by separator row
    if (line.includes("|") && i + 1 < lines.length && RE_TABLE_SEP.test(lines[i + 1])) {
      const head = splitRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) { rows.push(splitRow(lines[i])); i += 1; }
      const th = head.map((c) => `<th>${renderInline(c)}</th>`).join("");
      const body = rows.map((r) => `<tr>${r.map((c) => `<td>${renderInline(c)}</td>`).join("")}</tr>`).join("");
      out.push(`<div class="md-table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`);
      continue;
    }

    // lists
    if (RE_UL.test(line) || RE_OL.test(line)) {
      const ordered = RE_OL.test(line);
      const items = [];
      const re = ordered ? RE_OL : RE_UL;
      while (i < lines.length) {
        const m = re.exec(lines[i]);
        if (m) { items.push(m[1]); i += 1; continue; }
        // continuation line of the previous item
        if (items.length && /^\s{2,}\S/.test(lines[i])) { items[items.length - 1] += " " + lines[i].trim(); i += 1; continue; }
        break;
      }
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}>${items.map((it) => `<li>${renderInline(it)}</li>`).join("")}</${tag}>`);
      continue;
    }

    // paragraph
    const para = [];
    while (i < lines.length && lines[i].trim() && !RE_HEADING.test(lines[i]) && !RE_IMG.test(lines[i]) && !RE_HR.test(lines[i]) && !RE_UL.test(lines[i]) && !RE_OL.test(lines[i]) && !/^\s*```/.test(lines[i]) && !/^\s*>\s?/.test(lines[i])) {
      if (lines[i].includes("|") && i + 1 < lines.length && RE_TABLE_SEP.test(lines[i + 1])) break;
      para.push(lines[i]);
      i += 1;
    }
    if (para.length) out.push(`<p>${para.map((p) => renderInline(p)).join("<br>")}</p>`);
    else i += 1;
  }
  flushGallery();
  return out.join("\n");
}
