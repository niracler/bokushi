/**
 * Telegram OIDC (OAuth 2.0 + PKCE) entry point
 *
 * GET /api/auth/telegram?redirect=/blog/some-post[&mode=link]
 * Active when TELEGRAM_CLIENT_ID and TELEGRAM_CLIENT_SECRET are configured.
 */

import { env } from "cloudflare:workers";
import { generateCodeVerifier, generateState } from "arctic";
import type { APIRoute } from "astro";
import { redirectWithCookies, startOAuthState } from "../../../lib/oauth";
import { createTelegramAuthorizationURL } from "../../../lib/telegram-oidc";
import { jsonResponse } from "../../../lib/utils";

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
    if (
        !env.TELEGRAM_CLIENT_ID ||
        !env.TELEGRAM_CLIENT_SECRET ||
        !env.SESSIONS ||
        !env.COMMENTS_DB
    ) {
        return jsonResponse({ error: "Telegram OIDC not configured" }, 503);
    }

    const url = new URL(request.url);
    const state = generateState();
    const codeVerifier = generateCodeVerifier();

    const started = await startOAuthState({
        db: env.COMMENTS_DB,
        kv: env.SESSIONS,
        request,
        state,
        codeVerifier,
    });
    if (!started.ok) {
        return Response.redirect(started.redirectTo, 302);
    }

    const authUrl = await createTelegramAuthorizationURL({
        clientId: env.TELEGRAM_CLIENT_ID,
        redirectUri: `${url.origin}/api/auth/telegram/callback`,
        state,
        codeVerifier,
    });

    return redirectWithCookies(authUrl.toString(), [started.stateCookie]);
};
