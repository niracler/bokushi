#!/usr/bin/env python3
"""Split scripts/fonts/jf-openhuninn-2.1.subset.woff2 into frequency-ranked WOFF2 slices.

Run with:
    uv run --with 'fonttools[woff]' python3 scripts/split-font.py
"""

from __future__ import annotations

import hashlib
import io
import os
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

REPO_ROOT = Path(__file__).resolve().parent.parent
SOURCE_FONT = REPO_ROOT / "scripts" / "fonts" / "jf-openhuninn-2.1.subset.woff2"
FONT_CHARS_PATH = REPO_ROOT / "scripts" / "font-chars.txt"
OUTPUT_FONT_DIR = REPO_ROOT / "public" / "fonts"
FONT_FACES_CSS_PATH = REPO_ROOT / "src" / "styles" / "font-faces.css"
FONT_SLICES_TS_PATH = REPO_ROOT / "src" / "data" / "font-slices.ts"

FONT_FAMILY = "jf-openhuninn-2.0"
SLICE_PREFIX = "jf-openhuninn-2.1-s"

# Size targets in bytes
TARGET_SLICE0_BYTES = 98_000
MAX_SLICE0_BYTES = 112_000
TARGET_SLICE_BYTES = 92_000
MAX_SLICE_BYTES = 108_000
MIN_TAIL_SLICE_BYTES = 55_000
SLICE_OVERHEAD_BYTES = 4_500

FREQUENCY_SCAN_TARGETS: list[tuple[str, tuple[str, ...]]] = [
    ("src/content/blog", (".md", ".mdx")),
    ("src/content/monthly", (".md", ".mdx")),
    ("src/content/til", (".md", ".mdx")),
    ("src/components", (".astro", ".ts")),
    ("src/pages", (".astro", ".ts", ".js")),
    ("src/layouts", (".astro",)),
    ("src/i18n", (".ts",)),
    ("src/data", (".ts",)),
]

SLICE0_PRIORITY_FILES = [
    "src/pages/index.astro",
    "src/pages/en/index.astro",
    "src/components/Header.astro",
    "src/components/Footer.astro",
    "src/i18n/ui.ts",
    "src/consts.ts",
]

SKIP_DATA_FILES = {FONT_SLICES_TS_PATH.resolve()}


def collect_character_frequencies() -> Counter[int]:
    """Count character frequencies across site content, UI, and data files."""
    counts: Counter[int] = Counter()

    for rel_dir, extensions in FREQUENCY_SCAN_TARGETS:
        abs_dir = REPO_ROOT / rel_dir
        if not abs_dir.is_dir():
            continue
        for root, _dirs, files in os.walk(abs_dir):
            for fname in sorted(files):
                if not fname.endswith(extensions):
                    continue
                filepath = (Path(root) / fname).resolve()
                if filepath in SKIP_DATA_FILES:
                    continue
                text = filepath.read_text(encoding="utf-8")
                for ch in text:
                    counts[ord(ch)] += 1

    consts_path = REPO_ROOT / "src" / "consts.ts"
    if consts_path.is_file():
        for ch in consts_path.read_text(encoding="utf-8"):
            counts[ord(ch)] += 1

    return counts


COMMENT_PATTERNS = (
    re.compile(r"<!--[\s\S]*?-->"),
    re.compile(r"/\*[\s\S]*?\*/"),
    re.compile(r"(^|[^\S\r\n])//[^\r\n]*", re.MULTILINE),
)


def strip_source_comments(text: str) -> str:
    """Strip HTML/JS/CSS comments so non-rendered comments do not occupy Slice 0."""
    for pattern in COMMENT_PATTERNS:
        text = pattern.sub("", text)
    return text


def collect_slice0_mandatory(source_cmap: set[int]) -> set[int]:
    """Collect ASCII printable, common punctuation, and core site/home UI glyphs."""
    mandatory: set[int] = set()

    # Full printable ASCII (U+0020..U+007E)
    mandatory.update(range(0x0020, 0x007F))

    # Common general punctuation, CJK symbols/punctuation, and fullwidth forms
    for start, end in (
        (0x2000, 0x206F),
        (0x3000, 0x303F),
        (0xFF00, 0xFFEF),
    ):
        mandatory.update(cp for cp in range(start, end + 1) if cp in source_cmap)

    # All rendered glyphs used on home pages, header, footer, i18n UI, and site constants
    for rel_path in SLICE0_PRIORITY_FILES:
        abs_path = REPO_ROOT / rel_path
        if not abs_path.is_file():
            continue
        text = strip_source_comments(abs_path.read_text(encoding="utf-8"))
        for ch in text:
            cp = ord(ch)
            if cp in source_cmap:
                mandatory.add(cp)

    return mandatory & source_cmap


def decompress_source_ttf(source_woff2_bytes: bytes) -> tuple[bytes, dict[int, str], dict[str, int]]:
    """Decompress WOFF2 once to TTF bytes and extract cmap + per-glyph byte weights."""
    with TTFont(io.BytesIO(source_woff2_bytes), recalcTimestamp=False) as font:
        cmap = dict(font.getBestCmap())
        glyf = font["glyf"]
        glyph_weights: dict[str, int] = {}
        for gname in set(cmap.values()):
            raw = glyf[gname].compile(glyf)
            glyph_weights[gname] = max(len(raw), 16)

        font.flavor = None
        ttf_buf = io.BytesIO()
        font.save(ttf_buf)
        ttf_bytes = ttf_buf.getvalue()

    return ttf_bytes, cmap, glyph_weights


def subset_to_woff2(source_ttf_bytes: bytes, unicodes: list[int]) -> tuple[bytes, list[int]]:
    """Subset uncompressed source TTF bytes to WOFF2 and return (woff2_bytes, actual_cmap)."""
    font = TTFont(io.BytesIO(source_ttf_bytes), recalcTimestamp=False)
    options = Options()
    options.flavor = "woff2"
    options.recalc_timestamp = False
    options.recalc_bounds = False

    subsetter = Subsetter(options=options)
    subsetter.populate(unicodes=unicodes)
    subsetter.subset(font)

    font.flavor = "woff2"
    out = io.BytesIO()
    font.save(out)
    woff2_bytes = out.getvalue()
    actual_cps = sorted(font.getBestCmap().keys())
    font.close()
    return woff2_bytes, actual_cps


def format_unicode_ranges(codepoints: list[int]) -> list[str]:
    """Compress sorted integer codepoints into compact CSS unicode-range tokens."""
    if not codepoints:
        return []

    sorted_cps = sorted(set(codepoints))
    ranges: list[str] = []
    start = prev = sorted_cps[0]

    for cp in sorted_cps[1:]:
        if cp == prev + 1:
            prev = cp
        else:
            ranges.append(
                f"U+{start:04X}" if start == prev else f"U+{start:04X}-{prev:04X}"
            )
            start = prev = cp

    ranges.append(f"U+{start:04X}" if start == prev else f"U+{start:04X}-{prev:04X}")
    return ranges


def wrap_unicode_range_css(ranges: list[str], indent: str = "    ", max_width: int = 100) -> str:
    """Format unicode-range property cleanly within Biome's 100-char line width."""
    prefix = f"{indent}unicode-range: "
    one_line = prefix + ", ".join(ranges) + ";"
    if len(one_line) <= max_width:
        return one_line

    cont_indent = indent + "    "
    lines = [f"{indent}unicode-range:"]
    current = cont_indent
    for idx, token in enumerate(ranges):
        suffix = ";" if idx == len(ranges) - 1 else ","
        piece = token + suffix
        if current == cont_indent:
            current += piece
        elif len(current) + 1 + len(piece) <= max_width:
            current += " " + piece
        else:
            lines.append(current)
            current = cont_indent + piece
    if current.strip():
        lines.append(current)
    return "\n".join(lines)


def pack_slice_groups(
    ttf_bytes: bytes,
    mandatory_groups: list[tuple[list[int], int]],
    candidate_groups: list[tuple[list[int], int]],
    ratio: float,
    target_bytes: int,
    max_bytes: int,
) -> tuple[int, bytes, list[int]]:
    """Pack leading candidate glyph groups using glyf-weight estimate, adjusting if needed."""
    base_weight = sum(w for _, w in mandatory_groups)
    base_cps = [cp for cps, _ in mandatory_groups for cp in cps]

    # Estimate how many candidate groups hit target_bytes
    running_weight = base_weight
    take = 0
    for idx, (_cps, w) in enumerate(candidate_groups):
        est_size = SLICE_OVERHEAD_BYTES + (running_weight + w) * ratio
        if est_size > target_bytes and (mandatory_groups or idx > 0):
            break
        running_weight += w
        take = idx + 1

    if not mandatory_groups and take == 0 and candidate_groups:
        take = 1

    # Build once and adjust proportionally until within [target * 0.85, max_bytes]
    min_take = 0 if mandatory_groups else 1
    for _ in range(10):
        chosen_cps = base_cps + [cp for cps, _ in candidate_groups[:take] for cp in cps]
        data, actual = subset_to_woff2(ttf_bytes, chosen_cps)
        size = len(data)
        if size <= max_bytes and (size >= target_bytes * 0.88 or take == len(candidate_groups)):
            return take, data, actual

        if size > max_bytes:
            if take <= min_take:
                return take, data, actual
            excess_ratio = (size - target_bytes) / max(size - SLICE_OVERHEAD_BYTES, 1)
            shrink = max(1, int(max(take, 20) * max(excess_ratio, 0.08)))
            take = max(min_take, take - shrink)
        else:
            if take >= len(candidate_groups):
                return take, data, actual
            deficit_ratio = (target_bytes - size) / max(size, 1)
            grow = max(1, int(max(take, 20) * max(deficit_ratio, 0.05)))
            take = min(len(candidate_groups), take + grow)

    chosen_cps = base_cps + [cp for cps, _ in candidate_groups[:take] for cp in cps]
    data, actual = subset_to_woff2(ttf_bytes, chosen_cps)
    return take, data, actual


def build_slices(
    source_woff2_bytes: bytes,
    ttf_bytes: bytes,
    cmap: dict[int, str],
    glyph_weights: dict[str, int],
) -> list[dict]:
    """Partition all source codepoints into balanced frequency-ranked slices."""
    source_cmap = set(cmap.keys())
    counts = collect_character_frequencies()
    slice0_mandatory = collect_slice0_mandatory(source_cmap)

    # Group codepoints sharing the same glyph so cmap aliases always stay in one slice
    glyph_to_cps: dict[str, list[int]] = defaultdict(list)
    for cp, gname in cmap.items():
        glyph_to_cps[gname].append(cp)
    for cps in glyph_to_cps.values():
        cps.sort()

    total_glyf_weight = sum(glyph_weights[g] for g in glyph_to_cps)
    ratio = (len(source_woff2_bytes) - SLICE_OVERHEAD_BYTES) / max(total_glyf_weight, 1)

    mandatory_groups: list[tuple[list[int], int]] = []
    candidate_groups_ranked: list[tuple[int, int, list[int], int]] = []

    for gname, cps in glyph_to_cps.items():
        weight = glyph_weights[gname]
        if any(cp in slice0_mandatory for cp in cps):
            mandatory_groups.append((cps, weight))
        else:
            max_freq = max(counts.get(cp, 0) for cp in cps)
            candidate_groups_ranked.append((-max_freq, cps[0], cps, weight))

    mandatory_groups.sort(key=lambda item: item[0][0])
    candidate_groups_ranked.sort(key=lambda item: (item[0], item[1]))
    remaining_groups: list[tuple[list[int], int]] = [
        (cps, w) for _, _, cps, w in candidate_groups_ranked
    ]

    slices: list[tuple[list[tuple[list[int], int]], bytes, list[int]]] = []
    assigned_cps: set[int] = set()

    # Slice 0: mandatory ASCII/punctuation/UI/home + top frequent characters
    s0_take, s0_data, s0_actual = pack_slice_groups(
        ttf_bytes,
        mandatory_groups,
        remaining_groups,
        ratio,
        TARGET_SLICE0_BYTES,
        MAX_SLICE0_BYTES,
    )
    s0_groups = mandatory_groups + remaining_groups[:s0_take]
    slices.append((s0_groups, s0_data, s0_actual))
    assigned_cps.update(s0_actual)
    remaining_groups = [
        (cps, w)
        for cps, w in remaining_groups[s0_take:]
        if not all(cp in assigned_cps for cp in cps)
    ]

    # Remaining slices: frequency-ordered balanced packing
    while remaining_groups:
        take, data, actual = pack_slice_groups(
            ttf_bytes,
            [],
            remaining_groups,
            ratio,
            TARGET_SLICE_BYTES,
            MAX_SLICE_BYTES,
        )
        # Filter out any secondary codepoints already emitted by earlier slices
        filtered_actual = [cp for cp in actual if cp not in assigned_cps]
        if len(filtered_actual) != len(actual):
            data, actual = subset_to_woff2(ttf_bytes, filtered_actual)
        slices.append((remaining_groups[:take], data, actual))
        assigned_cps.update(actual)
        remaining_groups = [
            (cps, w)
            for cps, w in remaining_groups[take:]
            if not all(cp in assigned_cps for cp in cps)
        ]

    # Rebalance the final two slices if the trailing slice is too small
    if len(slices) >= 3 and len(slices[-1][1]) < MIN_TAIL_SLICE_BYTES:
        combined_groups = slices[-2][0] + slices[-1][0]
        half_weight = sum(w for _, w in combined_groups) / 2
        acc_w = 0
        split_idx = max(1, len(combined_groups) // 2)
        for idx, (_cps, w) in enumerate(combined_groups):
            acc_w += w
            if acc_w >= half_weight:
                split_idx = max(1, min(len(combined_groups) - 1, idx + 1))
                break
        left_groups = combined_groups[:split_idx]
        right_groups = combined_groups[split_idx:]
        left_data, left_actual = subset_to_woff2(
            ttf_bytes, [cp for cps, _ in left_groups for cp in cps]
        )
        right_data, right_actual = subset_to_woff2(
            ttf_bytes, [cp for cps, _ in right_groups for cp in cps]
        )
        slices[-2] = (left_groups, left_data, left_actual)
        slices[-1] = (right_groups, right_data, right_actual)

    results: list[dict] = []
    for idx, (_groups, data, actual_cps) in enumerate(slices):
        digest = hashlib.sha256(data).hexdigest()[:8]
        file_name = f"{SLICE_PREFIX}{idx}.{digest}.woff2"
        ranges = format_unicode_ranges(actual_cps)
        results.append(
            {
                "index": idx,
                "file_name": file_name,
                "href": f"/fonts/{file_name}",
                "bytes": len(data),
                "data": data,
                "codepoints": actual_cps,
                "unicode_ranges": ranges,
            }
        )

    return results


def verify_invariants(slices: list[dict], source_cmap: set[int], font_chars: set[int]) -> None:
    """Verify lossless, disjoint slicing and size constraints."""
    union_cps: set[int] = set()
    for s in slices:
        cps = set(s["codepoints"])
        overlap = union_cps & cps
        if overlap:
            raise RuntimeError(f"Duplicate codepoints across slices: {len(overlap)}")
        union_cps |= cps

        limit = 125_000 if s["index"] == 0 else 150_000
        if s["bytes"] > limit:
            raise RuntimeError(
                f"Slice {s['index']} ({s['bytes']} bytes) exceeds {limit} byte limit"
            )

    missing_from_slices = source_cmap - union_cps
    if missing_from_slices:
        raise RuntimeError(
            f"Dropped {len(missing_from_slices)} codepoint(s) from source font!"
        )

    ascii_printable = set(range(0x0020, 0x007F))
    missing_ascii = ascii_printable - set(slices[0]["codepoints"])
    if missing_ascii:
        raise RuntimeError(
            f"Slice 0 missing {len(missing_ascii)} ASCII printable codepoint(s)!"
        )

    supported_font_chars = font_chars & source_cmap
    missing_supported = supported_font_chars - union_cps
    if missing_supported:
        raise RuntimeError(
            f"Slices missing {len(missing_supported)} supported font-chars.txt codepoints!"
        )


def write_outputs(slices: list[dict]) -> None:
    """Write hashed WOFF2 slice files, font-faces.css, and font-slices.ts."""
    OUTPUT_FONT_DIR.mkdir(parents=True, exist_ok=True)

    # Remove previously generated slice files
    for existing in OUTPUT_FONT_DIR.glob(f"{SLICE_PREFIX}*.woff2"):
        existing.unlink()

    for s in slices:
        (OUTPUT_FONT_DIR / s["file_name"]).write_bytes(s["data"])

    # Generate src/styles/font-faces.css
    css_blocks = [
        "/* Auto-generated by scripts/split-font.py — do not edit by hand. */",
    ]
    for s in slices:
        ur_css = wrap_unicode_range_css(s["unicode_ranges"])
        css_blocks.append(
            "\n".join(
                [
                    "@font-face {",
                    f'    font-family: "{FONT_FAMILY}";',
                    f'    src: url("{s["href"]}") format("woff2");',
                    "    font-weight: normal;",
                    "    font-style: normal;",
                    "    font-display: swap;",
                    ur_css,
                    "}",
                ]
            )
        )
    FONT_FACES_CSS_PATH.write_text("\n\n".join(css_blocks) + "\n", encoding="utf-8")

    # Generate src/data/font-slices.ts
    ts_lines = [
        "// Auto-generated by scripts/split-font.py — do not edit by hand.",
        "",
        "export interface FontSliceMeta {",
        "    readonly index: number;",
        "    readonly fileName: string;",
        "    readonly href: string;",
        "    readonly bytes: number;",
        "    readonly codepointCount: number;",
        "}",
        "",
        "export const FONT_SLICES: readonly FontSliceMeta[] = [",
    ]
    for s in slices:
        ts_lines.extend(
            [
                "    {",
                f"        index: {s['index']},",
                f'        fileName: "{s["file_name"]}",',
                f'        href: "{s["href"]}",',
                f"        bytes: {s['bytes']},",
                f"        codepointCount: {len(s['codepoints'])},",
                "    },",
            ]
        )
    ts_lines.extend(
        [
            "] as const;",
            "",
            "export const CORE_FONT_SLICE_HREF = FONT_SLICES[0].href;",
            "",
        ]
    )
    FONT_SLICES_TS_PATH.write_text("\n".join(ts_lines), encoding="utf-8")


def main() -> int:
    if not SOURCE_FONT.is_file():
        print(f"Error: source font not found at {SOURCE_FONT}", file=sys.stderr)
        return 1

    source_woff2_bytes = SOURCE_FONT.read_bytes()
    ttf_bytes, cmap, glyph_weights = decompress_source_ttf(source_woff2_bytes)
    source_cmap = set(cmap.keys())

    font_chars = {
        ord(ch)
        for ch in FONT_CHARS_PATH.read_text(encoding="utf-8")
        if ch not in ("\n", "\r")
    }
    supported_font_chars = font_chars & source_cmap
    unsupported_font_chars = font_chars - source_cmap

    slices = build_slices(source_woff2_bytes, ttf_bytes, cmap, glyph_weights)
    verify_invariants(slices, source_cmap, font_chars)
    write_outputs(slices)

    total_bytes = sum(s["bytes"] for s in slices)
    print(
        f"Source font: {len(source_woff2_bytes):,} bytes, {len(source_cmap)} codepoints "
        f"({len(supported_font_chars)}/{len(font_chars)} font-chars.txt supported; "
        f"{len(unsupported_font_chars)} not present in jf-openhuninn-2.1)"
    )
    for s in slices:
        print(
            f"  s{s['index']}: {s['file_name']} — {s['bytes']:,} bytes "
            f"({s['bytes'] / 1024:.1f} KiB), {len(s['codepoints'])} codepoints, "
            f"{len(s['unicode_ranges'])} unicode-range tokens"
        )
    print(f"Total across {len(slices)} slices: {total_bytes:,} bytes ({total_bytes / 1024:.1f} KiB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
