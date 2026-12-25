export const SPOTIFY_RESOURCE_TYPES = ["track", "album", "playlist", "episode", "show"] as const;

export type SpotifyResourceType = (typeof SPOTIFY_RESOURCE_TYPES)[number];

export type SpotifyEmbedTheme = "default" | "dark";

export interface SpotifyResource {
    type: SpotifyResourceType;
    id: string;
    openUrl: string;
    uri: string;
}

export interface SpotifyPlayerInput {
    url?: string;
    type?: string;
    id?: string;
}

const SPOTIFY_ORIGIN = "https://open.spotify.com";
const SPOTIFY_ID_PATTERN = /^[A-Za-z0-9]{22}$/;
const SPOTIFY_LOCALE_SEGMENT_PATTERN = /^intl-[a-z]{2}(?:-[a-z]{2})?$/i;

const DEFAULT_TITLES: Record<SpotifyResourceType, string> = {
    track: "Spotify Track",
    album: "Spotify Album",
    playlist: "Spotify Playlist",
    episode: "Spotify Episode",
    show: "Spotify Show",
};

export function isSpotifyResourceType(value: string): value is SpotifyResourceType {
    return (SPOTIFY_RESOURCE_TYPES as readonly string[]).includes(value);
}

export function isValidSpotifyId(value: string): boolean {
    return SPOTIFY_ID_PATTERN.test(value);
}

function buildResource(type: SpotifyResourceType, id: string): SpotifyResource {
    return {
        type,
        id,
        openUrl: `${SPOTIFY_ORIGIN}/${type}/${id}`,
        uri: `spotify:${type}:${id}`,
    };
}

export function parseSpotifyUrl(input: string): SpotifyResource | null {
    const trimmed = input.trim();
    if (!trimmed) return null;

    if (trimmed.startsWith("spotify:")) {
        const parts = trimmed.split(":");
        if (parts.length !== 3) return null;
        const [, type, id] = parts;
        if (!isSpotifyResourceType(type) || !isValidSpotifyId(id)) {
            return null;
        }
        return buildResource(type, id);
    }

    if (!trimmed.startsWith(`${SPOTIFY_ORIGIN}/`) || !URL.canParse(trimmed)) {
        return null;
    }

    const parsed = new URL(trimmed);
    if (parsed.origin !== SPOTIFY_ORIGIN || parsed.username !== "" || parsed.password !== "") {
        return null;
    }

    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments[0] === "embed") {
        segments.shift();
    }
    if (segments[0] && SPOTIFY_LOCALE_SEGMENT_PATTERN.test(segments[0])) {
        segments.shift();
    }

    if (segments.length !== 2) return null;
    const [type, id] = segments;
    if (!isSpotifyResourceType(type) || !isValidSpotifyId(id)) {
        return null;
    }

    return buildResource(type, id);
}

export function parseSpotifyInput(input: SpotifyPlayerInput): SpotifyResource | null {
    if (input.url !== undefined) {
        return parseSpotifyUrl(input.url);
    }

    if (!input.type || !input.id) {
        return null;
    }

    const type = input.type.trim();
    const id = input.id.trim();
    if (!isSpotifyResourceType(type) || !isValidSpotifyId(id)) {
        return null;
    }

    return buildResource(type, id);
}

export function getSpotifyEmbedHeight(type: SpotifyResourceType, compact?: boolean): 152 | 352 {
    if (typeof compact === "boolean") {
        return compact ? 152 : 352;
    }

    return type === "track" || type === "episode" ? 152 : 352;
}

export function buildSpotifyEmbedUrl(
    resource: Pick<SpotifyResource, "type" | "id">,
    options?: { theme?: SpotifyEmbedTheme },
): string {
    if (!isSpotifyResourceType(resource.type) || !isValidSpotifyId(resource.id)) {
        throw new RangeError(
            `Invalid Spotify resource: ${String(resource.type)}/${String(resource.id)}`,
        );
    }

    const themeParam = options?.theme === "dark" ? "&theme=0" : "";
    return `${SPOTIFY_ORIGIN}/embed/${resource.type}/${resource.id}?utm_source=generator${themeParam}`;
}

export function getDefaultSpotifyTitle(type: SpotifyResourceType): string {
    return DEFAULT_TITLES[type];
}
