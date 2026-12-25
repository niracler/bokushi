/// <reference path="../.astro/types.d.ts" />
/// <reference types="unplugin-icons/types/astro" />

declare module "virtual:site-stats" {
    const stats: { totalChars: number; totalMinutes: number; totalArticles: number };
    export default stats;
}

// Cloudflare bindings type declarations

interface Env {
    CHANNEL_ARCHIVE: DurableObjectNamespace;
    CHANNEL_MEDIA: R2Bucket;
    TRIP_PHOTOS: R2Bucket;
    LIKES: KVNamespace;
    SESSIONS: KVNamespace;
    COMMENTS_DB: D1Database;
    TURNSTILE_SECRET_KEY: string;
    ADMIN_TOKEN: string;
    GITHUB_CLIENT_ID?: string;
    GITHUB_CLIENT_SECRET?: string;
    GOOGLE_CLIENT_ID?: string;
    GOOGLE_CLIENT_SECRET?: string;
    DISCORD_CLIENT_ID?: string;
    DISCORD_CLIENT_SECRET?: string;
    TELEGRAM_CLIENT_ID?: string;
    TELEGRAM_CLIENT_SECRET?: string;
    TELEGRAM_BOT_TOKEN?: string;
    TELEGRAM_NOTIFY_CHAT_ID?: string;
    PUBLIC_TELEGRAM_BOT_USERNAME?: string;
    ADMIN_GITHUB_ID?: string;
    FASTMAIL_API_TOKEN?: string; // Fastmail app password for email notifications
    NOTIFY_FROM_EMAIL?: string; // sender address (must be a Fastmail identity)
}

// Provide type declarations for the cloudflare:workers virtual module
declare module "cloudflare:workers" {
    const env: Env;

    export { env };
}

declare namespace App {
    interface Locals {
        cfContext: ExecutionContext;
    }
}
