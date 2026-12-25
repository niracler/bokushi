import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import test from "node:test";

import { load, resolve } from "./extensionless-typescript-loader.mjs";

if (typeof nodeModule.registerHooks === "function") {
    nodeModule.registerHooks({ load, resolve });
} else {
    nodeModule.register("./extensionless-typescript-loader.mjs", import.meta.url);
}

const { extractLexicalTokens, getRelatedPosts } = await import("../src/utils/relatedPosts.ts");

function makePost(overrides) {
    const id = overrides.id ?? "zh/sample";
    return {
        id,
        collection: overrides.collection ?? "blog",
        data: {
            title: overrides.title ?? "示例文章",
            description: overrides.description,
            pubDate: new Date(overrides.pubDate ?? "2026-01-01"),
            tags: overrides.tags ?? [],
            relatedSlugs: overrides.relatedSlugs ?? [],
            hidden: overrides.hidden ?? false,
        },
    };
}

test("manual relatedSlugs keep exact order, deduplicate, filter invalid entries, and backfill", () => {
    const current = makePost({
        id: "zh/nana",
        title: "NANA 读后感",
        tags: ["漫画", "随笔"],
        relatedSlugs: [
            "nana", // self
            "missing-slug", // missing
            "secret-draft", // hidden
            "en-post", // wrong locale
            "second-pick",
            "first-pick",
            "second-pick", // duplicate
        ],
    });
    const firstPick = makePost({
        id: "zh/first-pick",
        title: "第一篇手动关联",
        tags: [],
        pubDate: "2025-01-01",
    });
    const secondPick = makePost({
        id: "zh/second-pick",
        title: "第二篇手动关联",
        tags: [],
        pubDate: "2024-01-01",
    });
    const hiddenPost = makePost({
        id: "zh/secret-draft",
        title: "隐藏草稿",
        tags: ["漫画", "随笔"],
        hidden: true,
    });
    const enPost = makePost({
        id: "en/en-post",
        title: "English post",
        tags: ["漫画"],
    });
    const autoBackfill = makePost({
        id: "zh/manga-essay",
        title: "另一篇漫画随笔",
        tags: ["漫画", "随笔"],
        pubDate: "2026-03-01",
    });

    const allPosts = [current, firstPick, secondPick, hiddenPost, enPost, autoBackfill];
    const related = getRelatedPosts(current, allPosts);

    assert.deepEqual(
        related.map((p) => p.id),
        ["zh/second-pick", "zh/first-pick", "zh/manga-essay"],
    );
});

test("manualSlugs option overrides frontmatter relatedSlugs and respects limit", () => {
    const current = makePost({
        id: "zh/root",
        title: "主文章",
        relatedSlugs: ["fallback-a"],
    });
    const a = makePost({ id: "zh/fallback-a", title: "A" });
    const b = makePost({ id: "zh/override-b", title: "B" });
    const c = makePost({ id: "zh/override-c", title: "C" });
    const d = makePost({ id: "zh/override-d", title: "D" });

    const related = getRelatedPosts(current, [current, a, b, c, d], {
        limit: 2,
        manualSlugs: ["override-c", "override-b", "override-d"],
    });

    assert.deepEqual(
        related.map((p) => p.id),
        ["zh/override-c", "zh/override-b"],
    );
});

test("hidden posts are never recommended, while hidden current post still receives visible picks", () => {
    const hiddenCurrent = makePost({
        id: "zh/draft",
        title: "草稿文章",
        tags: ["设计"],
        hidden: true,
    });
    const hiddenCandidate = makePost({
        id: "zh/hidden-peer",
        title: "隐藏设计文章",
        tags: ["设计"],
        hidden: true,
    });
    const visibleCandidate = makePost({
        id: "zh/visible-design",
        title: "公开设计文章",
        tags: ["设计"],
    });

    const related = getRelatedPosts(hiddenCurrent, [
        hiddenCurrent,
        hiddenCandidate,
        visibleCandidate,
    ]);

    assert.deepEqual(
        related.map((p) => p.id),
        ["zh/visible-design"],
    );
});

test("strictly isolates zh (including monthly/til) and en locales", () => {
    const zhPost = makePost({
        id: "zh/astro-blog",
        title: "Astro 博客配置",
        tags: ["Astro", "RSS"],
    });
    const tilPost = makePost({
        id: "2025-03-20-rss",
        collection: "til",
        title: "给博客加上 RSS",
        tags: ["RSS"],
    });
    const monthlyPost = makePost({
        id: "2603",
        collection: "monthly",
        title: "三月记录",
        tags: ["Astro"],
    });
    const enPostA = makePost({
        id: "en/feed-reading",
        title: "RSS Feed Reading in Astro",
        tags: ["Astro", "RSS", "reflection"],
    });
    const enPostB = makePost({
        id: "en/split",
        title: "Fragmented Interests",
        tags: ["reflection"],
    });

    const allPosts = [zhPost, tilPost, monthlyPost, enPostA, enPostB];

    const zhRelated = getRelatedPosts(zhPost, allPosts);
    assert.ok(zhRelated.length === 2);
    assert.ok(zhRelated.every((p) => !p.id.startsWith("en/")));

    const enRelated = getRelatedPosts(enPostA, allPosts);
    assert.deepEqual(
        enRelated.map((p) => p.id),
        ["en/split"],
    );
});

test("IDF weighting ranks a rare specific tag above a broad common tag", () => {
    const current = makePost({
        id: "zh/target",
        title: "设计系统实践",
        tags: ["设计", "月记"],
        pubDate: "2026-04-01",
    });
    const rareTagMatch = makePost({
        id: "zh/rare-design",
        title: "排版与留白",
        tags: ["设计"],
        pubDate: "2024-01-01",
    });
    const commonTagMatch = makePost({
        id: "zh/common-monthly",
        title: "四月生活碎片",
        tags: ["月记"],
        pubDate: "2026-04-02",
    });
    const fillerMonthly = Array.from({ length: 12 }, (_, idx) =>
        makePost({
            id: `240${idx}`,
            collection: "monthly",
            title: `第${idx + 1}篇月记`,
            tags: ["月记"],
            pubDate: `2025-01-${String(idx + 1).padStart(2, "0")}`,
        }),
    );

    const related = getRelatedPosts(current, [
        current,
        commonTagMatch,
        rareTagMatch,
        ...fillerMonthly,
    ]);

    assert.equal(related[0].id, "zh/rare-design");
});

test("matches CJK bigrams and lowercase English/tech tokens when posts share no tags", () => {
    const tokens = extractLexicalTokens(
        "Claude Code 安全配置与 OpenWrt IPv6 指南 2026 — a guide to Claude",
    );
    assert.ok(tokens.has("claude"));
    assert.ok(tokens.has("code"));
    assert.ok(tokens.has("openwrt"));
    assert.ok(tokens.has("ipv6"));
    assert.ok(tokens.has("安全"));
    assert.ok(tokens.has("配置"));
    assert.ok(!tokens.has("2026"), "pure numbers should be ignored");
    assert.ok(!tokens.has("to"), "English stopwords should be ignored");

    const current = makePost({
        id: "zh/claude-skills",
        title: "搭建个人 Claude Code 工作流",
        description: "整理常用的安全配置与效率工具。",
        tags: [],
    });
    const cjkMatch = makePost({
        id: "zh/security-guide",
        title: "桌面端安全配置记录",
        description: "减少误操作的安全配置实践。",
        tags: [],
    });
    const enMatch = makePost({
        id: "zh/claude-rules",
        title: "Claude Code 权限规则",
        description: "Permission rules in practice.",
        tags: [],
    });
    const unrelated = makePost({
        id: "zh/cooking",
        title: "周末烤面包食谱",
        description: "高筋面粉与黄油比例记录。",
        tags: [],
    });

    const related = getRelatedPosts(current, [current, unrelated, cjkMatch, enMatch]);
    assert.deepEqual(
        related.map((p) => p.id),
        ["zh/security-guide", "zh/claude-rules"],
    );

    // Repeating the same token in a document is deduplicated and does not inflate its score.
    const repeated = makePost({
        id: "zh/repeated-claude",
        title: "Claude Claude Claude",
        description: "claude claude claude",
        tags: [],
        pubDate: "2025-01-01",
    });
    const single = makePost({
        id: "zh/single-claude",
        title: "Claude",
        description: "",
        tags: [],
        pubDate: "2026-06-01",
    });
    const dedupRelated = getRelatedPosts(current, [current, repeated, single]);
    assert.deepEqual(
        dedupRelated.map((p) => p.id),
        ["zh/single-claude", "zh/repeated-claude"],
    );
});

test("same-collection affinity breaks close ties without forcing zero-overlap posts", () => {
    const current = makePost({
        id: "2026-01-01-current",
        collection: "til",
        title: "Nginx 笔记",
        tags: ["Nginx"],
        pubDate: "2026-01-01",
    });
    const sameCollection = makePost({
        id: "2026-01-02-til-match",
        collection: "til",
        title: "反向代理",
        tags: ["Nginx"],
        pubDate: "2026-01-02",
    });
    const otherCollection = makePost({
        id: "zh/blog-match",
        collection: "blog",
        title: "服务器记录",
        tags: ["Nginx"],
        pubDate: "2026-03-01",
    });
    const unrelatedSameCollection = makePost({
        id: "2026-04-01-unrelated",
        collection: "til",
        title: "咖啡冲煮水温",
        tags: ["咖啡"],
        pubDate: "2026-04-01",
    });

    const related = getRelatedPosts(current, [
        current,
        otherCollection,
        sameCollection,
        unrelatedSameCollection,
    ]);

    assert.deepEqual(
        related.map((p) => p.id),
        ["2026-01-02-til-match", "zh/blog-match"],
    );
});

test("breaks equal-score ties deterministically by recency then slug regardless of input order", () => {
    const current = makePost({
        id: "zh/base",
        title: "基础",
        tags: ["话题"],
        pubDate: "2026-01-01",
    });
    const older = makePost({
        id: "zh/alpha-old",
        title: "旧文",
        tags: ["话题"],
        pubDate: "2025-01-01",
    });
    const newerB = makePost({
        id: "zh/beta-same-day",
        title: "新文乙",
        tags: ["话题"],
        pubDate: "2026-05-01",
    });
    const newerA = makePost({
        id: "zh/alpha-same-day",
        title: "新文甲",
        tags: ["话题"],
        pubDate: "2026-05-01",
    });

    const inputOrderA = [current, older, newerB, newerA];
    const inputOrderB = [newerA, newerB, older, current];
    const snapshot = [...inputOrderA];

    const resA = getRelatedPosts(current, inputOrderA);
    const resB = getRelatedPosts(current, inputOrderB);

    assert.deepEqual(
        resA.map((p) => p.id),
        ["zh/alpha-same-day", "zh/beta-same-day", "zh/alpha-old"],
    );
    assert.deepEqual(
        resB.map((p) => p.id),
        resA.map((p) => p.id),
    );
    assert.deepEqual(inputOrderA, snapshot, "allPosts array must not be mutated");
});

test("handles empty corpus, zero-overlap candidates, and non-positive limits cleanly", () => {
    const current = makePost({
        id: "en/elegant",
        title: "Philosophy of Elegance",
        description: "Minimalist daily habits.",
        tags: ["philosophy"],
    });
    const unrelatedA = makePost({
        id: "en/cooking",
        title: "The Guide to Sourdough Baking",
        description: "Flour, water, salt, and fermentation.",
        tags: ["food"],
    });
    const unrelatedB = makePost({
        id: "en/networking",
        title: "BGP Routing Protocols",
        description: "Autonomous system peering overview.",
        tags: ["network"],
    });

    assert.deepEqual(getRelatedPosts(current, []), []);
    assert.deepEqual(getRelatedPosts(current, [current]), []);
    assert.deepEqual(getRelatedPosts(current, [current, unrelatedA, unrelatedB]), []);
    assert.deepEqual(getRelatedPosts(current, [current, unrelatedA], { limit: 0 }), []);
    assert.deepEqual(getRelatedPosts(current, [current, unrelatedA], { limit: -1 }), []);
});
