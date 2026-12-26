import * as cheerio from "cheerio";
import sanitizeHtml from "sanitize-html";

export const POST_ID_RE = /^[1-9]\d{0,9}$/;
const CHANNEL_RE = /^[a-zA-Z0-9_]{2,64}$/;
const DEFAULT_COMMENTS_LIMIT = 30;
const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_COUNT_TIMEOUT_MS = 6_000;
const FETCH_USER_AGENT = "Mozilla/5.0 (compatible; Cloudflare)";

export interface TelegramDiscussionReaction {
    emoji: string;
    count: string;
}

export interface TelegramDiscussionReply {
    author?: string;
    text?: string;
}

export interface TelegramDiscussionComment {
    id: string;
    author: string;
    authorInitial: string;
    authorUrl?: string;
    avatarUrl?: string;
    datetime?: string;
    commentUrl: string;
    replyTo?: TelegramDiscussionReply;
    textHtml: string;
    photos?: string[];
    videoThumbUrl?: string;
    stickerUrl?: string;
    reactions?: TelegramDiscussionReaction[];
}

export interface TelegramDiscussion {
    postId: string;
    postUrl: string;
    totalCount: number;
    comments: TelegramDiscussionComment[];
    hasMore: boolean;
    discussionEnabled: boolean;
}

export interface FetchTelegramDiscussionOptions {
    limit?: number;
    fetch?: typeof fetch;
    timeoutMs?: number;
}

function isHttpOrHttpsUrl(raw: string): string | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
            return parsed.toString();
        }
    } catch {
        return null;
    }
    return null;
}

function isHttpsUrl(raw: string): boolean {
    const trimmed = raw.trim();
    if (!trimmed.startsWith("https://")) return false;
    try {
        return new URL(trimmed).protocol === "https:";
    } catch {
        return false;
    }
}

function parseTelegramProfileUrl(raw: string | undefined): string | undefined {
    const trimmed = raw?.trim();
    if (!trimmed?.startsWith("https://t.me/")) return undefined;
    try {
        const parsed = new URL(trimmed);
        if (
            parsed.protocol === "https:" &&
            parsed.hostname === "t.me" &&
            parsed.pathname.length > 1 &&
            !parsed.pathname.startsWith("//")
        ) {
            return parsed.toString();
        }
    } catch {
        return undefined;
    }
    return undefined;
}

function proxyImageUrl(rawUrl: string): string {
    return `/api/image-proxy?url=${encodeURIComponent(rawUrl)}`;
}

function extractHttpsBgUrl(style: string | undefined): string | undefined {
    if (!style) return undefined;
    const match = style.match(/url\(\s*['"]?([^'")\s]+)['"]?\s*\)/i);
    const candidate = match?.[1]?.trim();
    if (!candidate || !isHttpsUrl(candidate)) return undefined;
    return candidate;
}

function firstCharacter(text: string): string {
    const trimmed = text.trim();
    if (!trimmed) return "";
    return Array.from(trimmed)[0] ?? "";
}

const DISCUSSION_SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
    allowedTags: [
        "p",
        "br",
        "a",
        "b",
        "strong",
        "i",
        "em",
        "u",
        "s",
        "del",
        "code",
        "pre",
        "blockquote",
        "span",
    ],
    allowedAttributes: {
        a: ["href", "target", "rel"],
        span: ["class"],
    },
    allowedClasses: {
        span: ["emoji"],
    },
    allowedSchemes: ["http", "https"],
    allowedSchemesByTag: {
        a: ["http", "https"],
    },
    allowProtocolRelative: false,
    transformTags: {
        a: (_tagName, attribs): sanitizeHtml.Tag => {
            const safeHref = attribs.href ? isHttpOrHttpsUrl(attribs.href) : null;
            if (!safeHref) {
                return { tagName: "span", attribs: {} };
            }
            return {
                tagName: "a",
                attribs: {
                    href: safeHref,
                    target: "_blank",
                    rel: "noopener noreferrer",
                },
            };
        },
    },
};

function parseHeaderCommentCount(text: string): number | null {
    const match = text.trim().match(/^([\d,\s]+)\s+comments?$/i);
    if (!match) return null;
    const digits = match[1].replace(/[,\s]/g, "");
    if (!/^\d+$/.test(digits)) return null;
    return Number.parseInt(digits, 10);
}

/**
 * Fast regex extraction of the discussion comment count without building a DOM tree.
 * Prefers `TWidgetDiscussion.init({"comments_cnt": N, ...})` inside `<script>` tags,
 * falling back to `.tgme_post_discussion_header .js-header` `"N comment(s)"`.
 */
export function parseTelegramDiscussionCount(html: string): number | null {
    if (/class=["'][^"']*\btgme_widget_message_error\b/i.test(html)) {
        return null;
    }

    const scriptRe = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
    let hasScriptTags = false;
    let scriptCount: number | null = null;
    for (const match of html.matchAll(scriptRe)) {
        hasScriptTags = true;
        const body = match[1];
        for (const initMatch of body.matchAll(/TWidgetDiscussion\.init\(\s*(\{[\s\S]*?\})\s*\)/g)) {
            const countMatch = initMatch[1].match(/"comments_cnt"\s*:\s*(\d+)/);
            if (countMatch) {
                scriptCount = Number.parseInt(countMatch[1], 10);
            }
        }
    }
    if (scriptCount !== null && Number.isFinite(scriptCount)) {
        return scriptCount;
    }

    if (!hasScriptTags) {
        const inlineMatch = html.match(
            /TWidgetDiscussion\.init\(\s*\{[^}]*"comments_cnt"\s*:\s*(\d+)/,
        );
        if (inlineMatch) {
            return Number.parseInt(inlineMatch[1], 10);
        }
    }

    const headerMatch = html.match(
        /class=["'][^"']*\bjs-header\b[^"']*["'][^>]*>\s*([\d,\s]+)\s+comments?\s*</i,
    );
    if (headerMatch) {
        const digits = headerMatch[1].replace(/[,\s]/g, "");
        if (/^\d+$/.test(digits)) {
            return Number.parseInt(digits, 10);
        }
    }

    return null;
}

/**
 * Parse a Telegram embed discussion page (`?embed=1&discussion=1`) into structured data.
 */
export function parseTelegramDiscussionHtml(
    html: string,
    channel: string,
    postId: string,
): TelegramDiscussion {
    const postUrl = `https://t.me/${channel}/${postId}`;
    const $ = cheerio.load(html);

    const hasError = $(".tgme_widget_message_error").length > 0;
    const $discussion = $(".tgme_post_discussion");
    const unavailableNotice = $discussion.find(".tme_no_messages_found").text().trim();
    const isUnavailable =
        $discussion.hasClass("tgme_widget_messages_helper") &&
        /not available/i.test(unavailableNotice);
    const discussionEnabled = !hasError && $discussion.length > 0 && !isUnavailable;

    if (!discussionEnabled) {
        return {
            postId,
            postUrl,
            totalCount: 0,
            comments: [],
            hasMore: false,
            discussionEnabled: false,
        };
    }

    const comments: TelegramDiscussionComment[] = [];

    $discussion.find(".tgme_widget_message[data-post-id]").each((_, element) => {
        const $message = $(element).clone();
        const id = ($message.attr("data-post-id") || "").trim();
        if (!POST_ID_RE.test(id)) return;

        // Telegram embeds a hidden .js-reply_tpl template inside every comment for its own
        // reply UI. Remove it before extracting author, reply quotes, text, or media.
        $message.find(".tgme_widget_message_reply_template, .js-reply_tpl").remove();

        const $bubble = $message.find(".tgme_widget_message_bubble").first();
        const $scope = $bubble.length ? $bubble : $message;

        const $authorWrap = $scope
            .find(".tgme_widget_message_author")
            .filter((__, el) => $(el).closest(".tgme_widget_message_reply").length === 0)
            .first();
        const $authorName = $authorWrap.find(".tgme_widget_message_author_name").first();
        const rawAuthor = $authorName.text().trim();
        const author = rawAuthor || "匿名用户";

        const authorUrl =
            parseTelegramProfileUrl($authorName.attr("href")) ??
            parseTelegramProfileUrl(
                $message.find(".tgme_widget_message_user a[href]").first().attr("href"),
            );

        const $userPhoto = $message.find(".tgme_widget_message_user_photo").first();
        const dataContent = ($userPhoto.attr("data-content") || "").trim();
        const authorInitial = (dataContent || firstCharacter(author) || "?").slice(0, 2);

        const rawAvatarSrc = ($userPhoto.find("img").first().attr("src") || "").trim();
        const avatarUrl = isHttpsUrl(rawAvatarSrc) ? proxyImageUrl(rawAvatarSrc) : undefined;

        const datetime =
            $scope.find(".tgme_widget_message_date time").first().attr("datetime")?.trim() ||
            undefined;
        const commentUrl = `https://t.me/${channel}/${postId}?comment=${id}`;

        let replyTo: TelegramDiscussionReply | undefined;
        const $reply = $scope.find(".tgme_widget_message_reply").first();
        if ($reply.length) {
            const replyAuthor = $reply
                .find(".tgme_widget_message_author_name")
                .first()
                .text()
                .trim();
            const replyText = $reply
                .find(".tgme_widget_message_metatext, .tgme_widget_message_text")
                .first()
                .text()
                .trim();
            if (replyAuthor || replyText) {
                replyTo = {
                    ...(replyAuthor && { author: replyAuthor }),
                    ...(replyText && { text: replyText }),
                };
            }
        }

        const $text = $scope
            .find(".tgme_widget_message_text")
            .filter((__, el) => {
                const $el = $(el);
                if ($el.closest(".tgme_widget_message_reply").length > 0) return false;
                if ($el.hasClass("js-message_reply_text")) return false;
                if ($el.find(".tgme_widget_message_text").length > 0) return false;
                return true;
            })
            .first();

        const $content = $text.clone();
        $content.find(".emoji, tg-emoji").each((__, el) => {
            const $el = $(el);
            const emojiText = $el.text();
            if (emojiText) {
                $el.replaceWith($('<span class="emoji"></span>').text(emojiText));
            } else {
                $el.remove();
            }
        });
        $content.find("a").removeAttr("onclick");

        const textHtml = sanitizeHtml($content.html() || "", DISCUSSION_SANITIZE_OPTIONS).trim();

        const photos: string[] = [];
        $scope
            .find(".tgme_widget_message_photo_wrap")
            .filter((__, el) => $(el).closest(".tgme_widget_message_reply").length === 0)
            .each((__, el) => {
                const rawUrl = extractHttpsBgUrl($(el).attr("style"));
                if (rawUrl) photos.push(proxyImageUrl(rawUrl));
            });

        let videoThumbUrl: string | undefined;
        const $videoPlayer = $scope
            .find(".tgme_widget_message_video_player")
            .filter((__, el) => $(el).closest(".tgme_widget_message_reply").length === 0)
            .first();
        if ($videoPlayer.length) {
            const rawThumb =
                extractHttpsBgUrl(
                    $videoPlayer.find(".tgme_widget_message_video_thumb").first().attr("style"),
                ) ?? extractHttpsBgUrl($videoPlayer.attr("style"));
            if (rawThumb) {
                videoThumbUrl = proxyImageUrl(rawThumb);
            }
        }

        let stickerUrl: string | undefined;
        const $sticker = $scope
            .find(".tgme_widget_message_sticker")
            .filter((__, el) => $(el).closest(".tgme_widget_message_reply").length === 0)
            .first();
        if ($sticker.length) {
            const dataWebp = ($sticker.attr("data-webp") || "").trim();
            const rawSticker = isHttpsUrl(dataWebp)
                ? dataWebp
                : extractHttpsBgUrl($sticker.attr("style"));
            if (rawSticker) {
                stickerUrl = proxyImageUrl(rawSticker);
            }
        }

        const reactions: TelegramDiscussionReaction[] = [];
        $scope.find(".tgme_widget_message_reactions .tgme_reaction").each((__, el) => {
            const $reaction = $(el).clone();
            const emojiText =
                $reaction.find(".emoji").text().trim() ||
                ($reaction.find("tg-emoji").length ? "✨" : "");
            $reaction.find(".emoji, tg-emoji").remove();
            const count = $reaction.text().trim();
            if (emojiText && count) {
                reactions.push({ emoji: emojiText, count });
            }
        });

        comments.push({
            id,
            author,
            authorInitial,
            ...(authorUrl && { authorUrl }),
            ...(avatarUrl && { avatarUrl }),
            ...(datetime && { datetime }),
            commentUrl,
            ...(replyTo && { replyTo }),
            textHtml,
            ...(photos.length > 0 && { photos }),
            ...(videoThumbUrl && { videoThumbUrl }),
            ...(stickerUrl && { stickerUrl }),
            ...(reactions.length > 0 && { reactions }),
        });
    });

    const scriptOrFastCount = parseTelegramDiscussionCount(html);
    const headerCount = parseHeaderCommentCount(
        $(".tgme_post_discussion_header .js-header").first().text(),
    );
    const parsedCount = scriptOrFastCount ?? headerCount;
    const totalCount =
        parsedCount !== null ? Math.max(parsedCount, comments.length) : comments.length;

    return {
        postId,
        postUrl,
        totalCount,
        comments,
        hasMore: totalCount > comments.length,
        discussionEnabled: true,
    };
}

function validateChannelAndPostId(channel: string, postId: string): void {
    if (!CHANNEL_RE.test(channel)) {
        throw new Error(`Invalid Telegram channel: ${channel}`);
    }
    if (!POST_ID_RE.test(postId)) {
        throw new Error(`Invalid Telegram post id: ${postId}`);
    }
}

async function fetchDiscussionHtml(
    channel: string,
    postId: string,
    limit: number,
    fetcher: typeof fetch,
    timeoutMs: number,
): Promise<string> {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const url = `https://t.me/${channel}/${postId}?embed=1&discussion=1&comments_limit=${safeLimit}`;
    const response = await fetcher(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
            "User-Agent": FETCH_USER_AGENT,
        },
    });
    if (!response.ok || (response.status >= 300 && response.status < 400)) {
        throw new Error(`Telegram discussion returned ${response.status}`);
    }
    return response.text();
}

export async function fetchTelegramDiscussion(
    channel: string,
    postId: string,
    options?: FetchTelegramDiscussionOptions,
): Promise<TelegramDiscussion> {
    validateChannelAndPostId(channel, postId);
    const html = await fetchDiscussionHtml(
        channel,
        postId,
        options?.limit ?? DEFAULT_COMMENTS_LIMIT,
        options?.fetch ?? fetch,
        options?.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    );
    return parseTelegramDiscussionHtml(html, channel, postId);
}

export async function fetchTelegramDiscussionCount(
    channel: string,
    postId: string,
    options?: Omit<FetchTelegramDiscussionOptions, "limit">,
): Promise<number | null> {
    validateChannelAndPostId(channel, postId);
    const html = await fetchDiscussionHtml(
        channel,
        postId,
        1,
        options?.fetch ?? fetch,
        options?.timeoutMs ?? DEFAULT_COUNT_TIMEOUT_MS,
    );
    return parseTelegramDiscussionCount(html);
}
