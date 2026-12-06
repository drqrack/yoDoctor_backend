import { AppError } from "./api-response";
import { getEnv } from "./env";

interface RateLimitOptions {
  limit: number;
  windowMs: number;
}

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
}

const memoryBuckets = new Map<string, number[]>();

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

async function checkUpstashRateLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<RateLimitResult | null> {
  const env = getEnv();
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) {
    return null;
  }

  const windowSeconds = Math.max(1, Math.ceil(windowMs / 1000));
  const redisKey = `ratelimit:${key}`;
  const url = `${env.UPSTASH_REDIS_REST_URL.replace(/\/$/, "")}/pipeline`;

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify([
        ["INCR", redisKey],
        ["EXPIRE", redisKey, windowSeconds, "NX"],
        ["TTL", redisKey]
      ])
    });

    if (!response.ok) return null;
    const data = (await response.json()) as Array<{ result?: number }>;
    const count = Number(data[0]?.result ?? 1);
    const ttl = Number(data[2]?.result ?? windowSeconds);

    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
      resetAtMs: Date.now() + Math.max(1, ttl) * 1000
    };
  } catch {
    return null;
  }
}

export async function checkRateLimit(
  key: string,
  options: RateLimitOptions
): Promise<RateLimitResult> {
  const upstashResult = await checkUpstashRateLimit(key, options.limit, options.windowMs);
  if (upstashResult) {
    return upstashResult;
  }

  const now = Date.now();
  const windowStart = now - options.windowMs;
  const timestamps = (memoryBuckets.get(key) ?? []).filter((ts) => ts > windowStart);

  if (timestamps.length >= options.limit) {
    const oldest = timestamps[0] ?? now;
    memoryBuckets.set(key, timestamps);
    return {
      allowed: false,
      remaining: 0,
      resetAtMs: oldest + options.windowMs
    };
  }

  timestamps.push(now);
  memoryBuckets.set(key, timestamps);

  return {
    allowed: true,
    remaining: Math.max(0, options.limit - timestamps.length),
    resetAtMs: now + options.windowMs
  };
}

export async function enforceRateLimit(
  request: Request,
  bucket: string,
  options: RateLimitOptions = { limit: 20, windowMs: 60_000 }
): Promise<void> {
  if (process.env.NODE_ENV === "test" && process.env.ENABLE_RATE_LIMIT_IN_TEST !== "true") {
    return;
  }

  const ip = getClientIp(request);
  const result = await checkRateLimit(`${bucket}:${ip}`, options);

  if (!result.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil((result.resetAtMs - Date.now()) / 1000));
    throw new AppError(
      429,
      "RATE_LIMIT_EXCEEDED",
      `Too many requests. Please try again in ${retryAfterSeconds} seconds.`,
      { retryAfterSeconds }
    );
  }
}

export function resetMemoryRateLimits() {
  memoryBuckets.clear();
}
