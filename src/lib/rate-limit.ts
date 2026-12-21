const buckets = new Map<string, number[]>();
let lastSweep = 0;
const SWEEP_INTERVAL_MS = 60_000;

function prune(timestamps: number[], cutoff: number): void {
  while (timestamps.length > 0 && timestamps[0] <= cutoff) {
    timestamps.shift();
  }
}

function sweep(now: number, windowMs: number): void {
  if (now - lastSweep < SWEEP_INTERVAL_MS) return;
  lastSweep = now;
  const cutoff = now - windowMs;
  for (const [key, timestamps] of buckets) {
    prune(timestamps, cutoff);
    if (timestamps.length === 0) buckets.delete(key);
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetMs: number;
}

export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  sweep(now, windowMs);

  let timestamps = buckets.get(key);
  if (!timestamps) {
    timestamps = [];
    buckets.set(key, timestamps);
  }
  prune(timestamps, now - windowMs);

  if (timestamps.length >= limit) {
    return { allowed: false, remaining: 0, resetMs: Math.max(0, timestamps[0] + windowMs - now) };
  }

  timestamps.push(now);
  return {
    allowed: true,
    remaining: limit - timestamps.length,
    resetMs: timestamps[0] + windowMs - now,
  };
}

export const _testHelpers = {
  reset(): void {
    buckets.clear();
    lastSweep = 0;
  },
  size(): number {
    return buckets.size;
  },
};
