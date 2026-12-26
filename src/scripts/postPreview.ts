import type { PostMeta, PostMetaMap } from "../utils/postMeta";

function getClientLocale(): "zh" | "en" {
    const lang = document.documentElement.lang;
    return lang === "en" ? "en" : "zh";
}

const clientUi = {
    zh: { noPreview: "暂无预览图", loading: "加载中..." },
    en: { noPreview: "No preview", loading: "Loading..." },
};

const CARD_ID = "post-preview-card";
const DEFAULT_HOVER_DELAY_MS = 500;
const DEFAULT_META_URL = `${(import.meta.env?.BASE_URL ?? "/").replace(/\/$/, "")}/posts-meta.json`;

let cachedMetaPromise: Promise<PostMetaMap | null> | null = null;
let cachedMetaUrl: string | null = null;
const imageCache = new Map<string, HTMLImageElement>();

export interface PostPreviewOptions {
    metaUrl?: string;
    fetchImpl?: typeof fetch;
    hoverDelayMs?: number;
}

export function parsePostIdFromHref(
    href: string,
    origin: string = window.location.origin,
): string | null {
    try {
        const url = new URL(href, origin);
        if (url.protocol !== "http:" && url.protocol !== "https:") return null;
        if (url.origin !== origin) return null;
        const normalized = url.pathname.replace(/^\/+|\/+$/g, "");
        if (!normalized || /\.[a-z0-9]+$/i.test(normalized)) return null;
        return normalized;
    } catch {
        return null;
    }
}

export function resolvePostMeta(
    metaMap: PostMetaMap,
    postId: string | null | undefined,
    href: string,
    origin: string = window.location.origin,
): PostMeta | null {
    const explicitId = postId?.trim().replace(/^\/+|\/+$/g, "");
    if (explicitId) {
        if (Object.hasOwn(metaMap, explicitId)) {
            return metaMap[explicitId];
        }
        if (!explicitId.includes("/") && Object.hasOwn(metaMap, `zh/${explicitId}`)) {
            return metaMap[`zh/${explicitId}`];
        }
    }

    const parsedId = parsePostIdFromHref(href, origin);
    if (!parsedId) return null;
    if (Object.hasOwn(metaMap, parsedId)) {
        return metaMap[parsedId];
    }
    if (!parsedId.includes("/") && Object.hasOwn(metaMap, `zh/${parsedId}`)) {
        return metaMap[`zh/${parsedId}`];
    }
    return null;
}

export function loadPostMeta(
    metaUrl: string = DEFAULT_META_URL,
    fetchImpl: typeof fetch = fetch,
): Promise<PostMetaMap | null> {
    if (cachedMetaPromise && cachedMetaUrl === metaUrl) {
        return cachedMetaPromise;
    }

    let failed = false;
    const clearFailedCache = () => {
        failed = true;
        if (cachedMetaPromise === promise) {
            cachedMetaPromise = null;
            cachedMetaUrl = null;
        }
    };

    const promise: Promise<PostMetaMap | null> = (async () => {
        try {
            const response = await fetchImpl(metaUrl, {
                headers: { Accept: "application/json" },
            });
            if (!response.ok) {
                clearFailedCache();
                return null;
            }
            const data = (await response.json()) as unknown;
            if (!data || typeof data !== "object" || Array.isArray(data)) {
                clearFailedCache();
                return null;
            }
            return data as PostMetaMap;
        } catch {
            clearFailedCache();
            return null;
        }
    })();

    if (!failed) {
        cachedMetaUrl = metaUrl;
        cachedMetaPromise = promise;
    }

    return promise;
}

export function resetPostPreviewState() {
    cachedMetaPromise = null;
    cachedMetaUrl = null;
    imageCache.clear();
}

function ensurePreviewCard(): HTMLElement {
    let card = document.getElementById(CARD_ID);
    if (card) return card;

    card = document.createElement("div");
    card.id = CARD_ID;
    card.className =
        "fixed z-[60] w-72 overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-lg opacity-0 pointer-events-none transition-all duration-300 ease-out";
    card.style.transform = "translateY(-8px) scale(0.96)";

    card.innerHTML = `
		<div class="h-40 w-full bg-muted-bg">
			<img id="${CARD_ID}-image" class="h-full w-full object-cover hidden" alt="" />
			<div id="${CARD_ID}-no-image" class="hidden h-full flex items-center justify-center text-xs text-muted">
				${clientUi[getClientLocale()].noPreview}
			</div>
		</div>
		<div class="space-y-2 p-4 text-sm">
			<h5 id="${CARD_ID}-title" class="font-semibold text-primary"></h5>
			<p id="${CARD_ID}-description" class="text-secondary"></p>
		</div>
	`;

    document.body.appendChild(card);
    return card;
}

function preloadImage(src: string): Promise<HTMLImageElement> {
    const cached = imageCache.get(src);
    if (cached) {
        return Promise.resolve(cached);
    }

    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            imageCache.set(src, img);
            resolve(img);
        };
        img.onerror = reject;
        img.src = src;
    });
}

function updatePreviewContent(card: HTMLElement, meta: PostMeta, isCurrent: () => boolean) {
    const imageEl = card.querySelector<HTMLImageElement>(`#${CARD_ID}-image`);
    const noImageEl = card.querySelector<HTMLDivElement>(`#${CARD_ID}-no-image`);
    const titleEl = card.querySelector<HTMLHeadingElement>(`#${CARD_ID}-title`);
    const descriptionEl = card.querySelector<HTMLParagraphElement>(`#${CARD_ID}-description`);

    if (titleEl) titleEl.textContent = meta.title ?? "";
    if (descriptionEl) descriptionEl.textContent = meta.description ?? "";

    if (meta.image && imageEl && noImageEl) {
        const imageSrc = meta.image;
        if (imageCache.has(imageSrc)) {
            imageEl.src = imageSrc;
            imageEl.alt = `Preview of ${meta.title ?? ""}`;
            imageEl.classList.remove("hidden");
            noImageEl.classList.add("hidden");
        } else {
            imageEl.classList.add("hidden");
            noImageEl.classList.remove("hidden");
            noImageEl.textContent = clientUi[getClientLocale()].loading;

            preloadImage(imageSrc)
                .then(() => {
                    if (!isCurrent()) return;
                    imageEl.src = imageSrc;
                    imageEl.alt = `Preview of ${meta.title ?? ""}`;
                    imageEl.classList.remove("hidden");
                    noImageEl.classList.add("hidden");
                })
                .catch(() => {
                    if (!isCurrent()) return;
                    noImageEl.textContent = clientUi[getClientLocale()].noPreview;
                });
        }
    } else if (imageEl && noImageEl) {
        imageEl.classList.add("hidden");
        noImageEl.classList.remove("hidden");
        noImageEl.textContent = clientUi[getClientLocale()].noPreview;
    }
}

function showCard(
    card: HTMLElement,
    event: MouseEvent | FocusEvent | null,
    anchor: HTMLAnchorElement,
) {
    card.style.opacity = "1";
    card.style.visibility = "visible";
    card.style.pointerEvents = "none";
    card.style.transform = "translateY(0) scale(1)";
    updatePosition(card, event, anchor);
}

function hideCard(card: HTMLElement) {
    card.style.opacity = "0";
    card.style.visibility = "hidden";
    card.style.pointerEvents = "none";
    card.style.transform = "translateY(-8px) scale(0.96)";
}

function updatePosition(
    card: HTMLElement,
    event: MouseEvent | FocusEvent | null,
    anchor?: HTMLAnchorElement,
) {
    const cardWidth = 300;
    const cardHeight = card.offsetHeight || 250;
    const offset = 20;

    let clientX: number;
    let clientY: number;

    if (typeof MouseEvent !== "undefined" && event instanceof MouseEvent) {
        clientX = event.clientX;
        clientY = event.clientY;
    } else if (anchor && typeof anchor.getBoundingClientRect === "function") {
        const rect = anchor.getBoundingClientRect();
        clientX = rect.right;
        clientY = rect.top + rect.height / 2;
    } else {
        return;
    }

    let x = clientX + offset;
    let y = clientY - cardHeight / 2;

    if (x + cardWidth > window.innerWidth) {
        x = clientX - cardWidth - offset;
    }

    if (y < 0) y = 10;

    if (y + cardHeight > window.innerHeight) {
        y = window.innerHeight - cardHeight - 10;
    }

    card.style.left = `${x}px`;
    card.style.top = `${y}px`;
}

function isCandidatePreviewLink(link: HTMLAnchorElement, origin: string): boolean {
    const rawHref = link.getAttribute("href") || "";
    if (!rawHref || rawHref.startsWith("#")) return false;
    if (link.closest("[data-no-preview]")) return false;
    if (link.closest(".toc")) return false;
    if (link.dataset.preview === "off") return false;
    if (link.dataset.postId?.trim()) return true;
    return parsePostIdFromHref(link.href || rawHref, origin) !== null;
}

export function initPostPreview(root: ParentNode = document, options: PostPreviewOptions = {}) {
    // 跳过移动端/触摸环境，避免在小屏设备显示预览卡片
    // Coarse pointer 通常表示触摸设备；同时也屏蔽较小视口
    const isCoarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    const isSmallViewport = window.matchMedia?.("(max-width: 1024px)").matches ?? false;
    if (isCoarse || isSmallViewport) return;

    const origin = window.location.origin;
    const links = Array.from(root.querySelectorAll<HTMLAnchorElement>("a")).filter((link) =>
        isCandidatePreviewLink(link, origin),
    );
    if (links.length === 0) return;

    const metaUrl = options.metaUrl ?? DEFAULT_META_URL;
    const fetchImpl = options.fetchImpl ?? fetch;
    const hoverDelayMs = options.hoverDelayMs ?? DEFAULT_HOVER_DELAY_MS;

    let previewCard: HTMLElement | null = null;
    let hoverTimeout: number | null = null;
    let activeSession = 0;
    let hoveredLink: HTMLAnchorElement | null = null;
    let focusedLink: HTMLAnchorElement | null = null;
    let preferredSource: "hover" | "focus" = "hover";
    let activeAnchor: HTMLAnchorElement | null = null;
    let activeEvent: MouseEvent | FocusEvent | null = null;
    let lastPointerEvent: MouseEvent | null = null;
    let isCardVisible = false;
    let sessionFailed = false;

    const isMouseEvent = (event: Event | null): event is MouseEvent =>
        event !== null && typeof MouseEvent !== "undefined" && event instanceof MouseEvent;

    const clearTimer = () => {
        if (hoverTimeout !== null) {
            window.clearTimeout(hoverTimeout);
            hoverTimeout = null;
        }
    };

    const reconcile = (triggerEvent: MouseEvent | FocusEvent | null) => {
        const nextAnchor =
            preferredSource === "focus"
                ? (focusedLink ?? hoveredLink)
                : (hoveredLink ?? focusedLink);

        if (nextAnchor === activeAnchor) {
            if (!(nextAnchor !== null && sessionFailed && triggerEvent !== null)) {
                if (
                    nextAnchor !== null &&
                    isMouseEvent(triggerEvent) &&
                    hoveredLink === nextAnchor
                ) {
                    activeEvent = triggerEvent;
                    if (previewCard && isCardVisible) {
                        updatePosition(previewCard, triggerEvent, nextAnchor);
                    }
                }
                return;
            }
        }

        clearTimer();
        activeSession += 1;
        activeAnchor = nextAnchor;
        isCardVisible = false;
        sessionFailed = false;
        if (previewCard) {
            hideCard(previewCard);
        }

        if (!nextAnchor) {
            activeEvent = null;
            return;
        }

        const session = activeSession;
        const usingHover =
            hoveredLink === nextAnchor &&
            (preferredSource === "hover" || focusedLink !== nextAnchor);
        const initialEvent = usingHover
            ? isMouseEvent(triggerEvent)
                ? triggerEvent
                : lastPointerEvent
            : triggerEvent;
        activeEvent = initialEvent;

        const postId = nextAnchor.dataset.postId;
        const href = nextAnchor.href || nextAnchor.getAttribute("href") || "";

        let delayElapsed = false;
        let resolvedMeta: PostMeta | null | undefined;

        const maybeShow = () => {
            if (session !== activeSession || !delayElapsed || !resolvedMeta) return;
            previewCard = ensurePreviewCard();
            updatePreviewContent(previewCard, resolvedMeta, () => session === activeSession);
            showCard(previewCard, activeEvent ?? initialEvent, nextAnchor);
            isCardVisible = true;
        };

        hoverTimeout = window.setTimeout(() => {
            hoverTimeout = null;
            delayElapsed = true;
            maybeShow();
        }, hoverDelayMs);

        void loadPostMeta(metaUrl, fetchImpl).then((metaMap) => {
            if (session !== activeSession) return;
            if (!metaMap) {
                sessionFailed = true;
                return;
            }
            resolvedMeta = resolvePostMeta(metaMap, postId, href, origin);
            maybeShow();
        });
    };

    const handleMouseEnter = (event: Event) => {
        const target = event.currentTarget as HTMLAnchorElement;
        hoveredLink = target;
        preferredSource = "hover";
        if (isMouseEvent(event)) {
            lastPointerEvent = event;
        }
        reconcile(event as MouseEvent);
    };

    const handleMouseLeave = (event: Event) => {
        const target = event.currentTarget as HTMLAnchorElement;
        if (hoveredLink === target) {
            hoveredLink = null;
            lastPointerEvent = null;
        }
        reconcile(null);
    };

    const handleFocus = (event: Event) => {
        const target = event.currentTarget as HTMLAnchorElement;
        focusedLink = target;
        preferredSource = "focus";
        reconcile(event as FocusEvent);
    };

    const handleBlur = (event: Event) => {
        const target = event.currentTarget as HTMLAnchorElement;
        if (focusedLink === target) {
            focusedLink = null;
        }
        reconcile(null);
    };

    const handleMove = (event: MouseEvent) => {
        if (hoveredLink !== event.currentTarget) return;
        lastPointerEvent = event;
        if (activeAnchor !== hoveredLink) return;
        activeEvent = event;
        if (previewCard && isCardVisible && activeAnchor) {
            updatePosition(previewCard, event, activeAnchor);
        }
    };

    links.forEach((link) => {
        link.addEventListener("mouseenter", handleMouseEnter);
        link.addEventListener("mouseleave", handleMouseLeave);
        link.addEventListener("focus", handleFocus);
        link.addEventListener("blur", handleBlur);
        link.addEventListener("mousemove", handleMove);
    });
}
