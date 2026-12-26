import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { load, resolve } from "./extensionless-typescript-loader.mjs";

if (typeof nodeModule.registerHooks === "function") {
    nodeModule.registerHooks({ load, resolve });
} else {
    nodeModule.register("./extensionless-typescript-loader.mjs", import.meta.url);
}

const testEnv = {};
globalThis.__TEST_CLOUDFLARE_ENV__ = testEnv;

const { computeRateLimitRetryAfter, insertAnonymousCommentWithRateLimit } = await import(
    "../src/lib/comment-rate-limit.ts"
);
const { POST: postComment } = await import("../src/pages/api/comments.ts");

const createCommentsSql = readFileSync(
    new URL("../migrations/0001_create_comments.sql", import.meta.url),
    "utf8",
);
const addUsersSql = readFileSync(
    new URL("../migrations/0002_add_users.sql", import.meta.url),
    "utf8",
);
const addCommentUserIdSql = readFileSync(
    new URL("../migrations/0003_add_comment_user_id.sql", import.meta.url),
    "utf8",
);

function createSqliteD1Adapter() {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec(createCommentsSql);
    sqlite.exec(addUsersSql);
    sqlite.exec(addCommentUserIdSql);

    return {
        sqlite,
        close() {
            sqlite.close();
        },
        countComments() {
            return Number(sqlite.prepare("SELECT COUNT(*) AS total FROM comments").get().total);
        },
        prepare(query) {
            return {
                bind(...values) {
                    return {
                        async run() {
                            await Promise.resolve();
                            const result = sqlite.prepare(query).run(...values);
                            return {
                                success: true,
                                meta: { changes: Number(result.changes) },
                            };
                        },
                        async first() {
                            await Promise.resolve();
                            return sqlite.prepare(query).get(...values) ?? null;
                        },
                        async all() {
                            await Promise.resolve();
                            return {
                                results: sqlite.prepare(query).all(...values),
                            };
                        },
                    };
                },
            };
        },
    };
}

function createMemoryKV(initialEntries = {}) {
    const store = new Map(Object.entries(initialEntries));
    return {
        store,
        async get(key) {
            return store.has(key) ? store.get(key) : null;
        },
        async put(key, value) {
            store.set(key, value);
        },
        async delete(key) {
            store.delete(key);
        },
    };
}

function makeRecord(id, ipHash, overrides = {}) {
    return {
        id,
        slug: "hello-world",
        parentId: null,
        author: "guest",
        email: null,
        website: null,
        content: `comment ${id}`,
        ipHash,
        ...overrides,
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

test("computeRateLimitRetryAfter computes burst, sustained, combined, and fallback delays", () => {
    const base = 1_700_000_000_000;

    // 25.1s after oldest burst comment -> 34.9s remaining -> rounds up to 35s
    assert.deepEqual(computeRateLimitRetryAfter([base, base + 15_000], base + 25_100), {
        retryAfterSeconds: 35,
        reason: "burst",
    });

    // 1ms before 60s expiry -> rounds up to 1s
    assert.deepEqual(computeRateLimitRetryAfter([base, base + 20_000], base + 59_999), {
        retryAfterSeconds: 1,
        reason: "burst",
    });

    // 10-minute window saturated while burst window is clear
    assert.deepEqual(
        computeRateLimitRetryAfter(
            [base, base + 10_000, base + 70_000, base + 80_000, base + 140_000],
            base + 210_000,
        ),
        {
            retryAfterSeconds: 390,
            reason: "window",
        },
    );

    // Both windows saturated: picks the longer delay (370s > 40s)
    assert.deepEqual(
        computeRateLimitRetryAfter(
            [base, base + 70_000, base + 140_000, base + 210_000, base + 220_000],
            base + 230_000,
        ),
        {
            retryAfterSeconds: 370,
            reason: "window",
        },
    );

    // Window ticked past between INSERT and SELECT -> safe 1s fallback
    assert.deepEqual(computeRateLimitRetryAfter([base], base + 60_000), {
        retryAfterSeconds: 1,
        reason: "burst",
    });
});

test("enforces 2/60s burst limit and recovers once the 60s window expires", async (t) => {
    const db = createSqliteD1Adapter();
    t.after(() => db.close());
    const base = 1_700_000_000_000;

    const first = await insertAnonymousCommentWithRateLimit(db, makeRecord("c1", "ip-1"), base);
    const second = await insertAnonymousCommentWithRateLimit(
        db,
        makeRecord("c2", "ip-1"),
        base + 15_000,
    );
    const blocked = await insertAnonymousCommentWithRateLimit(
        db,
        makeRecord("c3", "ip-1"),
        base + 25_100,
    );

    assert.deepEqual(first, { inserted: true });
    assert.deepEqual(second, { inserted: true });
    assert.deepEqual(blocked, { inserted: false, retryAfterSeconds: 35, reason: "burst" });
    assert.equal(db.countComments(), 2);

    const almostExpired = await insertAnonymousCommentWithRateLimit(
        db,
        makeRecord("c4", "ip-1"),
        base + 59_999,
    );
    assert.deepEqual(almostExpired, { inserted: false, retryAfterSeconds: 1, reason: "burst" });

    const recovered = await insertAnonymousCommentWithRateLimit(
        db,
        makeRecord("c5", "ip-1"),
        base + 60_000,
    );
    assert.deepEqual(recovered, { inserted: true });
    assert.equal(db.countComments(), 3);
});

test("enforces 5/10m sustained limit and recovers once the oldest entry ages out", async (t) => {
    const db = createSqliteD1Adapter();
    t.after(() => db.close());
    const base = 1_700_000_000_000;

    for (const [idx, offset] of [0, 10_000, 70_000, 80_000, 140_000].entries()) {
        const res = await insertAnonymousCommentWithRateLimit(
            db,
            makeRecord(`c-${idx}`, "ip-10m"),
            base + offset,
        );
        assert.deepEqual(res, { inserted: true });
    }

    const blocked = await insertAnonymousCommentWithRateLimit(
        db,
        makeRecord("c-5", "ip-10m"),
        base + 210_000,
    );
    assert.deepEqual(blocked, { inserted: false, retryAfterSeconds: 390, reason: "window" });
    assert.equal(db.countComments(), 5);

    const recovered = await insertAnonymousCommentWithRateLimit(
        db,
        makeRecord("c-6", "ip-10m"),
        base + 600_000,
    );
    assert.deepEqual(recovered, { inserted: true });
    assert.equal(db.countComments(), 6);
});

test("isolates rate limits per IP hash and excludes authenticated comments", async (t) => {
    const db = createSqliteD1Adapter();
    t.after(() => db.close());
    const base = 1_700_000_000_000;

    db.sqlite
        .prepare("INSERT INTO users (id, name, role, created_at) VALUES (?, ?, ?, ?)")
        .run("user-1", "OAuth User", "user", new Date(base).toISOString());

    // Pre-insert 5 authenticated comments sharing the same ip_hash to confirm user_id IS NULL guard
    const insertAuth = db.sqlite.prepare(
        `INSERT INTO comments (id, slug, author, content, ip_hash, user_id, status, created_at)
         VALUES (?, 'hello-world', 'OAuth User', 'auth', ?, 'user-1', 'visible', ?)`,
    );
    for (let i = 0; i < 5; i += 1) {
        insertAuth.run(`auth-${i}`, "ip-shared", new Date(base + i * 1000).toISOString());
    }

    // Anonymous comments from ip-shared still have full 2/60s quota
    assert.deepEqual(
        await insertAnonymousCommentWithRateLimit(db, makeRecord("a1", "ip-shared"), base + 10_000),
        { inserted: true },
    );
    assert.deepEqual(
        await insertAnonymousCommentWithRateLimit(db, makeRecord("a2", "ip-shared"), base + 11_000),
        { inserted: true },
    );
    assert.equal(
        (
            await insertAnonymousCommentWithRateLimit(
                db,
                makeRecord("a3", "ip-shared"),
                base + 12_000,
            )
        ).inserted,
        false,
    );

    // Different IP hash is unaffected
    assert.deepEqual(
        await insertAnonymousCommentWithRateLimit(db, makeRecord("b1", "ip-other"), base + 12_000),
        { inserted: true },
    );
});

test("serializes 10 concurrent anonymous inserts via Promise.all to exactly 2 rows", async (t) => {
    const db = createSqliteD1Adapter();
    t.after(() => db.close());
    const base = 1_700_000_000_000;

    const results = await Promise.all(
        Array.from({ length: 10 }, (_, idx) =>
            insertAnonymousCommentWithRateLimit(
                db,
                makeRecord(`concurrent-${idx}`, "ip-race"),
                base + idx,
            ),
        ),
    );

    const inserted = results.filter((res) => res.inserted);
    const rejected = results.filter((res) => !res.inserted);

    assert.equal(inserted.length, 2);
    assert.equal(rejected.length, 8);
    assert.equal(db.countComments(), 2);
    for (const res of rejected) {
        assert.ok(Number.isInteger(res.retryAfterSeconds) && res.retryAfterSeconds >= 1);
    }
});

test("POST /api/comments atomically limits 10 concurrent anonymous requests to 2x 201 and 8x 429", async (t) => {
    const db = createSqliteD1Adapter();
    t.after(() => db.close());

    const responses = await Promise.all(
        Array.from({ length: 10 }, (_, idx) =>
            submitComment({
                database: db,
                sessions: undefined,
                ip: "198.51.100.1",
                body: { content: `parallel spam ${idx}` },
            }),
        ),
    );

    const created = responses.filter((res) => res.status === 201);
    const rateLimited = responses.filter((res) => res.status === 429);

    assert.equal(created.length, 2);
    assert.equal(rateLimited.length, 8);
    assert.equal(db.countComments(), 2);

    // Returned comment.created_at matches the exact created_at stored in D1
    for (const res of created) {
        const { comment } = await res.json();
        const stored = db.sqlite
            .prepare("SELECT created_at FROM comments WHERE id = ?")
            .get(comment.id);
        assert.equal(stored.created_at, comment.created_at);
    }

    for (const res of rateLimited) {
        const retryAfter = Number(res.headers.get("Retry-After"));
        assert.ok(Number.isInteger(retryAfter) && retryAfter >= 1 && retryAfter <= 60);
        const payload = await res.json();
        assert.match(payload.error, /Too many comments/i);
    }

    // Different IP is unaffected
    const otherIp = await submitComment({
        database: db,
        sessions: undefined,
        ip: "198.51.100.2",
        body: { content: "legit comment" },
    });
    assert.equal(otherIp.status, 201);
    assert.equal(db.countComments(), 3);
});

test("POST /api/comments bypasses rate limiting for logged-in OAuth users and admins", async (t) => {
    const db = createSqliteD1Adapter();
    t.after(() => db.close());

    db.sqlite
        .prepare(
            "INSERT INTO users (id, name, avatar_url, role, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .run("user-1", "OAuth User", null, "user", "2026-01-01T00:00:00.000Z");
    db.sqlite
        .prepare(
            "INSERT INTO users (id, name, avatar_url, role, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .run("admin-1", "Admin User", null, "admin", "2026-01-01T00:00:00.000Z");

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

    for (let i = 0; i < 6; i += 1) {
        const res = await submitComment({
            database: db,
            sessions: kv,
            ip: "198.51.100.99",
            cookie: "session=user-token",
            body: { author: undefined, content: `user comment ${i}` },
        });
        assert.equal(res.status, 201);
    }

    for (let i = 0; i < 3; i += 1) {
        const res = await submitComment({
            database: db,
            sessions: kv,
            ip: "198.51.100.99",
            cookie: "session=admin-token",
            body: { author: undefined, content: `admin comment ${i}` },
        });
        assert.equal(res.status, 201);
    }

    assert.equal(db.countComments(), 9);
    const anonCount = Number(
        db.sqlite.prepare("SELECT COUNT(*) AS total FROM comments WHERE ip_hash IS NOT NULL").get()
            .total,
    );
    assert.equal(anonCount, 0);
});

test("POST /api/comments fails open in local dev mock when COMMENTS_DB is missing", async () => {
    for (let i = 0; i < 4; i += 1) {
        const res = await submitComment({
            database: undefined,
            sessions: undefined,
            ip: "198.51.100.42",
            body: { content: `local comment ${i}` },
        });
        assert.equal(res.status, 201);
    }
});
