/**
 * Discord OAuth 2.0 + PKCE callback
 *
 * GET /api/auth/discord/callback?code=xxx&state=yyy
 */

import { env } from "cloudflare:workers";
import { Discord } from "arctic";
import type { APIRoute } from "astro";
import {
    buildAuthErrorRedirect,
    buildDiscordAvatarUrl,
    clearOAuthStateCookie,
    completeOAuthCallback,
    consumeOAuthState,
    handleOAuthErrorCallback,
    redirectWithCookies,
    summarizeOAuthError,
} from "../../../../lib/oauth";
import { jsonResponse } from "../../../../lib/utils";

export const prerender = false;

interface DiscordUser {
    id: string;
    username: string;
    discriminator?: string | null;
    global_name?: string | null;
    avatar?: string | null;
    email?: string | null;
    verified?: boolean;
}

export const GET: APIRoute = async ({ request }) => {
    if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET || !env.SESSIONS || !env.COMMENTS_DB) {
        return jsonResponse({ error: "Discord OAuth not configured" }, 503);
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

    const discord = new Discord(
        env.DISCORD_CLIENT_ID,
        env.DISCORD_CLIENT_SECRET,
        `${url.origin}/api/auth/discord/callback`,
    );

    let accessToken: string;
    try {
        const tokens = await discord.validateAuthorizationCode(code, stateData.codeVerifier);
        accessToken = tokens.accessToken();
    } catch (error) {
        console.error("Discord token exchange failed", summarizeOAuthError(error));
        return redirectWithCookies(
            buildAuthErrorRedirect(url.origin, stateData.redirectUrl, "token_exchange_failed"),
            [clearOAuthStateCookie()],
        );
    }

    let discordUser: DiscordUser;
    try {
        const res = await fetch("https://discord.com/api/users/@me", {
            headers: {
                Authorization: `Bearer ${accessToken}`,
                "User-Agent": "bokushi-oauth",
            },
        });
        if (!res.ok) {
            console.error("Discord user fetch failed", { status: res.status });
            return redirectWithCookies(
                buildAuthErrorRedirect(url.origin, stateData.redirectUrl, "discord_api_failed"),
                [clearOAuthStateCookie()],
            );
        }
        discordUser = (await res.json()) as DiscordUser;
        if (!discordUser.id || !discordUser.username) {
            console.error("Discord user response missing required fields");
            return redirectWithCookies(
                buildAuthErrorRedirect(url.origin, stateData.redirectUrl, "discord_api_failed"),
                [clearOAuthStateCookie()],
            );
        }
    } catch (error) {
        console.error("Discord user fetch failed", summarizeOAuthError(error));
        return redirectWithCookies(
            buildAuthErrorRedirect(url.origin, stateData.redirectUrl, "discord_api_failed"),
            [clearOAuthStateCookie()],
        );
    }

    const verifiedEmail =
        discordUser.verified && typeof discordUser.email === "string" && discordUser.email.trim()
            ? discordUser.email.trim()
            : null;
    const displayName = discordUser.global_name?.trim() || discordUser.username;

    return completeOAuthCallback({
        db: env.COMMENTS_DB,
        kv: env.SESSIONS,
        request,
        origin: url.origin,
        stateData,
        profile: {
            provider: "discord",
            providerId: discordUser.id,
            displayName,
            providerName: discordUser.username,
            avatarUrl: buildDiscordAvatarUrl(discordUser),
            verifiedEmail,
        },
    });
};
