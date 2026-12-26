import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import { load, resolve } from "./extensionless-typescript-loader.mjs";

if (typeof nodeModule.registerHooks === "function") {
    nodeModule.registerHooks({ load, resolve });
} else {
    nodeModule.register("./extensionless-typescript-loader.mjs", import.meta.url);
}

const { DEFAULT_POST_SOCIAL_IMAGE } = await import("../src/consts.ts");
const { buildPostMetaMap } = await import("../src/utils/postMeta.ts");
const {
    initPostPreview,
    loadPostMeta,
    parsePostIdFromHref,
    resetPostPreviewState,
    resolvePostMeta,
} = await import("../src/scripts/postPreview.ts");

function createFakeClassList(initial = []) {
    const set = new Set(initial);
    return {
        add: (...names) => {
            for (const n of names) set.add(n);
        },
        remove: (...names) => {
            for (const n of names) set.delete(n);
        },
        contains: (name) => set.has(name),
    };
}

function createFakeElement(tagName, attrs = {}) {
    const listeners = new Map();
    const element = {
        tagName: tagName.toUpperCase(),
        id: attrs.id ?? "",
        className: attrs.className ?? "",
        classList: createFakeClassList(),
        dataset: { ...(attrs.dataset ?? {}) },
        style: {},
        textContent: "",
        src: "",
        alt: "",
        offsetHeight: 240,
        _attrs: { ...(attrs.attrs ?? {}) },
        _closestMatches: new Set(attrs.closestMatches ?? []),
        _childrenById: new Map(),
        href: attrs.href ?? "",
        getAttribute(name) {
            return this._attrs[name] ?? (name === "href" ? this.href : null);
        },
        closest(selector) {
            return this._closestMatches.has(selector) ? {} : null;
        },
        getBoundingClientRect() {
            return { left: 100, right: 200, top: 120, bottom: 140, width: 100, height: 20 };
        },
        addEventListener(type, handler) {
            const list = listeners.get(type) ?? [];
            list.push(handler);
            listeners.set(type, list);
        },
        dispatch(type, extra = {}) {
            const handlers = listeners.get(type) ?? [];
            const event =
                extra && typeof extra === "object" && extra.constructor !== Object
                    ? Object.assign(extra, { currentTarget: element, type })
                    : { currentTarget: element, type, ...extra };
            for (const handler of handlers) {
                handler(event);
            }
        },
        listenerCount(type) {
            return (listeners.get(type) ?? []).length;
        },
        querySelector(selector) {
            if (selector.startsWith("#")) {
                return this._childrenById.get(selector.slice(1)) ?? null;
            }
            return null;
        },
        set innerHTML(_html) {
            const prefix = this.id || "post-preview-card";
            this._childrenById.set(
                `${prefix}-image`,
                createFakeElement("img", { id: `${prefix}-image` }),
            );
            this._childrenById.set(
                `${prefix}-no-image`,
                createFakeElement("div", { id: `${prefix}-no-image` }),
            );
            this._childrenById.set(
                `${prefix}-title`,
                createFakeElement("h5", { id: `${prefix}-title` }),
            );
            this._childrenById.set(
                `${prefix}-description`,
                createFakeElement("p", { id: `${prefix}-description` }),
            );
        },
    };
    return element;
}

function withFakeDom(anchors, options = {}) {
    const prevWindow = globalThis.window;
    const prevDocument = globalThis.document;
    const prevImage = globalThis.Image;
    const prevMouseEvent = globalThis.MouseEvent;

    const elementsById = new Map();
    const imageLoads = [];
    const { isCoarse = false, isSmallViewport = false } = options;

    class FakeMouseEvent {
        constructor(clientX = 120, clientY = 180) {
            this.clientX = clientX;
            this.clientY = clientY;
        }
    }

    class FakeImage {
        constructor() {
            this._src = "";
            this.onload = null;
            this.onerror = null;
        }
        set src(value) {
            this._src = value;
            imageLoads.push(value);
            queueMicrotask(() => this.onload?.());
        }
        get src() {
            return this._src;
        }
    }

    const fakeDocument = {
        documentElement: { lang: "zh-CN" },
        body: {
            appendChild(el) {
                if (el.id) elementsById.set(el.id, el);
            },
        },
        getElementById(id) {
            return elementsById.get(id) ?? null;
        },
        createElement(tag) {
            return createFakeElement(tag);
        },
        querySelectorAll(selector) {
            return selector === "a" ? anchors : [];
        },
    };

    const fakeWindow = {
        location: { origin: "https://niracler.com" },
        innerWidth: 1440,
        innerHeight: 900,
        matchMedia(query) {
            if (query === "(pointer: coarse)") return { matches: isCoarse };
            if (query === "(max-width: 1024px)") return { matches: isSmallViewport };
            return { matches: false };
        },
        setTimeout: globalThis.setTimeout.bind(globalThis),
        clearTimeout: globalThis.clearTimeout.bind(globalThis),
    };

    globalThis.window = fakeWindow;
    globalThis.document = fakeDocument;
    globalThis.Image = FakeImage;
    globalThis.MouseEvent = FakeMouseEvent;

    return {
        imageLoads,
        FakeMouseEvent,
        getCard: () => elementsById.get("post-preview-card") ?? null,
        cleanup() {
            globalThis.window = prevWindow;
            globalThis.document = prevDocument;
            globalThis.Image = prevImage;
            globalThis.MouseEvent = prevMouseEvent;
            resetPostPreviewState();
        },
    };
}

test("buildPostMetaMap normalizes blog, monthly, and til entries with fallback image and description", () => {
    const meta = buildPostMetaMap([
        {
            id: "zh/design",
            body: "这是一篇关于设计系统的正文内容。",
            data: {
                title: "设计系统",
                socialImage: "https://image.niracler.com/design.png",
            },
        },
        {
            id: "2502",
            body: "月记正文",
            data: {
                title: "2025 年 2 月",
                description: "二月摘要",
            },
        },
        {
            id: "2025-12-01-claude-skill",
            body: "",
            data: {
                title: "Claude Skill",
            },
        },
    ]);

    assert.deepEqual(meta["zh/design"], {
        title: "设计系统",
        description: "这是一篇关于设计系统的正文内容。",
        image: "https://image.niracler.com/design.png",
    });
    assert.deepEqual(meta["2502"], {
        title: "2025 年 2 月",
        description: "二月摘要",
        image: DEFAULT_POST_SOCIAL_IMAGE,
    });
    assert.deepEqual(meta["2025-12-01-claude-skill"], {
        title: "Claude Skill",
        description: "暂无描述",
        image: DEFAULT_POST_SOCIAL_IMAGE,
    });
});

test("parsePostIdFromHref and resolvePostMeta match slashless, slashed, and data-post-id links consistently", () => {
    const origin = "https://niracler.com";
    const metaMap = {
        "zh/design": {
            title: "设计",
            description: "d1",
            image: "https://image.niracler.com/1.png",
        },
        "en/about": {
            title: "About",
            description: "d2",
            image: "https://image.niracler.com/2.png",
        },
        2502: { title: "二月", description: "d3", image: "https://image.niracler.com/3.png" },
    };

    assert.equal(parsePostIdFromHref("/2502", origin), "2502");
    assert.equal(parsePostIdFromHref("/2502/", origin), "2502");
    assert.equal(parsePostIdFromHref("/en/about", origin), "en/about");
    assert.equal(parsePostIdFromHref("/en/about/", origin), "en/about");
    assert.equal(parsePostIdFromHref("https://example.com/2502", origin), null);
    assert.equal(parsePostIdFromHref("/", origin), null);
    assert.equal(parsePostIdFromHref("/rss.xml", origin), null);
    assert.equal(parsePostIdFromHref("mailto:i@niracler.com", origin), null);

    assert.equal(resolvePostMeta(metaMap, "zh/design", "/design", origin)?.title, "设计");
    assert.equal(resolvePostMeta(metaMap, undefined, "/design", origin)?.title, "设计");
    assert.equal(resolvePostMeta(metaMap, undefined, "/design/", origin)?.title, "设计");
    assert.equal(resolvePostMeta(metaMap, undefined, "/2502", origin)?.title, "二月");
    assert.equal(resolvePostMeta(metaMap, undefined, "/2502/", origin)?.title, "二月");
    assert.equal(resolvePostMeta(metaMap, undefined, "/en/about", origin)?.title, "About");
    assert.equal(resolvePostMeta(metaMap, undefined, "/en/about/", origin)?.title, "About");
    assert.equal(resolvePostMeta(metaMap, undefined, "/toString", origin), null);
});

test("initPostPreview does zero eager image preloading and lazily fetches /posts-meta.json once on first hover", async () => {
    resetPostPreviewState();

    const postLink1 = createFakeElement("a", {
        href: "https://niracler.com/design",
        attrs: { href: "/design" },
        dataset: { postId: "zh/design" },
    });
    const postLink2 = createFakeElement("a", {
        href: "https://niracler.com/2502",
        attrs: { href: "/2502" },
        dataset: { postId: "2502" },
    });
    const excludedNoPreview = createFakeElement("a", {
        href: "https://niracler.com/about",
        attrs: { href: "/about" },
        closestMatches: ["[data-no-preview]"],
    });
    const excludedToc = createFakeElement("a", {
        href: "https://niracler.com/design#heading",
        attrs: { href: "/design#heading" },
        closestMatches: [".toc"],
    });
    const excludedOff = createFakeElement("a", {
        href: "https://niracler.com/2502",
        attrs: { href: "/2502" },
        dataset: { preview: "off" },
    });
    const excludedHash = createFakeElement("a", {
        href: "https://niracler.com/blog#top",
        attrs: { href: "#top" },
    });
    const excludedExternal = createFakeElement("a", {
        href: "https://example.com/2502",
        attrs: { href: "https://example.com/2502" },
    });

    const env = withFakeDom([
        postLink1,
        postLink2,
        excludedNoPreview,
        excludedToc,
        excludedOff,
        excludedHash,
        excludedExternal,
    ]);

    let fetchCount = 0;
    const mockFetch = async () => {
        fetchCount += 1;
        return {
            ok: true,
            async json() {
                return {
                    "zh/design": {
                        title: "设计系统",
                        description: "关于设计系统",
                        image: "https://image.niracler.com/design.png",
                    },
                    2502: {
                        title: "2025 年 2 月",
                        description: "二月月记",
                        image: "https://image.niracler.com/2502.png",
                    },
                };
            },
        };
    };

    try {
        initPostPreview(globalThis.document, {
            metaUrl: "/posts-meta.json",
            fetchImpl: mockFetch,
            hoverDelayMs: 25,
        });

        // Excluded links must not get listeners
        assert.equal(excludedNoPreview.listenerCount("mouseenter"), 0);
        assert.equal(excludedToc.listenerCount("mouseenter"), 0);
        assert.equal(excludedOff.listenerCount("mouseenter"), 0);
        assert.equal(excludedHash.listenerCount("mouseenter"), 0);
        assert.equal(excludedExternal.listenerCount("mouseenter"), 0);

        // Idle wait: zero fetches and zero image preloads
        await delay(50);
        assert.equal(fetchCount, 0);
        assert.deepEqual(env.imageLoads, []);

        // First hover triggers single fetch and single image load after delay
        postLink1.dispatch("mouseenter", new env.FakeMouseEvent(200, 300));
        assert.equal(fetchCount, 1);
        await delay(60);

        const card = env.getCard();
        assert.ok(card, "preview card should be created when shown");
        assert.equal(card.style.opacity, "1");
        assert.equal(card.querySelector("#post-preview-card-title").textContent, "设计系统");
        assert.deepEqual(env.imageLoads, ["https://image.niracler.com/design.png"]);

        // Leave hides card
        postLink1.dispatch("mouseleave");
        assert.equal(card.style.opacity, "0");

        // Second hover reuses memoized fetch (still fetchCount === 1)
        postLink2.dispatch("mouseenter", new env.FakeMouseEvent(220, 320));
        await delay(60);
        assert.equal(fetchCount, 1);
        assert.equal(card.style.opacity, "1");
        assert.equal(card.querySelector("#post-preview-card-title").textContent, "2025 年 2 月");
        assert.deepEqual(env.imageLoads, [
            "https://image.niracler.com/design.png",
            "https://image.niracler.com/2502.png",
        ]);
    } finally {
        env.cleanup();
    }
});

test("mouseleave before fetch or hover delay resolves keeps card hidden and avoids image load", async () => {
    resetPostPreviewState();

    const postLink = createFakeElement("a", {
        href: "https://niracler.com/design",
        attrs: { href: "/design" },
        dataset: { postId: "zh/design" },
    });
    const env = withFakeDom([postLink]);

    let resolveFetch;
    const mockFetch = () =>
        new Promise((resolvePromise) => {
            resolveFetch = () =>
                resolvePromise({
                    ok: true,
                    async json() {
                        return {
                            "zh/design": {
                                title: "设计系统",
                                description: "desc",
                                image: "https://image.niracler.com/design.png",
                            },
                        };
                    },
                });
        });

    try {
        initPostPreview(globalThis.document, {
            metaUrl: "/posts-meta.json",
            fetchImpl: mockFetch,
            hoverDelayMs: 30,
        });

        // Case 1: leave before fetch resolves
        postLink.dispatch("mouseenter", new env.FakeMouseEvent(150, 200));
        postLink.dispatch("mouseleave");
        resolveFetch();
        await delay(60);

        assert.equal(env.getCard(), null, "card must not be shown after early mouseleave");
        assert.deepEqual(env.imageLoads, []);

        // Case 2: fetch already cached, leave before hover delay elapses
        postLink.dispatch("mouseenter", new env.FakeMouseEvent(150, 200));
        await delay(5);
        postLink.dispatch("mouseleave");
        await delay(60);

        assert.equal(env.getCard(), null, "card must stay hidden when leaving before timer fires");
        assert.deepEqual(env.imageLoads, []);
    } finally {
        env.cleanup();
    }
});

test("loadPostMeta gracefully handles non-OK and network errors and retries after transient failure", async () => {
    resetPostPreviewState();

    // Non-OK clears cache so a retry succeeds
    let attempts = 0;
    const flakyHttpFetch = async () => {
        attempts += 1;
        if (attempts === 1) {
            return { ok: false, status: 503 };
        }
        return {
            ok: true,
            async json() {
                return {
                    "zh/design": {
                        title: "设计系统",
                        description: "recovered",
                        image: "https://image.niracler.com/design.png",
                    },
                };
            },
        };
    };

    assert.equal(await loadPostMeta("/posts-meta-flaky.json", flakyHttpFetch), null);
    const recovered = await loadPostMeta("/posts-meta-flaky.json", flakyHttpFetch);
    assert.equal(recovered?.["zh/design"]?.title, "设计系统");
    // Once succeeded, subsequent calls reuse the cached promise
    const cached = await loadPostMeta("/posts-meta-flaky.json", flakyHttpFetch);
    assert.equal(cached?.["zh/design"]?.title, "设计系统");
    assert.equal(attempts, 2);

    // Thrown network error also clears cache so a subsequent hover retries and displays preview
    resetPostPreviewState();
    const postLink = createFakeElement("a", {
        href: "https://niracler.com/design",
        attrs: { href: "/design" },
        dataset: { postId: "zh/design" },
    });
    const env = withFakeDom([postLink]);

    let hoverFetches = 0;
    const flakyNetworkFetch = async () => {
        hoverFetches += 1;
        if (hoverFetches === 1) {
            throw new Error("transient offline");
        }
        return {
            ok: true,
            async json() {
                return {
                    "zh/design": {
                        title: "设计系统",
                        description: "retry ok",
                        image: "https://image.niracler.com/design.png",
                    },
                };
            },
        };
    };

    try {
        initPostPreview(globalThis.document, {
            metaUrl: "/posts-meta.json",
            fetchImpl: flakyNetworkFetch,
            hoverDelayMs: 20,
        });

        // First hover fails transiently -> card stays hidden
        postLink.dispatch("mouseenter", new env.FakeMouseEvent(150, 200));
        await delay(50);
        assert.equal(hoverFetches, 1);
        assert.equal(env.getCard(), null);
        postLink.dispatch("mouseleave");

        // Second hover retries fetch -> succeeds and shows preview card
        postLink.dispatch("mouseenter", new env.FakeMouseEvent(160, 210));
        await delay(50);
        assert.equal(hoverFetches, 2);
        assert.equal(env.getCard()?.style.opacity, "1");
        assert.equal(
            env.getCard()?.querySelector("#post-preview-card-title").textContent,
            "设计系统",
        );
        postLink.dispatch("mouseleave");

        // Third hover uses memoized successful result without another fetch
        postLink.dispatch("mouseenter", new env.FakeMouseEvent(170, 220));
        await delay(50);
        assert.equal(hoverFetches, 2);
    } finally {
        env.cleanup();
    }
});

test("jumping directly to a link without metadata hides the stale preview card", async () => {
    resetPostPreviewState();

    const postLink = createFakeElement("a", {
        href: "https://niracler.com/design",
        attrs: { href: "/design" },
        dataset: { postId: "zh/design" },
    });
    const noMetaLink = createFakeElement("a", {
        href: "https://niracler.com/privacy",
        attrs: { href: "/privacy" },
    });
    const env = withFakeDom([postLink, noMetaLink]);

    const mockFetch = async () => ({
        ok: true,
        async json() {
            return {
                "zh/design": {
                    title: "设计系统",
                    description: "关于设计系统",
                    image: "https://image.niracler.com/design.png",
                },
            };
        },
    });

    try {
        initPostPreview(globalThis.document, {
            metaUrl: "/posts-meta.json",
            fetchImpl: mockFetch,
            hoverDelayMs: 20,
        });

        // Show card on postLink via focus
        postLink.dispatch("focus");
        await delay(50);
        assert.equal(env.getCard()?.style.opacity, "1");

        // Hover directly onto a link without metadata (without prior blur/mouseleave)
        noMetaLink.dispatch("mouseenter", new env.FakeMouseEvent(300, 300));
        assert.equal(
            env.getCard()?.style.opacity,
            "0",
            "stale preview card must hide immediately on switching to a new link",
        );

        await delay(50);
        assert.equal(
            env.getCard()?.style.opacity,
            "0",
            "preview card must remain hidden when new link has no metadata",
        );
    } finally {
        env.cleanup();
    }
});

test("mixed focus and pointer events on the same link keep preview active and responsive", async () => {
    resetPostPreviewState();

    const postLink = createFakeElement("a", {
        href: "https://niracler.com/design",
        attrs: { href: "/design" },
        dataset: { postId: "zh/design" },
    });
    const env = withFakeDom([postLink]);

    const mockFetch = async () => ({
        ok: true,
        async json() {
            return {
                "zh/design": {
                    title: "设计系统",
                    description: "关于设计系统",
                    image: "https://image.niracler.com/design.png",
                },
            };
        },
    });

    try {
        initPostPreview(globalThis.document, {
            metaUrl: "/posts-meta.json",
            fetchImpl: mockFetch,
            hoverDelayMs: 25,
        });

        // Focus shows card without intercepting pointer input
        postLink.dispatch("focus");
        await delay(50);
        const card = env.getCard();
        assert.ok(card);
        assert.equal(card.style.opacity, "1");
        assert.equal(card.style.pointerEvents, "none");

        // Moving pointer onto the already-focused link must not freeze mousemove or hide card
        postLink.dispatch("mouseenter", new env.FakeMouseEvent(240, 260));
        assert.equal(card.style.opacity, "1");
        assert.equal(card.style.pointerEvents, "none");
        assert.equal(card.style.left, "260px");

        postLink.dispatch("mousemove", new env.FakeMouseEvent(320, 300));
        assert.equal(card.style.left, "340px");

        // Leaving pointer while still focused keeps card visible
        postLink.dispatch("mouseleave");
        assert.equal(card.style.opacity, "1");

        // Re-hover then blur while still hovered keeps card visible
        postLink.dispatch("mouseenter", new env.FakeMouseEvent(360, 310));
        postLink.dispatch("blur");
        assert.equal(card.style.opacity, "1");

        // Finally leaving pointer with no focus hides card
        postLink.dispatch("mouseleave");
        assert.equal(card.style.opacity, "0");
    } finally {
        env.cleanup();
    }
});

test("newer keyboard focus overrides resting hover and newer hover switches back", async () => {
    resetPostPreviewState();

    const linkA = createFakeElement("a", {
        href: "https://niracler.com/design",
        attrs: { href: "/design" },
        dataset: { postId: "zh/design" },
    });
    const linkB = createFakeElement("a", {
        href: "https://niracler.com/2502",
        attrs: { href: "/2502" },
        dataset: { postId: "2502" },
    });
    const env = withFakeDom([linkA, linkB]);

    const mockFetch = async () => ({
        ok: true,
        async json() {
            return {
                "zh/design": {
                    title: "设计系统",
                    description: "desc A",
                    image: "https://image.niracler.com/a.png",
                },
                2502: {
                    title: "2025 年 2 月",
                    description: "desc B",
                    image: "https://image.niracler.com/b.png",
                },
            };
        },
    });

    try {
        initPostPreview(globalThis.document, {
            metaUrl: "/posts-meta.json",
            fetchImpl: mockFetch,
            hoverDelayMs: 20,
        });

        // Pointer hovers linkA
        linkA.dispatch("mouseenter", new env.FakeMouseEvent(200, 200));
        await delay(50);
        const card = env.getCard();
        assert.ok(card);
        assert.equal(card.style.opacity, "1");
        assert.equal(card.querySelector("#post-preview-card-title").textContent, "设计系统");

        // Keyboard focus moves to linkB while pointer still rests on linkA -> switches to linkB
        linkB.dispatch("focus");
        assert.equal(card.style.opacity, "0");
        // Pointer movement on resting linkA must not hijack linkB's pending focus position
        linkA.dispatch("mousemove", new env.FakeMouseEvent(600, 400));
        await delay(50);
        assert.equal(card.style.opacity, "1");
        assert.equal(card.querySelector("#post-preview-card-title").textContent, "2025 年 2 月");
        assert.equal(card.style.left, "220px");

        // Moving pointer onto linkA again switches back to linkA
        linkA.dispatch("mouseenter", new env.FakeMouseEvent(210, 210));
        assert.equal(card.style.opacity, "0");
        await delay(50);
        assert.equal(card.style.opacity, "1");
        assert.equal(card.querySelector("#post-preview-card-title").textContent, "设计系统");
    } finally {
        env.cleanup();
    }
});

test("already-focused link retries failed metadata on fresh mouseenter without requiring blur", async () => {
    resetPostPreviewState();

    const postLink = createFakeElement("a", {
        href: "https://niracler.com/design",
        attrs: { href: "/design" },
        dataset: { postId: "zh/design" },
    });
    const env = withFakeDom([postLink]);

    let attempts = 0;
    const flakyFetch = async () => {
        attempts += 1;
        if (attempts === 1) {
            throw new Error("transient failure");
        }
        return {
            ok: true,
            async json() {
                return {
                    "zh/design": {
                        title: "设计系统",
                        description: "recovered on same link",
                        image: "https://image.niracler.com/design.png",
                    },
                };
            },
        };
    };

    try {
        initPostPreview(globalThis.document, {
            metaUrl: "/posts-meta.json",
            fetchImpl: flakyFetch,
            hoverDelayMs: 20,
        });

        // Initial focus fails transiently
        postLink.dispatch("focus");
        await delay(50);
        assert.equal(attempts, 1);
        assert.equal(env.getCard(), null);

        // Mouseleave without entering does not trigger a retry
        postLink.dispatch("mouseleave");
        await delay(30);
        assert.equal(attempts, 1);

        // Fresh mouseenter on the still-focused link retries and renders preview
        postLink.dispatch("mouseenter", new env.FakeMouseEvent(180, 220));
        await delay(50);
        assert.equal(attempts, 2);
        assert.equal(env.getCard()?.style.opacity, "1");
        assert.equal(env.getCard()?.style.pointerEvents, "none");
        assert.equal(
            env.getCard()?.querySelector("#post-preview-card-title").textContent,
            "设计系统",
        );
    } finally {
        env.cleanup();
    }
});

test("PostPreviewSetup.astro no longer embeds inline #all-posts-meta JSON", () => {
    const setupPath = fileURLToPath(
        new URL("../src/components/PostPreviewSetup.astro", import.meta.url),
    );
    const source = readFileSync(setupPath, "utf8");
    assert.ok(
        !source.includes("all-posts-meta"),
        "PostPreviewSetup.astro must not inline #all-posts-meta JSON",
    );
});
