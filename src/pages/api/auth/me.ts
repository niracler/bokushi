/**
 * Current user info & configured OAuth providers.
 *
 * GET /api/auth/me
 * → Returns { user, providers }.
 */

import { env } from "cloudflare:workers";
import type { APIRoute } from "astro";
import { getSessionUser } from "../../../lib/auth";
import { getAvailableProviders } from "../../../lib/oauth";
import { jsonResponse } from "../../../lib/utils";

export const prerender = false;

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

export const GET: APIRoute = async ({ request }) => {
    const providers = getAvailableProviders(env);

    if (!env.SESSIONS || !env.COMMENTS_DB) {
        return jsonResponse({ user: null, providers }, 200, NO_STORE_HEADERS);
    }

    const user = await getSessionUser(env.COMMENTS_DB, env.SESSIONS, request);
    if (!user) {
        return jsonResponse({ user: null, providers }, 200, NO_STORE_HEADERS);
    }

    const rows = await env.COMMENTS_DB.prepare(
        "SELECT provider FROM oauth_accounts WHERE user_id = ?",
    )
        .bind(user.id)
        .all<{ provider: string }>();

    const linkedProviders = rows.results?.map((r: { provider: string }) => r.provider) ?? [];

    return jsonResponse({ user: { ...user, linkedProviders }, providers }, 200, NO_STORE_HEADERS);
};
