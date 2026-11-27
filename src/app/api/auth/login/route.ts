import { NextResponse, type NextRequest } from "next/server";
import {
  createSessionToken,
  getAuthEnv,
  getSessionCookieOptions,
  verifyAdminPassword,
} from "@/lib/auth";
import {
  checkLoginRateLimit,
  clearLoginRateLimit,
  extractClientIp,
  recordFailedLoginAttempt,
} from "@/lib/ratelimit";
import { AppStorageError } from "@/lib/redis";

export async function POST(request: NextRequest) {
  const authEnv = getAuthEnv();
  if (!authEnv.ok) {
    return NextResponse.json({ error: authEnv.error }, { status: 503 });
  }

  const ip = extractClientIp(request);

  try {
    const rateStatus = await checkLoginRateLimit(ip);
    if (!rateStatus.allowed) {
      const minutes = Math.ceil(rateStatus.retryAfterSeconds / 60);
      return NextResponse.json(
        {
          error: `Too many failed login attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"} (${rateStatus.retryAfterSeconds}s).`,
          retryAfterSeconds: rateStatus.retryAfterSeconds,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rateStatus.retryAfterSeconds) },
        }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const password =
      body &&
      typeof body === "object" &&
      typeof (body as { password?: unknown }).password === "string"
        ? (body as { password: string }).password
        : "";

    if (!password) {
      return NextResponse.json(
        { error: "Admin password is required." },
        { status: 400 }
      );
    }

    const matched = await verifyAdminPassword(password, authEnv.adminPassword);
    if (!matched) {
      const updatedLimit = await recordFailedLoginAttempt(ip);
      if (!updatedLimit.allowed) {
        const minutes = Math.ceil(updatedLimit.retryAfterSeconds / 60);
        return NextResponse.json(
          {
            error: `Incorrect password. Access temporarily locked for ${minutes} minute${minutes === 1 ? "" : "s"} due to too many failed attempts.`,
            retryAfterSeconds: updatedLimit.retryAfterSeconds,
          },
          {
            status: 429,
            headers: { "Retry-After": String(updatedLimit.retryAfterSeconds) },
          }
        );
      }

      return NextResponse.json(
        {
          error: `Incorrect admin password. Remaining attempts: ${updatedLimit.remaining}.`,
        },
        { status: 401 }
      );
    }

    await clearLoginRateLimit(ip);
    const sessionToken = await createSessionToken(authEnv.authSecret);
    const response = NextResponse.json({ ok: true });
    response.cookies.set({
      ...getSessionCookieOptions(),
      value: sessionToken,
    });
    return response;
  } catch (err) {
    if (err instanceof AppStorageError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to process authentication due to a server error." },
      { status: 500 }
    );
  }
}
