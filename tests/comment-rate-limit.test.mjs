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

const { COMMENT_RATE_LIMIT, checkAnonymousCommentRateLimit } = await import(
    "../src/lib/comment-rate-limit.ts"
);
const { POST: postComment } = await import("../src/pages/api/comments.ts");

function createMemoryKV(initialEntries = {}) {
    const store = new Map(Object.entries(initialEntries));
    const writes = [];

    return {
        store,
        writes,
        async get(key) {
            return store.has(key) ? store.get(key) : null;
        },
        async put(key, value, options) {
            store.set(key, value);
            writes.push({ key, value, options });
        },
        async delete(key) {
            store.delete(key);
        },
    };
}

function createCommentsDb(users = []) {
    const inserted = [];
    return {
        inserted,
        prepare(statement) {
            return {
                bind(...values) {
                    return {
                        async first() {
                            if (statement.includes("FROM users WHERE id = ?")) {
                                const [userId] = values;
                                return users.find((user) => user.id === userId) ?? null;
                            }
                            return null;
                        },
                        async run() {
                            if (statement.includes("INSERT INTO comments")) {
                                inserted.push(values);
                            }
                            return { success: true };
                        },
                    };
                },
            };
        },
    };
}

async function submitComment({ database, sessions, ip = "203.0.113.10", cookie, body = {} }) {
    Object.assign(testEnv, {
        COMMENTS_DB: database,
        FASTMAIL_API_TOKEN: undefined,
        SESSIONS: sessions,
        TELEGRAM_BOT_TOKEN: undefined,
        TELEGRAM_NOTIFY_CHAT_ID: undefined,
    });

    const headers = {
        "Content-Type": "application/json",
        "CF-Connecting-IP": ip,
    };
    if (cookie) {
        headers.Cookie = cookie;
    }

    return postComment({
        request: new Request("https://example.com/api/comments", {
            method: "POST",
            headers,
            body: JSON.stringify({
                slug: "hello-world",
                author: "guest",
                content: "nice post",
                ...body,
            }),
        }),
        locals: {},
    });
}

test("allows up to 2 anonymous comments within 60 seconds and stores 600s TTL in KV", async () => {
    const kv = createMemoryKV();
    const baseTime = 1_700_000_000_000;

    const first = await checkAnonymousCommentRateLimit(kv, "iphash-1", baseTime);
    const second = await checkAnonymousCommentRateLimit(kv, "iphash-1", baseTime + 10_000);

    assert.deepEqual(first, { allowed: true });
    assert.deepEqual(second, { allowed: true });
    assert.equal(kv.writes.length, 2);
    assert.equal(kv.writes[1].key, "rl:comment:iphash-1");
    assert.deepEqual(kv.writes[1].options, { expirationTtl: COMMENT_RATE_LIMIT.ttlSeconds });
    assert.deepEqual(JSON.parse(kv.store.get("rl:comment:iphash-1")), [
        baseTime,
        baseTime + 10_000,
    ]);
});

test("blocks 3rd anonymous comment within 60 seconds with accurate Retry-After", async () => {
    const kv = createMemoryKV();
    const baseTime = 1_700_000_000_000;

    await checkAnonymousCommentRateLimit(kv, "iphash-burst", baseTime);
    await checkAnonymousCommentRateLimit(kv, "iphash-burst", baseTime + 15_000);

    // 25.1s after first comment -> 34.9s remaining -> rounds up to 35s
    const blocked = await checkAnonymousCommentRateLimit(kv, "iphash-burst", baseTime + 25_100);

    assert.deepEqual(blocked, {
        allowed: false,
        retryAfterSeconds: 35,
        reason: "burst",
    });
    // Blocked attempts must not append timestamps to KV
    assert.equal(kv.writes.length, 2);
});

test("allows new comments once the 60-second burst window expires", async () => {
    const kv = createMemoryKV();
    const baseTime = 1_700_000_000_000;

    await checkAnonymousCommentRateLimit(kv, "iphash-expire", baseTime);
    await checkAnonymousCommentRateLimit(kv, "iphash-expire", baseTime + 20_000);

    // Still blocked 1ms before 60s expiry, Retry-After rounds up to 1s
    const almostExpired = await checkAnonymousCommentRateLimit(
        kv,
        "iphash-expire",
        baseTime + 59_999,
    );
    assert.deepEqual(almostExpired, {
        allowed: false,
        retryAfterSeconds: 1,
        reason: "burst",
    });

    // Exactly 60s after first comment -> oldest burst entry expired -> allowed
    const allowed = await checkAnonymousCommentRateLimit(kv, "iphash-expire", baseTime + 60_000);
    assert.deepEqual(allowed, { allowed: true });
});

test("blocks 6th anonymous comment within 10 minutes even when 60s burst window is clear", async () => {
    const kv = createMemoryKV();
    const baseTime = 1_700_000_000_000;

    // 5 comments spaced cleanly to stay within 2/60s burst limit
    const times = [0, 10_000, 70_000, 80_000, 140_000];
    for (const offset of times) {
        const result = await checkAnonymousCommentRateLimit(kv, "iphash-10m", baseTime + offset);
        assert.deepEqual(result, { allowed: true });
    }

    // 210s after first comment: burst window is empty, but 10-minute window has 5 entries
    // Oldest entry (0) expires at 600s -> 390s remaining
    const blocked = await checkAnonymousCommentRateLimit(kv, "iphash-10m", baseTime + 210_000);
    assert.deepEqual(blocked, {
        allowed: false,
        retryAfterSeconds: 390,
        reason: "window",
    });

    // At 600s, first entry expires and a new comment is allowed again
    const allowedAfter10m = await checkAnonymousCommentRateLimit(
        kv,
        "iphash-10m",
        baseTime + 600_000,
    );
    assert.deepEqual(allowedAfter10m, { allowed: true });
    assert.deepEqual(JSON.parse(kv.store.get("rl:comment:iphash-10m")), [
        baseTime + 10_000,
        baseTime + 70_000,
        baseTime + 80_000,
        baseTime + 140_000,
        baseTime + 600_000,
    ]);
});

test("uses the longer Retry-After when both 60s and 10m windows are saturated", async () => {
    const kv = createMemoryKV();
    const baseTime = 1_700_000_000_000;

    for (const offset of [0, 70_000, 140_000, 210_000, 220_000]) {
        const result = await checkAnonymousCommentRateLimit(kv, "iphash-both", baseTime + offset);
        assert.deepEqual(result, { allowed: true });
    }

    // At 230s: burst needs 40s (210+60-230), 10m window needs 370s (0+600-230)
    const blocked = await checkAnonymousCommentRateLimit(kv, "iphash-both", baseTime + 230_000);
    assert.deepEqual(blocked, {
        allowed: false,
        retryAfterSeconds: 370,
        reason: "window",
    });
});

test("fails open when KV is missing and recovers from malformed KV data", async () => {
    assert.deepEqual(await checkAnonymousCommentRateLimit(undefined, "iphash-no-kv"), {
        allowed: true,
    });
    assert.deepEqual(await checkAnonymousCommentRateLimit(null, "iphash-no-kv"), {
        allowed: true,
    });

    const kv = createMemoryKV({ "rl:comment:iphash-corrupt": "{not-valid-json" });
    const result = await checkAnonymousCommentRateLimit(kv, "iphash-corrupt", 1_700_000_000_000);
    assert.deepEqual(result, { allowed: true });
    assert.deepEqual(JSON.parse(kv.store.get("rl:comment:iphash-corrupt")), [1_700_000_000_000]);
});

test("POST /api/comments returns 429 with Retry-After for anonymous burst spam", async () => {
    const kv = createMemoryKV();
    const database = createCommentsDb();

    const first = await submitComment({ database, sessions: kv, ip: "198.51.100.1" });
    const second = await submitComment({ database, sessions: kv, ip: "198.51.100.1" });
    const third = await submitComment({ database, sessions: kv, ip: "198.51.100.1" });

    assert.equal(first.status, 201);
    assert.equal(second.status, 201);
    assert.equal(third.status, 429);
    assert.equal(database.inserted.length, 2);

    const retryAfter = Number(third.headers.get("Retry-After"));
    assert.ok(Number.isInteger(retryAfter) && retryAfter >= 1 && retryAfter <= 60);

    const payload = await third.json();
    assert.match(payload.error, /Too many comments/i);

    // Different IP is unaffected
    const otherIp = await submitComment({ database, sessions: kv, ip: "198.51.100.2" });
    assert.equal(otherIp.status, 201);
    assert.equal(database.inserted.length, 3);
});

test("POST /api/comments bypasses rate limiting for logged-in OAuth users and admins", async () => {
    const kv = createMemoryKV({
        "session:user-token": JSON.stringify({
            userId: "user-1",
            createdAt: "2026-01-01T00:00:00.000Z",
        }),
        "session:admin-token": JSON.stringify({
            userId: "admin-1",
            createdAt: "2026-01-01T00:00:00.000Z",
        }),
    });
    const database = createCommentsDb([
        { id: "user-1", name: "OAuth User", avatar_url: null, role: "user" },
        { id: "admin-1", name: "Admin User", avatar_url: null, role: "admin" },
    ]);

    for (let i = 0; i < 6; i += 1) {
        const res = await submitComment({
            database,
            sessions: kv,
            ip: "198.51.100.99",
            cookie: "session=user-token",
            body: { author: undefined, content: `user comment ${i}` },
        });
        assert.equal(res.status, 201);
    }

    for (let i = 0; i < 3; i += 1) {
        const res = await submitComment({
            database,
            sessions: kv,
            ip: "198.51.100.99",
            cookie: "session=admin-token",
            body: { author: undefined, content: `admin comment ${i}` },
        });
        assert.equal(res.status, 201);
    }

    assert.equal(database.inserted.length, 9);
    assert.equal(kv.writes.length, 0);
});

test("POST /api/comments fails open cleanly when env.SESSIONS KV is missing", async () => {
    const database = createCommentsDb();

    for (let i = 0; i < 4; i += 1) {
        const res = await submitComment({
            database,
            sessions: undefined,
            ip: "198.51.100.42",
            body: { content: `local comment ${i}` },
        });
        assert.equal(res.status, 201);
    }

    assert.equal(database.inserted.length, 4);
});
