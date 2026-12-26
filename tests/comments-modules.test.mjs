import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import test from "node:test";

import { load, resolve } from "./extensionless-typescript-loader.mjs";

if (typeof nodeModule.registerHooks === "function") {
    nodeModule.registerHooks({ load, resolve });
} else {
    nodeModule.register("./extensionless-typescript-loader.mjs", import.meta.url);
}

const { ct, formatTime, resolveAuthErrorMessage } = await import("../src/scripts/comments/i18n.ts");
const { fetchAuthState, fetchCommentsIfOk } = await import("../src/scripts/comments/api.ts");
const {
    escapeHtml,
    maskEmail,
    renderAuthErrorBanner,
    renderCommentForm,
    renderCommentList,
    renderEditForm,
    renderLoginBar,
    renderUserBar,
} = await import("../src/scripts/comments/render.ts");
const { handleTelegramAuthCallback } = await import("../src/scripts/comments/telegram-widget.ts");
const { DEFAULT_AUTH_PROVIDERS } = await import("../src/scripts/comments/types.ts");

function makeComment(overrides = {}) {
    return {
        id: "c-1",
        author: "Alice",
        gravatar_hash: "abc123",
        website: "https://alice.example",
        content: "Hello **world**",
        status: "visible",
        created_at: "2026-06-01T10:00:00.000Z",
        updated_at: null,
        is_pinned: false,
        user_id: null,
        avatar_url: null,
        is_admin: false,
        email: null,
        user_email: null,
        email_notified: null,
        replies: [],
        ...overrides,
    };
}

function assertAllNonSubmitButtonsTyped(html) {
    const buttons = [...html.matchAll(/<button\b([^>]*)>/g)];
    let submitCount = 0;
    for (const [, attrs] of buttons) {
        const typeMatch = attrs.match(/\btype="([^"]+)"/);
        assert.ok(typeMatch, `Expected explicit type attribute on <button${attrs}>`);
        if (typeMatch[1] === "submit") {
            submitCount += 1;
        } else {
            assert.equal(
                typeMatch[1],
                "button",
                `Non-submit button must have type="button": <button${attrs}>`,
            );
        }
    }
    return submitCount;
}

function assertNoDuplicateIds(html) {
    const seen = new Set();
    for (const [, id] of html.matchAll(/\sid="([^"]+)"/g)) {
        assert.equal(seen.has(id), false, `Found duplicate id="${id}"`);
        seen.add(id);
    }
}

test("i18n translates zh/en keys, interpolates placeholders, and formats relative/absolute times", () => {
    assert.equal(ct("commentCount", { n: 5 }, "zh"), "5 条评论");
    assert.equal(ct("commentCount", { n: 5 }, "en"), "5 comments");
    assert.equal(ct("replyTo", { name: "Bob" }, "en"), "Reply to Bob");
    assert.equal(ct("unknown_key_xyz", undefined, "en"), "unknown_key_xyz");

    const now = new Date("2026-06-15T12:00:00.000Z");
    assert.equal(formatTime("2026-06-15T11:59:40.000Z", "zh", now), "刚刚");
    assert.equal(formatTime("2026-06-15T11:59:40.000Z", "en", now), "just now");
    assert.equal(formatTime("2026-06-15T11:45:00.000Z", "zh", now), "15 分钟前");
    assert.equal(formatTime("2026-06-15T11:45:00.000Z", "en", now), "15m ago");
    assert.equal(formatTime("2026-06-15T09:00:00.000Z", "en", now), "3h ago");
    assert.equal(formatTime("2026-06-10T12:00:00.000Z", "zh", now), "5 天前");
    assert.match(formatTime("2025-01-15T12:00:00.000Z", "en", now), /2025/);
});

test("resolveAuthErrorMessage maps every auth error code in zh and en", () => {
    assert.equal(resolveAuthErrorMessage("account_already_linked", "zh"), "该账号已关联到其他用户");
    assert.equal(
        resolveAuthErrorMessage("account_already_linked", "en"),
        "This account is already linked to another user",
    );
    assert.equal(resolveAuthErrorMessage("auth_cancelled", "en"), "Sign-in was cancelled");
    assert.equal(
        resolveAuthErrorMessage("oauth_denied", "en"),
        "Authorization was denied, please try again",
    );
    assert.equal(
        resolveAuthErrorMessage("login_required", "en"),
        "Please sign in before linking an account",
    );
    assert.equal(
        resolveAuthErrorMessage("link_session_mismatch", "en"),
        "Please sign in before linking an account",
    );
    assert.equal(
        resolveAuthErrorMessage("unexpected_code", "en"),
        "Login failed, please try again",
    );
});

test("maskEmail and escapeHtml handle edge cases purely without DOM", () => {
    assert.equal(maskEmail("lowbee.icu@outlook.com"), "low***@outlook.com");
    assert.equal(maskEmail("ab@example.com"), "ab***@example.com");
    assert.equal(maskEmail("a@example.com"), "a***@example.com");
    assert.equal(maskEmail("not-an-email"), "***");

    assert.equal(
        escapeHtml(`<a href="x" title='y'>&test</a>`),
        "&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;test&lt;/a&gt;",
    );
});

test("renderLoginBar renders 4-provider OIDC, Telegram widget, empty, and retry states", () => {
    const oidcHtml = renderLoginBar(
        "%2Fposts%2Fhello",
        { github: true, google: true, discord: true, telegram: "oidc" },
        false,
        "en",
    );
    assert.match(oidcHtml, /href="\/api\/auth\/github\?redirect=%2Fposts%2Fhello"/);
    assert.match(oidcHtml, /href="\/api\/auth\/google\?redirect=%2Fposts%2Fhello"/);
    assert.match(oidcHtml, /href="\/api\/auth\/telegram\?redirect=%2Fposts%2Fhello"/);
    assert.match(oidcHtml, /href="\/api\/auth\/discord\?redirect=%2Fposts%2Fhello"/);
    assert.doesNotMatch(oidcHtml, /telegram-login-slot/);

    const widgetHtml = renderLoginBar(
        "%2Fposts%2Fhello",
        { github: true, google: false, discord: false, telegram: "widget" },
        false,
        "zh",
    );
    assert.match(widgetHtml, /class="telegram-login-slot"/);
    assert.match(widgetHtml, /<button type="button" class="telegram-login-btn/);
    assert.doesNotMatch(widgetHtml, /\sid="/);
    assertAllNonSubmitButtonsTyped(widgetHtml);

    const retryHtml = renderLoginBar("%2Fposts%2Fhello", DEFAULT_AUTH_PROVIDERS, true, "en");
    assert.match(retryHtml, /comment-login-bar--retry/);
    assert.match(retryHtml, /Failed to load sign-in options/);
    assert.match(retryHtml, /<button type="button" class="retry-auth-btn/);
    assertAllNonSubmitButtonsTyped(retryHtml);

    assert.equal(renderLoginBar("%2Fposts%2Fhello", DEFAULT_AUTH_PROVIDERS, false, "en"), "");
});

test("renderCommentForm and renderUserBar enforce type=button on non-submit buttons and zero duplicate IDs", () => {
    const loggedOutWidgetState = {
        currentUser: null,
        authProviders: {
            github: true,
            google: true,
            discord: true,
            telegram: "widget",
            telegramBotUsername: "demo_bot",
        },
        authFetchFailed: false,
        redirect: "%2Fposts%2Ftest",
        locale: "en",
    };

    const mainLoggedOut = renderCommentForm(loggedOutWidgetState);
    const replyLoggedOut = renderCommentForm(loggedOutWidgetState, "c-1", `Alice <"quoted">`);
    assert.equal(assertAllNonSubmitButtonsTyped(mainLoggedOut), 1);
    assert.equal(assertAllNonSubmitButtonsTyped(replyLoggedOut), 1);
    assertNoDuplicateIds(mainLoggedOut + replyLoggedOut);
    assert.doesNotMatch(mainLoggedOut + replyLoggedOut, /\sid="/);
    assert.match(replyLoggedOut, /@Alice &lt;&quot;quoted&quot;&gt; /);
    assert.match(replyLoggedOut, /class="cancel-reply-btn comment-cancel-btn"/);

    const loggedInState = {
        currentUser: {
            id: "u-1",
            name: "Owner",
            avatar_url: "https://avatars.githubusercontent.com/u/1",
            role: "admin",
            linkedProviders: ["github"],
        },
        authProviders: {
            github: true,
            google: true,
            discord: true,
            telegram: "widget",
        },
        authFetchFailed: false,
        redirect: "%2Fposts%2Ftest",
        locale: "zh",
    };

    const mainLoggedIn = renderCommentForm(loggedInState);
    const replyLoggedIn = renderCommentForm(loggedInState, "c-1", "Bob");
    assert.equal(assertAllNonSubmitButtonsTyped(mainLoggedIn), 1);
    assert.equal(assertAllNonSubmitButtonsTyped(replyLoggedIn), 1);
    assertNoDuplicateIds(mainLoggedIn + replyLoggedIn);
    assert.doesNotMatch(mainLoggedIn + replyLoggedIn, /\sid="/);
    assert.match(mainLoggedIn, /class="logout-btn/);
    assert.match(mainLoggedIn, /data-link-provider="google"/);
    assert.match(mainLoggedIn, /data-link-provider="discord"/);
    assert.match(mainLoggedIn, /class="telegram-link-slot"/);
    assert.doesNotMatch(mainLoggedIn, /data-link-provider="github"/);

    const oidcUserBar = renderUserBar(
        loggedInState.currentUser,
        { github: true, google: false, discord: false, telegram: "oidc" },
        "%2Fposts%2Ftest",
        "en",
    );
    assert.match(oidcUserBar, /href="\/api\/auth\/telegram\?mode=link&redirect=%2Fposts%2Ftest"/);
    assert.doesNotMatch(oidcUserBar, /telegram-link-slot/);
});

test("renderCommentList covers empty, pinned, replies, deleted non-admin vs admin, and ordered avatar fallbacks", () => {
    const baseState = {
        currentUser: null,
        authProviders: { github: true, google: true, discord: true, telegram: "oidc" },
        authFetchFailed: false,
        activeAuthError: "Authorization was denied, please try again",
        currentSort: "latest",
        redirect: "%2Fposts%2Fdemo",
        locale: "en",
    };

    const empty = renderCommentList({ comments: [], total: 0 }, baseState);
    assert.equal(empty.avatarFallbacks.length, 0);
    assert.match(empty.html, /comment-empty-title">No comments yet</);
    assert.match(empty.html, /comment-auth-banner/);
    assert.match(empty.html, /data-sort="latest"/);
    assertNoDuplicateIds(empty.html);

    const commentsData = {
        total: 3,
        comments: [
            makeComment({
                id: "c-pinned",
                author: "Author",
                is_pinned: true,
                is_admin: true,
                user_id: "admin-1",
                avatar_url: "https://avatars.githubusercontent.com/u/1",
                replies: [
                    makeComment({
                        id: "c-reply",
                        author: "Reader",
                        is_pinned: true, // Replies must not render pin badge
                    }),
                ],
            }),
            makeComment({
                id: "c-deleted",
                author: "RemovedUser",
                content: "Secret deleted content",
                status: "deleted",
            }),
        ],
    };

    // Non-admin view: deleted comment hides content and produces no avatar fallback entry
    const guestRendered = renderCommentList(commentsData, {
        ...baseState,
        activeAuthError: null,
    });
    assert.equal(guestRendered.avatarFallbacks.length, 2);
    assert.equal((guestRendered.html.match(/class="comment-avatar /g) ?? []).length, 2);
    assert.equal((guestRendered.html.match(/class="comment-pin-badge"/g) ?? []).length, 1);
    assert.match(guestRendered.html, /comment-card--deleted/);
    assert.match(guestRendered.html, /This comment has been deleted/);
    assert.doesNotMatch(guestRendered.html, /Secret deleted content/);
    assert.doesNotMatch(guestRendered.html, /comment-restore-btn/);
    assertNoDuplicateIds(guestRendered.html);

    // Admin view: deleted comment reveals content + restore button, pinned comment has Unpin + Delete
    const adminRendered = renderCommentList(commentsData, {
        ...baseState,
        activeAuthError: null,
        currentUser: {
            id: "admin-1",
            name: "Owner",
            avatar_url: null,
            role: "admin",
            linkedProviders: ["github"],
        },
    });
    assert.equal(adminRendered.avatarFallbacks.length, 2);
    assert.match(adminRendered.html, /comment-card--deleted-admin/);
    assert.match(adminRendered.html, /Secret deleted content/);
    assert.match(adminRendered.html, /<button type="button" class="comment-restore-btn"/);
    assert.match(adminRendered.html, /data-pin-state="1"/);
    assert.match(adminRendered.html, /class="comment-delete-btn"/);
    assert.equal(assertAllNonSubmitButtonsTyped(adminRendered.html), 1);
    assertNoDuplicateIds(adminRendered.html);
});

test("renderEditForm and renderAuthErrorBanner escape text and type all buttons", () => {
    const now = Date.parse("2026-06-15T12:10:00.000Z");
    const openEdit = renderEditForm(
        "c-1",
        `Hello <"world">`,
        "2026-06-15T12:00:00.000Z",
        "en",
        now,
    );
    assert.match(openEdit, /5 min left to edit/);
    assert.match(openEdit, /Hello &lt;&quot;world&quot;&gt;/);
    assert.equal(assertAllNonSubmitButtonsTyped(openEdit), 0);

    const closedEdit = renderEditForm("c-1", "Old", "2026-06-15T11:00:00.000Z", "en", now);
    assert.match(closedEdit, /Edit window closed/);

    assert.equal(renderAuthErrorBanner(null, "en"), "");
    const banner = renderAuthErrorBanner(`<script>alert(1)</script>`, "en");
    assert.match(banner, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.equal(assertAllNonSubmitButtonsTyped(banner), 0);
});

test("api fetchAuthState, fetchCommentsIfOk, and telegram callback handle success and failure cleanly", async () => {
    const originalFetch = globalThis.fetch;

    try {
        // 1. /api/auth/me 500 -> failed: true
        globalThis.fetch = async () => new Response("err", { status: 500 });
        const failedAuth = await fetchAuthState();
        assert.equal(failedAuth.failed, true);
        assert.equal(failedAuth.user, null);

        // 2. /api/auth/me 200 with widget bot username
        globalThis.fetch = async () =>
            Response.json({
                user: {
                    id: "u-1",
                    name: "Tester",
                    avatar_url: null,
                    role: "user",
                    linkedProviders: [],
                },
                providers: {
                    github: true,
                    google: true,
                    discord: false,
                    telegram: "widget",
                    telegramBotUsername: "my_bot",
                },
            });
        const okAuth = await fetchAuthState();
        assert.equal(okAuth.failed, false);
        assert.equal(okAuth.user?.name, "Tester");
        assert.equal(okAuth.providers.telegram, "widget");
        assert.equal(okAuth.providers.telegramBotUsername, "my_bot");

        // 3. fetchCommentsIfOk returns null on HTTP failure (preserves drafts on retry)
        globalThis.fetch = async () => new Response("boom", { status: 503 });
        assert.equal(await fetchCommentsIfOk("posts/demo", "latest"), null);

        // 4. handleTelegramAuthCallback maps 409 conflict during linking
        let receivedError = "";
        let succeeded = false;
        globalThis.fetch = async (url) => {
            assert.equal(url, "/api/auth/link/telegram");
            return Response.json({ error: "conflict" }, { status: 409 });
        };
        await handleTelegramAuthCallback({
            telegramData: { id: 123 },
            isLoggedIn: true,
            onSuccess: () => {
                succeeded = true;
            },
            onError: (msg) => {
                receivedError = msg;
            },
            locale: "en",
        });
        assert.equal(succeeded, false);
        assert.equal(receivedError, "This account is already linked to another user");

        // 5. handleTelegramAuthCallback succeeds on logged-out login
        globalThis.fetch = async (url) => {
            assert.equal(url, "/api/auth/telegram/callback");
            return Response.json({ ok: true }, { status: 200 });
        };
        await handleTelegramAuthCallback({
            telegramData: { id: 123 },
            isLoggedIn: false,
            onSuccess: () => {
                succeeded = true;
            },
            onError: (msg) => {
                receivedError = msg;
            },
            locale: "en",
        });
        assert.equal(succeeded, true);
    } finally {
        globalThis.fetch = originalFetch;
    }
});
