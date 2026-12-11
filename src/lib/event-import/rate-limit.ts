interface BucketEntry {
  timestamps: number[];
}

const MINUTE_WINDOW_MS = 60 * 1000;
const HOUR_WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_MINUTE = 10;
const MAX_PER_HOUR = 40;

const userBuckets = new Map<string, BucketEntry>();

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds?: number;
}

/**
 * Lightweight per-user sliding window limiter protecting extraction fetches
 * and LLM API quota from rapid repeated requests.
 */
export function checkExtractionRateLimit(userId: string): RateLimitResult {
  const now = Date.now();
  const entry = userBuckets.get(userId) ?? { timestamps: [] };
  const recentHour = entry.timestamps.filter((ts) => now - ts < HOUR_WINDOW_MS);
  const recentMinute = recentHour.filter((ts) => now - ts < MINUTE_WINDOW_MS);

  if (recentMinute.length >= MAX_PER_MINUTE) {
    const oldestMinute = recentMinute[0];
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldestMinute + MINUTE_WINDOW_MS - now) / 1000)
    );
    return { allowed: false, retryAfterSeconds };
  }

  if (recentHour.length >= MAX_PER_HOUR) {
    const oldestHour = recentHour[0];
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldestHour + HOUR_WINDOW_MS - now) / 1000)
    );
    return { allowed: false, retryAfterSeconds };
  }

  recentHour.push(now);
  userBuckets.set(userId, { timestamps: recentHour });
  return { allowed: true };
}
