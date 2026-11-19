import type { NextRequest } from "next/server";

interface RateLimitBucket {
  count: number;
  resetAtMs: number;
}

const MAX_BUCKETS = 2048;
const buckets = new Map<string, RateLimitBucket>();

export function extractClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const firstIp = forwarded.split(",")[0]?.trim();
    if (firstIp) return firstIp;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local";
}

export function checkRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs = 60_000,
  nowMs = Date.now()
): {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
} {
  if (buckets.size > MAX_BUCKETS) {
    for (const [k, v] of buckets) {
      if (v.resetAtMs <= nowMs) {
        buckets.delete(k);
      }
    }
    if (buckets.size > MAX_BUCKETS) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey) buckets.delete(oldestKey);
    }
  }

  const existing = buckets.get(bucketKey);
  if (!existing || existing.resetAtMs <= nowMs) {
    buckets.set(bucketKey, { count: 1, resetAtMs: nowMs + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - 1),
      retryAfterSec: Math.ceil(windowMs / 1000)
    };
  }

  existing.count += 1;
  const retryAfterSec = Math.max(1, Math.ceil((existing.resetAtMs - nowMs) / 1000));
  if (existing.count > maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.count),
    retryAfterSec
  };
}
