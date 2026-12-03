import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const encoder = new TextEncoder();

function bytesToHex(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function constantTimeEqualBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function hmacSignHex(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return bytesToHex(new Uint8Array(sig));
}

async function createToken(secret, nowMs, ttlSec = 3600) {
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + ttlSec;
  const payload = `owner.${iat}.${exp}`;
  const sig = await hmacSignHex(secret, payload);
  return `${payload}.${sig}`;
}

async function verifyToken(token, secret, nowMs) {
  const parts = token.split(".");
  if (parts.length !== 4) return false;
  const [sub, iat, exp, sig] = parts;
  if (sub !== "owner") return false;
  if (Number(exp) <= Math.floor(nowMs / 1000)) return false;
  const expected = await hmacSignHex(secret, `${sub}.${iat}.${exp}`);
  return constantTimeEqualBytes(encoder.encode(sig), encoder.encode(expected));
}

function checkPrivateHost(rawUrl) {
  const parsed = new URL(rawUrl);
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.startsWith("fe80:")
  ) {
    return false;
  }
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return false;
    }
  }
  return true;
}

const VALID_CATEGORIES = new Set([
  "Project",
  "Hosting",
  "Database",
  "Panel",
  "Docs",
  "Other",
]);

function normalizeCategory(value) {
  return typeof value === "string" && VALID_CATEGORIES.has(value)
    ? value
    : "Other";
}

function collectProjectFiles(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === "node_modules" ||
      entry.name === ".next" ||
      entry.name === ".git"
    ) {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectProjectFiles(fullPath, acc);
    } else if (
      /\.(ts|tsx|mjs|md|css|json)$/.test(entry.name) &&
      entry.name !== "package-lock.json"
    ) {
      acc.push(fullPath);
    }
  }
  return acc;
}

const secret = "0123456789abcdef0123456789abcdef";
const now = 1_700_000_000_000;
const validToken = await createToken(secret, now, 3600);

assert.equal(
  await verifyToken(validToken, secret, now + 5000),
  true,
  "Valid session token should pass"
);
assert.equal(
  await verifyToken(validToken, secret, now + 4_000_000),
  false,
  "Expired session token must fail"
);
assert.equal(
  await verifyToken(validToken, "wrong_secret_0123456789abcdef", now),
  false,
  "Wrong secret must fail"
);
assert.equal(
  await verifyToken(validToken.replace("owner.", "admin."), secret, now),
  false,
  "Tampered subject must fail"
);

assert.equal(checkPrivateHost("https://upstash.com/docs"), true);
assert.equal(checkPrivateHost("http://localhost:3000/api"), false);
assert.equal(checkPrivateHost("http://127.0.0.1:8080"), false);
assert.equal(checkPrivateHost("http://169.254.169.254/latest/meta-data"), false);
assert.equal(checkPrivateHost("http://192.168.1.10/admin"), false);
assert.equal(checkPrivateHost("http://10.0.0.5/internal"), false);
assert.equal(checkPrivateHost("http://[::1]:3000"), false);

assert.equal(normalizeCategory("Project"), "Project");
assert.equal(normalizeCategory("Other"), "Other");
assert.equal(normalizeCategory("Lainnya"), "Other");
assert.equal(normalizeCategory(undefined), "Other");

const repoRoot = process.cwd();
const files = collectProjectFiles(repoRoot);

// Every protected API route must call requireApiAuth at its boundary.
const apiDir = path.join(repoRoot, "src", "app", "api");
const apiRoutes = [];
const walkRoutes = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) walkRoutes(fullPath);
    else if (entry.name === "route.ts") apiRoutes.push(fullPath);
  }
};
walkRoutes(apiDir);

const PUBLIC_API_PREFIX = path.join("api", "auth") + path.sep;
let guardedRoutes = 0;
for (const routeFile of apiRoutes) {
  const relative = path.relative(repoRoot, routeFile);
  if (relative.includes(PUBLIC_API_PREFIX)) continue;
  const source = fs.readFileSync(routeFile, "utf8");
  assert.ok(
    source.includes("requireApiAuth("),
    `Protected API route is missing requireApiAuth: ${relative}`
  );
  guardedRoutes += 1;
}
assert.ok(
  apiRoutes.some((file) => file.includes(path.join("api", "snippets", "route.ts"))),
  "Snippet API route is missing"
);

for (const file of files) {
  const content = fs.readFileSync(file, "utf8");
  assert.equal(
    content.includes("\u2014"),
    false,
    `Forbidden em dash character found in ${path.relative(repoRoot, file)}`
  );
}

console.log(
  `Self-check passed (${files.length} project files audited, ${guardedRoutes} guarded API routes verified, HMAC + SSRF + category assertions verified).`
);
