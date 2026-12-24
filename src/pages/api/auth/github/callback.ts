/**
 * GitHub OAuth callback
 *
 * GET /api/auth/github/callback?code=xxx&state=yyy
 * → Validates state, exchanges code for token, links or upserts user, creates session, redirects back
 */

import { env } from "cloudflare:workers";
import { GitHub } from "arctic";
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

interface GitHubUser {
    id: number;
    login: string;
    avatar_url: string | null;
    name: string | null;
}

export const GET: APIRoute = async ({ request }) => {
    if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET || !env.SESSIONS || !env.COMMENTS_DB) {
        return jsonResponse({ error: "OAuth not configured" }, 503);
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
    if (!stateData) {
        return jsonResponse({ error: "Invalid or expired state" }, 400);
    }

    const github = new GitHub(
        env.GITHUB_CLIENT_ID,
        env.GITHUB_CLIENT_SECRET,
        `${url.origin}/api/auth/github/callback`,
    );

    let accessToken: string;
    try {
        const tokens = await github.validateAuthorizationCode(code);
        accessToken = tokens.accessToken();
    } catch (error) {
        console.error("GitHub token exchange failed", summarizeOAuthError(error));
        return redirectWithCookies(
            buildAuthErrorRedirect(url.origin, stateData.redirectUrl, "token_exchange_failed"),
            [clearOAuthStateCookie()],
        );
    }

    let ghUser: GitHubUser;
    try {
        const res = await fetch("https://api.github.com/user", {
            headers: { Authorization: `Bearer ${accessToken}`, "User-Agent": "bokushi-oauth" },
        });
        if (!res.ok) {
            console.error("GitHub user fetch failed", { status: res.status });
            return redirectWithCookies(
                buildAuthErrorRedirect(url.origin, stateData.redirectUrl, "github_api_failed"),
                [clearOAuthStateCookie()],
            );
        }
        ghUser = (await res.json()) as GitHubUser;
    } catch (error) {
        console.error("GitHub user fetch failed", summarizeOAuthError(error));
        return redirectWithCookies(
            buildAuthErrorRedirect(url.origin, stateData.redirectUrl, "github_api_failed"),
            [clearOAuthStateCookie()],
        );
    }

    const githubId = ghUser.id.toString();
    const displayName = ghUser.name || ghUser.login;
    const isAdmin = Boolean(env.ADMIN_GITHUB_ID) && githubId === env.ADMIN_GITHUB_ID;

    return completeOAuthCallback({
        db: env.COMMENTS_DB,
        kv: env.SESSIONS,
        request,
        origin: url.origin,
        stateData,
        profile: {
            provider: "github",
            providerId: githubId,
            displayName,
            providerName: ghUser.login,
            avatarUrl: ghUser.avatar_url || null,
            isAdmin,
        },
    });
};
