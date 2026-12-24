/**
 * GitHub OAuth entry point
 *
 * GET /api/auth/github?redirect=/blog/some-post[&mode=link]
 * → Generates state, stores in KV, redirects to GitHub authorize URL
 */

import { env } from "cloudflare:workers";
import { GitHub, generateState } from "arctic";
import type { APIRoute } from "astro";
import { redirectWithCookies, startOAuthState } from "../../../lib/oauth";
import { jsonResponse } from "../../../lib/utils";

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
    if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET || !env.SESSIONS || !env.COMMENTS_DB) {
        return jsonResponse({ error: "OAuth not configured" }, 503);
    }

    const url = new URL(request.url);
    const state = generateState();
    const started = await startOAuthState({
        db: env.COMMENTS_DB,
        kv: env.SESSIONS,
        request,
        state,
    });
    if (!started.ok) {
        return Response.redirect(started.redirectTo, 302);
    }

    const github = new GitHub(
        env.GITHUB_CLIENT_ID,
        env.GITHUB_CLIENT_SECRET,
        `${url.origin}/api/auth/github/callback`,
    );

    const authUrl = github.createAuthorizationURL(state, ["read:user"]);

    return redirectWithCookies(authUrl.toString(), [started.nonceCookie]);
};
