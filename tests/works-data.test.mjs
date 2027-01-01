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

const { getWorkPreviewPath, WORKS } = await import("../src/data/works.ts");

const EXPECTED_IDS = [
    "home-3d",
    "encore",
    "ai-literacy-series",
    "ai-programming-share",
    "ai-programming-share-ppt",
    "ai-tea-topic-draw",
    "nini-research",
];

test("works list contains the curated 7 standalone entries in order", () => {
    assert.deepEqual(
        WORKS.map((entry) => entry.id),
        EXPECTED_IDS,
    );
});

test("every work entry has non-empty fields and valid https or internal route URLs", () => {
    for (const entry of WORKS) {
        assert.ok(entry.id.trim().length > 0, "entry id must be non-empty");
        assert.ok(entry.title.trim().length > 0, `${entry.id} title must be non-empty`);
        assert.ok(entry.description.trim().length > 0, `${entry.id} description must be non-empty`);
        assert.ok(entry.host.trim().length > 0, `${entry.id} host must be non-empty`);
        assert.ok(
            typeof entry.previewAlt === "string" && entry.previewAlt.trim().length > 0,
            `${entry.id} previewAlt must be non-empty`,
        );

        if (entry.url.startsWith("/")) {
            assert.match(
                entry.url,
                /^\/[a-z0-9/-]+$/,
                `${entry.id} internal url must be a clean path`,
            );
            assert.equal(
                entry.host,
                `niracler.com${entry.url}`,
                `${entry.id} host must match internal path`,
            );
        } else {
            assert.match(entry.url, /^https:\/\//, `${entry.id} url must use https://`);
            const parsed = new URL(entry.url);
            assert.equal(parsed.protocol, "https:");
            assert.ok(parsed.hostname.length > 0, `${entry.id} url must have a hostname`);
            assert.equal(entry.host, parsed.hostname, `${entry.id} host must match url hostname`);
        }

        if (entry.repoUrl !== undefined) {
            assert.match(entry.repoUrl, /^https:\/\//, `${entry.id} repoUrl must use https://`);
            const parsedRepo = new URL(entry.repoUrl);
            assert.equal(parsedRepo.protocol, "https:");
            assert.ok(parsedRepo.hostname.length > 0, `${entry.id} repoUrl must have a hostname`);
        }

        if (entry.credits !== undefined) {
            assert.ok(Array.isArray(entry.credits) && entry.credits.length > 0);
            for (const credit of entry.credits) {
                assert.ok(
                    credit.label.trim().length > 0,
                    `${entry.id} credit label must be non-empty`,
                );
                assert.match(credit.url, /^https:\/\//, `${entry.id} credit url must use https://`);
                const parsedCredit = new URL(credit.url);
                assert.equal(parsedCredit.protocol, "https:");
                assert.ok(parsedCredit.hostname.length > 0);
            }
        }
    }

    const home3d = WORKS.find((entry) => entry.id === "home-3d");
    assert.equal(home3d?.repoUrl, "https://github.com/niracler/ha-home-3d");
    assert.deepEqual(home3d?.credits, [
        { label: "pseudoyu 的 heyanpo", url: "https://heyanpo.com" },
        { label: "pseudoyu.com/house", url: "https://www.pseudoyu.com/house" },
    ]);

    const encore = WORKS.find((entry) => entry.id === "encore");
    assert.equal(encore?.repoUrl, "https://github.com/niracler/encore");
});

test("work entry IDs, primary URLs, and preview paths are globally unique", () => {
    const ids = WORKS.map((entry) => entry.id);
    const urls = WORKS.map((entry) => entry.url);
    const previews = WORKS.map((entry) => entry.preview);

    assert.equal(new Set(ids).size, ids.length, "entry IDs must be unique");
    assert.equal(new Set(urls).size, urls.length, "entry URLs must be unique");
    assert.equal(new Set(previews).size, previews.length, "entry previews must be unique");
});

test("works preview assets match entries 1-to-1 with no orphaned files", () => {
    const worksImagesDir = new URL("../public/images/works/", import.meta.url);
    const filesOnDisk = fs.readdirSync(worksImagesDir).sort();
    const expectedFiles = WORKS.map((entry) => `${entry.id}.webp`).sort();

    assert.deepEqual(
        filesOnDisk,
        expectedFiles,
        "public/images/works/ must match WORKS entries 1-to-1 with no unused files",
    );

    for (const entry of WORKS) {
        const expectedPreview = `/images/works/${entry.id}.webp`;
        assert.equal(
            entry.preview,
            expectedPreview,
            `${entry.id} preview must match ${expectedPreview}`,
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

    const home3d = WORKS.find((entry) => entry.id === "home-3d");
    assert.ok(home3d?.previewVersion, "home-3d preview should carry a cache-busting version");
    assert.equal(
        getWorkPreviewPath(home3d),
        `/images/works/home-3d.webp?v=${home3d.previewVersion}`,
    );
});
