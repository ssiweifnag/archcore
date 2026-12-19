import assert from "node:assert/strict";
import { isBlockedIpAddress } from "../lib/mcp-http.mjs";

for (const address of [
  "0.1.2.3", "10.0.0.1", "100.64.0.1", "127.0.0.1", "169.254.1.1",
  "172.16.0.1", "172.31.255.254", "192.0.2.1", "192.168.1.1",
  "198.18.0.1", "198.51.100.1", "203.0.113.1", "224.0.0.1", "240.0.0.1",
  "::", "::1", "fc00::1", "fd12::1", "fe80::1", "ff02::1",
  "::ffff:127.0.0.1", "::ffff:10.0.0.1", "2001:0::1", "2001:2::1", "2001:20::1", "2001:db8::1", "2002::1"
]) {
  assert.equal(isBlockedIpAddress(address), true, address + " must be blocked");
}
for (const address of [
  "1.1.1.1", "8.8.8.8", "9.9.9.9",
  "2001:4860:4860::8888", "2606:4700:4700::1111"
]) {
  assert.equal(isBlockedIpAddress(address), false, address + " should be globally routable");
}
assert.equal(isBlockedIpAddress("not-an-ip"), true, "non-IP input is not an address");
console.log("[mcp-ssrf-contract] reserved/private IPv4, IPv6 and mapped ranges blocked; public global addresses accepted");
