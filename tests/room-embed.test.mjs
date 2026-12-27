import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));
const ROOM_JSON_PATH = `${REPO_ROOT}public/room-embed/room.json`;
const ROOM_PAGE_PATH = `${REPO_ROOT}src/pages/room.astro`;

const FORBIDDEN_PATTERNS = [
    /xiaomi_cn/i,
    /yeelink_cn/i,
    /lumi_cn/i,
    /giot_cn/i,
    /isa_cn/i,
    /dmaker_cn/i,
    /niracler_s_macbook/i,
    /air_lab/i,
    /forecast_wo_de_jia/i,
    /vacuum-map/i,
    /\/local-assets\//i,
    /ha\.niracler/i,
    /100\.109\./,
    /192\.168\./,
    /desktop_6qmq2l7/i,
    /tianyuan_lunar/i,
    /trace_underlay/i,
    /remote_sections/i,
    /quick_actions/i,
];

test("public/room-embed/room.json is strictly read-only and free of private HA identifiers", () => {
    const raw = fs.readFileSync(ROOM_JSON_PATH, "utf8");

    for (const pattern of FORBIDDEN_PATTERNS) {
        assert.doesNotMatch(
            raw,
            pattern,
            `room.json must not contain sensitive identifier matching ${pattern}`,
        );
    }

    const bundle = JSON.parse(raw);
    assert.ok(bundle.config && typeof bundle.config === "object", "bundle.config must exist");
    assert.ok(bundle.states && typeof bundle.states === "object", "bundle.states must exist");
    assert.equal(bundle.config.readonly, true, "room embed config must enforce readonly: true");
    assert.equal(bundle.config.allow_sandbox, true, "room embed config must enable sandbox mode");
    assert.ok(Array.isArray(bundle.config.rooms) && bundle.config.rooms.length === 4);

    // Every image_url referenced in walls/furniture must resolve to an existing file in public/
    const imageUrls = [];
    for (const wall of bundle.config.walls ?? []) {
        for (const opening of wall.openings ?? []) {
            if (opening.poster?.image_url) imageUrls.push(opening.poster.image_url);
        }
    }
    for (const item of bundle.config.furniture ?? []) {
        if (item.image_url) imageUrls.push(item.image_url);
    }

    assert.ok(imageUrls.length >= 3, "expected at least 3 wall/door scroll artworks");
    for (const imageUrl of imageUrls) {
        assert.match(imageUrl, /^\/room-embed\/assets\/[\w.-]+\.webp$/);
        const assetPath = `${REPO_ROOT}public${imageUrl}`;
        assert.ok(fs.existsSync(assetPath), `referenced room asset missing: ${assetPath}`);
    }
});

test("src/pages/room.astro references an existing embed bundle in public/room-embed/assets/", () => {
    const source = fs.readFileSync(ROOM_PAGE_PATH, "utf8");
    const match = source.match(/\/room-embed\/assets\/(embed-[\w-]+\.min\.js)/);
    assert.ok(match, "room.astro must reference a hashed /room-embed/assets/embed-*.min.js bundle");

    const bundlePath = `${REPO_ROOT}public/room-embed/assets/${match[1]}`;
    assert.ok(fs.existsSync(bundlePath), `embed bundle missing: ${bundlePath}`);
    assert.ok(fs.statSync(bundlePath).size > 100_000, "embed bundle should be non-empty");
});
