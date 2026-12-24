/**
 * Official Telegram OpenID Connect (OAuth 2.0 + PKCE + RS256 JWKS) helpers.
 *
 * Discovery: https://oauth.telegram.org/.well-known/openid-configuration
 * Uses Web Crypto API only so it runs natively on Cloudflare Workers and Node 22+.
 */

export const TELEGRAM_OIDC_ISSUER = "https://oauth.telegram.org";
export const TELEGRAM_OIDC_AUTH_URL = "https://oauth.telegram.org/auth";
export const TELEGRAM_OIDC_TOKEN_URL = "https://oauth.telegram.org/token";
export const TELEGRAM_OIDC_JWKS_URL = "https://oauth.telegram.org/.well-known/jwks.json";

const JWKS_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const CLOCK_SKEW_SECONDS = 60;

interface JsonWebKeySet {
    keys: TelegramJwk[];
}

interface TelegramJwk {
    kty: string;
    kid?: string;
    alg?: string;
    use?: string;
    n?: string;
    e?: string;
}

interface JwtHeader {
    alg?: string;
    kid?: string;
    typ?: string;
}

interface TelegramIdTokenPayload {
    iss?: unknown;
    aud?: unknown;
    exp?: unknown;
    iat?: unknown;
    nbf?: unknown;
    sub?: unknown;
    id?: unknown;
    name?: unknown;
    preferred_username?: unknown;
    picture?: unknown;
}

export interface VerifiedTelegramClaims {
    userId: string;
    name?: string;
    preferredUsername?: string;
    picture?: string;
}

export interface TelegramTokenResponse {
    idToken: string;
    accessToken?: string;
}

let cachedJwks: { keys: TelegramJwk[]; expiresAt: number } | null = null;

/** Reset the in-memory JWKS cache (useful for tests). */
export function clearTelegramJwksCache(): void {
    cachedJwks = null;
}

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
    let binary = "";
    for (const byte of bytes) {
        binary += String.fromCharCode(byte);
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToUint8Array(input: string): Uint8Array<ArrayBuffer> {
    if (!input || !/^[A-Za-z0-9_-]+$/.test(input)) {
        throw new Error("Invalid base64url encoding");
    }
    const base64 = input.replace(/-/g, "+").replace(/_/g, "/");
    const padLength = (4 - (base64.length % 4)) % 4;
    const padded = base64 + "=".repeat(padLength);
    const binary = atob(padded);
    const buffer = new ArrayBuffer(binary.length);
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

function encodeBasicAuth(clientId: string, clientSecret: string): string {
    const bytes = new TextEncoder().encode(`${clientId}:${clientSecret}`);
    let binary = "";
    for (const byte of bytes) {
        binary += String.fromCharCode(byte);
    }
    return btoa(binary);
}

/** Compute an RFC 7636 S256 PKCE code_challenge using Web Crypto. */
export async function createPkceS256Challenge(codeVerifier: string): Promise<string> {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(codeVerifier));
    return uint8ArrayToBase64Url(new Uint8Array(digest));
}

/** Build the Telegram OIDC authorization URL with PKCE S256. */
export async function createTelegramAuthorizationURL(params: {
    clientId: string;
    redirectUri: string;
    state: string;
    codeVerifier: string;
    scopes?: string[];
}): Promise<URL> {
    const challenge = await createPkceS256Challenge(params.codeVerifier);
    const url = new URL(TELEGRAM_OIDC_AUTH_URL);
    url.searchParams.set("client_id", params.clientId);
    url.searchParams.set("redirect_uri", params.redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", (params.scopes ?? ["openid", "profile"]).join(" "));
    url.searchParams.set("state", params.state);
    url.searchParams.set("code_challenge", challenge);
    url.searchParams.set("code_challenge_method", "S256");
    return url;
}

/** Exchange an authorization code at Telegram's OIDC token endpoint using HTTP Basic Auth + PKCE. */
export async function exchangeTelegramCode(params: {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    code: string;
    codeVerifier: string;
}): Promise<TelegramTokenResponse> {
    const body = new URLSearchParams();
    body.set("grant_type", "authorization_code");
    body.set("code", params.code);
    body.set("redirect_uri", params.redirectUri);
    body.set("client_id", params.clientId);
    body.set("code_verifier", params.codeVerifier);

    const response = await fetch(TELEGRAM_OIDC_TOKEN_URL, {
        method: "POST",
        headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Accept: "application/json",
            Authorization: `Basic ${encodeBasicAuth(params.clientId, params.clientSecret)}`,
        },
        body: body.toString(),
    });

    if (!response.ok) {
        throw new Error(`Telegram token endpoint returned ${response.status}`);
    }

    const data = (await response.json()) as {
        id_token?: unknown;
        access_token?: unknown;
    };

    if (typeof data.id_token !== "string" || !data.id_token) {
        throw new Error("Telegram token response missing id_token");
    }

    return {
        idToken: data.id_token,
        accessToken: typeof data.access_token === "string" ? data.access_token : undefined,
    };
}

async function fetchTelegramJwks(forceRefresh = false): Promise<TelegramJwk[]> {
    const now = Date.now();
    if (!forceRefresh && cachedJwks && cachedJwks.expiresAt > now) {
        return cachedJwks.keys;
    }

    const response = await fetch(TELEGRAM_OIDC_JWKS_URL, {
        headers: { Accept: "application/json" },
    });
    if (!response.ok) {
        throw new Error(`Telegram JWKS endpoint returned ${response.status}`);
    }

    const data = (await response.json()) as Partial<JsonWebKeySet>;
    if (!Array.isArray(data.keys)) {
        throw new Error("Invalid Telegram JWKS payload");
    }

    cachedJwks = {
        keys: data.keys,
        expiresAt: now + JWKS_CACHE_TTL_MS,
    };
    return data.keys;
}

function selectRsaJwk(keys: TelegramJwk[], kid?: string): TelegramJwk | null {
    const rsaKeys = keys.filter(
        (key) =>
            key.kty === "RSA" &&
            typeof key.n === "string" &&
            typeof key.e === "string" &&
            (!key.alg || key.alg === "RS256") &&
            (!key.use || key.use === "sig"),
    );

    if (kid) {
        return rsaKeys.find((key) => key.kid === kid) ?? null;
    }
    return rsaKeys.length === 1 ? rsaKeys[0] : null;
}

function matchesAudience(aud: unknown, clientId: string): boolean {
    if (typeof aud === "string" || typeof aud === "number") {
        return String(aud) === clientId;
    }
    if (Array.isArray(aud)) {
        return aud.some(
            (entry) =>
                (typeof entry === "string" || typeof entry === "number") &&
                String(entry) === clientId,
        );
    }
    return false;
}

/**
 * Verify a Telegram OIDC ID token using RS256 and Telegram's JWKS.
 * Checks algorithm, cryptographic signature, iss, aud, exp, nbf/iat, and user identifier.
 */
export async function verifyTelegramIdToken(
    idToken: string,
    clientId: string,
    nowSeconds = Math.floor(Date.now() / 1000),
): Promise<VerifiedTelegramClaims> {
    const parts = idToken.split(".");
    if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
        throw new Error("Malformed ID token");
    }

    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    const decoder = new TextDecoder();

    let header: JwtHeader;
    let payload: TelegramIdTokenPayload;
    try {
        header = JSON.parse(decoder.decode(base64UrlToUint8Array(encodedHeader))) as JwtHeader;
        payload = JSON.parse(
            decoder.decode(base64UrlToUint8Array(encodedPayload)),
        ) as TelegramIdTokenPayload;
    } catch {
        throw new Error("Invalid ID token JSON");
    }

    if (header.alg !== "RS256") {
        throw new Error(`Unsupported ID token algorithm: ${String(header.alg)}`);
    }

    const kid = typeof header.kid === "string" ? header.kid : undefined;
    let keys = await fetchTelegramJwks(false);
    let jwk = selectRsaJwk(keys, kid);

    // Retry once on cache miss in case Telegram rotated signing keys
    if (!jwk && kid) {
        keys = await fetchTelegramJwks(true);
        jwk = selectRsaJwk(keys, kid);
    }
    if (!jwk?.n || !jwk.e) {
        throw new Error("Matching RSA signing key not found in Telegram JWKS");
    }

    const cryptoKey = await crypto.subtle.importKey(
        "jwk",
        { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["verify"],
    );

    const signingInput = new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`);
    const signature = base64UrlToUint8Array(encodedSignature);
    const verified = await crypto.subtle.verify(
        { name: "RSASSA-PKCS1-v1_5" },
        cryptoKey,
        signature,
        signingInput,
    );

    if (!verified) {
        throw new Error("Invalid ID token signature");
    }

    if (payload.iss !== TELEGRAM_OIDC_ISSUER) {
        throw new Error("Invalid ID token issuer");
    }

    if (!matchesAudience(payload.aud, clientId)) {
        throw new Error("Invalid ID token audience");
    }

    if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) {
        throw new Error("Missing ID token expiration");
    }
    if (nowSeconds >= payload.exp) {
        throw new Error("ID token expired");
    }

    if (typeof payload.nbf === "number" && payload.nbf > nowSeconds + CLOCK_SKEW_SECONDS) {
        throw new Error("ID token not yet valid");
    }
    if (typeof payload.iat === "number" && payload.iat > nowSeconds + CLOCK_SKEW_SECONDS) {
        throw new Error("ID token issued in the future");
    }

    let userId = "";
    if (typeof payload.id === "number" && Number.isFinite(payload.id)) {
        userId = String(payload.id);
    } else if (typeof payload.id === "string" && payload.id.trim()) {
        userId = payload.id.trim();
    } else if (typeof payload.sub === "string" && payload.sub.trim()) {
        userId = payload.sub.trim();
    } else if (typeof payload.sub === "number" && Number.isFinite(payload.sub)) {
        userId = String(payload.sub);
    }

    if (!userId) {
        throw new Error("ID token missing user identifier");
    }

    const name =
        typeof payload.name === "string" && payload.name.trim() ? payload.name.trim() : undefined;
    const preferredUsername =
        typeof payload.preferred_username === "string" && payload.preferred_username.trim()
            ? payload.preferred_username.trim()
            : undefined;
    const picture =
        typeof payload.picture === "string" && payload.picture.trim()
            ? payload.picture.trim()
            : undefined;

    return { userId, name, preferredUsername, picture };
}
