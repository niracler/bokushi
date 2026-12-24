/**
 * Link Telegram account to current user (legacy Login Widget fallback)
 *
 * POST /api/auth/link/telegram
 * Body: Telegram Login Widget callback data
 * → Requires active session. Verifies Telegram data, links to current user.
 */

import { env } from "cloudflare:workers";
import type { APIRoute } from "astro";
import { getSessionUser, type TelegramAuthData, verifyTelegramAuth } from "../../../../lib/auth";
import { linkOAuthAccount } from "../../../../lib/oauth";
import { jsonResponse, verifySameOrigin } from "../../../../lib/utils";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
    if (!verifySameOrigin(request)) {
        return jsonResponse({ error: "Origin mismatch" }, 403);
    }

    if (!env.TELEGRAM_BOT_TOKEN || !env.SESSIONS || !env.COMMENTS_DB) {
        return jsonResponse({ error: "Not configured" }, 503);
    }

    const user = await getSessionUser(env.COMMENTS_DB, env.SESSIONS, request);
    if (!user) {
        return jsonResponse({ error: "Unauthorized" }, 401);
    }

    let rawBody: unknown;
    try {
        rawBody = await request.json();
    } catch {
        return jsonResponse({ error: "Invalid JSON" }, 400);
    }

    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
        return jsonResponse({ error: "Invalid JSON body" }, 400);
    }

    const data = rawBody as TelegramAuthData;
    if (!data.id || !data.auth_date || !data.hash) {
        return jsonResponse({ error: "Missing required fields" }, 400);
    }

    const valid = await verifyTelegramAuth(env.TELEGRAM_BOT_TOKEN, data);
    if (!valid) {
        return jsonResponse({ error: "Invalid signature or expired auth" }, 401);
    }

    const displayName =
        [data.first_name, data.last_name].filter(Boolean).join(" ") ||
        data.username ||
        "Telegram User";

    const linked = await linkOAuthAccount(env.COMMENTS_DB, user.id, {
        provider: "telegram",
        providerId: data.id.toString(),
        displayName,
        providerName: data.username || displayName,
        avatarUrl: data.photo_url || null,
    });

    if (!linked.ok) {
        if (linked.status === 409) {
            return jsonResponse(
                { error: "This Telegram account is already linked to another user" },
                409,
            );
        }
        return jsonResponse({ error: "Internal server error" }, linked.status);
    }

    return jsonResponse({ success: true });
};
