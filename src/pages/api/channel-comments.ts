/**
 * Channel Discussion Comments API
 *
 * GET /api/channel-comments?post=<id>             - Fetch parsed discussion comments for one post
 * GET /api/channel-comments?counts=<id1>,<id2>... - Fetch live comment counts for up to 8 posts
 */

import type { APIRoute } from "astro";
import { CHANNEL } from "../../lib/channel/client";
import {
    fetchTelegramDiscussion,
    fetchTelegramDiscussionCount,
    POST_ID_RE,
} from "../../utils/telegram-discussion";

export const prerender = false;

const CACHE_CONTROL_OK = "public, max-age=120, s-maxage=300, stale-while-revalidate=600";
const MAX_BATCH_COUNTS = 8;
const MAX_RAW_BATCH_ITEMS = 32;
const SINGLE_DISCUSSION_LIMIT = 30;
const BATCH_COUNT_TIMEOUT_MS = 6_000;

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

export const GET: APIRoute = async ({ request }) => {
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

        const settled = await Promise.allSettled(
            uniqueIds.map((id) =>
                fetchTelegramDiscussionCount(CHANNEL, id, { timeoutMs: BATCH_COUNT_TIMEOUT_MS }),
            ),
        );

        const counts: Record<string, number> = {};
        for (let i = 0; i < uniqueIds.length; i++) {
            const result = settled[i];
            if (result.status === "fulfilled" && typeof result.value === "number") {
                counts[uniqueIds[i]] = result.value;
            }
        }

        return jsonResponse({ counts }, 200, CACHE_CONTROL_OK);
    }

    if (postParam === null || !POST_ID_RE.test(postParam)) {
        return jsonResponse({ error: "Invalid post id" }, 400);
    }

    try {
        const discussion = await fetchTelegramDiscussion(CHANNEL, postParam, {
            limit: SINGLE_DISCUSSION_LIMIT,
        });
        return jsonResponse(discussion, 200, CACHE_CONTROL_OK);
    } catch (error) {
        console.error(`Failed to load Telegram discussion for post ${postParam}:`, error);
        return jsonResponse({ error: "Unable to load comments" }, 502, "no-store");
    }
};
