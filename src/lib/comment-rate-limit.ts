/**
 * KV-backed sliding-window rate limiter for anonymous comment submissions.
 *
 * Limits per hashed IP:
 * - Burst: max 2 comments per 60 seconds
 * - Sustained: max 5 comments per 10 minutes
 */

export interface RateLimitKV {
    get(key: string): Promise<string | null>;
    put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export const COMMENT_RATE_LIMIT = {
    keyPrefix: "rl:comment:",
    shortWindowMs: 60 * 1000,
    shortLimit: 2,
    longWindowMs: 10 * 60 * 1000,
    longLimit: 5,
    ttlSeconds: 10 * 60,
} as const;

export type CommentRateLimitResult =
    { allowed: true } | { allowed: false; retryAfterSeconds: number; reason: "burst" | "window" };

function parseTimestamps(raw: string | null): number[] {
    if (!raw) return [];
    try {
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter(
            (entry): entry is number => typeof entry === "number" && Number.isFinite(entry),
        );
    } catch {
        return [];
    }
}

/**
 * Check and record an anonymous comment submission against KV sliding windows.
 * Fails open when KV is unavailable (e.g. local development without bindings).
 */
export async function checkAnonymousCommentRateLimit(
    kv: RateLimitKV | null | undefined,
    ipHash: string,
    now = Date.now(),
): Promise<CommentRateLimitResult> {
    if (!kv) {
        return { allowed: true };
    }

    const key = `${COMMENT_RATE_LIMIT.keyPrefix}${ipHash}`;
    const existing = parseTimestamps(await kv.get(key));
    const recentLong = existing
        .filter((ts) => now - ts < COMMENT_RATE_LIMIT.longWindowMs)
        .sort((a, b) => a - b);
    const recentShort = recentLong.filter((ts) => now - ts < COMMENT_RATE_LIMIT.shortWindowMs);

    const shortBlocked = recentShort.length >= COMMENT_RATE_LIMIT.shortLimit;
    const longBlocked = recentLong.length >= COMMENT_RATE_LIMIT.longLimit;

    if (shortBlocked || longBlocked) {
        const shortRetryMs = shortBlocked
            ? recentShort[recentShort.length - COMMENT_RATE_LIMIT.shortLimit] +
              COMMENT_RATE_LIMIT.shortWindowMs -
              now
            : 0;
        const longRetryMs = longBlocked
            ? recentLong[recentLong.length - COMMENT_RATE_LIMIT.longLimit] +
              COMMENT_RATE_LIMIT.longWindowMs -
              now
            : 0;
        const retryAfterMs = Math.max(shortRetryMs, longRetryMs);
        const retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
        const reason = longBlocked && longRetryMs >= shortRetryMs ? "window" : "burst";

        return { allowed: false, retryAfterSeconds, reason };
    }

    const updated = [...recentLong, now];
    await kv.put(key, JSON.stringify(updated), { expirationTtl: COMMENT_RATE_LIMIT.ttlSeconds });

    return { allowed: true };
}
