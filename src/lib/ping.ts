import type { LinkStatusCheck } from "./types";
import { isSafePingTarget } from "./validation";

const PING_TIMEOUT_MS = 8000;
const SLOW_THRESHOLD_MS = 800;
const MAX_REDIRECT_HOPS = 4;

async function fetchSingleHop(
  url: string,
  method: "HEAD" | "GET"
): Promise<Response> {
  const response = await fetch(url, {
    method,
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(PING_TIMEOUT_MS),
    headers: {
      "User-Agent": "LinkedMe-UptimeChecker/1.0",
      Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
    },
  });
  // Cancel body stream immediately so large responses are never buffered in serverless memory.
  await response.body?.cancel().catch(() => undefined);
  return response;
}

export async function probeUrlStatus(rawUrl: string): Promise<LinkStatusCheck> {
  const checkedAt = new Date().toISOString();
  const initialSafety = isSafePingTarget(rawUrl);
  if (!initialSafety.ok) {
    return {
      state: "down",
      statusCode: null,
      latencyMs: null,
      checkedAt,
      error: initialSafety.error,
    };
  }

  const startedAt = performance.now();
  let currentUrl = initialSafety.url.toString();

  try {
    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
      let response = await fetchSingleHop(currentUrl, "HEAD");

      if (response.status === 405 || response.status === 501) {
        response = await fetchSingleHop(currentUrl, "GET");
      }

      const isRedirect =
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.has("location");

      if (isRedirect && hop < MAX_REDIRECT_HOPS) {
        const nextLocation = response.headers.get("location")!;
        const resolved = new URL(nextLocation, currentUrl).toString();
        const hopSafety = isSafePingTarget(resolved);
        if (!hopSafety.ok) {
          return {
            state: "down",
            statusCode: response.status,
            latencyMs: Math.round(performance.now() - startedAt),
            checkedAt,
            error: hopSafety.error,
          };
        }
        currentUrl = hopSafety.url.toString();
        continue;
      }

      const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
      const statusCode = response.status;

      if (statusCode >= 200 && statusCode < 400) {
        return {
          state: latencyMs >= SLOW_THRESHOLD_MS ? "slow" : "online",
          statusCode,
          latencyMs,
          checkedAt,
        };
      }

      return {
        state: "down",
        statusCode,
        latencyMs,
        checkedAt,
        error: `HTTP ${statusCode}`,
      };
    }

    return {
      state: "down",
      statusCode: null,
      latencyMs: Math.round(performance.now() - startedAt),
      checkedAt,
      error: "Terlalu banyak pengalihan (redirect loop).",
    };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - startedAt);
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");

    return {
      state: "down",
      statusCode: null,
      latencyMs,
      checkedAt,
      error: isTimeout ? "Batas waktu habis (timeout 8d)" : "Gagal terhubung",
    };
  }
}

export async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function next(): Promise<void> {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index]);
    }
  }

  const runners = Array.from(
    { length: Math.min(limit, items.length) },
    () => next()
  );
  await Promise.all(runners);
  return results;
}
