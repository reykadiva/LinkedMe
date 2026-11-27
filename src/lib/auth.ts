import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

export const SESSION_COOKIE_NAME = "linkedme_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

const encoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function hmacSignHex(secret: string, message: string): Promise<string> {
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

export function getAuthEnv():
  | { ok: true; adminPassword: string; authSecret: string }
  | { ok: false; error: string } {
  const adminPassword = process.env.ADMIN_PASSWORD;
  const authSecret = process.env.AUTH_SECRET;

  if (!adminPassword || adminPassword.trim().length === 0) {
    return {
      ok: false,
      error: "Environment variable ADMIN_PASSWORD belum dikonfigurasi.",
    };
  }
  if (!authSecret || authSecret.trim().length < 16) {
    return {
      ok: false,
      error:
        "Environment variable AUTH_SECRET wajib diatur minimal 16 karakter.",
    };
  }
  return { ok: true, adminPassword, authSecret };
}

// Hash both strings with SHA-256 before XOR comparison so password length never leaks via timing.
export async function verifyAdminPassword(
  candidate: string,
  expected: string
): Promise<boolean> {
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(candidate)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  return constantTimeEqualBytes(new Uint8Array(hashA), new Uint8Array(hashB));
}

export async function createSessionToken(
  authSecret: string,
  nowMs: number = Date.now()
): Promise<string> {
  const issuedAt = Math.floor(nowMs / 1000);
  const expiresAt = issuedAt + SESSION_MAX_AGE_SECONDS;
  const payload = `owner.${issuedAt}.${expiresAt}`;
  const signature = await hmacSignHex(authSecret, payload);
  return `${payload}.${signature}`;
}

export async function verifySessionToken(
  token: string | undefined | null,
  authSecret: string | undefined,
  nowMs: number = Date.now()
): Promise<boolean> {
  if (!token || !authSecret || authSecret.length < 16) return false;

  const parts = token.split(".");
  if (parts.length !== 4) return false;

  const [subject, issuedStr, expiresStr, providedSig] = parts;
  if (subject !== "owner") return false;
  if (!/^\d+$/.test(issuedStr) || !/^\d+$/.test(expiresStr)) return false;
  if (!/^[a-f0-9]{64}$/.test(providedSig)) return false;

  const expiresAt = Number(expiresStr);
  const nowSec = Math.floor(nowMs / 1000);
  if (!Number.isFinite(expiresAt) || expiresAt <= nowSec) return false;

  const payload = `${subject}.${issuedStr}.${expiresStr}`;
  const expectedSig = await hmacSignHex(authSecret, payload);

  return constantTimeEqualBytes(
    encoder.encode(providedSig),
    encoder.encode(expectedSig)
  );
}

export async function isRequestAuthenticated(
  request: NextRequest
): Promise<boolean> {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token, process.env.AUTH_SECRET);
}

export async function requireApiAuth(
  request: NextRequest
): Promise<NextResponse | null> {
  const authenticated = await isRequestAuthenticated(request);
  if (!authenticated) {
    return NextResponse.json(
      { error: "Akses ditolak. Sesi admin tidak ditemukan atau sudah kedaluwarsa." },
      { status: 401 }
    );
  }
  return null;
}

export function getSessionCookieOptions(maxAge: number = SESSION_MAX_AGE_SECONDS) {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}
