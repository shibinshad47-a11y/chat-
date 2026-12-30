type Bucket = {
  timestamps: number[];
};

const buckets = new Map<string, Bucket>();

export type RateLimitResult = {
  allowed: boolean;
  retryAfterSec: number;
};

/**
 * Simple in-memory sliding-window rate limiter for Next.js API routes.
 * Keeps keys bounded by pruning expired entries on each check.
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  cooldownMs = 0
): RateLimitResult {
  const now = Date.now();
  const cutoff = now - windowMs;
  const current = buckets.get(key) ?? { timestamps: [] };
  const valid = current.timestamps.filter((ts) => ts > cutoff);

  if (cooldownMs > 0 && valid.length > 0) {
    const last = valid[valid.length - 1];
    const elapsed = now - last;
    if (elapsed < cooldownMs) {
      return {
        allowed: false,
        retryAfterSec: Math.ceil((cooldownMs - elapsed) / 1000),
      };
    }
  }

  if (valid.length >= limit) {
    const oldest = valid[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, { timestamps: valid });
    return { allowed: false, retryAfterSec };
  }

  valid.push(now);
  buckets.set(key, { timestamps: valid });

  // Light opportunistic cleanup if map grows large
  if (buckets.size > 5000) {
    for (const [k, v] of buckets.entries()) {
      if (v.timestamps.every((ts) => ts <= cutoff)) {
        buckets.delete(k);
      }
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}
