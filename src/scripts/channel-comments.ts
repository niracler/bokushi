import type { TelegramDiscussion, TelegramDiscussionComment } from "../utils/telegram-discussion";

const POST_ID_RE = /^[1-9]\d{0,9}$/;
const COUNT_BATCH_SIZE = 8;
const COUNT_DEBOUNCE_MS = 120;
const ALLOWED_COMMENT_TAGS = new Set([
    "P",
    "BR",
    "A",
    "B",
    "STRONG",
    "I",
    "EM",
    "U",
    "S",
    "DEL",
    "CODE",
    "PRE",
    "BLOCKQUOTE",
    "SPAN",
]);
const SANITIZER_ELEMENTS = [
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
];

interface ElementWithSetHTML extends HTMLElement {
    setHTML?: (
        input: string,
        options?: { sanitizer?: { elements?: string[]; attributes?: string[] } },
    ) => void;
}

const discussionCache = new Map<string, TelegramDiscussion>();
const inFlightRequests = new Map<string, Promise<TelegramDiscussion>>();
let initialized = false;

function isSafeHttpsUrl(raw: string | undefined): raw is string {
    if (!raw) return false;
    try {
        return new URL(raw).protocol === "https:";
    } catch {
        return false;
    }
}

function isSafeHttpOrHttpsUrl(raw: string | undefined): raw is string {
    if (!raw) return false;
    try {
        const { protocol } = new URL(raw);
        return protocol === "http:" || protocol === "https:";
    } catch {
        return false;
    }
}

function isSafeProxyImageUrl(raw: string | undefined): raw is string {
    return typeof raw === "string" && raw.startsWith("/api/image-proxy?");
}

function formatCommentTime(iso: string, now = new Date()): string {
    const instant = new Date(iso);
    if (Number.isNaN(instant.getTime())) return "";

    const formatter = new Intl.DateTimeFormat("en-GB", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
    });

    const toParts = (date: Date) =>
        Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
    const target = toParts(instant);
    const current = toParts(now);

    const dateLabel =
        target.year === current.year
            ? `${target.month}·${target.day}`
            : `${target.year}·${target.month}·${target.day}`;
    return `${dateLabel} ${target.hour}:${target.minute}`;
}

function cloneAllowedNodes(source: Node, target: Node): void {
    for (const child of Array.from(source.childNodes)) {
        if (child.nodeType === Node.TEXT_NODE) {
            target.appendChild(document.createTextNode(child.textContent ?? ""));
            continue;
        }
        if (child.nodeType !== Node.ELEMENT_NODE) continue;
        const el = child as HTMLElement;
        const tag = el.tagName.toUpperCase();
        if (!ALLOWED_COMMENT_TAGS.has(tag)) continue;

        if (tag === "A") {
            const href = el.getAttribute("href")?.trim();
            if (!isSafeHttpOrHttpsUrl(href)) {
                const span = document.createElement("span");
                cloneAllowedNodes(el, span);
                target.appendChild(span);
                continue;
            }
            const anchor = document.createElement("a");
            anchor.href = href;
            anchor.target = "_blank";
            anchor.rel = "noopener noreferrer";
            cloneAllowedNodes(el, anchor);
            target.appendChild(anchor);
            continue;
        }

        const cleanEl = document.createElement(tag.toLowerCase());
        if (tag === "SPAN" && el.classList.contains("emoji")) {
            cleanEl.className = "emoji";
        }
        cloneAllowedNodes(el, cleanEl);
        target.appendChild(cleanEl);
    }
}

function renderSanitizedCommentHtml(container: HTMLElement, html: string): void {
    const target = container as ElementWithSetHTML;
    if (typeof target.setHTML === "function") {
        target.setHTML(html, {
            sanitizer: {
                elements: SANITIZER_ELEMENTS,
                attributes: ["href", "target", "rel", "class"],
            },
        });
        for (const anchor of container.querySelectorAll<HTMLAnchorElement>("a")) {
            const href = anchor.getAttribute("href")?.trim();
            if (!isSafeHttpOrHttpsUrl(href)) {
                const span = document.createElement("span");
                span.append(...Array.from(anchor.childNodes));
                anchor.replaceWith(span);
                continue;
            }
            anchor.href = href;
            anchor.target = "_blank";
            anchor.rel = "noopener noreferrer";
        }
        for (const span of container.querySelectorAll<HTMLSpanElement>("span[class]")) {
            if (span.classList.contains("emoji")) {
                span.className = "emoji";
            } else {
                span.removeAttribute("class");
            }
        }
        return;
    }

    const template = document.createElement("template");
    template.innerHTML = html;
    const fragment = document.createDocumentFragment();
    cloneAllowedNodes(template.content, fragment);
    container.replaceChildren(fragment);
}

function updateToggleButtonCount(button: HTMLButtonElement, count: number): void {
    const label = button.querySelector<HTMLElement>("[data-channel-comments-label]");
    if (!label) return;

    if (count > 0) {
        label.textContent = String(count);
        button.dataset.hasComments = "true";
        button.setAttribute("aria-label", `${count} 条评论`);
    } else {
        label.textContent = "评论";
        delete button.dataset.hasComments;
        button.removeAttribute("aria-label");
    }
}

function createExternalLink(href: string, className: string, text?: string): HTMLAnchorElement {
    const link = document.createElement("a");
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.className = className;
    if (text !== undefined) link.textContent = text;
    return link;
}

function createPlayIconSvg(): SVGSVGElement {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "currentColor");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", "M8 5.14v14l11-7-11-7z");
    svg.appendChild(path);
    return svg;
}

function renderCommentItem(
    comment: TelegramDiscussionComment,
    fallbackPostUrl: string,
): HTMLLIElement {
    const item = document.createElement("li");
    item.className = "tg-comment";

    const avatar = document.createElement("div");
    avatar.className = "tg-comment__avatar";
    avatar.setAttribute("aria-hidden", "true");

    const fallbackInitial = comment.authorInitial || "?";
    if (isSafeProxyImageUrl(comment.avatarUrl)) {
        const img = document.createElement("img");
        img.className = "tg-comment__avatar-img";
        img.src = comment.avatarUrl;
        img.alt = "";
        img.loading = "lazy";
        img.addEventListener(
            "error",
            () => {
                avatar.replaceChildren(document.createTextNode(fallbackInitial));
            },
            { once: true },
        );
        avatar.appendChild(img);
    } else {
        avatar.textContent = fallbackInitial;
    }

    const body = document.createElement("div");
    body.className = "tg-comment__body";

    const meta = document.createElement("div");
    meta.className = "tg-comment__meta";

    const authorEl = isSafeHttpsUrl(comment.authorUrl)
        ? createExternalLink(
              comment.authorUrl,
              "tg-comment__author tg-comment__author--link",
              comment.author,
          )
        : Object.assign(document.createElement("span"), {
              className: "tg-comment__author",
              textContent: comment.author,
          });
    meta.appendChild(authorEl);

    const safeCommentUrl = isSafeHttpsUrl(comment.commentUrl)
        ? comment.commentUrl
        : fallbackPostUrl;

    if (comment.datetime) {
        const formatted = formatCommentTime(comment.datetime);
        if (formatted) {
            const timeEl = document.createElement("time");
            timeEl.dateTime = comment.datetime;
            timeEl.textContent = formatted;
            if (isSafeHttpsUrl(safeCommentUrl)) {
                const timeLink = createExternalLink(safeCommentUrl, "tg-comment__time");
                timeLink.appendChild(timeEl);
                meta.appendChild(timeLink);
            } else {
                timeEl.className = "tg-comment__time";
                meta.appendChild(timeEl);
            }
        }
    } else if (isSafeHttpsUrl(safeCommentUrl)) {
        meta.appendChild(createExternalLink(safeCommentUrl, "tg-comment__time", "↗"));
    }

    body.appendChild(meta);

    if (comment.replyTo && (comment.replyTo.author || comment.replyTo.text)) {
        const replyBox = document.createElement("div");
        replyBox.className = "tg-comment__reply";
        if (comment.replyTo.author) {
            const replyAuthor = document.createElement("div");
            replyAuthor.className = "tg-comment__reply-author";
            replyAuthor.textContent = comment.replyTo.author;
            replyBox.appendChild(replyAuthor);
        }
        if (comment.replyTo.text) {
            const replyText = document.createElement("div");
            replyText.className = "tg-comment__reply-text";
            replyText.textContent = comment.replyTo.text;
            replyBox.appendChild(replyText);
        }
        body.appendChild(replyBox);
    }

    if (comment.textHtml) {
        const textEl = document.createElement("div");
        textEl.className = "tg-comment__text";
        renderSanitizedCommentHtml(textEl, comment.textHtml);
        body.appendChild(textEl);
    }

    const safePhotos = (comment.photos ?? []).filter(isSafeProxyImageUrl);
    const hasVideoThumb = isSafeProxyImageUrl(comment.videoThumbUrl);
    const hasSticker = isSafeProxyImageUrl(comment.stickerUrl);

    if (safePhotos.length > 0 || hasVideoThumb || hasSticker) {
        const media = document.createElement("div");
        media.className = "tg-comment__media";

        for (const photoUrl of safePhotos) {
            const img = document.createElement("img");
            img.className = "tg-comment__photo";
            img.src = photoUrl;
            img.alt = "评论图片";
            img.loading = "lazy";
            if (isSafeHttpsUrl(safeCommentUrl)) {
                const link = createExternalLink(safeCommentUrl, "tg-comment__media-link");
                link.appendChild(img);
                media.appendChild(link);
            } else {
                media.appendChild(img);
            }
        }

        if (hasVideoThumb && comment.videoThumbUrl) {
            const videoWrapper = isSafeHttpsUrl(safeCommentUrl)
                ? createExternalLink(safeCommentUrl, "tg-comment__video")
                : Object.assign(document.createElement("div"), { className: "tg-comment__video" });
            if (videoWrapper instanceof HTMLAnchorElement) {
                videoWrapper.setAttribute("aria-label", "查看原评论视频");
            }
            const img = document.createElement("img");
            img.className = "tg-comment__video-thumb";
            img.src = comment.videoThumbUrl;
            img.alt = "查看原评论视频";
            img.loading = "lazy";
            const badge = document.createElement("span");
            badge.className = "tg-comment__video-play";
            badge.setAttribute("aria-hidden", "true");
            badge.appendChild(createPlayIconSvg());
            videoWrapper.append(img, badge);
            media.appendChild(videoWrapper);
        }

        if (hasSticker && comment.stickerUrl) {
            const img = document.createElement("img");
            img.className = "tg-comment__sticker";
            img.src = comment.stickerUrl;
            img.alt = "贴纸";
            img.loading = "lazy";
            media.appendChild(img);
        }

        body.appendChild(media);
    }

    if (comment.reactions && comment.reactions.length > 0) {
        const reactionsWrap = document.createElement("div");
        reactionsWrap.className = "tg-comment__reactions";
        for (const reaction of comment.reactions) {
            const pill = document.createElement("span");
            pill.className = "tg-comment__reaction";
            const emoji = document.createElement("span");
            emoji.className = "tg-comment__reaction-emoji";
            emoji.textContent = reaction.emoji;
            const count = document.createElement("span");
            count.className = "tg-comment__reaction-count";
            count.textContent = reaction.count;
            pill.append(emoji, count);
            reactionsWrap.appendChild(pill);
        }
        body.appendChild(reactionsWrap);
    }

    item.append(avatar, body);
    return item;
}

function createDrawerFooter(
    postUrl: string,
    hasMore: boolean,
    shownCount: number,
    totalCount: number,
): HTMLElement {
    const footer = document.createElement("div");
    footer.className = "tg-comments__footer";

    if (hasMore) {
        const hint = document.createElement("span");
        hint.className = "tg-comments__more";
        hint.textContent = `仅显示最近 ${shownCount} 条，共 ${totalCount} 条评论`;
        footer.appendChild(hint);
    }

    if (isSafeHttpsUrl(postUrl)) {
        const cta = createExternalLink(
            postUrl,
            "tg-comments__cta focus-accent",
            "前往 Telegram 参与讨论 ↗",
        );
        footer.appendChild(cta);
    }

    return footer;
}

function renderLoading(panel: HTMLElement): void {
    panel.dataset.state = "loading";
    panel.setAttribute("aria-busy", "true");
    const status = document.createElement("div");
    status.className = "tg-comments__state";
    status.textContent = "正在加载评论…";
    panel.replaceChildren(status);
}

function renderError(panel: HTMLElement, postId: string, postUrl: string): void {
    panel.dataset.state = "error";
    panel.removeAttribute("aria-busy");

    const box = document.createElement("div");
    box.className = "tg-comments__state tg-comments__state--error";
    box.setAttribute("role", "alert");

    const text = document.createElement("span");
    text.textContent = "评论加载失败";

    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "tg-comments__retry focus-accent";
    retryBtn.dataset.channelCommentsRetry = postId;
    retryBtn.textContent = "重试";

    box.append(text, retryBtn);
    panel.replaceChildren(box, createDrawerFooter(postUrl, false, 0, 0));
}

function renderDiscussion(
    panel: HTMLElement,
    discussion: TelegramDiscussion,
    fallbackPostUrl: string,
): void {
    panel.dataset.state = "loaded";
    panel.removeAttribute("aria-busy");

    const postUrl = isSafeHttpsUrl(discussion.postUrl) ? discussion.postUrl : fallbackPostUrl;
    const nodes: Node[] = [];

    if (!discussion.discussionEnabled) {
        const empty = document.createElement("div");
        empty.className = "tg-comments__state";
        empty.textContent = "此动态暂未开启评论";
        nodes.push(empty);
    } else if (discussion.comments.length === 0) {
        const empty = document.createElement("div");
        empty.className = "tg-comments__state";
        empty.textContent = "暂无评论";
        nodes.push(empty);
    } else {
        const list = document.createElement("ol");
        list.className = "tg-comments__list";
        list.setAttribute("role", "list");
        for (const comment of discussion.comments) {
            list.appendChild(renderCommentItem(comment, postUrl));
        }
        nodes.push(list);
    }

    nodes.push(
        createDrawerFooter(
            postUrl,
            discussion.hasMore,
            discussion.comments.length,
            discussion.totalCount,
        ),
    );
    panel.replaceChildren(...nodes);
}

async function fetchDiscussion(postId: string, forceRefresh = false): Promise<TelegramDiscussion> {
    if (!forceRefresh) {
        const cached = discussionCache.get(postId);
        if (cached) return cached;
        const inFlight = inFlightRequests.get(postId);
        if (inFlight) return inFlight;
    }

    const request = fetch(`/api/channel-comments?post=${encodeURIComponent(postId)}`, {
        headers: { Accept: "application/json" },
    }).then(async (response) => {
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        const data = (await response.json()) as TelegramDiscussion;
        discussionCache.set(postId, data);
        return data;
    });

    inFlightRequests.set(postId, request);
    try {
        return await request;
    } finally {
        if (inFlightRequests.get(postId) === request) {
            inFlightRequests.delete(postId);
        }
    }
}

async function loadPanel(
    postId: string,
    panel: HTMLElement,
    toggleBtn: HTMLButtonElement | null,
    forceRefresh = false,
): Promise<void> {
    const fallbackPostUrl = panel.dataset.postUrl ?? "";
    const cached = !forceRefresh ? discussionCache.get(postId) : undefined;
    if (cached) {
        renderDiscussion(panel, cached, fallbackPostUrl);
        if (toggleBtn && cached.discussionEnabled) {
            updateToggleButtonCount(toggleBtn, cached.totalCount);
        }
        return;
    }

    renderLoading(panel);
    try {
        const discussion = await fetchDiscussion(postId, forceRefresh);
        renderDiscussion(panel, discussion, fallbackPostUrl);
        if (toggleBtn && discussion.discussionEnabled) {
            updateToggleButtonCount(toggleBtn, discussion.totalCount);
        }
    } catch {
        renderError(panel, postId, fallbackPostUrl);
    }
}

export function initChannelComments(): void {
    if (initialized) return;
    const toggleButtons = Array.from(
        document.querySelectorAll<HTMLButtonElement>("[data-channel-comments-toggle]"),
    );
    if (toggleButtons.length === 0) return;
    initialized = true;

    const buttonById = new Map<string, HTMLButtonElement>();
    for (const button of toggleButtons) {
        const id = button.dataset.channelCommentsToggle;
        if (id && POST_ID_RE.test(id)) {
            buttonById.set(id, button);
        }
    }

    const hydratedIds = new Set<string>();
    const pendingIds = new Set<string>();
    let flushTimer: ReturnType<typeof setTimeout> | null = null;

    const fetchCountsChunk = async (ids: string[]): Promise<void> => {
        try {
            const response = await fetch(
                `/api/channel-comments?counts=${encodeURIComponent(ids.join(","))}`,
                { headers: { Accept: "application/json" } },
            );
            if (!response.ok) return;
            const payload = (await response.json()) as { counts?: Record<string, number> };
            const counts = payload.counts;
            if (!counts || typeof counts !== "object") return;
            for (const [id, count] of Object.entries(counts)) {
                if (discussionCache.has(id)) continue;
                if (typeof count !== "number" || !Number.isFinite(count) || count < 0) continue;
                const button = buttonById.get(id);
                if (button) updateToggleButtonCount(button, count);
            }
        } catch {
            // Leave buttons in their calm default state when count hydration fails.
        }
    };

    const flushPendingCounts = (): void => {
        flushTimer = null;
        if (pendingIds.size === 0) return;
        const ids = Array.from(pendingIds);
        pendingIds.clear();
        for (let i = 0; i < ids.length; i += COUNT_BATCH_SIZE) {
            void fetchCountsChunk(ids.slice(i, i + COUNT_BATCH_SIZE));
        }
    };

    const scheduleCountHydration = (postId: string): void => {
        if (hydratedIds.has(postId)) return;
        hydratedIds.add(postId);
        pendingIds.add(postId);
        if (flushTimer !== null) clearTimeout(flushTimer);
        flushTimer = setTimeout(flushPendingCounts, COUNT_DEBOUNCE_MS);
    };

    if ("IntersectionObserver" in window) {
        const observer = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    if (!entry.isIntersecting) continue;
                    const button = entry.target as HTMLButtonElement;
                    observer.unobserve(button);
                    const postId = button.dataset.channelCommentsToggle;
                    if (postId && POST_ID_RE.test(postId)) {
                        scheduleCountHydration(postId);
                    }
                }
            },
            { rootMargin: "240px 0px" },
        );
        for (const button of buttonById.values()) {
            observer.observe(button);
        }
    } else {
        for (const postId of buttonById.keys()) {
            scheduleCountHydration(postId);
        }
    }

    document.addEventListener("click", (event) => {
        const target = event.target as HTMLElement | null;
        if (!target) return;

        const retryBtn = target.closest<HTMLButtonElement>("[data-channel-comments-retry]");
        if (retryBtn) {
            const postId = retryBtn.dataset.channelCommentsRetry;
            if (!postId || !POST_ID_RE.test(postId)) return;
            const panel = document.querySelector<HTMLElement>(
                `[data-channel-comments-panel="${postId}"]`,
            );
            if (!panel) return;
            void loadPanel(postId, panel, buttonById.get(postId) ?? null, true);
            return;
        }

        const toggleBtn = target.closest<HTMLButtonElement>("[data-channel-comments-toggle]");
        if (!toggleBtn) return;

        const postId = toggleBtn.dataset.channelCommentsToggle;
        if (!postId || !POST_ID_RE.test(postId)) return;
        const panel = document.querySelector<HTMLElement>(
            `[data-channel-comments-panel="${postId}"]`,
        );
        if (!panel) return;

        const willOpen = panel.hidden;
        panel.hidden = !willOpen;
        toggleBtn.setAttribute("aria-expanded", String(willOpen));

        if (willOpen && panel.dataset.state !== "loaded" && panel.dataset.state !== "loading") {
            void loadPanel(postId, panel, toggleBtn, false);
        }
    });
}
