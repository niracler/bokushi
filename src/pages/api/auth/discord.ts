/**
 * Discord OAuth 2.0 + PKCE entry point
 *
 * GET /api/auth/discord?redirect=/blog/some-post[&mode=link]
 */

import { env } from "cloudflare:workers";
import { Discord, generateCodeVerifier, generateState } from "arctic";
import type { APIRoute } from "astro";
import { redirectWithCookies, startOAuthState } from "../../../lib/oauth";
import { jsonResponse } from "../../../lib/utils";

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
    if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET || !env.SESSIONS || !env.COMMENTS_DB) {
        return jsonResponse({ error: "Discord OAuth not configured" }, 503);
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

    const discord = new Discord(
        env.DISCORD_CLIENT_ID,
        env.DISCORD_CLIENT_SECRET,
        `${url.origin}/api/auth/discord/callback`,
    );

    const authUrl = discord.createAuthorizationURL(state, codeVerifier, ["identify", "email"]);

    return redirectWithCookies(authUrl.toString(), [started.nonceCookie]);
};
