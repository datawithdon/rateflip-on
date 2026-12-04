import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const html = readFileSync(new URL("index.html", root), "utf8");
const headers = readFileSync(new URL("_headers", root), "utf8");

// Parse into { pattern: [[name, value], ...] }.
const rules = {};
let cur = null;
for (const line of headers.split("\n")) {
  if (!line.trim() || line.trim().startsWith("#")) continue;
  if (!/^\s/.test(line)) { rules[(cur = line.trim())] = []; continue; }
  const i = line.indexOf(":");
  rules[cur].push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
}
const get = (pat, name) => (rules[pat] || []).find(([k]) => k === name)?.[1];

test("the HTML page gets the meta CSP + frame-ancestors 'none'", () => {
  const meta = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)[1];
  for (const pat of ["/", "/index.html"]) assert.equal(get(pat, "Content-Security-Policy"), `${meta}; frame-ancestors 'none'`, pat);
});

test("no CSP on /* or /sw.js (it would block the service worker's fetches)", () => {
  assert.equal(get("/*", "Content-Security-Policy"), undefined);
  assert.equal(get("/sw.js", "Content-Security-Policy"), undefined);
});

test("_headers sets the other security headers for every path", () => {
  for (const h of ["X-Frame-Options: DENY", "X-Content-Type-Options: nosniff", "Referrer-Policy: no-referrer", "Cross-Origin-Opener-Policy: same-origin", "Strict-Transport-Security:"]) {
    assert.ok(headers.includes(h), h);
  }
  assert.match(headers, /^\/\*$/m);
});
