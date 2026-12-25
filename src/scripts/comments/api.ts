import {
    type AuthProviders,
    type AuthState,
    type AuthUser,
    type CommentNode,
    type CommentSort,
    type CommentsResponse,
    DEFAULT_AUTH_PROVIDERS,
} from "./types";

export async function fetchAuthState(): Promise<AuthState> {
    try {
        const res = await fetch("/api/auth/me");
        if (!res.ok) {
            return { user: null, providers: { ...DEFAULT_AUTH_PROVIDERS }, failed: true };
        }
        const data = (await res.json()) as {
            user?: AuthUser | null;
            providers?: Partial<AuthProviders>;
        };
        const telegram =
            data.providers?.telegram === "oidc" || data.providers?.telegram === "widget"
                ? data.providers.telegram
                : false;
        return {
            user: data.user ?? null,
            providers: {
                github: Boolean(data.providers?.github),
                google: Boolean(data.providers?.google),
                discord: Boolean(data.providers?.discord),
                telegram,
                telegramBotUsername: data.providers?.telegramBotUsername,
            },
            failed: false,
        };
    } catch {
        return { user: null, providers: { ...DEFAULT_AUTH_PROVIDERS }, failed: true };
    }
}

export async function logout(): Promise<boolean> {
    try {
        const res = await fetch("/api/auth/logout", { method: "POST" });
        return res.ok;
    } catch {
        return false;
    }
}

export async function fetchComments(slug: string, sort: CommentSort): Promise<CommentsResponse> {
    const res = await fetch(
        `/api/comments?slug=${encodeURIComponent(slug)}&sort=${encodeURIComponent(sort)}`,
    );
    if (!res.ok) return { comments: [], total: 0 };
    return res.json();
}

export async function fetchCommentsIfOk(
    slug: string,
    sort: CommentSort,
): Promise<CommentsResponse | null> {
    const res = await fetch(
        `/api/comments?slug=${encodeURIComponent(slug)}&sort=${encodeURIComponent(sort)}`,
    );
    if (!res.ok) return null;
    return res.json();
}

export async function postComment(
    data: Record<string, string | null>,
): Promise<{ comment?: CommentNode; error?: string }> {
    const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
    });
    return res.json();
}

export async function editComment(
    id: string,
    content: string,
): Promise<{ success?: boolean; content?: string; updated_at?: string; error?: string }> {
    const res = await fetch(`/api/comments/${encodeURIComponent(id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
    });
    return res.json();
}

export async function setCommentPinned(
    id: string,
    pinned: boolean,
): Promise<{ success?: boolean; is_pinned?: boolean; error?: string }> {
    const res = await fetch(`/api/comments/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "pin", pinned }),
    });
    return res.json();
}

export async function setUserEmail(
    userId: string,
    email: string | null,
): Promise<{ success?: boolean; email?: string | null; error?: string }> {
    const res = await fetch(`/api/users/${encodeURIComponent(userId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
    });
    return res.json();
}

export async function setAnonEmail(
    author: string,
    website: string | null,
    email: string | null,
): Promise<{ success?: boolean; updated?: number; error?: string }> {
    const res = await fetch("/api/comments/email-batch", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ author, website: website || null, email }),
    });
    return res.json();
}

export async function deleteComment(id: string): Promise<boolean> {
    const res = await fetch(`/api/comments/${encodeURIComponent(id)}`, {
        method: "DELETE",
    });
    return res.ok;
}

export async function restoreComment(id: string): Promise<boolean> {
    const res = await fetch(`/api/comments/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "visible" }),
    });
    return res.ok;
}

async function postTelegramPayload(
    endpoint: string,
    telegramData: Record<string, unknown>,
): Promise<{ ok: boolean; status: number; error?: string }> {
    try {
        const res = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(telegramData),
        });
        if (res.ok) {
            return { ok: true, status: res.status };
        }
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        return { ok: false, status: res.status, error: data.error };
    } catch {
        return { ok: false, status: 0 };
    }
}

export function submitTelegramAuth(
    telegramData: Record<string, unknown>,
): Promise<{ ok: boolean; status: number; error?: string }> {
    return postTelegramPayload("/api/auth/telegram/callback", telegramData);
}

export function submitTelegramLink(
    telegramData: Record<string, unknown>,
): Promise<{ ok: boolean; status: number; error?: string }> {
    return postTelegramPayload("/api/auth/link/telegram", telegramData);
}
