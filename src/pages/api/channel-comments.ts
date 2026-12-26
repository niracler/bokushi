/**
 * Channel Discussion Comments API
 *
 * GET /api/channel-comments?post=<id>             - Fetch parsed discussion comments for one post
 * GET /api/channel-comments?counts=<id1>,<id2>... - Fetch live comment counts for up to 8 posts
 */

import type { APIRoute } from "astro";
import { CHANNEL } from "../../lib/channel/client";
import type { TelegramDiscussion } from "../../utils/telegram-discussion";
import {
    fetchTelegramDiscussion,
    fetchTelegramDiscussionCount,
    POST_ID_RE,
} from "../../utils/telegram-discussion";

export const prerender = false;

const CACHE_NAME = "channel-comments-v1";
const CACHE_TTL_SECONDS = 300;
const CACHE_ENTRY_CONTROL = `public, max-age=${CACHE_TTL_SECONDS}`;
const CACHE_CONTROL_OK = "public, max-age=120, s-maxage=300, stale-while-revalidate=600";
const MAX_BATCH_COUNTS = 8;
const MAX_RAW_BATCH_ITEMS = 32;
const SINGLE_DISCUSSION_LIMIT = 30;
const BATCH_COUNT_TIMEOUT_MS = 6_000;

export interface CommentsCache {
    match(request: Request): Promise<Response | undefined>;
    put(request: Request, response: Response): Promise<void>;
}

function postCacheKey(postId: string): Request {
    return new Request(`https://channel-comments.internal/v1/post/${postId}`);
}

function countCacheKey(postId: string): Request {
    return new Request(`https://channel-comments.internal/v1/count/${postId}`);
}

async function openDefaultCache(): Promise<CommentsCache | null> {
    if (typeof caches === "undefined") return null;
    try {
        return await caches.open(CACHE_NAME);
    } catch {
        return null;
    }
}

async function readJsonCache<T>(cache: CommentsCache | null, key: Request): Promise<T | null> {
    if (!cache) return null;
    try {
        const hit = await cache.match(key);
        if (!hit?.ok) return null;
        return (await hit.json()) as T;
    } catch {
        return null;
    }
}

async function writeJsonCache(
    cache: CommentsCache | null,
    key: Request,
    data: unknown,
): Promise<void> {
    if (!cache) return;
    try {
        await cache.put(
            key,
            new Response(JSON.stringify(data), {
                status: 200,
                headers: {
                    "Content-Type": "application/json; charset=utf-8",
                    "Cache-Control": CACHE_ENTRY_CONTROL,
                },
            }),
        );
    } catch {
        // Cache write failures must never break an otherwise healthy response.
    }
}

function jsonResponse(body: unknown, status: number, cacheControl = "no-store"): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": cacheControl,
            "X-Content-Type-Options": "nosniff",
        },
    });
}

export async function handleChannelCommentsRequest(
    request: Request,
    options?: { cache?: CommentsCache | null },
): Promise<Response> {
    const url = new URL(request.url);
    const postParam = url.searchParams.get("post");
    const countsParam = url.searchParams.get("counts");

    if (postParam !== null && countsParam !== null) {
        return jsonResponse({ error: "Specify either post or counts, not both" }, 400);
    }

    if (countsParam !== null) {
        const rawIds = countsParam.split(",").map((item) => item.trim());
        if (
            rawIds.length === 0 ||
            rawIds.length > MAX_RAW_BATCH_ITEMS ||
            rawIds.some((id) => !POST_ID_RE.test(id))
        ) {
            return jsonResponse({ error: "Invalid post ids" }, 400);
        }

        const uniqueIds = [...new Set(rawIds)];
        if (uniqueIds.length === 0 || uniqueIds.length > MAX_BATCH_COUNTS) {
            return jsonResponse({ error: "Too many post ids" }, 400);
        }

        const cache =
            options && "cache" in options ? (options.cache ?? null) : await openDefaultCache();
        const cachedEntries = await Promise.all(
            uniqueIds.map((id) => readJsonCache<{ count?: unknown }>(cache, countCacheKey(id))),
        );

        const counts: Record<string, number> = {};
        const uncachedIds: string[] = [];
        for (let i = 0; i < uniqueIds.length; i++) {
            const cachedCount = cachedEntries[i]?.count;
            if (
                typeof cachedCount === "number" &&
                Number.isFinite(cachedCount) &&
                cachedCount >= 0
            ) {
                counts[uniqueIds[i]] = cachedCount;
            } else {
                uncachedIds.push(uniqueIds[i]);
            }
        }

        if (uncachedIds.length > 0) {
            const settled = await Promise.allSettled(
                uncachedIds.map((id) =>
                    fetchTelegramDiscussionCount(CHANNEL, id, {
                        timeoutMs: BATCH_COUNT_TIMEOUT_MS,
                    }),
                ),
            );

            const writes: Promise<void>[] = [];
            for (let i = 0; i < uncachedIds.length; i++) {
                const result = settled[i];
                if (result.status === "fulfilled" && typeof result.value === "number") {
                    const id = uncachedIds[i];
                    counts[id] = result.value;
                    writes.push(writeJsonCache(cache, countCacheKey(id), { count: result.value }));
                }
            }
            if (writes.length > 0) await Promise.all(writes);
        }

        return jsonResponse({ counts }, 200, CACHE_CONTROL_OK);
    }

    if (postParam === null || !POST_ID_RE.test(postParam)) {
        return jsonResponse({ error: "Invalid post id" }, 400);
    }

    const cache =
        options && "cache" in options ? (options.cache ?? null) : await openDefaultCache();
    const cachedDiscussion = await readJsonCache<TelegramDiscussion>(
        cache,
        postCacheKey(postParam),
    );
    if (cachedDiscussion) {
        return jsonResponse(cachedDiscussion, 200, CACHE_CONTROL_OK);
    }

    try {
        const discussion = await fetchTelegramDiscussion(CHANNEL, postParam, {
            limit: SINGLE_DISCUSSION_LIMIT,
        });
        const writes: Promise<void>[] = [
            writeJsonCache(cache, postCacheKey(postParam), discussion),
        ];
        if (discussion.discussionEnabled) {
            writes.push(
                writeJsonCache(cache, countCacheKey(postParam), { count: discussion.totalCount }),
            );
        }
        await Promise.all(writes);
        return jsonResponse(discussion, 200, CACHE_CONTROL_OK);
    } catch (error) {
        console.error(`Failed to load Telegram discussion for post ${postParam}:`, error);
        return jsonResponse({ error: "Unable to load comments" }, 502, "no-store");
    }
}

export const GET: APIRoute = async ({ request }) => handleChannelCommentsRequest(request);
