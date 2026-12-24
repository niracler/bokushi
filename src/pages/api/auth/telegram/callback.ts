/**
 * Telegram authentication callback
 *
 * GET  /api/auth/telegram/callback - Official Telegram OIDC (OAuth 2.0 + PKCE + RS256 JWKS)
 * POST /api/auth/telegram/callback - Legacy Telegram Login Widget HMAC-SHA256 fallback
 */

import { env } from "cloudflare:workers";
import type { APIRoute } from "astro";
import { createSession, type TelegramAuthData, verifyTelegramAuth } from "../../../../lib/auth";
import {
    buildAuthErrorRedirect,
    clearOAuthStateCookie,
    completeOAuthCallback,
    consumeOAuthState,
    handleOAuthErrorCallback,
    redirectWithCookies,
    summarizeOAuthError,
    upsertOAuthUser,
} from "../../../../lib/oauth";
import {
    exchangeTelegramCode,
    type VerifiedTelegramClaims,
    verifyTelegramIdToken,
} from "../../../../lib/telegram-oidc";
import { jsonResponse, verifySameOrigin } from "../../../../lib/utils";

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
    const errorRedirect = await handleOAuthErrorCallback(env.SESSIONS, request, url);
    if (errorRedirect) return errorRedirect;

    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");

    if (!code || !state) {
        return jsonResponse({ error: "Missing code or state" }, 400);
    }

    const stateData = await consumeOAuthState(env.SESSIONS, request, state);
    if (!stateData?.codeVerifier) {
        return jsonResponse(
            { error: "Invalid or expired state" },
            400,
            stateData ? { "Set-Cookie": clearOAuthStateCookie() } : {},
        );
    }

    let idToken: string;
    try {
        const tokens = await exchangeTelegramCode({
            clientId: env.TELEGRAM_CLIENT_ID,
            clientSecret: env.TELEGRAM_CLIENT_SECRET,
            redirectUri: `${url.origin}/api/auth/telegram/callback`,
            code,
            codeVerifier: stateData.codeVerifier,
        });
        idToken = tokens.idToken;
    } catch (error) {
        console.error("Telegram token exchange failed", summarizeOAuthError(error));
        return redirectWithCookies(
            buildAuthErrorRedirect(url.origin, stateData.redirectUrl, "token_exchange_failed"),
            [clearOAuthStateCookie()],
        );
    }

    let claims: VerifiedTelegramClaims;
    try {
        claims = await verifyTelegramIdToken(idToken, env.TELEGRAM_CLIENT_ID);
    } catch (error) {
        console.error("Telegram ID token verification failed", summarizeOAuthError(error));
        return redirectWithCookies(
            buildAuthErrorRedirect(url.origin, stateData.redirectUrl, "invalid_id_token"),
            [clearOAuthStateCookie()],
        );
    }

    const displayName = claims.name || claims.preferredUsername || "Telegram User";

    return completeOAuthCallback({
        db: env.COMMENTS_DB,
        kv: env.SESSIONS,
        request,
        origin: url.origin,
        stateData,
        profile: {
            provider: "telegram",
            providerId: claims.userId,
            displayName,
            providerName: claims.preferredUsername || displayName,
            avatarUrl: claims.picture || null,
        },
    });
};

export const POST: APIRoute = async ({ request }) => {
    if (!verifySameOrigin(request)) {
        return jsonResponse({ error: "Origin mismatch" }, 403);
    }

    if (!env.TELEGRAM_BOT_TOKEN || !env.SESSIONS || !env.COMMENTS_DB) {
        return jsonResponse({ error: "Telegram auth not configured" }, 503);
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
    const avatarUrl = data.photo_url || null;

    const upserted = await upsertOAuthUser(env.COMMENTS_DB, {
        provider: "telegram",
        providerId: data.id.toString(),
        displayName,
        providerName: data.username || displayName,
        avatarUrl,
    });

    if (!upserted.ok) {
        return jsonResponse({ error: "Internal server error" }, upserted.status);
    }

    const setCookie = await createSession(env.SESSIONS, upserted.userId);
    const user = await env.COMMENTS_DB.prepare(
        "SELECT id, name, avatar_url, role FROM users WHERE id = ?",
    )
        .bind(upserted.userId)
        .first();

    return jsonResponse({ success: true, user }, 200, { "Set-Cookie": setCookie });
};
