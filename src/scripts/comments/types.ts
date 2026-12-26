export type CommentLocale = "zh" | "en";

export interface CommentNode {
    id: string;
    author: string;
    gravatar_hash: string | null;
    website: string | null;
    content: string;
    status: string;
    created_at: string;
    updated_at?: string | null;
    is_pinned: boolean;
    user_id: string | null;
    avatar_url: string | null;
    is_admin: boolean;
    email?: string | null;
    user_email?: string | null;
    email_notified?: string | null;
    replies: CommentNode[];
}

export interface CommentsResponse {
    comments: CommentNode[];
    total: number;
}

export interface AuthUser {
    id: string;
    name: string;
    avatar_url: string | null;
    role: string;
    linkedProviders: string[];
}

export interface AuthProviders {
    github: boolean;
    google: boolean;
    discord: boolean;
    telegram: "oidc" | "widget" | false;
    telegramBotUsername?: string;
}

export const DEFAULT_AUTH_PROVIDERS: AuthProviders = {
    github: false,
    google: false,
    discord: false,
    telegram: false,
};

export interface AuthState {
    user: AuthUser | null;
    providers: AuthProviders;
    failed: boolean;
}

export type CommentSort = "latest" | "oldest";

export interface ReplyDraftSnapshot {
    parentId: string;
    replyTo: string;
    replyAuthor: string;
    content: string;
}

export interface CommentRenderState {
    currentUser: AuthUser | null;
    authProviders: AuthProviders;
    authFetchFailed: boolean;
    activeAuthError: string | null;
    currentSort: CommentSort;
    redirect: string;
    locale?: CommentLocale;
}
