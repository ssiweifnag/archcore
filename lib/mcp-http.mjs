// SSRF-resistant HTTP transport for external MCP servers.
// DNS answers are checked as a set and the selected public IP is pinned to the
// socket lookup callback, preventing a second DNS lookup from rebinding at connect time.
import dns from "node:dns/promises";
import net from "node:net";
import http from "node:http";
import https from "node:https";

const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_REDIRECTS = 3;

function ipv4Blocked(address) {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b, c] = parts;
  return a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || (b === 0 && c === 0) || (b === 0 && c === 2) || (b === 88 && c === 99) || (b === 0 && c === 9) || (b === 0 && c === 10))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224;
}

function ipv6Bytes(address) {
  let value = String(address).toLowerCase().split("%")[0];
  if (value.includes(".")) {
    const at = value.lastIndexOf(":");
    const v4 = value.slice(at + 1);
    if (!net.isIP(v4) || net.isIP(v4) !== 4) return null;
    const octets = v4.split(".").map(Number);
    value = value.slice(0, at) + ":" + (((octets[0] << 8) | octets[1]).toString(16)) + ":" + (((octets[2] << 8) | octets[3]).toString(16));
  }
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - left.length - right.length;
  if ((halves.length === 1 && missing !== 0) || (halves.length === 2 && missing < 1)) return null;
  const words = [...left, ...Array(missing).fill("0"), ...right].map((part) => Number.parseInt(part || "0", 16));
  if (words.length !== 8 || words.some((n) => !Number.isInteger(n) || n < 0 || n > 0xffff)) return null;
  return words.flatMap((n) => [n >> 8, n & 255]);
}

export function isBlockedIpAddress(address) {
  const family = net.isIP(String(address || "").split("%")[0]);
  if (family === 4) return ipv4Blocked(String(address));
  if (family !== 6) return true;
  const bytes = ipv6Bytes(address);
  if (!bytes) return true;
  const allZero = bytes.every((n) => n === 0);
  if (allZero || (bytes.slice(0, 15).every((n) => n === 0) && bytes[15] === 1)) return true;
  // IPv4-mapped IPv6 (::ffff:a.b.c.d).
  if (bytes.slice(0, 10).every((n) => n === 0) && bytes[10] === 255 && bytes[11] === 255) {
    return ipv4Blocked(bytes.slice(12).join("."));
  }
  // Only global-unicast 2000::/3 is accepted. This excludes unspecified,
  // loopback, ULA, link-local, multicast, transition and reserved ranges.
  if ((bytes[0] & 0xe0) !== 0x20) return true;
  // Documentation, benchmarking and special-purpose IPv6 ranges.
  if (bytes[0] === 0x20 && bytes[1] === 0x01 && bytes[2] === 0x0d && bytes[3] === 0xb8) return true; // 2001:db8::/32
  if (bytes[0] === 0x20 && bytes[1] === 0x01 && bytes[2] === 0x00 && (bytes[3] & 0xfe) === 0x00) return true; // 2001:0::/23 IETF special-purpose
  if (bytes[0] === 0x20 && bytes[1] === 0x01 && bytes[2] === 0x00 && bytes[3] === 0x02) return true; // 2001:2::/48 benchmarking
  if (bytes[0] === 0x20 && bytes[1] === 0x01 && bytes[2] === 0x00 && ((bytes[3] & 0xf0) === 0x10 || (bytes[3] & 0xf0) === 0x20)) return true; // ORCHID v1/v2
  if (bytes[0] === 0x20 && bytes[1] === 0x02) return true; // 6to4 embeds IPv4
  if (bytes[0] === 0x00 && bytes[1] === 0x64 && bytes[2] === 0xff && bytes[3] === 0x9b) return true; // NAT64 well-known prefix
  return false;
}

function privateOverrideEnabled() {
  const value = String(process.env.ARCHCORE_MCP_ALLOW_PRIVATE || "").trim().toLowerCase();
  return value === "1" || value === "true" || value === "yes";
}

function cleanUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new Error("MCP endpoint is not a valid URL."); }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("MCP endpoint must be an http(s) URL without credentials.");
  }
  return url;
}

async function resolvePinned(url, timeoutMs) {
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  let addresses;
  try {
    if (net.isIP(hostname)) addresses = [{ address: hostname, family: net.isIP(hostname) }];
    else {
      let timer;
      try {
        addresses = await Promise.race([
          dns.lookup(hostname, { all: true, verbatim: true }),
          new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error("MCP DNS lookup timed out."), { code: "MCP_DNS_TIMEOUT" })), Math.min(timeoutMs, 5000)); })
        ]);
      } finally { if (timer) clearTimeout(timer); }
    }
  } catch {
    throw Object.assign(new Error("MCP endpoint hostname could not be resolved."), { code: "MCP_DNS_FAILED" });
  }
  if (!addresses.length) throw Object.assign(new Error("MCP endpoint hostname has no DNS addresses."), { code: "MCP_DNS_FAILED" });
  if (!privateOverrideEnabled() && addresses.some((item) => isBlockedIpAddress(item.address))) {
    throw Object.assign(new Error("MCP endpoint resolves to a private, reserved or non-global address."), { code: "MCP_BLOCKED_ADDRESS" });
  }
  const selected = addresses.find((item) => privateOverrideEnabled() || !isBlockedIpAddress(item.address));
  if (!selected) throw Object.assign(new Error("MCP endpoint has no permitted address."), { code: "MCP_BLOCKED_ADDRESS" });
  return selected;
}

function requestOnce(url, pinned, payload, timeoutMs) {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === "https:" ? https : http;
    const hostname = url.hostname.replace(/^\[|\]$/g, "");
    const body = Buffer.from(JSON.stringify(payload));
    const request = transport.request(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "Content-Length": body.length
      },
      servername: net.isIP(hostname) ? undefined : hostname,
      lookup: (_host, options, callback) => {
        if (options && options.all) callback(null, [{ address: pinned.address, family: pinned.family }]);
        else callback(null, pinned.address, pinned.family);
      }
    }, (response) => {
      const chunks = [];
      let size = 0;
      response.on("data", (chunk) => {
        size += chunk.length;
        if (size > MAX_RESPONSE_BYTES) {
          request.destroy(Object.assign(new Error("MCP response exceeded the size limit."), { code: "MCP_RESPONSE_TOO_LARGE" }));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => resolve({
        status: response.statusCode || 0,
        headers: response.headers,
        body: Buffer.concat(chunks).toString("utf8")
      }));
      response.on("error", reject);
    });
    request.setTimeout(timeoutMs, () => request.destroy(Object.assign(new Error("MCP request timed out."), { code: "MCP_TIMEOUT" })));
    request.on("error", reject);
    request.end(body);
  });
}

export async function postMcpJsonRpc(endpoint, payload, timeoutMs = 15000) {
  let url = cleanUrl(endpoint);
  for (let redirects = 0; ; redirects += 1) {
    const pinned = await resolvePinned(url, timeoutMs);
    const response = await requestOnce(url, pinned, payload, timeoutMs);
    if ([307, 308].includes(response.status) && response.headers.location) {
      if (redirects >= MAX_REDIRECTS) throw Object.assign(new Error("MCP endpoint redirected too many times."), { code: "MCP_REDIRECT_LIMIT" });
      const next = cleanUrl(new URL(response.headers.location, url).toString());
      if (url.protocol === "https:" && next.protocol !== "https:") {
        throw Object.assign(new Error("MCP endpoint redirect cannot downgrade HTTPS."), { code: "MCP_REDIRECT_DOWNGRADE" });
      }
      url = next;
      continue;
    }
    if (response.status >= 300 && response.status < 400) {
      throw Object.assign(new Error("MCP endpoint returned an unsupported redirect."), { code: "MCP_REDIRECT_BLOCKED" });
    }
    return response;
  }
}
