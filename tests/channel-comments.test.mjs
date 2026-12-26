import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import test from "node:test";

import { load, resolve } from "./extensionless-typescript-loader.mjs";

if (typeof nodeModule.registerHooks === "function") {
    nodeModule.registerHooks({ load, resolve });
} else {
    nodeModule.register("./extensionless-typescript-loader.mjs", import.meta.url);
}

const { fetchTelegramDiscussion, parseTelegramDiscussionCount, parseTelegramDiscussionHtml } =
    await import("../src/utils/telegram-discussion.ts");
const { GET, handleChannelCommentsRequest } = await import("../src/pages/api/channel-comments.ts");

const POST_2013_AVATAR_URL = "https://cdn5.telesco.pe/file/Y9MaKVn5VWYJvVyLWbFi4pB-avatar-test.jpg";
const POST_2013_VIDEO_THUMB_URL =
    "https://cdn1.telesco.pe/file/NNFwNInNrZNT8jKXYy2j0bH4-thumb-test";

// Mirrors the real Telegram embed discussion HTML for tomoko_channel/2013.
const POST_2013_HTML = `<!DOCTYPE html>
<html>
  <head><meta charset="utf-8"><title>Telegram Widget</title></head>
  <body class="widget_frame_base tgme_widget body_widget_discussion">
    <div class="tgme_post_discussion_header_wrap">
      <a class="tgme_widget_message_bubble_logo" href="//core.telegram.org/widgets" target="_blank"></a>
      <h3 class="tgme_post_discussion_header"><span class="js-header">3 comments</span> on <a href="https://t.me/tomoko_channel/2013">this post</a></h3>
    </div>
    <div class="tgme_post_discussion js-message_history">
      <div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message text_not_supported_wrap js-widget_message" data-peer="c2026355518_4570389757246480900" data-post-id="8963">
        <div class="tgme_widget_message_user"><a href="https://t.me/tomoko38324"><i class="tgme_widget_message_user_photo bgcolor2" data-content="T"><img src="${POST_2013_AVATAR_URL}"></i></a></div>
        <div class="tgme_widget_message_bubble">
          <div class="tgme_widget_message_author accent_color"><a class="tgme_widget_message_author_name" href="https://t.me/tomoko38324"><span dir="auto" class="name color2">Tomoko （酒保.ver）</span></a></div>
          <div class="tgme_widget_message_reply_template js-reply_tpl"><input type="hidden" name="reply_to_id" value="8963">
            <div class="tgme_widget_message_author accent_color"><span class="tgme_widget_message_author_name" dir="auto">Tomoko （酒保.ver）</span></div>
            <div class="tgme_widget_message_text js-message_reply_text" dir="auto">是不是有人产生了误会～～</div>
          </div>
          <div class="tgme_widget_message_text js-message_text" dir="auto">是不是有人产生了误会～～</div>
          <div class="tgme_widget_message_footer js-message_footer">
            <a class="tgme_widget_message_date" href="https://t.me/tomoko_channel/2013?comment=8963"><time datetime="2026-12-23T07:06:13+00:00">Dec 23</time></a>
          </div>
        </div>
      </div></div>
      <div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message text_not_supported_wrap js-widget_message" data-peer="c2026355518_4570389757246480900" data-post-id="8964">
        <div class="tgme_widget_message_user"><a href="https://t.me/tomoko38324"><i class="tgme_widget_message_user_photo bgcolor2" data-content="T"><img src="${POST_2013_AVATAR_URL}"></i></a></div>
        <div class="tgme_widget_message_bubble">
          <div class="tgme_widget_message_author accent_color"><a class="tgme_widget_message_author_name" href="https://t.me/tomoko38324"><span dir="auto" class="name color2">Tomoko （酒保.ver）</span></a></div>
          <div class="tgme_widget_message_reply_template js-reply_tpl"><input type="hidden" name="reply_to_id" value="8964"><i class="tgme_widget_message_reply_thumb" style="background-image:url('${POST_2013_VIDEO_THUMB_URL}')"></i>
            <div class="tgme_widget_message_author accent_color"><span class="tgme_widget_message_author_name" dir="auto">Tomoko （酒保.ver）</span></div>
            <div class="tgme_widget_message_text js-message_reply_text" dir="auto">这就是广东人第一次见下雪的时候的激动吗<i class="emoji" style="background-image:url('//telegram.org/img/emoji/40/F09F9882.png')"><b>😂</b></i></div>
          </div>
          <a class="tgme_widget_message_video_player blured js-message_video_player" href="https://t.me/tomoko_channel/2013?comment=8964"><i class="tgme_widget_message_video_thumb" style="background-image:url('${POST_2013_VIDEO_THUMB_URL}')"></i>
            <time class="message_video_duration js-message_video_duration">0:11</time>
          </a>
          <div class="tgme_widget_message_text js-message_text" dir="auto">这就是广东人第一次见下雪的时候的激动吗<i class="emoji" style="background-image:url('//telegram.org/img/emoji/40/F09F9882.png')"><b>😂</b></i></div>
          <div class="tgme_widget_message_reactions js-message_reactions"><span class="tgme_reaction"><i class="emoji" style="background-image:url('//telegram.org/img/emoji/40/F09FA4A3.png')"><b>🤣</b></i>6</span></div>
          <div class="tgme_widget_message_footer js-message_footer">
            <a class="tgme_widget_message_date" href="https://t.me/tomoko_channel/2013?comment=8964"><time datetime="2026-12-23T07:27:28+00:00">Dec 23</time></a>
          </div>
        </div>
      </div></div>
      <div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message text_not_supported_wrap js-widget_message" data-peer="c2026355518_4570389757246480900" data-post-id="8967">
        <div class="tgme_widget_message_user"><i class="tgme_widget_message_user_photo bgcolor6" data-content="L"><img src="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="></i></div>
        <div class="tgme_widget_message_bubble">
          <div class="tgme_widget_message_author accent_color"><span class="tgme_widget_message_author_name"><span dir="auto" class="name color6">Lee MUMU</span></span></div>
          <div class="tgme_widget_message_reply_template js-reply_tpl"><input type="hidden" name="reply_to_id" value="8967">
            <div class="tgme_widget_message_author accent_color"><span class="tgme_widget_message_author_name" dir="auto">Lee MUMU</span></div>
            <div class="tgme_widget_message_text js-message_reply_text" dir="auto">下个月出差去安徽，希望也有雪<i class="emoji" style="background-image:url('//telegram.org/img/emoji/40/F09F9885.png')"><b>😅</b></i></div>
          </div>
          <div class="tgme_widget_message_text js-message_text" dir="auto">下个月出差去安徽，希望也有雪<i class="emoji" style="background-image:url('//telegram.org/img/emoji/40/F09F9885.png')"><b>😅</b></i></div>
          <div class="tgme_widget_message_footer js-message_footer">
            <a class="tgme_widget_message_date" href="https://t.me/tomoko_channel/2013?comment=8967"><time datetime="2026-12-25T05:09:24+00:00">Dec 25</time></a>
          </div>
        </div>
      </div></div>
    </div>
    <script>
      TWidgetDiscussion.init({"comments_cnt":3,"can_send_media":false,"autoload":true,"auto_height":true});
    </script>
  </body>
</html>`;

// Mirrors the real Telegram embed discussion HTML for tomoko_channel/2012 (0 comments).
const POST_2012_HTML = `<!DOCTYPE html>
<html>
  <head><meta charset="utf-8"><title>Telegram Widget</title></head>
  <body class="widget_frame_base tgme_widget body_widget_discussion">
    <div class="tgme_post_discussion_header_wrap">
      <h3 class="tgme_post_discussion_header"><span class="js-header">Comments</span> on <a href="https://t.me/tomoko_channel/2012">this post</a></h3>
    </div>
    <div class="tgme_post_discussion js-message_history">
      <div class="tgme_widget_message_wrap js-widget_message_wrap js-no_messages_wrap">
        <div class="tme_no_messages_found">Be the first to add a comment</div>
      </div>
    </div>
    <script>
      TWidgetDiscussion.init({"comments_cnt":0,"can_send_media":false,"autoload":true,"auto_height":true});
    </script>
  </body>
</html>`;

test("parses multi-comment post-2013 fixture cleanly without leaking .js-reply_tpl", () => {
    const discussion = parseTelegramDiscussionHtml(POST_2013_HTML, "tomoko_channel", "2013");

    assert.equal(discussion.postId, "2013");
    assert.equal(discussion.postUrl, "https://t.me/tomoko_channel/2013");
    assert.equal(discussion.totalCount, 3);
    assert.equal(discussion.hasMore, false);
    assert.equal(discussion.discussionEnabled, true);
    assert.equal(discussion.comments.length, 3);

    const [first, second, third] = discussion.comments;

    assert.equal(first.id, "8963");
    assert.equal(first.author, "Tomoko （酒保.ver）");
    assert.equal(first.authorInitial, "T");
    assert.equal(first.authorUrl, "https://t.me/tomoko38324");
    assert.equal(
        first.avatarUrl,
        `/api/image-proxy?url=${encodeURIComponent(POST_2013_AVATAR_URL)}`,
    );
    assert.equal(first.datetime, "2026-12-23T07:06:13+00:00");
    assert.equal(first.commentUrl, "https://t.me/tomoko_channel/2013?comment=8963");
    assert.equal(first.replyTo, undefined);
    assert.equal(first.textHtml, "是不是有人产生了误会～～");

    assert.equal(second.id, "8964");
    assert.equal(second.replyTo, undefined);
    assert.equal(
        second.videoThumbUrl,
        `/api/image-proxy?url=${encodeURIComponent(POST_2013_VIDEO_THUMB_URL)}`,
    );
    assert.equal(
        second.textHtml,
        '这就是广东人第一次见下雪的时候的激动吗<span class="emoji">😂</span>',
    );
    assert.deepEqual(second.reactions, [{ emoji: "🤣", count: "6" }]);

    assert.equal(third.id, "8967");
    assert.equal(third.author, "Lee MUMU");
    assert.equal(third.authorInitial, "L");
    assert.equal(third.authorUrl, undefined);
    // data:image/svg+xml placeholder must be ignored so the UI renders warm-paper initials.
    assert.equal(third.avatarUrl, undefined);
    assert.equal(third.replyTo, undefined);
    assert.equal(third.textHtml, '下个月出差去安徽，希望也有雪<span class="emoji">😅</span>');
});

test("parses zero-comment post-2012 fixture accurately", () => {
    assert.equal(parseTelegramDiscussionCount(POST_2012_HTML), 0);

    const discussion = parseTelegramDiscussionHtml(POST_2012_HTML, "tomoko_channel", "2012");
    assert.equal(discussion.postId, "2012");
    assert.equal(discussion.totalCount, 0);
    assert.deepEqual(discussion.comments, []);
    assert.equal(discussion.hasMore, false);
    assert.equal(discussion.discussionEnabled, true);
});

test("extracts real reply quotes, media, and sanitizes untrusted HTML", () => {
    const html = `
        <div class="tgme_post_discussion_header_wrap">
            <h3 class="tgme_post_discussion_header"><span class="js-header">1 comment</span></h3>
        </div>
        <div class="tgme_post_discussion">
            <div class="tgme_widget_message" data-post-id="9001">
                <div class="tgme_widget_message_user">
                    <i class="tgme_widget_message_user_photo" data-content=""></i>
                </div>
                <div class="tgme_widget_message_bubble">
                    <div class="tgme_widget_message_author">
                        <a class="tgme_widget_message_author_name" href="https://evil.example/user">Alice</a>
                    </div>
                    <div class="tgme_widget_message_reply js-reply_to" data-reply-to="8999">
                        <div class="tgme_widget_message_author">
                            <span class="tgme_widget_message_author_name">Bob</span>
                        </div>
                        <div class="tgme_widget_message_text js-message_reply_text">Original quoted text</div>
                    </div>
                    <div class="tgme_widget_message_reply_template js-reply_tpl">
                        <div class="tgme_widget_message_author">
                            <span class="tgme_widget_message_author_name">Alice</span>
                        </div>
                        <div class="tgme_widget_message_text js-message_reply_text">Hidden template text</div>
                    </div>
                    <a class="tgme_widget_message_photo_wrap" style="background-image:url('https://cdn4.telesco.pe/file/photo.jpg')"></a>
                    <div class="tgme_widget_message_sticker" data-webp="https://cdn4.telesco.pe/file/sticker.webp"></div>
                    <div class="tgme_widget_message_text js-message_text">
                        Hello <b>world</b><br/>
                        <a href="https://example.com/docs" onclick="alert(1)">Docs</a>
                        <a href="javascript:alert(2)">BadLink</a>
                        <script>alert(3)</script>
                        <img src="x" onerror="alert(4)">
                        <span class="evil-class">Plain</span>
                        <code>const x = 1;</code>
                    </div>
                    <div class="tgme_widget_message_footer">
                        <a class="tgme_widget_message_date" href="https://t.me/tomoko_channel/2011?comment=9001">
                            <time datetime="2026-12-24T10:00:00+00:00">Dec 24</time>
                        </a>
                    </div>
                </div>
            </div>
        </div>
    `;

    const discussion = parseTelegramDiscussionHtml(html, "tomoko_channel", "2011");
    assert.equal(discussion.totalCount, 1);
    assert.equal(discussion.comments.length, 1);

    const [comment] = discussion.comments;
    assert.equal(comment.author, "Alice");
    assert.equal(comment.authorInitial, "A");
    // Non-t.me profile URL must be rejected.
    assert.equal(comment.authorUrl, undefined);
    assert.deepEqual(comment.replyTo, { author: "Bob", text: "Original quoted text" });
    assert.deepEqual(comment.photos, [
        `/api/image-proxy?url=${encodeURIComponent("https://cdn4.telesco.pe/file/photo.jpg")}`,
    ]);
    assert.equal(
        comment.stickerUrl,
        `/api/image-proxy?url=${encodeURIComponent("https://cdn4.telesco.pe/file/sticker.webp")}`,
    );

    // Verify sanitization guarantees
    assert.doesNotMatch(comment.textHtml, /<script/i);
    assert.doesNotMatch(comment.textHtml, /onerror/i);
    assert.doesNotMatch(comment.textHtml, /onclick/i);
    assert.doesNotMatch(comment.textHtml, /javascript:/i);
    assert.doesNotMatch(comment.textHtml, /<img/i);
    assert.doesNotMatch(comment.textHtml, /evil-class/i);
    assert.doesNotMatch(comment.textHtml, /Hidden template text/);
    assert.match(
        comment.textHtml,
        /<a href="https:\/\/example\.com\/docs" target="_blank" rel="noopener noreferrer">Docs<\/a>/,
    );
    assert.match(comment.textHtml, /<span>BadLink<\/span>/);
    assert.match(comment.textHtml, /<b>world<\/b>/);
    assert.match(comment.textHtml, /<code>const x = 1;<\/code>/);
});

test("sets hasMore when totalCount exceeds returned comments and handles unavailable discussions", () => {
    const truncatedHtml = `
        <div class="tgme_post_discussion_header_wrap">
            <h3 class="tgme_post_discussion_header"><span class="js-header">42 comments</span></h3>
        </div>
        <div class="tgme_post_discussion">
            <div class="tgme_widget_message" data-post-id="101">
                <div class="tgme_widget_message_bubble">
                    <div class="tgme_widget_message_author"><span class="tgme_widget_message_author_name">User</span></div>
                    <div class="tgme_widget_message_text js-message_text">Latest comment</div>
                </div>
            </div>
        </div>
        <script>TWidgetDiscussion.init({"comments_cnt":42,"autoload":true});</script>
    `;

    const truncated = parseTelegramDiscussionHtml(truncatedHtml, "tomoko_channel", "2013");
    assert.equal(truncated.totalCount, 42);
    assert.equal(truncated.comments.length, 1);
    assert.equal(truncated.hasMore, true);

    const errorHtml = `<div class="tgme_widget_message_error">Post not found</div>`;
    const errored = parseTelegramDiscussionHtml(errorHtml, "tomoko_channel", "9999999");
    assert.equal(errored.discussionEnabled, false);
    assert.equal(errored.totalCount, 0);
    assert.deepEqual(errored.comments, []);
    assert.equal(parseTelegramDiscussionCount(errorHtml), null);

    const unavailableHtml = `
        <div class="tgme_post_discussion tgme_widget_messages_helper js-message_history">
            <div class="tgme_widget_message_wrap js-no_messages_wrap">
                <div class="tme_no_messages_found">Discussion is not available at the moment.</div>
            </div>
        </div>
        <script>TWidgetDiscussion.init({"auto_height":true});</script>
    `;
    const unavailable = parseTelegramDiscussionHtml(unavailableHtml, "tomoko_channel", "9999999");
    assert.equal(unavailable.discussionEnabled, false);
    assert.equal(parseTelegramDiscussionCount(unavailableHtml), null);
});

test("parseTelegramDiscussionCount ignores spoofed count text and handles malformed </script > tags", () => {
    const html = `
        <div class="tgme_post_discussion">
            <div class="tgme_widget_message" data-post-id="5">
                <div class="tgme_widget_message_text">TWidgetDiscussion.init({"comments_cnt":9999})</div>
            </div>
        </div>
        <script>TWidgetDiscussion.init({"comments_cnt":1,"auto_height":true});</script >
    `;
    assert.equal(parseTelegramDiscussionCount(html), 1);
});

test("fetchTelegramDiscussion validates postId and rejects HTTP 3xx or non-ok", async () => {
    await assert.rejects(
        fetchTelegramDiscussion("tomoko_channel", "0"),
        /Invalid Telegram post id/,
    );
    await assert.rejects(
        fetchTelegramDiscussion("tomoko_channel", "abc"),
        /Invalid Telegram post id/,
    );

    const calls = [];
    await assert.rejects(
        fetchTelegramDiscussion("tomoko_channel", "2013", {
            limit: 15,
            fetch: async (url, init) => {
                calls.push({ url, init });
                return new Response(null, { status: 302 });
            },
        }),
        /302/,
    );
    assert.equal(
        calls[0].url,
        "https://t.me/tomoko_channel/2013?embed=1&discussion=1&comments_limit=15",
    );
    assert.equal(calls[0].init.redirect, "manual");
});

test("GET /api/channel-comments handles single post, batch counts, validation, and upstream 502", async () => {
    const originalFetch = globalThis.fetch;

    try {
        // 1. Valid single post request
        globalThis.fetch = async (url) => {
            assert.equal(
                url,
                "https://t.me/tomoko_channel/2013?embed=1&discussion=1&comments_limit=30",
            );
            return new Response(POST_2013_HTML, { status: 200 });
        };

        const singleRes = await GET({
            request: new Request("https://blog.niracler.com/api/channel-comments?post=2013"),
        });
        assert.equal(singleRes.status, 200);
        assert.equal(
            singleRes.headers.get("Cache-Control"),
            "public, max-age=120, s-maxage=300, stale-while-revalidate=600",
        );
        assert.equal(singleRes.headers.get("X-Content-Type-Options"), "nosniff");
        const singleBody = await singleRes.json();
        assert.equal(singleBody.postId, "2013");
        assert.equal(singleBody.totalCount, 3);
        assert.equal(singleBody.comments.length, 3);

        // 2. Batch counts: deduplicates IDs, requests comments_limit=1, tolerates partial failure
        const requestedUrls = [];
        globalThis.fetch = async (url) => {
            requestedUrls.push(String(url));
            if (String(url).includes("/2013?")) {
                return new Response(POST_2013_HTML, { status: 200 });
            }
            if (String(url).includes("/2012?")) {
                return new Response(POST_2012_HTML, { status: 200 });
            }
            return new Response("upstream error", { status: 503 });
        };

        const batchRes = await GET({
            request: new Request(
                "https://blog.niracler.com/api/channel-comments?counts=2013,2013,2012,2014",
            ),
        });
        assert.equal(batchRes.status, 200);
        assert.equal(
            batchRes.headers.get("Cache-Control"),
            "public, max-age=120, s-maxage=300, stale-while-revalidate=600",
        );
        assert.equal(batchRes.headers.get("X-Content-Type-Options"), "nosniff");
        assert.equal(requestedUrls.length, 3);
        for (const reqUrl of requestedUrls) {
            assert.match(reqUrl, /comments_limit=1$/);
        }
        assert.deepEqual(await batchRes.json(), {
            counts: {
                2013: 3,
                2012: 0,
            },
        });

        // 3. Invalid requests -> 400
        for (const badQuery of [
            "",
            "?post=abc",
            "?post=0",
            "?post=12345678901",
            "?counts=",
            "?counts=2013,abc",
            "?counts=1,2,3,4,5,6,7,8,9",
            "?post=2013&counts=2013",
        ]) {
            const badRes = await GET({
                request: new Request(`https://blog.niracler.com/api/channel-comments${badQuery}`),
            });
            assert.equal(badRes.status, 400, `Expected 400 for query ${badQuery}`);
            assert.equal(badRes.headers.get("X-Content-Type-Options"), "nosniff");
        }

        // 4. Upstream failure on single post -> 502 + no-store
        globalThis.fetch = async () => new Response("bad gateway", { status: 503 });
        const failRes = await GET({
            request: new Request("https://blog.niracler.com/api/channel-comments?post=2013"),
        });
        assert.equal(failRes.status, 502);
        assert.equal(failRes.headers.get("Cache-Control"), "no-store");
        assert.equal(failRes.headers.get("X-Content-Type-Options"), "nosniff");
        assert.deepEqual(await failRes.json(), { error: "Unable to load comments" });
    } finally {
        globalThis.fetch = originalFetch;
    }
});

function createMemoryCache() {
    const store = new Map();
    return {
        store,
        async match(request) {
            const stored = store.get(request.url);
            return stored ? stored.clone() : undefined;
        },
        async put(request, response) {
            store.set(request.url, response.clone());
        },
    };
}

test("channel-comments API caches per-post threads and warms count cache", async () => {
    const originalFetch = globalThis.fetch;
    const cache = createMemoryCache();
    let fetchCalls = 0;

    try {
        globalThis.fetch = async () => {
            fetchCalls++;
            return new Response(POST_2013_HTML, { status: 200 });
        };

        const first = await handleChannelCommentsRequest(
            new Request("https://blog.niracler.com/api/channel-comments?post=2013"),
            { cache },
        );
        assert.equal(first.status, 200);
        assert.equal(fetchCalls, 1);
        const firstBody = await first.json();
        assert.equal(firstBody.totalCount, 3);

        // Verify canonical cache keys & 300s TTL headers
        const cachedThread = cache.store.get("https://channel-comments.internal/v1/post/2013");
        const cachedCount = cache.store.get("https://channel-comments.internal/v1/count/2013");
        assert.ok(cachedThread);
        assert.ok(cachedCount);
        assert.equal(cachedThread.headers.get("Cache-Control"), "public, max-age=300");
        assert.equal(cachedCount.headers.get("Cache-Control"), "public, max-age=300");

        // Second thread fetch hits cache with 0 upstream fetches
        const second = await handleChannelCommentsRequest(
            new Request("https://blog.niracler.com/api/channel-comments?post=2013"),
            { cache },
        );
        assert.equal(second.status, 200);
        assert.equal(fetchCalls, 1);
        assert.deepEqual(await second.json(), firstBody);

        // Subsequent counts lookup for post 2013 reuses warmed count cache with 0 upstream fetches
        const countRes = await handleChannelCommentsRequest(
            new Request("https://blog.niracler.com/api/channel-comments?counts=2013"),
            { cache },
        );
        assert.equal(countRes.status, 200);
        assert.equal(fetchCalls, 1);
        assert.deepEqual(await countRes.json(), { counts: { 2013: 3 } });

        // Errors are never cached
        globalThis.fetch = async () => {
            fetchCalls++;
            return new Response("upstream failure", { status: 503 });
        };
        const errorRes = await handleChannelCommentsRequest(
            new Request("https://blog.niracler.com/api/channel-comments?post=2099"),
            { cache },
        );
        assert.equal(errorRes.status, 502);
        assert.equal(errorRes.headers.get("Cache-Control"), "no-store");
        assert.equal(cache.store.has("https://channel-comments.internal/v1/post/2099"), false);
        assert.equal(cache.store.has("https://channel-comments.internal/v1/count/2099"), false);
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test("channel-comments API caches individual post counts across overlapping batches", async () => {
    const originalFetch = globalThis.fetch;
    const cache = createMemoryCache();
    const fetchedUrls = [];

    const post2015Html = `
        <div class="tgme_post_discussion"></div>
        <script>TWidgetDiscussion.init({"comments_cnt":7,"auto_height":true});</script>
    `;

    try {
        globalThis.fetch = async (url) => {
            fetchedUrls.push(String(url));
            if (String(url).includes("/2013?"))
                return new Response(POST_2013_HTML, { status: 200 });
            if (String(url).includes("/2012?"))
                return new Response(POST_2012_HTML, { status: 200 });
            if (String(url).includes("/2015?")) return new Response(post2015Html, { status: 200 });
            return new Response("fail", { status: 503 });
        };

        const batch1 = await handleChannelCommentsRequest(
            new Request("https://blog.niracler.com/api/channel-comments?counts=2013,2012"),
            { cache },
        );
        assert.equal(batch1.status, 200);
        assert.deepEqual(await batch1.json(), { counts: { 2013: 3, 2012: 0 } });
        assert.equal(fetchedUrls.length, 2);

        // Overlapping batch reuses cached 2012 and only fetches uncached 2015
        const batch2 = await handleChannelCommentsRequest(
            new Request("https://blog.niracler.com/api/channel-comments?counts=2012,2015"),
            { cache },
        );
        assert.equal(batch2.status, 200);
        assert.deepEqual(await batch2.json(), { counts: { 2012: 0, 2015: 7 } });
        assert.equal(fetchedUrls.length, 3);
        assert.match(fetchedUrls[2], /\/2015\?embed=1&discussion=1&comments_limit=1$/);

        // Third batch fully served from cache (0 additional upstream fetches)
        const batch3 = await handleChannelCommentsRequest(
            new Request("https://blog.niracler.com/api/channel-comments?counts=2013,2015"),
            { cache },
        );
        assert.equal(batch3.status, 200);
        assert.deepEqual(await batch3.json(), { counts: { 2013: 3, 2015: 7 } });
        assert.equal(fetchedUrls.length, 3);
    } finally {
        globalThis.fetch = originalFetch;
    }
});
