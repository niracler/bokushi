/**
 * Atomic D1 SQLite sliding-window rate limiter for anonymous comment submissions.
 *
 * Uses a single conditional `INSERT ... SELECT` statement against the existing
 * `comments` table so concurrent requests from the same IP are strictly
 * serialized by SQLite with zero KV write contention or TOCTOU race windows.
 *
 * Limits per hashed IP (anonymous comments only, `user_id IS NULL`):
 * - Burst: max 2 comments per 60 seconds
 * - Sustained: max 5 comments per 10 minutes
 */

export interface RateLimitD1BoundStatement {
    run(): Promise<{ success?: boolean; meta?: { changes?: number } }>;
    all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
}

export interface RateLimitD1Database {
    prepare(query: string): {
        bind(...values: unknown[]): RateLimitD1BoundStatement;
    };
}

export interface AnonymousCommentInsertRecord {
    id: string;
    slug: string;
    parentId: string | null;
    author: string;
    email: string | null;
    website: string | null;
    content: string;
    ipHash: string;
}

export const COMMENT_RATE_LIMIT = {
    shortWindowMs: 60 * 1000,
    shortLimit: 2,
    longWindowMs: 10 * 60 * 1000,
    longLimit: 5,
} as const;

export interface RateLimitRetryInfo {
    retryAfterSeconds: number;
    reason: "burst" | "window";
}

export type AnonymousCommentInsertResult =
    { inserted: true } | ({ inserted: false } & RateLimitRetryInfo);

/**
 * Compute the minimum whole-second Retry-After delay (at least 1s) until both
 * sliding windows allow another anonymous submission.
 */
export function computeRateLimitRetryAfter(
    timestampsMs: number[],
    nowMs = Date.now(),
): RateLimitRetryInfo {
    const recentLong = timestampsMs
        .filter((ts) => Number.isFinite(ts) && nowMs - ts < COMMENT_RATE_LIMIT.longWindowMs)
        .sort((a, b) => a - b);
    const recentShort = recentLong.filter((ts) => nowMs - ts < COMMENT_RATE_LIMIT.shortWindowMs);

    const shortBlocked = recentShort.length >= COMMENT_RATE_LIMIT.shortLimit;
    const longBlocked = recentLong.length >= COMMENT_RATE_LIMIT.longLimit;

    if (!shortBlocked && !longBlocked) {
        // Window boundary ticked past between the atomic INSERT and follow-up SELECT
        return { retryAfterSeconds: 1, reason: "burst" };
    }

    const shortRetryMs = shortBlocked
        ? recentShort[recentShort.length - COMMENT_RATE_LIMIT.shortLimit] +
          COMMENT_RATE_LIMIT.shortWindowMs -
          nowMs
        : 0;
    const longRetryMs = longBlocked
        ? recentLong[recentLong.length - COMMENT_RATE_LIMIT.longLimit] +
          COMMENT_RATE_LIMIT.longWindowMs -
          nowMs
        : 0;

    const retryAfterMs = Math.max(shortRetryMs, longRetryMs);
    const retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
    const reason = longBlocked && longRetryMs >= shortRetryMs ? "window" : "burst";

    return { retryAfterSeconds, reason };
}

/**
 * Atomically insert an anonymous comment only when the IP hash is within both
 * sliding windows (2/60s and 5/10m). When rejected (`meta.changes === 0`),
 * reads recent timestamps to calculate an accurate `Retry-After` header value.
 */
export async function insertAnonymousCommentWithRateLimit(
    db: RateLimitD1Database,
    record: AnonymousCommentInsertRecord,
    nowMs = Date.now(),
): Promise<AnonymousCommentInsertResult> {
    const nowIso = new Date(nowMs).toISOString();
    const shortCutoffIso = new Date(nowMs - COMMENT_RATE_LIMIT.shortWindowMs).toISOString();
    const longCutoffIso = new Date(nowMs - COMMENT_RATE_LIMIT.longWindowMs).toISOString();

    const insertResult = await db
        .prepare(
            `INSERT INTO comments (id, slug, parent_id, author, email, website, content, ip_hash, user_id, status, created_at)
             SELECT ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'visible', ?
             WHERE (
                 SELECT COUNT(*) FROM comments WHERE ip_hash = ? AND user_id IS NULL AND created_at > ?
             ) < ?
               AND (
                 SELECT COUNT(*) FROM comments WHERE ip_hash = ? AND user_id IS NULL AND created_at > ?
             ) < ?`,
        )
        .bind(
            record.id,
            record.slug,
            record.parentId,
            record.author,
            record.email,
            record.website,
            record.content,
            record.ipHash,
            nowIso,
            record.ipHash,
            shortCutoffIso,
            COMMENT_RATE_LIMIT.shortLimit,
            record.ipHash,
            longCutoffIso,
            COMMENT_RATE_LIMIT.longLimit,
        )
        .run();

    const changes = insertResult?.meta?.changes;
    if (typeof changes === "number") {
        if (changes > 0) {
            return { inserted: true };
        }
    } else if (insertResult?.success) {
        // Compatibility with minimal D1 test doubles returning `{ success: true }` without `meta`
        return { inserted: true };
    }

    const { results } = await db
        .prepare(
            `SELECT created_at FROM comments
             WHERE ip_hash = ? AND user_id IS NULL AND created_at > ?
             ORDER BY created_at ASC`,
        )
        .bind(record.ipHash, longCutoffIso)
        .all<{ created_at: string }>();

    const timestampsMs = (results ?? [])
        .map((row) => Date.parse(row.created_at))
        .filter((ts) => Number.isFinite(ts));

    return {
        inserted: false,
        ...computeRateLimitRetryAfter(timestampsMs, nowMs),
    };
}
