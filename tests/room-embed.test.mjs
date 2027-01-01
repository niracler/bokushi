import assert from "node:assert/strict";
import fs from "node:fs";
import * as nodeModule from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { load, resolve } from "./extensionless-typescript-loader.mjs";

if (typeof nodeModule.registerHooks === "function") {
    nodeModule.registerHooks({ load, resolve });
} else {
    nodeModule.register("./extensionless-typescript-loader.mjs", import.meta.url);
}

const { ROOM_JOURNAL } = await import("../src/data/room-journal.ts");

const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));
const ROOM_JSON_PATH = `${REPO_ROOT}public/room-embed/room.json`;
const ROOM_PAGE_PATH = `${REPO_ROOT}src/pages/room.astro`;
const HEADERS_PATH = `${REPO_ROOT}public/_headers`;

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
    /100\.125\./,
    /192\.168\./,
    /desktop_6qmq2l7/i,
    /tianyuan_lunar/i,
    /trace_underlay/i,
    /remote_sections/i,
    /quick_actions/i,
    /music_assistant/i,
];

test("public/room-embed/room.json is strictly sandboxed and free of private HA identifiers", () => {
    const raw = fs.readFileSync(ROOM_JSON_PATH, "utf8");

    for (const pattern of FORBIDDEN_PATTERNS) {
        assert.doesNotMatch(
            raw,
            pattern,
            `room.json must not contain sensitive identifier matching ${pattern}`,
        );
    }

    const bundle = JSON.parse(raw);
    assert.equal(bundle.sandbox, true, "room.json must declare sandbox: true");
    assert.equal(
        bundle.card?.type,
        "custom:hakoniwa-card",
        "card.type must be custom:hakoniwa-card",
    );
    assert.ok(bundle.states && typeof bundle.states === "object", "bundle.states must exist");

    const diorama = bundle.card?.diorama;
    assert.ok(diorama && typeof diorama === "object", "card.diorama must exist");
    assert.ok(Array.isArray(diorama.rooms) && diorama.rooms.length === 4, "expected 4 rooms");
    assert.ok(Array.isArray(diorama.bindings) && diorama.bindings.length >= 12);
    assert.ok(Array.isArray(diorama.exhibits) && diorama.exhibits.length >= 15);

    assert.match(
        diorama.model,
        /^\/room-embed\/assets\/home-[a-f0-9]{8}\.glb$/,
        "diorama.model must reference a hashed /room-embed/assets/home-*.glb asset",
    );
    const glbPath = `${REPO_ROOT}public${diorama.model}`;
    assert.ok(fs.existsSync(glbPath), `referenced glb model missing: ${glbPath}`);
    const glbBytes = fs.statSync(glbPath).size;
    assert.ok(glbBytes > 100_000, "glb model should be non-empty");

    const headersRaw = fs.readFileSync(HEADERS_PATH, "utf8");
    const escapedModel = diorama.model.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const sizeHeaderMatch = headersRaw.match(
        new RegExp(
            `^${escapedModel}\\r?\\n(?:[ \\t]+.+\\r?\\n)*?[ \\t]+X-File-Size:\\s*(\\d+)`,
            "m",
        ),
    );
    assert.ok(
        sizeHeaderMatch,
        `public/_headers must declare X-File-Size for ${diorama.model} so Brotli responses keep deterministic download progress`,
    );
    assert.equal(
        Number(sizeHeaderMatch[1]),
        glbBytes,
        `X-File-Size in public/_headers must match exact uncompressed byte size of ${diorama.model}`,
    );
});

test("src/pages/room.astro references an existing hakoniwa bundle in public/room-embed/assets/", () => {
    const source = fs.readFileSync(ROOM_PAGE_PATH, "utf8");
    const match = source.match(/\/room-embed\/assets\/(hakoniwa-card-[a-f0-9]{8}\.min\.js)/);
    assert.ok(
        match,
        "room.astro must reference a hashed /room-embed/assets/hakoniwa-card-*.min.js bundle",
    );

    const bundlePath = `${REPO_ROOT}public/room-embed/assets/${match[1]}`;
    assert.ok(fs.existsSync(bundlePath), `hakoniwa bundle missing: ${bundlePath}`);
    assert.ok(fs.statSync(bundlePath).size > 100_000, "hakoniwa bundle should be non-empty");
});

test("src/pages/room.astro preloads JS/GLB in parallel, inlines config, and wires loading backdrop", () => {
    const source = fs.readFileSync(ROOM_PAGE_PATH, "utf8");

    assert.match(
        source,
        /preloadFont=\{false\}/,
        "room.astro should disable competing font preload",
    );
    assert.match(
        source,
        /<link rel="modulepreload" href=\{hakoniwaScriptUrl\} \/>/,
        "room.astro must modulepreload the hakoniwa card script",
    );
    assert.match(
        source,
        /<link[\s\S]*rel="preload"[\s\S]*href=\{modelPreloadUrl\}[\s\S]*as="fetch"[\s\S]*crossorigin="anonymous"[\s\S]*fetchpriority="high"/,
        "room.astro must preload the GLB model as CORS fetch with high priority",
    );
    assert.match(
        source,
        /id="room-sandbox-config"[\s\S]*type="application\/json"/,
        "room.astro must inline room sandbox config to eliminate an extra RTT",
    );
    assert.match(
        source,
        /slot="loading-backdrop"[\s\S]*fetchpriority="high"/,
        "room.astro must project a high-priority preview image into the loading-backdrop slot",
    );
});

test("ROOM_JOURNAL references valid room.json exhibit/targets and https attribution links", () => {
    const bundle = JSON.parse(fs.readFileSync(ROOM_JSON_PATH, "utf8"));
    const exhibitIds = new Set(bundle.card.diorama.exhibits.map((e) => e.id));
    const interactiveIds = new Set([
        ...bundle.card.diorama.bindings.map((b) => b.id),
        ...exhibitIds,
    ]);

    assert.ok(
        exhibitIds.has(ROOM_JOURNAL.trigger_exhibit),
        `ROOM_JOURNAL.trigger_exhibit (${ROOM_JOURNAL.trigger_exhibit}) must exist in room.json exhibits`,
    );
    assert.ok(ROOM_JOURNAL.preface.title.trim().length > 0);
    assert.ok(ROOM_JOURNAL.preface.note.trim().length > 0);
    assert.ok(
        Array.isArray(ROOM_JOURNAL.preface.links) && ROOM_JOURNAL.preface.links.length >= 2,
        "ROOM_JOURNAL.preface.links should credit pseudoyu and heyanpo",
    );

    const allLinks = [
        ...(ROOM_JOURNAL.preface.links ?? []),
        ...ROOM_JOURNAL.entries.flatMap((e) => e.links ?? []),
    ];
    for (const link of allLinks) {
        assert.ok(link.label.trim().length > 0);
        assert.match(link.url, /^https:\/\//);
    }

    for (const entry of ROOM_JOURNAL.entries) {
        assert.ok(entry.date.trim().length > 0);
        assert.ok(entry.title.trim().length > 0);
        assert.ok(entry.note.trim().length > 0);
        if (entry.target) {
            assert.ok(
                interactiveIds.has(entry.target),
                `Journal entry target (${entry.target}) must exist in room.json`,
            );
        }
    }
});
