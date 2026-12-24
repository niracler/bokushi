import assert from "node:assert/strict";
import test from "node:test";

import {
    buildSpotifyEmbedUrl,
    getDefaultSpotifyTitle,
    getSpotifyEmbedHeight,
    isSpotifyResourceType,
    isValidSpotifyId,
    parseSpotifyInput,
    parseSpotifyUrl,
} from "../src/utils/spotify.ts";

const SAMPLE_TRACK_ID = "4OQq1bcP12GQQXJNupxqfR";
const SAMPLE_ALBUM_ID = "666rsOsL45p68o5BzooByj";
const SAMPLE_PLAYLIST_ID = "6FIh7pgnRp4IMPP675VFSM";
const SAMPLE_EPISODE_ID = "512ojhOuo1ktJprKbVcKyQ";
const SAMPLE_SHOW_ID = "4rOoJ6Egrf8K2IrywzwOMk";

test("parseSpotifyUrl parses standard share URLs across all supported types", () => {
    const cases = [
        ["track", SAMPLE_TRACK_ID],
        ["album", SAMPLE_ALBUM_ID],
        ["playlist", SAMPLE_PLAYLIST_ID],
        ["episode", SAMPLE_EPISODE_ID],
        ["show", SAMPLE_SHOW_ID],
    ];

    for (const [type, id] of cases) {
        const parsed = parseSpotifyUrl(`https://open.spotify.com/${type}/${id}?si=abc123`);
        assert.deepEqual(parsed, {
            type,
            id,
            openUrl: `https://open.spotify.com/${type}/${id}`,
            uri: `spotify:${type}:${id}`,
        });
    }
});

test("parseSpotifyUrl supports localized URLs, embed URLs, trailing slashes, and URIs", () => {
    assert.deepEqual(
        parseSpotifyUrl(`  https://open.spotify.com/intl-zh/track/${SAMPLE_TRACK_ID}/?si=xyz  `),
        {
            type: "track",
            id: SAMPLE_TRACK_ID,
            openUrl: `https://open.spotify.com/track/${SAMPLE_TRACK_ID}`,
            uri: `spotify:track:${SAMPLE_TRACK_ID}`,
        },
    );

    assert.deepEqual(
        parseSpotifyUrl(
            `https://open.spotify.com/embed/album/${SAMPLE_ALBUM_ID}?utm_source=generator&theme=0`,
        ),
        {
            type: "album",
            id: SAMPLE_ALBUM_ID,
            openUrl: `https://open.spotify.com/album/${SAMPLE_ALBUM_ID}`,
            uri: `spotify:album:${SAMPLE_ALBUM_ID}`,
        },
    );

    assert.deepEqual(
        parseSpotifyUrl(`https://open.spotify.com/embed/intl-ja/playlist/${SAMPLE_PLAYLIST_ID}`),
        {
            type: "playlist",
            id: SAMPLE_PLAYLIST_ID,
            openUrl: `https://open.spotify.com/playlist/${SAMPLE_PLAYLIST_ID}`,
            uri: `spotify:playlist:${SAMPLE_PLAYLIST_ID}`,
        },
    );

    assert.deepEqual(parseSpotifyUrl(`spotify:track:${SAMPLE_TRACK_ID}`), {
        type: "track",
        id: SAMPLE_TRACK_ID,
        openUrl: `https://open.spotify.com/track/${SAMPLE_TRACK_ID}`,
        uri: `spotify:track:${SAMPLE_TRACK_ID}`,
    });
});

test("parseSpotifyUrl safely rejects invalid hosts, protocols, types, paths, and IDs", () => {
    const invalidInputs = [
        "",
        "   ",
        `http://open.spotify.com/track/${SAMPLE_TRACK_ID}`,
        `https://evil.example.com/track/${SAMPLE_TRACK_ID}`,
        `https://open.spotify.com.evil.com/track/${SAMPLE_TRACK_ID}`,
        `https://user@open.spotify.com/track/${SAMPLE_TRACK_ID}`,
        `https://open.spotify.com/artist/${SAMPLE_TRACK_ID}`,
        `https://open.spotify.com/user/someone/playlist/${SAMPLE_PLAYLIST_ID}`,
        `https://open.spotify.com/track/${SAMPLE_TRACK_ID}/extra`,
        "https://open.spotify.com/track/short-id",
        `https://open.spotify.com/track/${SAMPLE_TRACK_ID}extra`,
        "https://open.spotify.com/track/4OQq1bcP12GQQXJNupxqf!",
        `spotify:artist:${SAMPLE_TRACK_ID}`,
        `spotify:track:${SAMPLE_TRACK_ID}:extra`,
        "spotify:track:not-a-valid-id",
        "javascript:alert(1)",
    ];

    for (const input of invalidInputs) {
        assert.equal(parseSpotifyUrl(input), null, `expected null for ${JSON.stringify(input)}`);
    }
});

test("parseSpotifyInput resolves either url or explicit type + id and rejects invalid combinations", () => {
    assert.deepEqual(parseSpotifyInput({ type: "album", id: SAMPLE_ALBUM_ID }), {
        type: "album",
        id: SAMPLE_ALBUM_ID,
        openUrl: `https://open.spotify.com/album/${SAMPLE_ALBUM_ID}`,
        uri: `spotify:album:${SAMPLE_ALBUM_ID}`,
    });

    assert.equal(parseSpotifyInput({ type: "track" }), null);
    assert.equal(parseSpotifyInput({ id: SAMPLE_TRACK_ID }), null);
    assert.equal(parseSpotifyInput({ type: "song", id: "668479" }), null);
    assert.equal(
        parseSpotifyInput({ url: "https://example.com/bad", type: "track", id: SAMPLE_TRACK_ID }),
        null,
    );
});

test("buildSpotifyEmbedUrl generates default and dark theme embed URLs and rejects invalid resources", () => {
    assert.equal(
        buildSpotifyEmbedUrl({ type: "track", id: SAMPLE_TRACK_ID }),
        `https://open.spotify.com/embed/track/${SAMPLE_TRACK_ID}?utm_source=generator`,
    );

    assert.equal(
        buildSpotifyEmbedUrl({ type: "track", id: SAMPLE_TRACK_ID }, { theme: "default" }),
        `https://open.spotify.com/embed/track/${SAMPLE_TRACK_ID}?utm_source=generator`,
    );

    assert.equal(
        buildSpotifyEmbedUrl({ type: "album", id: SAMPLE_ALBUM_ID }, { theme: "dark" }),
        `https://open.spotify.com/embed/album/${SAMPLE_ALBUM_ID}?utm_source=generator&theme=0`,
    );

    assert.throws(() => buildSpotifyEmbedUrl({ type: "track", id: "invalid" }), RangeError);
});

test("getSpotifyEmbedHeight uses 152px for tracks/episodes, 352px for collections, and respects compact override", () => {
    assert.equal(getSpotifyEmbedHeight("track"), 152);
    assert.equal(getSpotifyEmbedHeight("episode"), 152);
    assert.equal(getSpotifyEmbedHeight("album"), 352);
    assert.equal(getSpotifyEmbedHeight("playlist"), 352);
    assert.equal(getSpotifyEmbedHeight("show"), 352);

    assert.equal(getSpotifyEmbedHeight("album", true), 152);
    assert.equal(getSpotifyEmbedHeight("playlist", true), 152);
    assert.equal(getSpotifyEmbedHeight("track", false), 352);
    assert.equal(getSpotifyEmbedHeight("episode", false), 352);
});

test("type guards and default titles match supported Spotify resource types", () => {
    assert.equal(isSpotifyResourceType("track"), true);
    assert.equal(isSpotifyResourceType("song"), false);
    assert.equal(isValidSpotifyId(SAMPLE_TRACK_ID), true);
    assert.equal(isValidSpotifyId("12345"), false);
    assert.equal(getDefaultSpotifyTitle("track"), "Spotify Track");
    assert.equal(getDefaultSpotifyTitle("album"), "Spotify Album");
    assert.equal(getDefaultSpotifyTitle("playlist"), "Spotify Playlist");
    assert.equal(getDefaultSpotifyTitle("episode"), "Spotify Episode");
    assert.equal(getDefaultSpotifyTitle("show"), "Spotify Show");
});
