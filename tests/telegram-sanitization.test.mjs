import assert from "node:assert/strict";
import test from "node:test";

import * as cheerio from "cheerio";
import { detectCardType, fetchTelegramChannel, fetchTelegramPost } from "../src/utils/telegram.ts";

function telegramChannelHtml(messageContent, description = "Test description") {
    return `
        <div class="tgme_channel_info_header_title">Test channel</div>
        <div class="tgme_channel_info_description">${description}</div>
        <div class="tgme_widget_message_wrap">
            <div class="tgme_widget_message" data-post="test_channel/123">
                <a class="tgme_widget_message_date">
                    <time datetime="2026-07-13T00:00:00+00:00"></time>
                </a>
                <div class="tgme_widget_message_text">${messageContent}</div>
            </div>
        </div>
    `;
}

async function parseChannel(messageContent, description) {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () =>
        new Response(telegramChannelHtml(messageContent, description), {
            status: 200,
            headers: { "Content-Type": "text/html" },
        });

    try {
        return await fetchTelegramChannel("test_channel", { minPosts: 1 });
    } finally {
        globalThis.fetch = originalFetch;
    }
}

async function parseSinglePost(messageContent) {
    const channel = await parseChannel(messageContent);
    assert.equal(channel.posts.length, 1);
    return channel.posts[0];
}

test("Telegram channel descriptions cannot inject active HTML", async () => {
    const channel = await parseChannel("Safe post", "1. &lt;img src=x onerror=alert(1)&gt;");
    const description = cheerio.load(channel.description, null, false);

    assert.equal(description("img, script").length, 0);
    assert.equal(description("ol").length, 1);
});

test("Telegram table cells cannot turn nested entities into executable HTML", async () => {
    const post = await parseSinglePost(`
        | Name | Value |
        | --- | --- |
        | Unsafe | &amp;lt;img src=x onerror=alert(1)&amp;gt; |
    `);
    const content = cheerio.load(post.content, null, false);

    assert.equal(content("img[onerror], script").length, 0);
    assert.equal(content("table").length, 1);
    assert.equal(content("tbody td").last().text(), "<img src=x onerror=alert(1)>");
});

test("Telegram content removes active HTML while keeping safe images", async () => {
    const post = await parseSinglePost(`
        <img src="https://example.com/image.png" alt="Example" onerror="alert(1)">
        <script>alert(2)</script>
    `);
    const content = cheerio.load(post.content, null, false);

    assert.equal(content("script, img[onerror]").length, 0);
    assert.equal(content("img").attr("src"), "https://example.com/image.png");
    assert.equal(content("img").attr("alt"), "Example");
});

test("Telegram content keeps supported links and pipe tables", async () => {
    const post = await parseSinglePost(`
        | Project | Link |
        | --- | --- |
        | Bokushi | <a href="https://example.com">Website</a> |
    `);
    const content = cheerio.load(post.content, null, false);

    assert.equal(content("table").length, 1);
    assert.equal(content("tbody td").first().text(), "Bokushi");
    assert.equal(content("a").attr("href"), "https://example.com");
    assert.equal(content("a").attr("target"), "_blank");
    assert.equal(content("a").attr("rel"), "noopener noreferrer");
});

test("Telegram parser fixes reply text override, service messages, albums, videos, blockquotes, and hashtags", async () => {
    const rawHtml = `
        <div class="tgme_channel_info_header_title">Tomoko</div>
        <div class="tgme_channel_info_description">Channel</div>
        <div class="tgme_widget_message_wrap">
            <div class="tgme_widget_message service_message" data-post="test_channel/1944">
                <div class="tgme_widget_message_text js-message_text">Pinned message</div>
            </div>
        </div>
        <div class="tgme_widget_message_wrap">
            <div class="tgme_widget_message" data-post="test_channel/1938">
                <a class="tgme_widget_message_date"><time datetime="2026-11-04T12:15:00+00:00">12:15</time></a>
                <a class="tgme_widget_message_video_player" href="https://t.me/test_channel/1938">
                    <i class="tgme_widget_message_video_thumb" style="background-image:url('https://cdn.example.com/v1938.jpg')"></i>
                    <div class="tgme_widget_message_video_wrap" style="width:1920px;padding-top:42.8125%">
                        <video class="tgme_widget_message_video" src="https://cdn5.telesco.pe/file/sample.mp4?token=abc"></video>
                    </div>
                </a>
                <div class="tgme_widget_message_text js-message_text">Playable video</div>
            </div>
        </div>
        <div class="tgme_widget_message_wrap">
            <div class="tgme_widget_message" data-post="test_channel/1946">
                <a class="tgme_widget_message_date"><time datetime="2026-11-12T01:23:07+00:00">01:23</time></a>
                <a class="tgme_widget_message_reply" href="https://t.me/test_channel/100">
                    <i class="tgme_widget_message_reply_thumb" style="background-image:url('https://cdn.example.com/thumb.jpg')"></i>
                    <div class="tgme_widget_message_author"><span class="tgme_widget_message_author_name">Tomoko RD</span></div>
                    <div class="tgme_widget_message_text js-message_reply_text">Quoted reply text</div>
                </a>
                <div class="tgme_widget_message_grouped_wrap">
                    <div class="tgme_widget_message_grouped_layer" style="width:453px;height:604px">
                        <a class="tgme_widget_message_photo_wrap" style="left:0px;top:0px;width:453px;height:301px;background-image:url('https://cdn.example.com/1.jpg')" href="https://t.me/test_channel/1946?single"></a>
                        <a class="tgme_widget_message_photo_wrap" style="left:0px;top:303px;width:453px;height:301px;background-image:url('https://cdn.example.com/2.jpg')" href="https://t.me/test_channel/1947?single"></a>
                    </div>
                </div>
                <div class="tgme_widget_message_text js-message_text">
                    <div class="tgme_widget_message_text js-message_text">Actual body <i class="emoji" style="background-image:url('//telegram.org/e.png')"><b>🚜</b></i> <a href="?q=%23%E8%AF%BB%E5%BA%93">#读库</a> <a href="https://facebook.com/hashtag/1" onclick="return confirm('Open')">#1</a>月新番<br><blockquote expandable="">Line 1<br>Line 2</blockquote></div>
                </div>
                <div class="tgme_widget_message_reactions"><span class="tgme_reaction"><i class="emoji"><b>🥰</b></i>5</span></div>
                <div class="tgme_widget_message_footer"><span class="tgme_widget_message_views">82</span></div>
            </div>
        </div>
        <div class="tgme_widget_message_wrap">
            <div class="tgme_widget_message" data-post="test_channel/1945">
                <a class="tgme_widget_message_date"><time datetime="2026-11-09T14:31:59+00:00">14:31</time></a>
                <a class="tgme_widget_message_video_player not_supported" href="https://t.me/test_channel/1945">
                    <i class="tgme_widget_message_video_thumb" style="background-image:url('https://cdn.example.com/vthumb.jpg')"></i>
                    <div class="tgme_widget_message_video_wrap" style="width:1920px;padding-top:56.25%"></div>
                    <time class="message_video_duration">7:44</time>
                </a>
                <div class="tgme_widget_message_text js-message_text">Video caption</div>
            </div>
        </div>
    `;

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () =>
        new Response(rawHtml, { status: 200, headers: { "Content-Type": "text/html" } });

    try {
        const channel = await fetchTelegramChannel("test_channel", { minPosts: 1 });
        // Service message #1944 is skipped; #1938, #1945, and #1946 remain (newest-first)
        assert.equal(channel.posts.length, 3);

        const playableVideoPost = channel.posts[2];
        assert.equal(playableVideoPost.id, "1938");
        assert.equal(playableVideoPost.video?.notSupported, false);
        assert.equal(
            playableVideoPost.video?.videoUrl,
            "/api/video-proxy?channel=test_channel&post=1938",
        );

        const videoPost = channel.posts[0];
        assert.equal(videoPost.id, "1945");
        assert.equal(videoPost.video?.duration, "7:44");
        assert.equal(videoPost.video?.notSupported, true);
        assert.match(videoPost.video?.thumbUrl ?? "", /vthumb\.jpg/);

        const albumReplyPost = channel.posts[1];
        assert.equal(albumReplyPost.id, "1946");
        assert.equal(albumReplyPost.replyInfo?.replyToText, "Quoted reply text");
        assert.match(albumReplyPost.replyInfo?.replyToThumb ?? "", /thumb\.jpg/);
        assert.doesNotMatch(albumReplyPost.text, /Quoted reply text/);
        assert.match(albumReplyPost.text, /^Actual body 🚜 #读库 #1月新番/);
        assert.deepEqual(albumReplyPost.hashtags, ["读库", "1月新番"]);
        assert.equal(albumReplyPost.photos?.length, 2);
        assert.equal(albumReplyPost.albumAspectRatio, 0.75);
        assert.equal(albumReplyPost.views, "82");
        assert.deepEqual(albumReplyPost.reactions, [{ emoji: "🥰", count: "5" }]);

        const $body = cheerio.load(albumReplyPost.textHtml ?? "", null, false);
        assert.equal($body("span.emoji").text(), "🚜");
        assert.equal($body("i.emoji").length, 0);
        assert.equal(
            $body("a.hashtag-link").first().attr("href"),
            "https://t.me/s/test_channel?q=%23%E8%AF%BB%E5%BA%93",
        );
        assert.equal($body("a.hashtag-link").last().text(), "#1月新番");
        assert.equal(
            $body("a.hashtag-link").last().attr("href"),
            "https://t.me/s/test_channel?q=%231%E6%9C%88%E6%96%B0%E7%95%AA",
        );
        assert.equal($body("blockquote[expandable]").length, 1);
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test("Telegram parser extracts standalone unsupported notices and fetchTelegramPost recognizes them", async () => {
    const post2015Html = `
        <div class="tgme_widget_message text_not_supported_wrap" data-post="tomoko_channel/2015">
            <div class="tgme_widget_message_bubble">
                <div class="message_media_not_supported_wrap">
                    <div class="message_media_not_supported">
                        <div class="message_media_not_supported_label">Please open Telegram to view this post</div>
                        <a href="https://t.me/tomoko_channel/2015" class="message_media_view_in_telegram">VIEW IN TELEGRAM</a>
                    </div>
                </div>
                <div class="tgme_widget_message_footer">
                    <span class="tgme_widget_message_views">21</span>
                    <a class="tgme_widget_message_date" href="https://t.me/tomoko_channel/2015">
                        <time datetime="2026-12-26T00:08:49+00:00">00:08</time>
                    </a>
                </div>
            </div>
        </div>
    `;
    const channelHtml = `
        <div class="tgme_channel_info_header_title">Tomoko RD</div>
        <div class="tgme_widget_message_wrap">${post2015Html}</div>
    `;

    const channel = await fetchTelegramChannel(
        "tomoko_channel",
        { minPosts: 1 },
        {
            fetch: async () =>
                new Response(channelHtml, {
                    status: 200,
                    headers: { "Content-Type": "text/html" },
                }),
        },
    );
    assert.equal(channel.posts.length, 1);
    const post = channel.posts[0];
    assert.equal(post.id, "2015");
    assert.equal(post.unsupportedNotice, "Please open Telegram to view this post");
    assert.equal(post.sticker, undefined);
    assert.equal(post.text, "");
    assert.equal(detectCardType(post), "text");

    const audited = await fetchTelegramPost(
        "tomoko_channel",
        "2015",
        async () =>
            new Response(post2015Html, { status: 200, headers: { "Content-Type": "text/html" } }),
    );
    assert.ok(audited);
    assert.equal(audited.id, "2015");
    assert.equal(audited.unsupportedNotice, "Please open Telegram to view this post");
});

test("Telegram parser extracts WebP stickers without unsupportedNotice and ignores SVG shimmer", async () => {
    const webpUrl = "https://cdn5.telesco.pe/file/18b02032b6.webp?token=test-sticker";
    const bgStickerUrl = "https://cdn5.telesco.pe/file/bg-only.webp?token=bg";
    const post2006Html = `
        <div class="tgme_widget_message text_not_supported_wrap sticker_media" data-post="tomoko_channel/2006">
            <div class="tgme_widget_message_bubble">
                <div class="message_media_not_supported_wrap media_not_supported_cont">
                    <div class="message_media_not_supported">
                        <div class="message_media_not_supported_label">This media is not supported in your browser</div>
                        <a href="https://t.me/tomoko_channel/2006" class="message_media_view_in_telegram">VIEW IN TELEGRAM</a>
                    </div>
                </div>
                <div class="tgme_widget_message_sticker_wrap media_supported_cont">
                    <i class="tgme_widget_message_sticker js-sticker_image" style="background-image:url('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=');width:255px;" data-webp="${webpUrl}">
                        <div style="padding-top:100.39215686275%"></div>
                    </i>
                </div>
                <div class="tgme_widget_message_footer">
                    <span class="tgme_widget_message_views">98</span>
                    <a class="tgme_widget_message_date" href="https://t.me/tomoko_channel/2006">
                        <time datetime="2026-12-14T13:32:17+00:00">13:32</time>
                    </a>
                </div>
            </div>
        </div>
    `;
    const bgStickerHtml = `
        <div class="tgme_widget_message sticker_media" data-post="tomoko_channel/2007">
            <div class="tgme_widget_message_sticker_wrap">
                <i class="tgme_widget_message_sticker" style="background-image:url('${bgStickerUrl}');width:256px;">
                    <div style="padding-top:100%"></div>
                </i>
            </div>
            <a class="tgme_widget_message_date"><time datetime="2026-12-14T14:00:00+00:00">14:00</time></a>
        </div>
    `;
    const channelHtml = `
        <div class="tgme_channel_info_header_title">Tomoko RD</div>
        <div class="tgme_widget_message_wrap">${post2006Html}</div>
        <div class="tgme_widget_message_wrap">${bgStickerHtml}</div>
    `;

    const channel = await fetchTelegramChannel(
        "tomoko_channel",
        { minPosts: 1 },
        {
            fetch: async () =>
                new Response(channelHtml, {
                    status: 200,
                    headers: { "Content-Type": "text/html" },
                }),
        },
    );
    assert.equal(channel.posts.length, 2);

    const stickerPost = channel.posts.find((p) => p.id === "2006");
    assert.ok(stickerPost);
    assert.equal(stickerPost.sticker?.url, `/api/image-proxy?url=${encodeURIComponent(webpUrl)}`);
    assert.equal(stickerPost.sticker?.paddingTopPct, 100.39215686275);
    assert.equal(stickerPost.unsupportedNotice, undefined);
    assert.equal(stickerPost.content, "");
    assert.equal(detectCardType(stickerPost), "photo");

    const bgPost = channel.posts.find((p) => p.id === "2007");
    assert.ok(bgPost);
    assert.equal(bgPost.sticker?.url, `/api/image-proxy?url=${encodeURIComponent(bgStickerUrl)}`);
    assert.equal(bgPost.sticker?.paddingTopPct, 100);
    assert.equal(bgPost.unsupportedNotice, undefined);

    const audited = await fetchTelegramPost(
        "tomoko_channel",
        "2006",
        async () =>
            new Response(post2006Html, { status: 200, headers: { "Content-Type": "text/html" } }),
    );
    assert.ok(audited);
    assert.equal(audited.sticker?.url, `/api/image-proxy?url=${encodeURIComponent(webpUrl)}`);
    assert.equal(audited.unsupportedNotice, undefined);
});

test("Telegram parser degrades stickers without https image URL to unsupportedNotice", async () => {
    const tgsHtml = `
        <div class="tgme_channel_info_header_title">Tomoko RD</div>
        <div class="tgme_widget_message_wrap">
            <div class="tgme_widget_message text_not_supported_wrap sticker_media" data-post="tomoko_channel/2008">
                <div class="message_media_not_supported_wrap media_not_supported_cont">
                    <div class="message_media_not_supported">
                        <div class="message_media_not_supported_label">This media is not supported in your browser</div>
                    </div>
                </div>
                <div class="tgme_widget_message_sticker_wrap media_supported_cont">
                    <i class="tgme_widget_message_sticker js-sticker_image" style="background-image:url('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=');width:255px;">
                        <div style="padding-top:100%"></div>
                    </i>
                </div>
                <a class="tgme_widget_message_date"><time datetime="2026-12-15T10:00:00+00:00">10:00</time></a>
            </div>
        </div>
    `;

    const channel = await fetchTelegramChannel(
        "tomoko_channel",
        { minPosts: 1 },
        {
            fetch: async () =>
                new Response(tgsHtml, { status: 200, headers: { "Content-Type": "text/html" } }),
        },
    );
    assert.equal(channel.posts.length, 1);
    const post = channel.posts[0];
    assert.equal(post.sticker, undefined);
    assert.equal(post.unsupportedNotice, "This media is not supported in your browser");
});

test("Telegram parser ignores nested unsupported notices inside video players", async () => {
    const videosHtml = `
        <div class="tgme_channel_info_header_title">Tomoko RD</div>
        <div class="tgme_widget_message_wrap">
            <div class="tgme_widget_message text_not_supported_wrap" data-post="tomoko_channel/1995">
                <a class="tgme_widget_message_video_player js-message_video_player" href="https://t.me/tomoko_channel/1995">
                    <i class="tgme_widget_message_video_thumb" style="background-image:url('https://cdn5.telesco.pe/file/v1995.jpg')"></i>
                    <div class="tgme_widget_message_video_wrap" style="width:720px;padding-top:56.11%">
                        <video src="https://cdn5.telesco.pe/file/1995.mp4?token=abc" class="tgme_widget_message_video"></video>
                    </div>
                    <time class="message_video_duration">1:06</time>
                    <div class="message_media_not_supported_wrap">
                        <div class="message_media_not_supported">
                            <div class="message_media_not_supported_label">This media is not supported in your browser</div>
                        </div>
                    </div>
                </a>
                <div class="tgme_widget_message_text">Remembering Jun Maeda</div>
                <a class="tgme_widget_message_date"><time datetime="2026-12-08T12:35:56+00:00">12:35</time></a>
            </div>
        </div>
        <div class="tgme_widget_message_wrap">
            <div class="tgme_widget_message text_not_supported_wrap" data-post="tomoko_channel/2012">
                <a class="tgme_widget_message_video_player not_supported js-message_video_player" href="https://t.me/tomoko_channel/2012">
                    <i class="tgme_widget_message_video_thumb" style="background-image:url('https://cdn5.telesco.pe/file/v2012.jpg')"></i>
                    <div class="tgme_widget_message_video_wrap" style="width:1728px;padding-top:62.5%"></div>
                    <time class="message_video_duration">3:59</time>
                    <div class="message_media_not_supported_wrap">
                        <div class="message_media_not_supported">
                            <div class="message_media_not_supported_label">Media is too big</div>
                        </div>
                    </div>
                </a>
                <div class="tgme_widget_message_text">Big video caption</div>
                <a class="tgme_widget_message_date"><time datetime="2026-12-23T06:54:38+00:00">06:54</time></a>
            </div>
        </div>
    `;

    const channel = await fetchTelegramChannel(
        "tomoko_channel",
        { minPosts: 1 },
        {
            fetch: async () =>
                new Response(videosHtml, { status: 200, headers: { "Content-Type": "text/html" } }),
        },
    );
    assert.equal(channel.posts.length, 2);

    const playable = channel.posts.find((p) => p.id === "1995");
    assert.ok(playable?.video);
    assert.equal(playable.video.notSupported, false);
    assert.equal(playable.unsupportedNotice, undefined);

    const tooBig = channel.posts.find((p) => p.id === "2012");
    assert.ok(tooBig?.video);
    assert.equal(tooBig.video.notSupported, true);
    assert.equal(tooBig.video.duration, "3:59");
    assert.equal(tooBig.unsupportedNotice, undefined);
});
