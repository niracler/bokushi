import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { experimental_readRawConfig } from "wrangler";

const HEADERS_PATH = fileURLToPath(new URL("../public/_headers", import.meta.url));
const WRANGLER_PATH = fileURLToPath(new URL("../wrangler.toml", import.meta.url));

function parseHeadersFile(content) {
    const blocks = [];
    let current = null;

    for (const rawLine of content.split(/\r?\n/)) {
        const trimmed = rawLine.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;

        if (!/^\s/.test(rawLine)) {
            current = { pattern: trimmed, directives: [] };
            blocks.push(current);
        } else {
            assert.ok(current, `Header directive appeared before any path rule: ${rawLine}`);
            current.directives.push(trimmed);
        }
    }

    return blocks;
}

test("public/_headers orders /* first and preserves security headers", () => {
    const content = readFileSync(HEADERS_PATH, "utf8");
    const blocks = parseHeadersFile(content);

    assert.ok(blocks.length >= 5, "expected at least 5 header rule blocks");
    assert.equal(
        blocks[0].pattern,
        "/*",
        "/* must be listed first to match Cloudflare UTF-8 byte-order evaluation",
    );

    const wildcardDirectives = blocks[0].directives;
    assert.ok(
        wildcardDirectives.includes("Cache-Control: public, max-age=600, must-revalidate"),
        "/* must set HTML default Cache-Control",
    );
    assert.ok(wildcardDirectives.includes("X-Content-Type-Options: nosniff"));
    assert.ok(wildcardDirectives.includes("Referrer-Policy: strict-origin-when-cross-origin"));
    assert.ok(wildcardDirectives.includes("X-Frame-Options: SAMEORIGIN"));
    assert.ok(
        wildcardDirectives.includes("Permissions-Policy: camera=(), microphone=(), geolocation=()"),
    );
});

test("every non-/* Cache-Control rule detaches inherited Cache-Control with '! Cache-Control'", () => {
    const content = readFileSync(HEADERS_PATH, "utf8");
    const blocks = parseHeadersFile(content);

    // Ensure no malformed detach directives without a single space after '!'
    for (const line of content.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed.startsWith("!")) {
            assert.match(
                trimmed,
                /^! [A-Za-z0-9-]+$/,
                `Detach directive must use a single space after '!': ${trimmed}`,
            );
        }
    }

    const byPattern = new Map(blocks.map((block) => [block.pattern, block.directives]));

    for (const block of blocks) {
        if (block.pattern === "/*") continue;

        const cacheSetIndex = block.directives.findIndex((line) => /^Cache-Control:/i.test(line));
        if (cacheSetIndex === -1) continue;

        const detachIndex = block.directives.indexOf("! Cache-Control");
        assert.notEqual(
            detachIndex,
            -1,
            `${block.pattern} sets Cache-Control without detaching inherited Cache-Control first`,
        );
        assert.ok(
            detachIndex < cacheSetIndex,
            `${block.pattern} must put '! Cache-Control' before 'Cache-Control:'`,
        );
    }

    for (const immutablePattern of ["/_astro/*", "/fonts/*", "/images/*", "/room-embed/assets/*"]) {
        const directives = byPattern.get(immutablePattern);
        assert.ok(directives, `Missing immutable header rule for ${immutablePattern}`);
        assert.ok(
            directives.includes("Cache-Control: public, max-age=31536000, immutable"),
            `${immutablePattern} must set immutable 1-year Cache-Control`,
        );
    }

    const xmlDirectives = byPattern.get("/*.xml");
    assert.ok(xmlDirectives, "Missing header rule for /*.xml");
    assert.ok(
        xmlDirectives.includes("Cache-Control: public, max-age=86400, must-revalidate"),
        "/*.xml must set 1-day Cache-Control",
    );

    const roomPageDirectives = byPattern.get("/room");
    assert.ok(roomPageDirectives, "Missing header rule for /room");
    assert.ok(
        roomPageDirectives.includes("Cache-Control: public, max-age=0, must-revalidate"),
        "/room must always revalidate so inlined model and script hashes stay fresh across deploys",
    );

    const roomConfigDirectives = byPattern.get("/room-embed/room.json");
    assert.ok(roomConfigDirectives, "Missing header rule for /room-embed/room.json");
    assert.ok(
        roomConfigDirectives.includes("Cache-Control: public, max-age=0, must-revalidate"),
        "/room-embed/room.json must always revalidate so model hash updates take effect immediately",
    );
});

test("wrangler.toml drops trailing slashes on static assets to match Astro config", () => {
    const { rawConfig } = experimental_readRawConfig({ config: WRANGLER_PATH });
    assert.equal(rawConfig.assets?.html_handling, "drop-trailing-slash");
});
