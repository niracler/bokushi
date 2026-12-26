import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import * as nodeModule from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { brotliDecompressSync } from "node:zlib";
import { load as loadHtml } from "cheerio";

import { load, resolve } from "./extensionless-typescript-loader.mjs";

if (typeof nodeModule.registerHooks === "function") {
    nodeModule.registerHooks({ load, resolve });
} else {
    nodeModule.register("./extensionless-typescript-loader.mjs", import.meta.url);
}

const { CORE_FONT_SLICE_HREF, FONT_SLICES } = await import("../src/data/font-slices.ts");

const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));
const SOURCE_FONT_PATH = `${REPO_ROOT}scripts/fonts/jf-openhuninn-2.1.subset.woff2`;
const OLD_PUBLIC_FONT_PATH = `${REPO_ROOT}public/fonts/jf-openhuninn-2.1.subset.woff2`;
const FONT_CHARS_PATH = `${REPO_ROOT}scripts/font-chars.txt`;
const FONT_FACES_CSS_PATH = `${REPO_ROOT}src/styles/font-faces.css`;
const BASE_HEAD_PATH = `${REPO_ROOT}src/components/BaseHead.astro`;

const WOFF2_KNOWN_TAGS = [
    "cmap",
    "head",
    "hhea",
    "hmtx",
    "maxp",
    "name",
    "OS/2",
    "post",
    "cvt ",
    "fpgm",
    "glyf",
    "loca",
    "prep",
    "CFF ",
    "VORG",
    "EBDT",
    "EBLC",
    "gasp",
    "hdmx",
    "kern",
    "LTSH",
    "PCLT",
    "VDMX",
    "vhea",
    "vmtx",
    "BASE",
    "GDEF",
    "GPOS",
    "GSUB",
    "EBSC",
    "JSTF",
    "MATH",
    "CBDT",
    "CBLC",
    "COLR",
    "CPAL",
    "SVG ",
    "sbix",
    "acnt",
    "avar",
    "bdat",
    "bloc",
    "bsln",
    "cvar",
    "fdsc",
    "feat",
    "fmtx",
    "fvar",
    "gvar",
    "hsty",
    "just",
    "lcar",
    "mort",
    "morx",
    "opbd",
    "prop",
    "trak",
    "Zapf",
    "Silf",
    "Glat",
    "Gloc",
    "Feat",
    "Sill",
];

function readUIntBase128(buf, offset) {
    let accum = 0;
    for (let i = 0; i < 5; i += 1) {
        const byte = buf[offset + i];
        accum = (accum << 7) | (byte & 0x7f);
        if ((byte & 0x80) === 0) {
            return { value: accum, nextOffset: offset + i + 1 };
        }
    }
    throw new Error("Invalid UIntBase128 in WOFF2");
}

function readWoff2CmapCodepoints(filePath) {
    const buf = readFileSync(filePath);
    assert.equal(buf.toString("ascii", 0, 4), "wOF2", `${filePath} must be a valid WOFF2 file`);

    const numTables = buf.readUInt16BE(12);
    const totalCompressedSize = buf.readUInt32BE(20);

    let offset = 48;
    const entries = [];
    for (let i = 0; i < numTables; i += 1) {
        const flags = buf[offset];
        offset += 1;
        const tagIndex = flags & 0x3f;
        const transformVersion = (flags >> 6) & 0x03;

        let tag;
        if (tagIndex === 63) {
            tag = buf.toString("ascii", offset, offset + 4);
            offset += 4;
        } else {
            tag = WOFF2_KNOWN_TAGS[tagIndex];
        }

        const orig = readUIntBase128(buf, offset);
        offset = orig.nextOffset;

        const isGlyfOrLoca = tag === "glyf" || tag === "loca";
        const hasTransformLength = isGlyfOrLoca ? transformVersion !== 3 : transformVersion !== 0;

        let streamLength = orig.value;
        if (hasTransformLength) {
            const transformed = readUIntBase128(buf, offset);
            offset = transformed.nextOffset;
            streamLength = transformed.value;
        }

        entries.push({ tag, streamLength });
    }

    const compressed = buf.subarray(offset, offset + totalCompressedSize);
    const decompressed = brotliDecompressSync(compressed);

    let tableOffset = 0;
    let cmapBuf = null;
    for (const entry of entries) {
        if (entry.tag === "cmap") {
            cmapBuf = decompressed.subarray(tableOffset, tableOffset + entry.streamLength);
            break;
        }
        tableOffset += entry.streamLength;
    }

    assert.ok(cmapBuf, `${filePath} missing cmap table`);

    const numSubtables = cmapBuf.readUInt16BE(2);
    const codepoints = new Set();

    for (let i = 0; i < numSubtables; i += 1) {
        const recordOffset = 4 + i * 8;
        const platformId = cmapBuf.readUInt16BE(recordOffset);
        const encodingId = cmapBuf.readUInt16BE(recordOffset + 2);
        const subtableOffset = cmapBuf.readUInt32BE(recordOffset + 4);

        const isUnicode =
            platformId === 0 || (platformId === 3 && (encodingId === 1 || encodingId === 10));
        if (!isUnicode) continue;

        const format = cmapBuf.readUInt16BE(subtableOffset);
        if (format === 4) {
            const segCount = cmapBuf.readUInt16BE(subtableOffset + 6) / 2;
            const endCodeBase = subtableOffset + 14;
            const startCodeBase = endCodeBase + segCount * 2 + 2;
            const idDeltaBase = startCodeBase + segCount * 2;
            const idRangeOffsetBase = idDeltaBase + segCount * 2;

            for (let s = 0; s < segCount; s += 1) {
                const endCode = cmapBuf.readUInt16BE(endCodeBase + s * 2);
                const startCode = cmapBuf.readUInt16BE(startCodeBase + s * 2);
                if (startCode === 0xffff && endCode === 0xffff) continue;

                const idDelta = cmapBuf.readInt16BE(idDeltaBase + s * 2);
                const idRangeOffset = cmapBuf.readUInt16BE(idRangeOffsetBase + s * 2);

                for (let cp = startCode; cp <= endCode; cp += 1) {
                    let glyphId = 0;
                    if (idRangeOffset === 0) {
                        glyphId = (cp + idDelta) & 0xffff;
                    } else {
                        const glyphAddr =
                            idRangeOffsetBase + s * 2 + idRangeOffset + (cp - startCode) * 2;
                        const rawGlyph = cmapBuf.readUInt16BE(glyphAddr);
                        glyphId = rawGlyph === 0 ? 0 : (rawGlyph + idDelta) & 0xffff;
                    }
                    if (glyphId !== 0) {
                        codepoints.add(cp);
                    }
                }
            }
        } else if (format === 12) {
            const numGroups = cmapBuf.readUInt32BE(subtableOffset + 12);
            for (let g = 0; g < numGroups; g += 1) {
                const groupOffset = subtableOffset + 16 + g * 12;
                const startCharCode = cmapBuf.readUInt32BE(groupOffset);
                const endCharCode = cmapBuf.readUInt32BE(groupOffset + 4);
                const startGlyphId = cmapBuf.readUInt32BE(groupOffset + 8);
                for (let cp = startCharCode; cp <= endCharCode; cp += 1) {
                    if (startGlyphId + (cp - startCharCode) !== 0) {
                        codepoints.add(cp);
                    }
                }
            }
        }
    }

    return codepoints;
}

function parseUnicodeRange(rangeValue) {
    const codepoints = new Set();
    const tokens = rangeValue
        .split(",")
        .map((token) => token.trim())
        .filter(Boolean);

    for (const token of tokens) {
        const rangeMatch = /^U\+([0-9A-Fa-f]+)-([0-9A-Fa-f]+)$/.exec(token);
        if (rangeMatch) {
            const start = Number.parseInt(rangeMatch[1], 16);
            const end = Number.parseInt(rangeMatch[2], 16);
            assert.ok(start <= end, `Invalid unicode-range span: ${token}`);
            for (let cp = start; cp <= end; cp += 1) {
                codepoints.add(cp);
            }
            continue;
        }

        const singleMatch = /^U\+([0-9A-Fa-f]+)$/.exec(token);
        assert.ok(singleMatch, `Unsupported unicode-range token: ${token}`);
        codepoints.add(Number.parseInt(singleMatch[1], 16));
    }

    return codepoints;
}

function parseFontFaceBlocks(cssText) {
    const blocks = [];
    const blockRegex = /@font-face\s*\{([\s\S]*?)\}/g;
    for (const match of cssText.matchAll(blockRegex)) {
        const body = match[1];
        const fontFamily = /font-family:\s*"([^"]+)"\s*;/.exec(body)?.[1];
        const srcHref = /src:\s*url\("([^"]+)"\)\s*format\("woff2"\)\s*;/.exec(body)?.[1];
        const fontDisplay = /font-display:\s*([a-z-]+)\s*;/.exec(body)?.[1];
        const unicodeRangeRaw = /unicode-range:\s*([\s\S]*?)\s*;/.exec(body)?.[1];

        blocks.push({
            fontFamily,
            srcHref,
            fontDisplay,
            unicodeRange: unicodeRangeRaw ? parseUnicodeRange(unicodeRangeRaw) : new Set(),
        });
    }
    return blocks;
}

test("all font slices exist in public/fonts with content hashes and respect size budgets", () => {
    assert.ok(existsSync(SOURCE_FONT_PATH), "Source font must live under scripts/fonts/");
    assert.ok(
        !existsSync(OLD_PUBLIC_FONT_PATH),
        "Monolithic subset font must not remain in public/fonts/",
    );
    assert.ok(FONT_SLICES.length >= 2, "Expected multiple frequency-ranked font slices");
    assert.equal(CORE_FONT_SLICE_HREF, FONT_SLICES[0].href);

    for (const slice of FONT_SLICES) {
        assert.match(
            slice.fileName,
            /^jf-openhuninn-2\.1-s\d+\.[0-9a-f]{8}\.woff2$/,
            `Slice file must include 8-char content hash: ${slice.fileName}`,
        );
        assert.equal(slice.href, `/fonts/${slice.fileName}`);

        const absPath = `${REPO_ROOT}public/fonts/${slice.fileName}`;
        assert.ok(existsSync(absPath), `Missing generated font slice: ${absPath}`);

        const size = statSync(absPath).size;
        assert.equal(size, slice.bytes, `Recorded byte size mismatch for ${slice.fileName}`);
        assert.ok(size <= 150_000, `${slice.fileName} (${size} bytes) exceeds 150 KB cap`);
        if (slice.index === 0) {
            assert.ok(size <= 125_000, `Slice 0 (${size} bytes) exceeds 125 KB cap`);
        }
    }
});

test("font-faces.css unicode-range union losslessly covers source font, supported font-chars.txt, and ASCII", () => {
    const cssText = readFileSync(FONT_FACES_CSS_PATH, "utf8");
    const blocks = parseFontFaceBlocks(cssText);

    assert.equal(blocks.length, FONT_SLICES.length);

    const unionRange = new Set();

    for (let i = 0; i < blocks.length; i += 1) {
        const block = blocks[i];
        const slice = FONT_SLICES[i];

        assert.equal(block.fontFamily, "jf-openhuninn-2.0");
        assert.equal(block.fontDisplay, "swap");
        assert.equal(block.srcHref, slice.href);

        const sliceCmap = readWoff2CmapCodepoints(`${REPO_ROOT}public/fonts/${slice.fileName}`);
        assert.equal(
            block.unicodeRange.size,
            sliceCmap.size,
            `CSS unicode-range count must exactly match binary cmap for ${slice.fileName}`,
        );
        for (const cp of sliceCmap) {
            assert.ok(
                block.unicodeRange.has(cp),
                `${slice.fileName} missing U+${cp.toString(16).toUpperCase()} in CSS unicode-range`,
            );
            assert.ok(
                !unionRange.has(cp),
                `Duplicate U+${cp.toString(16).toUpperCase()} across font slices`,
            );
            unionRange.add(cp);
        }
    }

    // Full printable ASCII U+0020..U+007E must be in Slice 0
    for (let cp = 0x20; cp <= 0x7e; cp += 1) {
        assert.ok(
            blocks[0].unicodeRange.has(cp),
            `Slice 0 missing ASCII U+${cp.toString(16).toUpperCase().padStart(4, "0")}`,
        );
    }

    // Union must cover 100% of source font codepoints (zero dropped glyphs)
    const sourceCmap = readWoff2CmapCodepoints(SOURCE_FONT_PATH);
    for (const cp of sourceCmap) {
        assert.ok(
            unionRange.has(cp),
            `Source font glyph U+${cp.toString(16).toUpperCase()} dropped from font slices`,
        );
    }

    // Union must cover 100% of scripts/font-chars.txt codepoints supported by the source font
    const fontCharsRaw = readFileSync(FONT_CHARS_PATH, "utf8");
    for (const ch of fontCharsRaw) {
        if (ch === "\n" || ch === "\r") continue;
        const cp = ch.codePointAt(0);
        if (sourceCmap.has(cp)) {
            assert.ok(
                unionRange.has(cp),
                `Supported font-chars.txt glyph ${ch} (U+${cp.toString(16).toUpperCase()}) missing`,
            );
        }
    }
});

test("BaseHead.astro imports font-faces.css and preloads only Slice 0", () => {
    const source = readFileSync(BASE_HEAD_PATH, "utf8");

    assert.ok(
        source.includes('import "../styles/font-faces.css";'),
        "BaseHead.astro must import ../styles/font-faces.css",
    );
    assert.ok(
        source.includes("CORE_FONT_SLICE_HREF"),
        "BaseHead.astro must reference CORE_FONT_SLICE_HREF",
    );
    assert.ok(
        !source.includes("jf-openhuninn-2.1.subset.woff2"),
        "BaseHead.astro must not reference monolithic jf-openhuninn-2.1.subset.woff2",
    );

    const $ = loadHtml(source);
    const fontPreloads = $('link[rel="preload"][as="font"]');
    assert.equal(fontPreloads.length, 1, "BaseHead.astro must preload only Slice 0");
    const preloadHref = fontPreloads.first().attr("href") ?? "";
    assert.ok(
        preloadHref.includes("coreFontPreloadHref") || preloadHref.includes("CORE_FONT_SLICE_HREF"),
        `The single font preload link must point to Slice 0, got: ${preloadHref}`,
    );
});
