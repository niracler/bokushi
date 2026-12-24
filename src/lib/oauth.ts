/**
 * Unified OAuth state management, account linking, user upsert, and provider availability.
 *
 * Shared by GitHub, Google, Discord, and Telegram auth endpoints.
 */

import {
    OAuth2RequestError,
    UnexpectedErrorResponseBodyError,
    UnexpectedResponseError,
} from "arctic";
import { createSession, getSessionUser, parseCookie, timingSafeEqual } from "./auth";

export type OAuthProvider = "github" | "google" | "discord" | "telegram";

const PROVIDER_LABELS: Record<OAuthProvider, string> = {
    github: "GitHub",
    google: "Google",
    discord: "Discord",
    telegram: "Telegram",
};

const OAUTH_STATE_TTL = 60 * 10; // 10 minutes
const OAUTH_STATE_COOKIE_NAME = "oauth_state";
export const DEFAULT_TELEGRAM_BOT_USERNAME = "tomoko_aibot";

interface KVStore {
    put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
    get(key: string): Promise<string | null>;
    delete(key: string): Promise<void>;
}

interface D1RunResult {
    success: boolean;
}

interface D1Store {
    prepare(query: string): {
        bind(...values: unknown[]): {
            first<T = unknown>(): Promise<T | null>;
            run(): Promise<D1RunResult>;
        };
    };
}

export interface AuthProviders {
    github: boolean;
    google: boolean;
    discord: boolean;
    telegram: "oidc" | "widget" | false;
    telegramBotUsername?: string;
}

export interface OAuthStatePayload {
    redirectUrl: string;
    mode: "login" | "link";
    linkUserId?: string;
    codeVerifier?: string;
}

export interface OAuthProfile {
    provider: OAuthProvider;
    providerId: string;
    displayName: string;
    providerName: string;
    avatarUrl: string | null;
    verifiedEmail?: string | null;
    isAdmin?: boolean;
}

export interface DiscordUserAvatarInput {
    id: string;
    avatar?: string | null;
    discriminator?: string | null;
}

export type CompleteOAuthResult =
    | { ok: true; userId: string; setCookie?: string }
    | { ok: false; errorCode: string; status: number };

/** Summarize OAuth errors into safe structured metadata without leaking raw payloads or state. */
export function summarizeOAuthError(error: unknown): Record<string, string | number> {
    if (error instanceof OAuth2RequestError) {
        return { category: error.name, code: error.code };
    }
    if (
        error instanceof UnexpectedResponseError ||
        error instanceof UnexpectedErrorResponseBodyError
    ) {
        return { category: error.name, status: error.status };
    }
    if (error instanceof Error) {
        return { category: error.name };
    }
    return { category: "unknown" };
}

/** Restrict redirect targets to same-origin relative paths. */
export function sanitizeRedirectUrl(raw: string | null | undefined): string {
    if (!raw?.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
        return "/";
    }

    for (let i = 0; i < raw.length; i++) {
        const code = raw.charCodeAt(i);
        if (code <= 0x1f || code === 0x7f) {
            return "/";
        }
    }

    try {
        const parsed = new URL(raw, "https://redirect.invalid");
        if (
            parsed.origin !== "https://redirect.invalid" ||
            !parsed.pathname.startsWith("/") ||
            parsed.pathname.startsWith("//")
        ) {
            return "/";
        }
        return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
        return "/";
    }
}

/** Build an absolute redirect URL on the same origin with an auth_error query parameter. */
export function buildAuthErrorRedirect(
    origin: string,
    redirectUrl: string,
    errorCode: string,
): string {
    const safePath = sanitizeRedirectUrl(redirectUrl);
    const target = new URL(safePath, origin);
    target.searchParams.set("auth_error", errorCode);
    return target.toString();
}

/** Determine which login providers are configured and usable in the current environment. */
export function getAvailableProviders(runtimeEnv: Partial<Env> | undefined): AuthProviders {
    const hasStorage = Boolean(runtimeEnv?.SESSIONS && runtimeEnv?.COMMENTS_DB);
    if (!hasStorage) {
        return {
            github: false,
            google: false,
            discord: false,
            telegram: false,
        };
    }

    const github = Boolean(runtimeEnv?.GITHUB_CLIENT_ID && runtimeEnv?.GITHUB_CLIENT_SECRET);
    const google = Boolean(runtimeEnv?.GOOGLE_CLIENT_ID && runtimeEnv?.GOOGLE_CLIENT_SECRET);
    const discord = Boolean(runtimeEnv?.DISCORD_CLIENT_ID && runtimeEnv?.DISCORD_CLIENT_SECRET);

    let telegram: "oidc" | "widget" | false = false;
    let telegramBotUsername: string | undefined;

    if (runtimeEnv?.TELEGRAM_CLIENT_ID && runtimeEnv?.TELEGRAM_CLIENT_SECRET) {
        telegram = "oidc";
    } else if (runtimeEnv?.TELEGRAM_BOT_TOKEN) {
        telegram = "widget";
        const configured = runtimeEnv.PUBLIC_TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, "");
        telegramBotUsername = configured || DEFAULT_TELEGRAM_BOT_USERNAME;
    }

    return {
        github,
        google,
        discord,
        telegram,
        ...(telegramBotUsername ? { telegramBotUsername } : {}),
    };
}

/** Create an HttpOnly browser-binding cookie for OAuth state CSRF protection. */
export function createOAuthStateCookie(state: string): string {
    return `${OAUTH_STATE_COOKIE_NAME}=${state}; HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=${OAUTH_STATE_TTL}`;
}

/** Clear the browser-binding OAuth state cookie after callback completion. */
export function clearOAuthStateCookie(): string {
    return `${OAUTH_STATE_COOKIE_NAME}=; HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=0`;
}

/** Build a 302 redirect response with one or more distinct Set-Cookie headers. */
export function redirectWithCookies(location: string, cookies: readonly string[] = []): Response {
    const headers = new Headers({ Location: location });
    for (const cookie of cookies) {
        headers.append("Set-Cookie", cookie);
    }
    return new Response(null, { status: 302, headers });
}

/** Store OAuth state in KV and build its browser-binding cookie. In link mode, binds current user. */
export async function startOAuthState(params: {
    db: D1Store;
    kv: KVStore;
    request: Request;
    state: string;
    codeVerifier?: string;
}): Promise<
    | { ok: true; payload: OAuthStatePayload; stateCookie: string }
    | { ok: false; redirectTo: string }
> {
    const url = new URL(params.request.url);
    const redirectUrl = sanitizeRedirectUrl(url.searchParams.get("redirect"));
    const mode = url.searchParams.get("mode") === "link" ? "link" : "login";

    let linkUserId: string | undefined;
    if (mode === "link") {
        const currentUser = await getSessionUser(params.db, params.kv, params.request);
        if (!currentUser) {
            return {
                ok: false,
                redirectTo: buildAuthErrorRedirect(url.origin, redirectUrl, "login_required"),
            };
        }
        linkUserId = currentUser.id;
    }

    const payload: OAuthStatePayload = {
        redirectUrl,
        mode,
        ...(linkUserId ? { linkUserId } : {}),
        ...(params.codeVerifier ? { codeVerifier: params.codeVerifier } : {}),
    };

    await params.kv.put(`oauth_state:${params.state}`, JSON.stringify(payload), {
        expirationTtl: OAUTH_STATE_TTL,
    });

    return { ok: true, payload, stateCookie: createOAuthStateCookie(params.state) };
}

/**
 * Verify browser-bound oauth_state cookie (constant-time) before consuming and deleting KV state.
 * Prevents login CSRF and stops unauthenticated attackers from burning another browser's KV state.
 */
export async function consumeOAuthState(
    kv: KVStore,
    request: Request,
    state: string,
): Promise<OAuthStatePayload | null> {
    const stateCookie = parseCookie(request, OAUTH_STATE_COOKIE_NAME);
    if (!stateCookie || !timingSafeEqual(stateCookie, state)) {
        return null;
    }

    const raw = await kv.get(`oauth_state:${state}`);
    if (raw === null) return null;
    await kv.delete(`oauth_state:${state}`);

    if (raw.startsWith("{")) {
        try {
            const parsed = JSON.parse(raw) as Partial<OAuthStatePayload>;
            return {
                redirectUrl: sanitizeRedirectUrl(parsed.redirectUrl),
                mode: parsed.mode === "link" ? "link" : "login",
                linkUserId: typeof parsed.linkUserId === "string" ? parsed.linkUserId : undefined,
                codeVerifier:
                    typeof parsed.codeVerifier === "string" ? parsed.codeVerifier : undefined,
            };
        } catch {
            return null;
        }
    }

    return {
        redirectUrl: sanitizeRedirectUrl(raw),
        mode: "login",
    };
}

/** Handle provider-side OAuth cancellation/denial redirects cleanly. */
export async function handleOAuthErrorCallback(
    kv: KVStore,
    request: Request,
    url: URL,
): Promise<Response | null> {
    const providerError = url.searchParams.get("error");
    if (!providerError) return null;

    const state = url.searchParams.get("state");
    const stateData = state ? await consumeOAuthState(kv, request, state) : null;
    const redirectUrl = stateData?.redirectUrl ?? "/";
    const errorCode = providerError === "access_denied" ? "auth_cancelled" : "oauth_denied";

    return redirectWithCookies(
        buildAuthErrorRedirect(url.origin, redirectUrl, errorCode),
        stateData ? [clearOAuthStateCookie()] : [],
    );
}

/** Build a Discord CDN avatar URL (supporting animated, static, and default avatars). */
export function buildDiscordAvatarUrl(user: DiscordUserAvatarInput): string {
    if (user.avatar) {
        const ext = user.avatar.startsWith("a_") ? "gif" : "png";
        return `https://cdn.discordapp.com/avatars/${encodeURIComponent(user.id)}/${encodeURIComponent(user.avatar)}.${ext}?size=128`;
    }

    if (user.discriminator && user.discriminator !== "0") {
        const parsed = Number.parseInt(user.discriminator, 10);
        const index = Number.isFinite(parsed) ? Math.abs(parsed) % 5 : 0;
        return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
    }

    let index = 0;
    try {
        index = Number((BigInt(user.id) >> 22n) % 6n);
    } catch {
        index = 0;
    }
    return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

/**
 * Race-safe login upsert for an OAuth profile.
 * Preserves existing admin roles and existing user emails (never overwrites non-NULL email).
 */
export async function upsertOAuthUser(
    db: D1Store,
    profile: OAuthProfile,
): Promise<{ ok: true; userId: string } | { ok: false; errorCode: string; status: number }> {
    const label = PROVIDER_LABELS[profile.provider];
    const now = new Date().toISOString();
    const verifiedEmail = profile.verifiedEmail?.trim() || null;
    const isAdminFlag = profile.isAdmin ? 1 : 0;

    const existing = await db
        .prepare("SELECT user_id FROM oauth_accounts WHERE provider = ? AND provider_id = ?")
        .bind(profile.provider, profile.providerId)
        .first<{ user_id: string }>();

    let userId: string;

    if (existing) {
        userId = existing.user_id;
    } else {
        userId = crypto.randomUUID();
        const userResult = await db
            .prepare(
                "INSERT OR IGNORE INTO users (id, name, avatar_url, role, email, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            )
            .bind(
                userId,
                profile.displayName,
                profile.avatarUrl,
                profile.isAdmin ? "admin" : "user",
                verifiedEmail,
                now,
            )
            .run();

        if (!userResult.success) {
            console.error(`Failed to insert ${label} user`);
            return { ok: false, errorCode: "db_error", status: 500 };
        }

        const oauthResult = await db
            .prepare(
                "INSERT OR IGNORE INTO oauth_accounts (provider, provider_id, user_id, provider_name, provider_avatar, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            )
            .bind(
                profile.provider,
                profile.providerId,
                userId,
                profile.providerName,
                profile.avatarUrl,
                now,
            )
            .run();

        if (!oauthResult.success) {
            console.error(`Failed to insert ${label} oauth_account`);
            return { ok: false, errorCode: "db_error", status: 500 };
        }

        // Race check: if another request inserted first, resolve the winning user_id
        const raceCheck = await db
            .prepare("SELECT user_id FROM oauth_accounts WHERE provider = ? AND provider_id = ?")
            .bind(profile.provider, profile.providerId)
            .first<{ user_id: string }>();
        if (raceCheck && raceCheck.user_id !== userId) {
            userId = raceCheck.user_id;
        }
    }

    // Idempotent profile refresh:
    // - Never downgrade an admin role when signing in with any linked provider
    // - Only backfill users.email when currently NULL
    // - Preserve existing avatar_url if this provider does not supply one
    await db
        .prepare(
            `UPDATE users
             SET name = ?,
                 avatar_url = COALESCE(?, avatar_url),
                 role = CASE WHEN ? = 1 THEN 'admin' ELSE role END,
                 email = COALESCE(email, ?),
                 updated_at = ?
             WHERE id = ?`,
        )
        .bind(profile.displayName, profile.avatarUrl, isAdminFlag, verifiedEmail, now, userId)
        .run();

    await db
        .prepare(
            "UPDATE oauth_accounts SET provider_name = ?, provider_avatar = ? WHERE provider = ? AND provider_id = ?",
        )
        .bind(profile.providerName, profile.avatarUrl, profile.provider, profile.providerId)
        .run();

    return { ok: true, userId };
}

/**
 * Link an OAuth provider identity to an existing logged-in user.
 * Returns 409 conflict if the provider identity already belongs to a different user.
 */
export async function linkOAuthAccount(
    db: D1Store,
    userId: string,
    profile: OAuthProfile,
): Promise<{ ok: true; userId: string } | { ok: false; errorCode: string; status: number }> {
    const label = PROVIDER_LABELS[profile.provider];
    const now = new Date().toISOString();
    const verifiedEmail = profile.verifiedEmail?.trim() || null;
    const isAdminFlag = profile.isAdmin ? 1 : 0;

    const existing = await db
        .prepare("SELECT user_id FROM oauth_accounts WHERE provider = ? AND provider_id = ?")
        .bind(profile.provider, profile.providerId)
        .first<{ user_id: string }>();

    if (existing) {
        if (existing.user_id !== userId) {
            return { ok: false, errorCode: "account_already_linked", status: 409 };
        }
        await db
            .prepare(
                "UPDATE oauth_accounts SET provider_name = ?, provider_avatar = ? WHERE provider = ? AND provider_id = ?",
            )
            .bind(profile.providerName, profile.avatarUrl, profile.provider, profile.providerId)
            .run();
    } else {
        const oauthResult = await db
            .prepare(
                "INSERT OR IGNORE INTO oauth_accounts (provider, provider_id, user_id, provider_name, provider_avatar, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            )
            .bind(
                profile.provider,
                profile.providerId,
                userId,
                profile.providerName,
                profile.avatarUrl,
                now,
            )
            .run();

        if (!oauthResult.success) {
            console.error(`Failed to insert ${label} oauth_account`);
            return { ok: false, errorCode: "db_error", status: 500 };
        }

        const raceCheck = await db
            .prepare("SELECT user_id FROM oauth_accounts WHERE provider = ? AND provider_id = ?")
            .bind(profile.provider, profile.providerId)
            .first<{ user_id: string }>();
        if (raceCheck && raceCheck.user_id !== userId) {
            return { ok: false, errorCode: "account_already_linked", status: 409 };
        }
    }

    // Backfill email only if NULL, and promote to admin if linking an admin identity (never downgrade)
    if (verifiedEmail || isAdminFlag === 1) {
        await db
            .prepare(
                `UPDATE users
                 SET role = CASE WHEN ? = 1 THEN 'admin' ELSE role END,
                     email = COALESCE(email, ?),
                     updated_at = ?
                 WHERE id = ?`,
            )
            .bind(isAdminFlag, verifiedEmail, now, userId)
            .run();
    }

    return { ok: true, userId };
}

/** Complete an OAuth callback in either login or link mode and produce a redirect response. */
export async function completeOAuthCallback(params: {
    db: D1Store;
    kv: KVStore;
    request: Request;
    origin: string;
    stateData: OAuthStatePayload;
    profile: OAuthProfile;
}): Promise<Response> {
    const { db, kv, request, origin, stateData, profile } = params;
    const clearStateCookie = clearOAuthStateCookie();

    if (stateData.mode === "link") {
        const currentUser = await getSessionUser(db, kv, request);
        if (!currentUser || !stateData.linkUserId || currentUser.id !== stateData.linkUserId) {
            return redirectWithCookies(
                buildAuthErrorRedirect(origin, stateData.redirectUrl, "link_session_mismatch"),
                [clearStateCookie],
            );
        }

        const linked = await linkOAuthAccount(db, currentUser.id, profile);
        if (!linked.ok) {
            return redirectWithCookies(
                buildAuthErrorRedirect(origin, stateData.redirectUrl, linked.errorCode),
                [clearStateCookie],
            );
        }

        return redirectWithCookies(new URL(stateData.redirectUrl, origin).toString(), [
            clearStateCookie,
        ]);
    }

    const upserted = await upsertOAuthUser(db, profile);
    if (!upserted.ok) {
        return redirectWithCookies(
            buildAuthErrorRedirect(origin, stateData.redirectUrl, upserted.errorCode),
            [clearStateCookie],
        );
    }

    const setCookie = await createSession(kv, upserted.userId);
    return redirectWithCookies(stateData.redirectUrl, [clearStateCookie, setCookie]);
}
