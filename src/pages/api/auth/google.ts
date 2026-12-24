/**
 * Google OAuth 2.0 + PKCE entry point
 *
 * GET /api/auth/google?redirect=/blog/some-post[&mode=link]
 */

import { env } from "cloudflare:workers";
import { Google, generateCodeVerifier, generateState } from "arctic";
import type { APIRoute } from "astro";
import { redirectWithCookies, startOAuthState } from "../../../lib/oauth";
import { jsonResponse } from "../../../lib/utils";

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.SESSIONS || !env.COMMENTS_DB) {
        return jsonResponse({ error: "Google OAuth not configured" }, 503);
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

    const google = new Google(
        env.GOOGLE_CLIENT_ID,
        env.GOOGLE_CLIENT_SECRET,
        `${url.origin}/api/auth/google/callback`,
    );

    const authUrl = google.createAuthorizationURL(state, codeVerifier, [
        "openid",
        "profile",
        "email",
    ]);

    return redirectWithCookies(authUrl.toString(), [started.stateCookie]);
};
