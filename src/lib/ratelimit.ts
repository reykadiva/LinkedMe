import type { NextRequest } from "next/server";
import { getStore, REDIS_KEYS } from "./redis";

const MAX_FAILED_ATTEMPTS = 5;
const WINDOW_SECONDS = 15 * 60; // 15 minutes

export interface RateLimitStatus {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function extractClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  return "127.0.0.1";
}

export async function checkLoginRateLimit(ip: string): Promise<RateLimitStatus> {
  const store = getStore();
  const key = REDIS_KEYS.loginRateLimit(ip);
  const [rawCount, ttl] = await Promise.all([
    store.get<number>(key),
    store.ttl(key),
  ]);

  const count = typeof rawCount === "number" ? rawCount : Number(rawCount || 0);
  if (count >= MAX_FAILED_ATTEMPTS) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: ttl > 0 ? ttl : WINDOW_SECONDS,
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, MAX_FAILED_ATTEMPTS - count),
    retryAfterSeconds: 0,
  };
}

export async function recordFailedLoginAttempt(
  ip: string
): Promise<RateLimitStatus> {
  const store = getStore();
  const key = REDIS_KEYS.loginRateLimit(ip);
  const count = await store.incr(key);
  let ttl = await store.ttl(key);

  if (count === 1 || ttl < 0) {
    await store.expire(key, WINDOW_SECONDS);
    ttl = WINDOW_SECONDS;
  }

  const allowed = count < MAX_FAILED_ATTEMPTS;
  return {
    allowed,
    remaining: Math.max(0, MAX_FAILED_ATTEMPTS - count),
    retryAfterSeconds: allowed ? 0 : Math.max(1, ttl),
  };
}

export async function clearLoginRateLimit(ip: string): Promise<void> {
  const store = getStore();
  await store.del(REDIS_KEYS.loginRateLimit(ip));
}
