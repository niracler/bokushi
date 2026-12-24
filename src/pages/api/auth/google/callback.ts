/**
 * Google OAuth 2.0 + PKCE callback
 *
 * GET /api/auth/google/callback?code=xxx&state=yyy
 */

import { env } from "cloudflare:workers";
import { Google } from "arctic";
import type { APIRoute } from "astro";
import {
    buildAuthErrorRedirect,
    clearOAuthStateCookie,
    completeOAuthCallback,
    consumeOAuthState,
    handleOAuthErrorCallback,
    redirectWithCookies,
    summarizeOAuthError,
} from "../../../../lib/oauth";
import { jsonResponse } from "../../../../lib/utils";

export const prerender = false;

interface GoogleUserInfo {
    sub: string;
    name?: string;
    given_name?: string;
    picture?: string;
    email?: string;
    email_verified?: boolean;
}

export const GET: APIRoute = async ({ request }) => {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.SESSIONS || !env.COMMENTS_DB) {
        return jsonResponse({ error: "Google OAuth not configured" }, 503);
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

    const google = new Google(
        env.GOOGLE_CLIENT_ID,
        env.GOOGLE_CLIENT_SECRET,
        `${url.origin}/api/auth/google/callback`,
    );

    let accessToken: string;
    try {
        const tokens = await google.validateAuthorizationCode(code, stateData.codeVerifier);
        accessToken = tokens.accessToken();
    } catch (error) {
        console.error("Google token exchange failed", summarizeOAuthError(error));
        return redirectWithCookies(
            buildAuthErrorRedirect(url.origin, stateData.redirectUrl, "token_exchange_failed"),
            [clearOAuthStateCookie()],
        );
    }

    let userInfo: GoogleUserInfo;
    try {
        const res = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
            headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!res.ok) {
            console.error("Google userinfo fetch failed", { status: res.status });
            return redirectWithCookies(
                buildAuthErrorRedirect(url.origin, stateData.redirectUrl, "google_api_failed"),
                [clearOAuthStateCookie()],
            );
        }
        userInfo = (await res.json()) as GoogleUserInfo;
        if (!userInfo.sub) {
            console.error("Google userinfo missing subject");
            return redirectWithCookies(
                buildAuthErrorRedirect(url.origin, stateData.redirectUrl, "google_api_failed"),
                [clearOAuthStateCookie()],
            );
        }
    } catch (error) {
        console.error("Google userinfo fetch failed", summarizeOAuthError(error));
        return redirectWithCookies(
            buildAuthErrorRedirect(url.origin, stateData.redirectUrl, "google_api_failed"),
            [clearOAuthStateCookie()],
        );
    }

    const verifiedEmail =
        userInfo.email_verified && typeof userInfo.email === "string" && userInfo.email.trim()
            ? userInfo.email.trim()
            : null;
    const displayName =
        userInfo.name?.trim() ||
        userInfo.given_name?.trim() ||
        (verifiedEmail ? verifiedEmail.split("@")[0] : "") ||
        "Google User";

    return completeOAuthCallback({
        db: env.COMMENTS_DB,
        kv: env.SESSIONS,
        request,
        origin: url.origin,
        stateData,
        profile: {
            provider: "google",
            providerId: userInfo.sub,
            displayName,
            providerName: verifiedEmail || displayName,
            avatarUrl: userInfo.picture?.trim() || null,
            verifiedEmail,
        },
    });
};
