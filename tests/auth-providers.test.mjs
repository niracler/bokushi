import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import test from "node:test";

import { load, resolve } from "./extensionless-typescript-loader.mjs";

if (typeof nodeModule.registerHooks === "function") {
    nodeModule.registerHooks({ load, resolve });
} else {
    nodeModule.register("./extensionless-typescript-loader.mjs", import.meta.url);
}

const testEnv = {};
globalThis.__TEST_CLOUDFLARE_ENV__ = testEnv;

const { createSession, verifyTelegramAuth } = await import("../src/lib/auth.ts");
const { buildDiscordAvatarUrl, sanitizeRedirectUrl, upsertOAuthUser } = await import(
    "../src/lib/oauth.ts"
);
const {
    TELEGRAM_OIDC_ISSUER,
    TELEGRAM_OIDC_JWKS_URL,
    TELEGRAM_OIDC_TOKEN_URL,
    clearTelegramJwksCache,
    createPkceS256Challenge,
    exchangeTelegramCode,
    verifyTelegramIdToken,
} = await import("../src/lib/telegram-oidc.ts");

const { GET: getMe } = await import("../src/pages/api/auth/me.ts");
const { GET: startGithub } = await import("../src/pages/api/auth/github.ts");
const { GET: githubCallback } = await import("../src/pages/api/auth/github/callback.ts");
const { GET: startGoogle } = await import("../src/pages/api/auth/google.ts");
const { GET: googleCallback } = await import("../src/pages/api/auth/google/callback.ts");
const { GET: startDiscord } = await import("../src/pages/api/auth/discord.ts");
const { GET: discordCallback } = await import("../src/pages/api/auth/discord/callback.ts");
const { GET: startTelegram } = await import("../src/pages/api/auth/telegram.ts");
const { GET: telegramOidcCallback, POST: telegramWidgetCallback } = await import(
    "../src/pages/api/auth/telegram/callback.ts"
);
const { POST: telegramWidgetLink } = await import("../src/pages/api/auth/link/telegram.ts");
const { GET: imageProxy } = await import("../src/pages/api/image-proxy.ts");
const { POST: postComment } = await import("../src/pages/api/comments.ts");

function resetEnv(overrides = {}) {
    for (const key of Object.keys(testEnv)) {
        delete testEnv[key];
    }
    Object.assign(testEnv, overrides);
}

function createMemoryKv() {
    const store = new Map();
    return {
        store,
        async put(key, value) {
            store.set(key, value);
        },
        async get(key) {
            return store.has(key) ? store.get(key) : null;
        },
        async delete(key) {
            store.delete(key);
        },
    };
}

function createMemoryAuthDb() {
    const users = new Map();
    const oauthAccounts = new Map(); // `${provider}:${provider_id}` -> record

    return {
        users,
        oauthAccounts,
        prepare(statement) {
            const sql = statement.replace(/\s+/g, " ").trim();
            return {
                bind(...values) {
                    return {
                        async first() {
                            if (sql.startsWith("SELECT id, name, avatar_url, role FROM users")) {
                                const user = users.get(values[0]);
                                if (!user) return null;
                                return {
                                    id: user.id,
                                    name: user.name,
                                    avatar_url: user.avatar_url,
                                    role: user.role,
                                };
                            }
                            if (
                                sql.startsWith(
                                    "SELECT user_id FROM oauth_accounts WHERE provider = ? AND provider_id = ?",
                                )
                            ) {
                                const key = `${values[0]}:${values[1]}`;
                                const row = oauthAccounts.get(key);
                                return row ? { user_id: row.user_id } : null;
                            }
                            return null;
                        },
                        async all() {
                            if (
                                sql.startsWith(
                                    "SELECT provider FROM oauth_accounts WHERE user_id = ?",
                                )
                            ) {
                                const results = [];
                                for (const account of oauthAccounts.values()) {
                                    if (account.user_id === values[0]) {
                                        results.push({ provider: account.provider });
                                    }
                                }
                                return { results };
                            }
                            return { results: [] };
                        },
                        async run() {
                            if (sql.startsWith("INSERT OR IGNORE INTO users")) {
                                const [id, name, avatar_url, role, email, created_at] = values;
                                if (!users.has(id)) {
                                    users.set(id, {
                                        id,
                                        name,
                                        avatar_url,
                                        role,
                                        email,
                                        created_at,
                                        updated_at: null,
                                    });
                                }
                                return { success: true };
                            }
                            if (sql.startsWith("INSERT OR IGNORE INTO oauth_accounts")) {
                                const [
                                    provider,
                                    provider_id,
                                    user_id,
                                    provider_name,
                                    provider_avatar,
                                    created_at,
                                ] = values;
                                const key = `${provider}:${provider_id}`;
                                if (!oauthAccounts.has(key)) {
                                    oauthAccounts.set(key, {
                                        provider,
                                        provider_id,
                                        user_id,
                                        provider_name,
                                        provider_avatar,
                                        created_at,
                                    });
                                }
                                return { success: true };
                            }
                            if (sql.startsWith("UPDATE users SET name = ?")) {
                                const [name, avatar_url, isAdminFlag, email, updated_at, id] =
                                    values;
                                const user = users.get(id);
                                if (user) {
                                    user.name = name;
                                    user.avatar_url = avatar_url ?? user.avatar_url;
                                    user.role = isAdminFlag === 1 ? "admin" : user.role;
                                    user.email = user.email ?? email;
                                    user.updated_at = updated_at;
                                }
                                return { success: true };
                            }
                            if (sql.startsWith("UPDATE users SET role = CASE")) {
                                const [isAdminFlag, email, updated_at, id] = values;
                                const user = users.get(id);
                                if (user) {
                                    user.role = isAdminFlag === 1 ? "admin" : user.role;
                                    user.email = user.email ?? email;
                                    user.updated_at = updated_at;
                                }
                                return { success: true };
                            }
                            if (sql.startsWith("UPDATE oauth_accounts SET provider_name = ?")) {
                                const [provider_name, provider_avatar, provider, provider_id] =
                                    values;
                                const key = `${provider}:${provider_id}`;
                                const row = oauthAccounts.get(key);
                                if (row) {
                                    row.provider_name = provider_name;
                                    row.provider_avatar = provider_avatar;
                                }
                                return { success: true };
                            }
                            return { success: true };
                        },
                    };
                },
            };
        },
    };
}

function toBase64Url(input) {
    const bytes =
        typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function generateRsaTestKey(kid = "oidc-1") {
    const keyPair = await crypto.subtle.generateKey(
        {
            name: "RSASSA-PKCS1-v1_5",
            modulusLength: 2048,
            publicExponent: new Uint8Array([1, 0, 1]),
            hash: "SHA-256",
        },
        true,
        ["sign", "verify"],
    );
    const publicJwk = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
    return {
        privateKey: keyPair.privateKey,
        publicJwk: { ...publicJwk, kid, alg: "RS256", use: "sig" },
    };
}

async function signJwt(header, payload, privateKey) {
    const encodedHeader = toBase64Url(JSON.stringify(header));
    const encodedPayload = toBase64Url(JSON.stringify(payload));
    const signingInput = new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`);
    const signature = await crypto.subtle.sign(
        { name: "RSASSA-PKCS1-v1_5" },
        privateKey,
        signingInput,
    );
    return `${encodedHeader}.${encodedPayload}.${toBase64Url(signature)}`;
}

async function signTelegramWidget(botToken, data) {
    const dataCheckString = Object.entries(data)
        .filter(([, value]) => value !== undefined && value !== null)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, value]) => `${key}=${value}`)
        .join("\n");
    const encoder = new TextEncoder();
    const secret = await crypto.subtle.digest("SHA-256", encoder.encode(botToken));
    const key = await crypto.subtle.importKey(
        "raw",
        secret,
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
    );
    const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(dataCheckString));
    return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

function cookiePairFromSetCookie(setCookie) {
    return setCookie.split(";")[0];
}

function stateCookiePair(response) {
    const raw = response.headers.get("Set-Cookie");
    assert.ok(raw, "Expected Set-Cookie header for oauth_nonce");
    assert.match(
        raw,
        /^oauth_nonce=[A-Za-z0-9_-]{32,128}; HttpOnly; Secure; SameSite=Lax; Path=\/api\/auth; Max-Age=600$/,
    );
    return cookiePairFromSetCookie(raw);
}

function combineCookies(...cookies) {
    return cookies.filter(Boolean).join("; ");
}

// --- 1. Telegram OIDC JWT + Token Exchange ---

test("Telegram OIDC verifies valid RS256 ID token and rejects tampered/bad claims", async () => {
    clearTelegramJwksCache();
    const rsa = await generateRsaTestKey("oidc-1");
    const otherRsa = await generateRsaTestKey("oidc-other");
    const now = Math.floor(Date.now() / 1000);
    const clientId = "123456789";

    const originalFetch = globalThis.fetch;
    let tokenRequestAuth = "";
    let tokenRequestBody = "";

    globalThis.fetch = async (input, init) => {
        const url = String(input);
        if (url === TELEGRAM_OIDC_JWKS_URL) {
            return Response.json({ keys: [rsa.publicJwk] });
        }
        if (url === TELEGRAM_OIDC_TOKEN_URL) {
            tokenRequestAuth = init?.headers?.Authorization ?? "";
            tokenRequestBody = String(init?.body ?? "");
            const idToken = await signJwt(
                { alg: "RS256", kid: "oidc-1", typ: "JWT" },
                {
                    iss: TELEGRAM_OIDC_ISSUER,
                    aud: clientId,
                    exp: now + 300,
                    iat: now,
                    sub: "sub-999",
                    id: 777001,
                    name: "Alice Telegram",
                    preferred_username: "alice_tg",
                    picture: "https://t.me/i/userpic/320/alice.jpg",
                },
                rsa.privateKey,
            );
            return Response.json({ id_token: idToken, access_token: "tg-access" });
        }
        throw new Error(`Unexpected fetch: ${url}`);
    };

    try {
        const exchanged = await exchangeTelegramCode({
            clientId,
            clientSecret: "tg-secret",
            redirectUri: "https://example.com/api/auth/telegram/callback",
            code: "auth-code",
            codeVerifier: "verifier-123",
        });

        assert.equal(tokenRequestAuth, `Basic ${btoa(`${clientId}:tg-secret`)}`);
        const params = new URLSearchParams(tokenRequestBody);
        assert.equal(params.get("grant_type"), "authorization_code");
        assert.equal(params.get("code_verifier"), "verifier-123");
        assert.equal(params.get("client_id"), clientId);

        const claims = await verifyTelegramIdToken(exchanged.idToken, clientId, now);
        assert.deepEqual(claims, {
            userId: "777001",
            name: "Alice Telegram",
            preferredUsername: "alice_tg",
            picture: "https://t.me/i/userpic/320/alice.jpg",
        });

        // Accepts positive numeric string `id` when valid `sub` is present
        const stringIdToken = await signJwt(
            { alg: "RS256", kid: "oidc-1" },
            {
                iss: TELEGRAM_OIDC_ISSUER,
                aud: clientId,
                exp: now + 300,
                sub: "tg-sub-str",
                id: "777002",
            },
            rsa.privateKey,
        );
        const stringIdClaims = await verifyTelegramIdToken(stringIdToken, clientId, now);
        assert.equal(stringIdClaims.userId, "777002");

        // Rejects token missing numeric `id` (never falls back to `sub`)
        const subOnlyToken = await signJwt(
            { alg: "RS256", kid: "oidc-1" },
            { iss: TELEGRAM_OIDC_ISSUER, aud: clientId, exp: now + 300, sub: "tg-sub-only" },
            rsa.privateKey,
        );
        await assert.rejects(
            () => verifyTelegramIdToken(subOnlyToken, clientId, now),
            /valid numeric Telegram user id/i,
        );

        // Rejects non-positive / non-numeric `id` and missing `sub`
        for (const badPayload of [
            { iss: TELEGRAM_OIDC_ISSUER, aud: clientId, exp: now + 300, sub: "s", id: 0 },
            { iss: TELEGRAM_OIDC_ISSUER, aud: clientId, exp: now + 300, sub: "s", id: -10 },
            { iss: TELEGRAM_OIDC_ISSUER, aud: clientId, exp: now + 300, sub: "s", id: "0123" },
            { iss: TELEGRAM_OIDC_ISSUER, aud: clientId, exp: now + 300, sub: "s", id: "abc" },
            { iss: TELEGRAM_OIDC_ISSUER, aud: clientId, exp: now + 300, id: 12345 },
        ]) {
            const badToken = await signJwt(
                { alg: "RS256", kid: "oidc-1" },
                badPayload,
                rsa.privateKey,
            );
            await assert.rejects(() => verifyTelegramIdToken(badToken, clientId, now));
        }

        // Bad signature (wrong key)
        const badSigToken = await signJwt(
            { alg: "RS256", kid: "oidc-1" },
            { iss: TELEGRAM_OIDC_ISSUER, aud: clientId, exp: now + 300, sub: "123" },
            otherRsa.privateKey,
        );
        await assert.rejects(() => verifyTelegramIdToken(badSigToken, clientId, now), /signature/i);

        // Wrong audience
        const badAudToken = await signJwt(
            { alg: "RS256", kid: "oidc-1" },
            { iss: TELEGRAM_OIDC_ISSUER, aud: "wrong-client", exp: now + 300, sub: "123" },
            rsa.privateKey,
        );
        await assert.rejects(() => verifyTelegramIdToken(badAudToken, clientId, now), /audience/i);

        // Wrong issuer
        const badIssToken = await signJwt(
            { alg: "RS256", kid: "oidc-1" },
            { iss: "https://evil.example", aud: clientId, exp: now + 300, sub: "123" },
            rsa.privateKey,
        );
        await assert.rejects(() => verifyTelegramIdToken(badIssToken, clientId, now), /issuer/i);

        // Expired token
        const expiredToken = await signJwt(
            { alg: "RS256", kid: "oidc-1" },
            { iss: TELEGRAM_OIDC_ISSUER, aud: clientId, exp: now - 5, sub: "123" },
            rsa.privateKey,
        );
        await assert.rejects(() => verifyTelegramIdToken(expiredToken, clientId, now), /expired/i);

        // Unsupported alg
        const noneAlgToken = `${toBase64Url(JSON.stringify({ alg: "none" }))}.${toBase64Url(JSON.stringify({ iss: TELEGRAM_OIDC_ISSUER, aud: clientId, exp: now + 300, sub: "123" }))}.sig`;
        await assert.rejects(
            () => verifyTelegramIdToken(noneAlgToken, clientId, now),
            /Unsupported ID token algorithm/i,
        );
    } finally {
        clearTelegramJwksCache();
        globalThis.fetch = originalFetch;
    }
});

test("Telegram OIDC start + callback flow signs user in with PKCE S256", async () => {
    clearTelegramJwksCache();
    const kv = createMemoryKv();
    const db = createMemoryAuthDb();
    const rsa = await generateRsaTestKey("oidc-2");
    const now = Math.floor(Date.now() / 1000);

    resetEnv({
        COMMENTS_DB: db,
        SESSIONS: kv,
        TELEGRAM_CLIENT_ID: "987654",
        TELEGRAM_CLIENT_SECRET: "tg-oidc-secret",
    });

    const startRes = await startTelegram({
        request: new Request("https://example.com/api/auth/telegram?redirect=/posts/hello"),
    });
    assert.equal(startRes.status, 302);
    const stateCookie = stateCookiePair(startRes);
    const redirectTarget = new URL(startRes.headers.get("Location"));
    assert.equal(redirectTarget.origin, "https://oauth.telegram.org");
    assert.equal(redirectTarget.pathname, "/auth");
    assert.equal(redirectTarget.searchParams.get("code_challenge_method"), "S256");
    const state = redirectTarget.searchParams.get("state");
    assert.ok(state);

    const savedState = JSON.parse(await kv.get(`oauth_state:${state}`));
    assert.equal(
        redirectTarget.searchParams.get("code_challenge"),
        await createPkceS256Challenge(savedState.codeVerifier),
    );

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (input) => {
        const url = String(input);
        if (url === TELEGRAM_OIDC_TOKEN_URL) {
            const idToken = await signJwt(
                { alg: "RS256", kid: "oidc-2" },
                {
                    iss: TELEGRAM_OIDC_ISSUER,
                    aud: "987654",
                    exp: now + 300,
                    sub: "tg-sub-555111",
                    id: 555111,
                    name: "Bob TG",
                    preferred_username: "bob_tg",
                    picture: "https://cdn4.cdn-telegram.org/file/bob.jpg",
                },
                rsa.privateKey,
            );
            return Response.json({ id_token: idToken });
        }
        if (url === TELEGRAM_OIDC_JWKS_URL) {
            return Response.json({ keys: [rsa.publicJwk] });
        }
        throw new Error(`Unexpected fetch: ${url}`);
    };

    try {
        const cbRes = await telegramOidcCallback({
            request: new Request(
                `https://example.com/api/auth/telegram/callback?code=tg-code&state=${encodeURIComponent(state)}`,
                { headers: { Cookie: stateCookie } },
            ),
        });
        assert.equal(cbRes.status, 302);
        assert.equal(cbRes.headers.get("Location"), "/posts/hello");
        const setCookies = cbRes.headers.getSetCookie();
        assert.ok(
            setCookies.some((c) => c.startsWith("session=")),
            "Expected session cookie",
        );
        assert.equal(db.oauthAccounts.get("telegram:555111")?.provider_name, "bob_tg");
    } finally {
        clearTelegramJwksCache();
        globalThis.fetch = originalFetch;
    }
});

// --- 2. Telegram Legacy HMAC Verification ---

test("verifyTelegramAuth accepts valid payload and rejects expired, future, or invalid hash", async () => {
    const botToken = "12345:bot-secret-token";
    const now = Math.floor(Date.now() / 1000);

    const validData = {
        id: 10001,
        first_name: "Alice",
        username: "alice",
        auth_date: now - 30,
    };
    const validHash = await signTelegramWidget(botToken, validData);
    assert.equal(await verifyTelegramAuth(botToken, { ...validData, hash: validHash }), true);

    // Expired (> 10 minutes old)
    const expiredData = { ...validData, auth_date: now - 605 };
    const expiredHash = await signTelegramWidget(botToken, expiredData);
    assert.equal(await verifyTelegramAuth(botToken, { ...expiredData, hash: expiredHash }), false);

    // Future timestamp (> 60s skew)
    const futureData = { ...validData, auth_date: now + 120 };
    const futureHash = await signTelegramWidget(botToken, futureData);
    assert.equal(await verifyTelegramAuth(botToken, { ...futureData, hash: futureHash }), false);

    // Bad hash
    assert.equal(
        await verifyTelegramAuth(botToken, {
            ...validData,
            hash: "0".repeat(64),
        }),
        false,
    );
    assert.equal(await verifyTelegramAuth(botToken, { ...validData, hash: "not-hex" }), false);
});

// --- 3. Google & Discord OAuth + Linking + Email Backfill + Admin Role Preservation ---

test("Google OAuth handles login, email backfill without overwrite, linking, 409 conflict, and admin preservation", async () => {
    const kv = createMemoryKv();
    const db = createMemoryAuthDb();
    resetEnv({
        ADMIN_GITHUB_ID: "42",
        COMMENTS_DB: db,
        GITHUB_CLIENT_ID: "gh-id",
        GITHUB_CLIENT_SECRET: "gh-secret",
        GOOGLE_CLIENT_ID: "g-id",
        GOOGLE_CLIENT_SECRET: "g-secret",
        SESSIONS: kv,
    });

    // Seed an admin user logged in via GitHub with an admin-curated email
    const adminId = "admin-user-1";
    db.users.set(adminId, {
        id: adminId,
        name: "Site Owner",
        avatar_url: "https://avatars.githubusercontent.com/u/42",
        role: "admin",
        email: "curated@example.com",
        created_at: new Date().toISOString(),
        updated_at: null,
    });
    db.oauthAccounts.set("github:42", {
        provider: "github",
        provider_id: "42",
        user_id: adminId,
        provider_name: "owner",
        provider_avatar: "https://avatars.githubusercontent.com/u/42",
        created_at: new Date().toISOString(),
    });
    const adminCookie = cookiePairFromSetCookie(await createSession(kv, adminId));

    // Step 1: Admin links Google account
    const linkStart = await startGoogle({
        request: new Request(
            "https://example.com/api/auth/google?mode=link&redirect=/posts/article",
            { headers: { Cookie: adminCookie } },
        ),
    });
    assert.equal(linkStart.status, 302);
    const linkStateCookie = stateCookiePair(linkStart);
    const googleAuthUrl = new URL(linkStart.headers.get("Location"));
    assert.equal(googleAuthUrl.searchParams.get("code_challenge_method"), "S256");
    assert.equal(googleAuthUrl.searchParams.get("scope"), "openid profile email");
    const linkState = googleAuthUrl.searchParams.get("state");

    const originalFetch = globalThis.fetch;
    let googleUserPayload = {
        sub: "google-sub-1",
        name: "Owner Google",
        picture: "https://lh3.googleusercontent.com/a/owner",
        email: "google-alt@example.com",
        email_verified: true,
    };

    globalThis.fetch = async (input) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url === "https://oauth2.googleapis.com/token") {
            return Response.json({
                access_token: "g-token",
                token_type: "Bearer",
                expires_in: 3600,
            });
        }
        if (url === "https://openidconnect.googleapis.com/v1/userinfo") {
            return Response.json(googleUserPayload);
        }
        throw new Error(`Unexpected fetch: ${url}`);
    };

    try {
        const linkCb = await googleCallback({
            request: new Request(
                `https://example.com/api/auth/google/callback?code=g-code&state=${encodeURIComponent(linkState)}`,
                { headers: { Cookie: combineCookies(adminCookie, linkStateCookie) } },
            ),
        });
        assert.equal(linkCb.status, 302);
        assert.equal(linkCb.headers.get("Location"), "https://example.com/posts/article");
        assert.equal(db.oauthAccounts.get("google:google-sub-1")?.user_id, adminId);
        // Must NOT overwrite existing curated email
        assert.equal(db.users.get(adminId).email, "curated@example.com");

        // Step 2: Admin later logs in via Google — must preserve admin role & curated email
        const loginStart = await startGoogle({
            request: new Request("https://example.com/api/auth/google?redirect=/posts/article"),
        });
        const loginStateCookie = stateCookiePair(loginStart);
        const loginState = new URL(loginStart.headers.get("Location")).searchParams.get("state");
        const loginCb = await googleCallback({
            request: new Request(
                `https://example.com/api/auth/google/callback?code=g-code&state=${encodeURIComponent(loginState)}`,
                { headers: { Cookie: loginStateCookie } },
            ),
        });
        assert.equal(loginCb.status, 302);
        assert.equal(db.users.get(adminId).role, "admin");
        assert.equal(db.users.get(adminId).email, "curated@example.com");

        // Step 3: Another user tries to link the SAME Google account -> 409 conflict redirect
        const otherId = "other-user-2";
        db.users.set(otherId, {
            id: otherId,
            name: "Other",
            avatar_url: null,
            role: "user",
            email: null,
            created_at: new Date().toISOString(),
            updated_at: null,
        });
        const otherCookie = cookiePairFromSetCookie(await createSession(kv, otherId));

        const conflictStart = await startGoogle({
            request: new Request("https://example.com/api/auth/google?mode=link&redirect=/about", {
                headers: { Cookie: otherCookie },
            }),
        });
        const conflictStateCookie = stateCookiePair(conflictStart);
        const conflictState = new URL(conflictStart.headers.get("Location")).searchParams.get(
            "state",
        );
        const conflictCb = await googleCallback({
            request: new Request(
                `https://example.com/api/auth/google/callback?code=g-code&state=${encodeURIComponent(conflictState)}`,
                { headers: { Cookie: combineCookies(otherCookie, conflictStateCookie) } },
            ),
        });
        assert.equal(conflictCb.status, 302);
        assert.equal(
            conflictCb.headers.get("Location"),
            "https://example.com/about?auth_error=account_already_linked",
        );

        // Step 4: Other user links a fresh Google account -> verified email backfills NULL email
        googleUserPayload = {
            sub: "google-sub-other",
            name: "Other Google",
            picture: "https://lh3.googleusercontent.com/a/other",
            email: "other@example.com",
            email_verified: true,
        };
        const freshLinkStart = await startGoogle({
            request: new Request("https://example.com/api/auth/google?mode=link&redirect=/about", {
                headers: { Cookie: otherCookie },
            }),
        });
        const freshLinkStateCookie = stateCookiePair(freshLinkStart);
        const freshLinkState = new URL(freshLinkStart.headers.get("Location")).searchParams.get(
            "state",
        );
        const freshLinkCb = await googleCallback({
            request: new Request(
                `https://example.com/api/auth/google/callback?code=g-code&state=${encodeURIComponent(freshLinkState)}`,
                { headers: { Cookie: combineCookies(otherCookie, freshLinkStateCookie) } },
            ),
        });
        assert.equal(freshLinkCb.status, 302);
        assert.equal(freshLinkCb.headers.get("Location"), "https://example.com/about");
        assert.equal(db.users.get(otherId).email, "other@example.com");
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test("Discord OAuth builds CDN avatar URLs, handles login + cancel, and backfills verified email", async () => {
    // Avatar URL unit checks
    assert.equal(
        buildDiscordAvatarUrl({ id: "123456", avatar: "a_animatedhash" }),
        "https://cdn.discordapp.com/avatars/123456/a_animatedhash.gif?size=128",
    );
    assert.equal(
        buildDiscordAvatarUrl({ id: "123456", avatar: "statichash" }),
        "https://cdn.discordapp.com/avatars/123456/statichash.png?size=128",
    );
    assert.equal(
        buildDiscordAvatarUrl({ id: "80351110224678912", avatar: null, discriminator: "0" }),
        `https://cdn.discordapp.com/embed/avatars/${Number((BigInt("80351110224678912") >> 22n) % 6n)}.png`,
    );
    assert.equal(
        buildDiscordAvatarUrl({ id: "123", avatar: null, discriminator: "1337" }),
        "https://cdn.discordapp.com/embed/avatars/2.png",
    );

    const kv = createMemoryKv();
    const db = createMemoryAuthDb();
    resetEnv({
        COMMENTS_DB: db,
        DISCORD_CLIENT_ID: "d-id",
        DISCORD_CLIENT_SECRET: "d-secret",
        SESSIONS: kv,
    });

    const startRes = await startDiscord({
        request: new Request("https://example.com/api/auth/discord?redirect=/blog/test"),
    });
    assert.equal(startRes.status, 302);
    const stateCookie = stateCookiePair(startRes);
    const discordUrl = new URL(startRes.headers.get("Location"));
    assert.equal(discordUrl.searchParams.get("code_challenge_method"), "S256");
    assert.equal(discordUrl.searchParams.get("scope"), "identify email");
    const state = discordUrl.searchParams.get("state");

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (input) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url === "https://discord.com/api/oauth2/token") {
            return Response.json({
                access_token: "d-token",
                token_type: "Bearer",
                expires_in: 3600,
            });
        }
        if (url === "https://discord.com/api/users/@me") {
            return Response.json({
                id: "99887766",
                username: "discord_handle",
                global_name: "Discord Display",
                discriminator: "0",
                avatar: "abc123",
                email: "discord@example.com",
                verified: true,
            });
        }
        throw new Error(`Unexpected fetch: ${url}`);
    };

    try {
        const cbRes = await discordCallback({
            request: new Request(
                `https://example.com/api/auth/discord/callback?code=d-code&state=${encodeURIComponent(state)}`,
                { headers: { Cookie: stateCookie } },
            ),
        });
        assert.equal(cbRes.status, 302);
        assert.equal(cbRes.headers.get("Location"), "/blog/test");
        const linked = db.oauthAccounts.get("discord:99887766");
        assert.ok(linked);
        const user = db.users.get(linked.user_id);
        assert.equal(user.name, "Discord Display");
        assert.equal(user.email, "discord@example.com");
        assert.equal(
            user.avatar_url,
            "https://cdn.discordapp.com/avatars/99887766/abc123.png?size=128",
        );

        // User cancels Discord OAuth -> clean auth_cancelled redirect
        const cancelStart = await startDiscord({
            request: new Request("https://example.com/api/auth/discord?redirect=/blog/test"),
        });
        const cancelStateCookie = stateCookiePair(cancelStart);
        const cancelState = new URL(cancelStart.headers.get("Location")).searchParams.get("state");
        const cancelCb = await discordCallback({
            request: new Request(
                `https://example.com/api/auth/discord/callback?error=access_denied&state=${encodeURIComponent(cancelState)}`,
                { headers: { Cookie: cancelStateCookie } },
            ),
        });
        assert.equal(cancelCb.status, 302);
        assert.equal(
            cancelCb.headers.get("Location"),
            "https://example.com/blog/test?auth_error=auth_cancelled",
        );
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test("upsertOAuthUser resolves winning user_id under concurrent INSERT OR IGNORE race", async () => {
    let selectCount = 0;
    let updatedUserId = null;
    const racingDb = {
        prepare(statement) {
            const sql = statement.replace(/\s+/g, " ").trim();
            return {
                bind(...values) {
                    return {
                        async first() {
                            if (sql.startsWith("SELECT user_id FROM oauth_accounts")) {
                                selectCount += 1;
                                // First SELECT sees no row; second SELECT (raceCheck) sees winning user
                                return selectCount === 1 ? null : { user_id: "winning-user-id" };
                            }
                            return null;
                        },
                        async run() {
                            if (sql.startsWith("UPDATE users SET name = ?")) {
                                updatedUserId = values[5];
                            }
                            return { success: true };
                        },
                    };
                },
            };
        },
    };

    const result = await upsertOAuthUser(racingDb, {
        provider: "google",
        providerId: "race-sub",
        displayName: "Racer",
        providerName: "racer@example.com",
        avatarUrl: null,
        verifiedEmail: "racer@example.com",
    });

    assert.equal(result.ok, true);
    assert.equal(result.userId, "winning-user-id");
    assert.equal(updatedUserId, "winning-user-id");
});

// --- 4. GitHub Account Linking Fix ---

test("GitHub OAuth links to logged-in Telegram user instead of creating a duplicate user", async () => {
    const kv = createMemoryKv();
    const db = createMemoryAuthDb();
    resetEnv({
        ADMIN_GITHUB_ID: "777",
        COMMENTS_DB: db,
        GITHUB_CLIENT_ID: "gh-id",
        GITHUB_CLIENT_SECRET: "gh-secret",
        SESSIONS: kv,
    });

    const tgUserId = "tg-user-1";
    db.users.set(tgUserId, {
        id: tgUserId,
        name: "TG User",
        avatar_url: "https://t.me/i/userpic/320/tg.jpg",
        role: "user",
        email: null,
        created_at: new Date().toISOString(),
        updated_at: null,
    });
    db.oauthAccounts.set("telegram:500", {
        provider: "telegram",
        provider_id: "500",
        user_id: tgUserId,
        provider_name: "tg_user",
        provider_avatar: "https://t.me/i/userpic/320/tg.jpg",
        created_at: new Date().toISOString(),
    });
    const cookie = cookiePairFromSetCookie(await createSession(kv, tgUserId));

    // Unauthenticated mode=link redirects with login_required
    const unauthStart = await startGithub({
        request: new Request("https://example.com/api/auth/github?mode=link&redirect=/posts/a"),
    });
    assert.equal(unauthStart.status, 302);
    assert.equal(
        unauthStart.headers.get("Location"),
        "https://example.com/posts/a?auth_error=login_required",
    );

    const startRes = await startGithub({
        request: new Request("https://example.com/api/auth/github?mode=link&redirect=/posts/a", {
            headers: { Cookie: cookie },
        }),
    });
    assert.equal(startRes.status, 302);
    const stateCookie = stateCookiePair(startRes);
    const state = new URL(startRes.headers.get("Location")).searchParams.get("state");

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (input) => {
        const url = input instanceof Request ? input.url : String(input);
        const parsed = new URL(url);
        if (parsed.hostname === "github.com" && parsed.pathname === "/login/oauth/access_token") {
            return Response.json({ access_token: "gh-tok", token_type: "bearer", scope: "" });
        }
        if (url === "https://api.github.com/user") {
            return Response.json({
                id: 777,
                login: "admin-gh",
                name: "Admin GH",
                avatar_url: "https://avatars.githubusercontent.com/u/777",
            });
        }
        throw new Error(`Unexpected fetch: ${url}`);
    };

    try {
        const cbRes = await githubCallback({
            request: new Request(
                `https://example.com/api/auth/github/callback?code=gh-code&state=${encodeURIComponent(state)}`,
                { headers: { Cookie: combineCookies(cookie, stateCookie) } },
            ),
        });
        assert.equal(cbRes.status, 302);
        assert.equal(cbRes.headers.get("Location"), "https://example.com/posts/a");
        assert.equal(db.users.size, 1);
        assert.equal(db.oauthAccounts.get("github:777")?.user_id, tgUserId);
        // Linking ADMIN_GITHUB_ID promotes existing account to admin
        assert.equal(db.users.get(tgUserId).role, "admin");
    } finally {
        globalThis.fetch = originalFetch;
    }
});

// --- 5. /api/auth/me Dynamic Provider Flags ---

test("/api/auth/me exposes dynamic provider availability and prefers Telegram OIDC over widget", async () => {
    // Nothing configured
    resetEnv({});
    const emptyRes = await getMe({ request: new Request("https://example.com/api/auth/me") });
    assert.deepEqual(await emptyRes.json(), {
        user: null,
        providers: { github: false, google: false, discord: false, telegram: false },
    });

    const kv = createMemoryKv();
    const db = createMemoryAuthDb();

    // Legacy Telegram widget fallback with custom bot username (leading @ stripped)
    resetEnv({
        COMMENTS_DB: db,
        SESSIONS: kv,
        GITHUB_CLIENT_ID: "gh-id",
        GITHUB_CLIENT_SECRET: "gh-secret",
        TELEGRAM_BOT_TOKEN: "bot-tok",
        PUBLIC_TELEGRAM_BOT_USERNAME: "@my_custom_bot",
    });
    const widgetRes = await getMe({ request: new Request("https://example.com/api/auth/me") });
    assert.deepEqual(await widgetRes.json(), {
        user: null,
        providers: {
            github: true,
            google: false,
            discord: false,
            telegram: "widget",
            telegramBotUsername: "my_custom_bot",
        },
    });

    // OIDC configured -> telegram: "oidc" takes precedence, all 4 providers enabled
    const userId = "u-me";
    db.users.set(userId, {
        id: userId,
        name: "Reader",
        avatar_url: null,
        role: "user",
        email: null,
        created_at: new Date().toISOString(),
        updated_at: null,
    });
    db.oauthAccounts.set("google:g1", {
        provider: "google",
        provider_id: "g1",
        user_id: userId,
        provider_name: "reader@example.com",
        provider_avatar: null,
        created_at: new Date().toISOString(),
    });
    const sessionCookie = cookiePairFromSetCookie(await createSession(kv, userId));

    resetEnv({
        COMMENTS_DB: db,
        SESSIONS: kv,
        GITHUB_CLIENT_ID: "gh-id",
        GITHUB_CLIENT_SECRET: "gh-secret",
        GOOGLE_CLIENT_ID: "g-id",
        GOOGLE_CLIENT_SECRET: "g-secret",
        DISCORD_CLIENT_ID: "d-id",
        DISCORD_CLIENT_SECRET: "d-secret",
        TELEGRAM_CLIENT_ID: "tg-id",
        TELEGRAM_CLIENT_SECRET: "tg-secret",
        TELEGRAM_BOT_TOKEN: "bot-tok",
    });
    const oidcRes = await getMe({
        request: new Request("https://example.com/api/auth/me", {
            headers: { Cookie: sessionCookie },
        }),
    });
    assert.equal(oidcRes.headers.get("Cache-Control"), "private, no-store");
    assert.deepEqual(await oidcRes.json(), {
        user: {
            id: userId,
            name: "Reader",
            avatar_url: null,
            role: "user",
            linkedProviders: ["google"],
        },
        providers: {
            github: true,
            google: true,
            discord: true,
            telegram: "oidc",
        },
    });
});

// --- 6. image-proxy.ts Avatar Host Allowlist ---

test("image-proxy allows trusted avatar hosts and blocks SSRF/untrusted hosts", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () =>
        new Response(new Uint8Array([137, 80, 78, 71]), {
            status: 200,
            headers: { "Content-Type": "image/png" },
        });

    const allowedUrls = [
        "https://lh3.googleusercontent.com/a/ACg8ocTestAvatar",
        "https://cdn.discordapp.com/avatars/12345/abc.png?size=128",
        "https://cdn.discordapp.com/embed/avatars/3.png",
        "https://avatars.githubusercontent.com/u/12345?v=4",
        "https://t.me/i/userpic/320/alice.jpg",
        "https://cdn4.cdn-telegram.org/file/avatar.jpg",
        "https://cdn1.telesco.pe/file/avatar.jpg",
    ];
    const blockedUrls = [
        "http://lh3.googleusercontent.com/a/insecure",
        "https://evil.example.com/avatar.png",
        "https://lh3.googleusercontent.com.evil.com/a/spoof",
        "https://cdn.discordapp.com.evil.com/avatars/1/a.png",
        "https://127.0.0.1/secret.png",
        "https://169.254.169.254/latest/meta-data/",
        "https://cdn.discordapp.com:8443/avatars/1/a.png",
        "https://user:pass@cdn.discordapp.com/avatars/1/a.png",
    ];

    try {
        for (const target of allowedUrls) {
            const res = await imageProxy({
                request: new Request(
                    `https://example.com/api/image-proxy?url=${encodeURIComponent(target)}`,
                ),
            });
            assert.equal(res.status, 200, `Expected allowed URL to succeed: ${target}`);
        }

        for (const target of blockedUrls) {
            const res = await imageProxy({
                request: new Request(
                    `https://example.com/api/image-proxy?url=${encodeURIComponent(target)}`,
                ),
            });
            assert.equal(res.status, 403, `Expected blocked URL to be rejected: ${target}`);
        }
    } finally {
        globalThis.fetch = originalFetch;
    }
});

// --- 7. comments.ts locals.cfContext.waitUntil Handling ---

test("POST /api/comments schedules Telegram notification via locals.cfContext.waitUntil", async () => {
    const db = {
        prepare() {
            return {
                bind() {
                    return {
                        async first() {
                            return null;
                        },
                        async run() {
                            return { success: true };
                        },
                    };
                },
            };
        },
    };
    resetEnv({
        COMMENTS_DB: db,
        TELEGRAM_BOT_TOKEN: "tg-token",
        TELEGRAM_NOTIFY_CHAT_ID: "tg-chat",
    });

    const waitUntilPromises = [];
    let waitUntilReceiver = null;
    const cfContext = {
        waitUntil(promise) {
            waitUntilReceiver = this;
            waitUntilPromises.push(promise);
        },
    };

    const originalFetch = globalThis.fetch;
    let telegramCalled = false;
    globalThis.fetch = async (input) => {
        if (new URL(String(input)).hostname === "api.telegram.org") {
            telegramCalled = true;
            return new Response("ok", { status: 200 });
        }
        throw new Error(`Unexpected fetch: ${input}`);
    };

    try {
        const res = await postComment({
            request: new Request("https://example.com/api/comments", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    slug: "post",
                    author: "Tester",
                    content: "Hello waitUntil",
                }),
            }),
            locals: { cfContext },
        });

        assert.equal(res.status, 201);
        assert.equal(waitUntilPromises.length, 1);
        assert.equal(waitUntilReceiver, cfContext);
        await Promise.all(waitUntilPromises);
        assert.equal(telegramCalled, true);
    } finally {
        globalThis.fetch = originalFetch;
    }
});

// --- 8. Security Regressions: Open Redirect, Non-Object JSON Body, Sanitized OAuth Logging ---

test("sanitizeRedirectUrl blocks control-char, tab, backslash, and scheme open redirects", async () => {
    const malicious = [
        "/\t/evil.com",
        "/\r/evil.com",
        "/\n/evil.com",
        "/\x00/evil.com",
        "//evil.com",
        "///evil.com",
        "/\\evil.com",
        "https://evil.com/path",
        "javascript:alert(1)",
        "",
        null,
    ];
    for (const candidate of malicious) {
        assert.equal(
            sanitizeRedirectUrl(candidate),
            "/",
            `Expected malicious redirect to normalize to '/': ${JSON.stringify(candidate)}`,
        );
    }

    assert.equal(
        sanitizeRedirectUrl("/posts/hello?sort=latest#comment-1"),
        "/posts/hello?sort=latest#comment-1",
    );

    // End-to-end check: GET /api/auth/google?redirect=%2F%09%2Fevil.com stores "/" in KV
    const kv = createMemoryKv();
    const db = createMemoryAuthDb();
    resetEnv({
        COMMENTS_DB: db,
        GOOGLE_CLIENT_ID: "g-id",
        GOOGLE_CLIENT_SECRET: "g-secret",
        SESSIONS: kv,
    });
    const res = await startGoogle({
        request: new Request("https://example.com/api/auth/google?redirect=%2F%09%2Fevil.com"),
    });
    assert.equal(res.status, 302);
    const state = new URL(res.headers.get("Location")).searchParams.get("state");
    const stored = JSON.parse(await kv.get(`oauth_state:${state}`));
    assert.equal(stored.redirectUrl, "/");
});

test("Telegram widget callback and link return 400 on non-object JSON payloads", async () => {
    const kv = createMemoryKv();
    const db = createMemoryAuthDb();
    const userId = "u-json-test";
    db.users.set(userId, {
        id: userId,
        name: "Tester",
        avatar_url: null,
        role: "user",
        email: null,
        created_at: new Date().toISOString(),
        updated_at: null,
    });
    const cookie = cookiePairFromSetCookie(await createSession(kv, userId));

    resetEnv({
        COMMENTS_DB: db,
        SESSIONS: kv,
        TELEGRAM_BOT_TOKEN: "12345:bot-token",
    });

    for (const payload of ["null", "[]", '"hello"', "123"]) {
        const cbRes = await telegramWidgetCallback({
            request: new Request("https://example.com/api/auth/telegram/callback", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: payload,
            }),
        });
        assert.equal(cbRes.status, 400, `Expected 400 from callback for body ${payload}`);

        const linkRes = await telegramWidgetLink({
            request: new Request("https://example.com/api/auth/link/telegram", {
                method: "POST",
                headers: { "Content-Type": "application/json", Cookie: cookie },
                body: payload,
            }),
        });
        assert.equal(linkRes.status, 400, `Expected 400 from link for body ${payload}`);
    }
});

test("OAuth callback error logging omits raw upstream payloads and state secrets", async () => {
    const kv = createMemoryKv();
    const db = createMemoryAuthDb();
    const sensitiveBody = "SENSITIVE_UPSTREAM_DIAGNOSTIC_TOKEN";
    const sensitiveState = "SENSITIVE_OAUTH_STATE_VALUE";

    resetEnv({
        COMMENTS_DB: db,
        GOOGLE_CLIENT_ID: "g-id",
        GOOGLE_CLIENT_SECRET: "g-secret",
        SESSIONS: kv,
    });
    const browserNonce = "n".repeat(43);
    await kv.put(
        `oauth_state:${sensitiveState}`,
        JSON.stringify({
            redirectUrl: "/posts/a",
            mode: "login",
            browserNonce,
            codeVerifier: "verifier-1",
        }),
    );

    const originalFetch = globalThis.fetch;
    const originalConsoleError = console.error;
    const logged = [];
    console.error = (...args) => logged.push(args);
    globalThis.fetch = async (input) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url === "https://oauth2.googleapis.com/token") {
            return Response.json(
                {
                    error: "invalid_grant",
                    error_description: sensitiveBody,
                    state: sensitiveState,
                },
                { status: 400 },
            );
        }
        throw new Error(`Unexpected fetch: ${url}`);
    };

    try {
        const res = await googleCallback({
            request: new Request(
                `https://example.com/api/auth/google/callback?code=bad&state=${sensitiveState}`,
                { headers: { Cookie: `oauth_nonce=${browserNonce}` } },
            ),
        });
        assert.equal(res.status, 302);
        assert.equal(
            res.headers.get("Location"),
            "https://example.com/posts/a?auth_error=token_exchange_failed",
        );
        assert.equal(logged.length, 1);
        const serialized = JSON.stringify(logged);
        assert.match(serialized, /invalid_grant/);
        assert.doesNotMatch(serialized, new RegExp(sensitiveBody));
        assert.doesNotMatch(serialized, new RegExp(sensitiveState));
    } finally {
        globalThis.fetch = originalFetch;
        console.error = originalConsoleError;
    }
});

test("OAuth nonce cookie supports concurrent tabs in one browser and blocks cross-browser CSRF", async () => {
    const kv = createMemoryKv();
    const db = createMemoryAuthDb();
    resetEnv({
        COMMENTS_DB: db,
        DISCORD_CLIENT_ID: "d-id",
        DISCORD_CLIENT_SECRET: "d-secret",
        GOOGLE_CLIENT_ID: "g-id",
        GOOGLE_CLIENT_SECRET: "g-secret",
        SESSIONS: kv,
    });

    // Tab A starts Google OAuth (mints oauth_nonce)
    const tabAStart = await startGoogle({
        request: new Request("https://example.com/api/auth/google?redirect=/posts/tab-a"),
    });
    const nonceCookie = stateCookiePair(tabAStart);
    const stateA = new URL(tabAStart.headers.get("Location")).searchParams.get("state");

    // Tab B in the SAME browser starts Discord OAuth (reuses existing oauth_nonce)
    const tabBStart = await startDiscord({
        request: new Request("https://example.com/api/auth/discord?redirect=/posts/tab-b", {
            headers: { Cookie: nonceCookie },
        }),
    });
    assert.equal(stateCookiePair(tabBStart), nonceCookie);
    const stateB = new URL(tabBStart.headers.get("Location")).searchParams.get("state");

    assert.ok(await kv.get(`oauth_state:${stateA}`));
    assert.ok(await kv.get(`oauth_state:${stateB}`));

    // Different browser without oauth_nonce cookie -> 400 and KV state untouched
    const missingCookieRes = await googleCallback({
        request: new Request(
            `https://example.com/api/auth/google/callback?code=g-code&state=${encodeURIComponent(stateA)}`,
        ),
    });
    assert.equal(missingCookieRes.status, 400);
    assert.ok(await kv.get(`oauth_state:${stateA}`), "Missing nonce must not consume KV state");

    // Different browser with wrong oauth_nonce cookie -> 400 and KV state untouched
    const wrongNonce = "x".repeat(43);
    const wrongCookieRes = await discordCallback({
        request: new Request(
            `https://example.com/api/auth/discord/callback?code=d-code&state=${encodeURIComponent(stateB)}`,
            { headers: { Cookie: `oauth_nonce=${wrongNonce}` } },
        ),
    });
    assert.equal(wrongCookieRes.status, 400);
    assert.ok(await kv.get(`oauth_state:${stateB}`), "Mismatched nonce must not consume KV state");

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (input) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url === "https://discord.com/api/oauth2/token") {
            return Response.json({
                access_token: "d-token",
                token_type: "Bearer",
                expires_in: 3600,
            });
        }
        if (url === "https://discord.com/api/users/@me") {
            return Response.json({
                id: "7001",
                username: "tab_b_user",
                discriminator: "0",
                email: "tabb@example.com",
                verified: true,
            });
        }
        if (url === "https://oauth2.googleapis.com/token") {
            return Response.json({
                access_token: "g-token",
                token_type: "Bearer",
                expires_in: 3600,
            });
        }
        if (url === "https://openidconnect.googleapis.com/v1/userinfo") {
            return Response.json({
                sub: "tab-a-sub",
                name: "Tab A User",
                email: "taba@example.com",
                email_verified: true,
            });
        }
        throw new Error(`Unexpected fetch: ${url}`);
    };

    try {
        // Complete Tab B FIRST (out-of-order!) — must succeed and leave Tab A's state intact
        const tabBRes = await discordCallback({
            request: new Request(
                `https://example.com/api/auth/discord/callback?code=d-code&state=${encodeURIComponent(stateB)}`,
                { headers: { Cookie: nonceCookie } },
            ),
        });
        assert.equal(tabBRes.status, 302);
        assert.equal(tabBRes.headers.get("Location"), "/posts/tab-b");
        assert.equal(await kv.get(`oauth_state:${stateB}`), null);
        assert.ok(await kv.get(`oauth_state:${stateA}`), "Tab B must not disrupt Tab A state");
        assert.match(tabBRes.headers.get("Set-Cookie") ?? "", /^session=/);

        // Now complete Tab A SECOND — must also succeed with the same browser oauth_nonce!
        const tabARes = await googleCallback({
            request: new Request(
                `https://example.com/api/auth/google/callback?code=g-code&state=${encodeURIComponent(stateA)}`,
                { headers: { Cookie: nonceCookie } },
            ),
        });
        assert.equal(tabARes.status, 302);
        assert.equal(tabARes.headers.get("Location"), "/posts/tab-a");
        assert.equal(await kv.get(`oauth_state:${stateA}`), null);
        assert.match(tabARes.headers.get("Set-Cookie") ?? "", /^session=/);
    } finally {
        globalThis.fetch = originalFetch;
    }
});
