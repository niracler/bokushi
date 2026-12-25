import assert from "node:assert/strict";
import fs from "node:fs";
import * as nodeModule from "node:module";
import test from "node:test";
import { load, resolve } from "./extensionless-typescript-loader.mjs";

if (typeof nodeModule.registerHooks === "function") {
    nodeModule.registerHooks({ load, resolve });
} else {
    nodeModule.register("./extensionless-typescript-loader.mjs", import.meta.url);
}

const { WORK_CATEGORIES } = await import("../src/data/works.ts");

const allEntries = WORK_CATEGORIES.flatMap((category) => category.items);

test("works categories have expected structure and non-empty metadata", () => {
    assert.deepEqual(
        WORK_CATEGORIES.map((category) => category.id),
        ["sites", "specials", "opensource"],
    );

    const categoryIds = new Set();
    for (const category of WORK_CATEGORIES) {
        assert.ok(category.id.trim().length > 0, "category id must be non-empty");
        assert.ok(!categoryIds.has(category.id), `duplicate category id: ${category.id}`);
        categoryIds.add(category.id);

        assert.ok(category.eyebrow.trim().length > 0, `${category.id} eyebrow must be non-empty`);
        assert.ok(category.title.trim().length > 0, `${category.id} title must be non-empty`);
        assert.ok(
            category.description.trim().length > 0,
            `${category.id} description must be non-empty`,
        );
        assert.ok(category.items.length > 0, `${category.id} must contain at least one item`);
    }
});

test("every work entry has non-empty fields, valid URL, and matching link kind", () => {
    for (const entry of allEntries) {
        assert.ok(entry.id.trim().length > 0, "entry id must be non-empty");
        assert.ok(entry.title.trim().length > 0, `${entry.id} title must be non-empty`);
        assert.ok(entry.description.trim().length > 0, `${entry.id} description must be non-empty`);
        assert.ok(entry.host.trim().length > 0, `${entry.id} host must be non-empty`);
        assert.ok(
            Array.isArray(entry.tags) && entry.tags.length > 0,
            `${entry.id} must have at least one tag`,
        );

        for (const tag of entry.tags) {
            assert.ok(tag.trim().length > 0, `${entry.id} contains an empty tag`);
        }

        if (entry.kind === "external") {
            assert.match(entry.url, /^https:\/\//, `${entry.id} external url must use https://`);
            const parsed = new URL(entry.url);
            assert.equal(parsed.protocol, "https:");
            assert.ok(parsed.hostname.length > 0, `${entry.id} url must have a hostname`);
        } else if (entry.kind === "internal") {
            assert.match(
                entry.url,
                /^\/[^\s]*$/,
                `${entry.id} internal url must start with / and contain no whitespace`,
            );
            assert.ok(
                !entry.url.startsWith("//"),
                `${entry.id} internal url must not be protocol-relative`,
            );
        } else {
            assert.fail(`${entry.id} has unexpected link kind: ${entry.kind}`);
        }

        if (entry.repoUrl !== undefined) {
            assert.match(entry.repoUrl, /^https:\/\//, `${entry.id} repoUrl must use https://`);
            const parsedRepo = new URL(entry.repoUrl);
            assert.equal(parsedRepo.protocol, "https:");
        }
    }
});

test("work entry IDs, primary URLs, and preview paths are globally unique", () => {
    const ids = allEntries.map((entry) => entry.id);
    const urls = allEntries.map((entry) => entry.url);
    const previews = allEntries.map((entry) => entry.preview);

    assert.equal(new Set(ids).size, ids.length, "entry IDs must be unique");
    assert.equal(new Set(urls).size, urls.length, "entry URLs must be unique");
    assert.equal(new Set(previews).size, previews.length, "entry previews must be unique");
});

test("every work entry has a valid preview screenshot asset on disk", () => {
    for (const entry of allEntries) {
        const expectedPreview = `/images/works/${entry.id}.webp`;
        assert.equal(
            entry.preview,
            expectedPreview,
            `${entry.id} preview must match ${expectedPreview}`,
        );
        assert.ok(
            typeof entry.previewAlt === "string" && entry.previewAlt.trim().length > 0,
            `${entry.id} previewAlt must be non-empty`,
        );

        const assetUrl = new URL(`../public${entry.preview}`, import.meta.url);
        assert.ok(
            fs.existsSync(assetUrl),
            `${entry.id} preview file missing: ${assetUrl.pathname}`,
        );

        const stat = fs.statSync(assetUrl);
        assert.ok(stat.isFile(), `${entry.id} preview path must be a file`);
        assert.ok(stat.size > 0, `${entry.id} preview file must be non-empty`);
    }
});
