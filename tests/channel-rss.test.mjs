import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import test from "node:test";
import * as cheerio from "cheerio";

import { load, resolve } from "./extensionless-typescript-loader.mjs";

if (typeof nodeModule.registerHooks === "function") {
    nodeModule.registerHooks({ load, resolve });
} else {
    nodeModule.register("./extensionless-typescript-loader.mjs", import.meta.url);
}

const { GET } = await import("../src/pages/channel-rss.xml.js");

function telegramChannelHtml(messageContent) {
    return `
        <div class="tgme_channel_info_header_title">Test channel</div>
        <div class="tgme_channel_info_description">Test description</div>
        <div class="tgme_widget_message_wrap">
            <div class="tgme_widget_message" data-post="tomoko_channel/123">
                <a class="tgme_widget_message_date">
                    <time datetime="2026-07-13T00:00:00+00:00"></time>
                </a>
                <div class="tgme_widget_message_text">${messageContent}</div>
            </div>
        </div>
    `;
}

async function renderChannelRss(messageContent) {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(telegramChannelHtml(messageContent));

    try {
        const response = await GET({ site: new URL("https://example.com/") });
        assert.equal(response.status, 200);
        return response.text();
    } finally {
        globalThis.fetch = originalFetch;
    }
}

test("channel RSS description preserves comparison text", async () => {
    const xml = await renderChannelRss("2 &lt; 3 and 5 &gt; 4");

    assert.match(xml, /<description>2 &lt; 3 and 5 &gt; 4<\/description>/);
});

test("channel RSS descriptions use normalized sanitized content", async () => {
    const xml = await renderChannelRss(
        "hello<br>world <script>hidden</script><style>secret</style>Visible",
    );

    assert.match(xml, /<description>hello world Visible<\/description>/);
    assert.doesNotMatch(xml, /hidden|secret/);
});

test("channel RSS titles omit non-text elements and preserve visible text", async () => {
    const xml = await renderChannelRss(
        "<script>hidden</script><style>secret</style>Visible <strong>headline</strong>",
    );

    assert.match(xml, /<title>Visible headline<\/title>/);
    assert.doesNotMatch(xml, /hidden|secret/);
});

test("channel RSS renders clean title and content for unsupported-only and sticker-only posts", async () => {
    const webpUrl = "https://cdn5.telesco.pe/file/18b02032b6.webp?token=rss";
    const rawHtml = `
        <div class="tgme_channel_info_header_title">Tomoko RD</div>
        <div class="tgme_channel_info_description">Channel</div>
        <div class="tgme_widget_message_wrap">
            <div class="tgme_widget_message text_not_supported_wrap sticker_media" data-post="tomoko_channel/2006">
                <div class="message_media_not_supported_wrap media_not_supported_cont">
                    <div class="message_media_not_supported">
                        <div class="message_media_not_supported_label">This media is not supported in your browser</div>
                    </div>
                </div>
                <div class="tgme_widget_message_sticker_wrap media_supported_cont">
                    <i class="tgme_widget_message_sticker" style="background-image:url('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=');width:255px;" data-webp="${webpUrl}">
                        <div style="padding-top:100.39%"></div>
                    </i>
                </div>
                <a class="tgme_widget_message_date"><time datetime="2026-12-14T13:32:17+00:00">13:32</time></a>
            </div>
        </div>
        <div class="tgme_widget_message_wrap">
            <div class="tgme_widget_message text_not_supported_wrap" data-post="tomoko_channel/2015">
                <div class="message_media_not_supported_wrap">
                    <div class="message_media_not_supported">
                        <div class="message_media_not_supported_label">Please open Telegram to view this post</div>
                    </div>
                </div>
                <a class="tgme_widget_message_date"><time datetime="2026-12-26T00:08:49+00:00">00:08</time></a>
            </div>
        </div>
    `;

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(rawHtml);

    try {
        const response = await GET({ site: new URL("https://example.com/") });
        assert.equal(response.status, 200);
        const xml = await response.text();
        const $ = cheerio.load(xml, { xmlMode: true });
        const items = $("item").toArray();
        assert.equal(items.length, 2);

        assert.doesNotMatch(xml, /<title>无标题<\/title>/);
        assert.doesNotMatch(xml, /data:image\/svg\+xml/);

        const unsupportedItem = $(items[0]);
        assert.equal(unsupportedItem.find("title").text(), "此动态需在 Telegram 中查看");
        assert.equal(unsupportedItem.find("description").text(), "此动态需在 Telegram 中查看");
        assert.equal(
            unsupportedItem.find("content\\:encoded").text(),
            "<p>此动态需在 Telegram 中查看</p>",
        );

        const stickerItem = $(items[1]);
        assert.equal(stickerItem.find("title").text(), "贴纸");
        assert.equal(stickerItem.find("description").text(), "贴纸");
        const stickerContent = cheerio.load(
            stickerItem.find("content\\:encoded").text(),
            null,
            false,
        );
        assert.equal(
            stickerContent("img").attr("src"),
            `/api/image-proxy?url=${encodeURIComponent(webpUrl)}`,
        );
        assert.equal(stickerContent("img").attr("alt"), "贴纸");
    } finally {
        globalThis.fetch = originalFetch;
    }
});
