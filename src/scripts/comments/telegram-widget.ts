import { submitTelegramAuth, submitTelegramLink } from "./api";
import { ct } from "./i18n";
import type { CommentLocale } from "./types";

const DEFAULT_TELEGRAM_BOT_USERNAME = "tomoko_aibot";

declare global {
    interface Window {
        onTelegramAuth: (user: Record<string, unknown>) => void;
    }
}

export function mountTelegramWidget(options: {
    slot: HTMLElement;
    botUsername?: string;
    onScriptError: () => void;
}): void {
    const { slot, botUsername, onScriptError } = options;
    slot.innerHTML = "";

    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.setAttribute("data-telegram-login", botUsername || DEFAULT_TELEGRAM_BOT_USERNAME);
    script.setAttribute("data-size", "medium");
    script.setAttribute("data-onauth", "onTelegramAuth(user)");
    script.setAttribute("data-request-access", "write");
    script.addEventListener("error", onScriptError);
    slot.appendChild(script);
}

export function bindTelegramAuthCallback(handler: (user: Record<string, unknown>) => void): void {
    if (typeof window === "undefined") return;
    window.onTelegramAuth = handler;
}

export async function handleTelegramAuthCallback(options: {
    telegramData: Record<string, unknown>;
    isLoggedIn: boolean;
    onSuccess: () => void;
    onError: (message: string) => void;
    locale?: CommentLocale;
}): Promise<void> {
    const { telegramData, isLoggedIn, onSuccess, onError, locale } = options;

    if (isLoggedIn) {
        const result = await submitTelegramLink(telegramData);
        if (result.ok) {
            onSuccess();
            return;
        }
        if (result.status === 409) {
            onError(ct("authErrorAlreadyLinked", undefined, locale));
            return;
        }
        onError(result.error || ct("authErrorLinkFailed", undefined, locale));
        return;
    }

    const result = await submitTelegramAuth(telegramData);
    if (result.ok) {
        onSuccess();
        return;
    }
    onError(result.error || ct("authErrorTelegramFailed", undefined, locale));
}
