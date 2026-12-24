import {
    bindImageFallbacks,
    bindOrderedImageFallbacks,
    getCommentAvatarSources,
} from "../utils/avatarFallback";
import { renderCommentMarkdown } from "../utils/commentMarkdown";

// --- Client-side i18n ---

type CommentLocale = "zh" | "en";

let _cachedLocale: CommentLocale | null = null;
function getCommentLocale(): CommentLocale {
    if (_cachedLocale) return _cachedLocale;
    const lang = document.documentElement.lang;
    _cachedLocale = lang === "en" ? "en" : "zh";
    return _cachedLocale;
}

const commentUi: Record<CommentLocale, Record<string, string>> = {
    zh: {
        justNow: "刚刚",
        minutesAgo: "{n} 分钟前",
        hoursAgo: "{n} 小时前",
        daysAgo: "{n} 天前",
        adminBadge: "博主",
        deleted: "该评论已删除",
        pinnedComment: "置顶评论",
        pinBadge: "置顶",
        pinAction: "置顶",
        unpinAction: "取消置顶",
        editedAt: "已于 {time} 编辑",
        edited: "（已编辑）",
        editComment: "编辑评论",
        edit: "编辑",
        unpinComment: "取消置顶评论",
        pinComment: "置顶评论",
        replyTo: "回复 {name}",
        reply: "回复",
        editTimeRemaining: "剩余 {n} 分钟可编辑",
        editWindowClosed: "编辑窗口已关闭",
        editContent: "编辑评论内容",
        cancel: "取消",
        save: "保存",
        replyPlaceholder: "回复 {name}...",
        commentPlaceholder: "写下你的评论... 支持 Markdown",
        signInWith: "快捷登录",
        linkTelegram: "关联 Telegram",
        linkGitHub: "关联 GitHub",
        linkGoogle: "关联 Google",
        linkDiscord: "关联 Discord",
        logout: "登出",
        namePlaceholder: "昵称 *",
        emailPlaceholder: "邮箱（选填，用于头像）",
        websitePlaceholder: "网站（选填）",
        markdownSupported: "支持 Markdown 语法",
        submitReply: "回复",
        submitComment: "发表评论",
        commentCount: "{n} 条评论",
        sortLabel: "评论排序",
        sortLatest: "最新",
        sortOldest: "最早",
        emptyTitle: "还没有评论",
        emptySubtitle: "来发表第一条吧",
        contentEmpty: "内容不能为空",
        saving: "保存中...",
        saveFailed: "保存失败，请稍后重试",
        unpinning: "取消中...",
        pinning: "置顶中...",
        fillContent: "请填写评论内容",
        deletedCannotReply: "该评论已被删除，无法回复",
        fillNameAndContent: "请填写昵称和评论内容",
        submitting: "提交中...",
        submitFailed: "提交失败，请稍后重试",
        loadFailed: "评论加载失败",
        reload: "重新加载",
        loginFailed: "登录失败，请稍后重试",
        authErrorAlreadyLinked: "该账号已关联到其他用户",
        authErrorCancelled: "已取消登录",
        authErrorDenied: "授权未通过，请重试",
        authErrorLoginRequired: "请先登录后再关联账号",
        authErrorLinkFailed: "账号关联失败，请稍后重试",
        authErrorTelegramFailed: "Telegram 登录失败，请稍后重试",
        authLoadFailed: "登录选项加载失败",
        retryAuth: "重试",
        retryingAuth: "加载中...",
        dismiss: "关闭",
        setEmail: "设置邮箱",
        editEmail: "修改邮箱",
        emailLabel: "通知邮箱",
        emailSaving: "保存中...",
        emailSaveFailed: "保存失败",
        emailPlaceholderNotify: "用于回复通知的邮箱",
        emailSent: "已通知",
        emailFailed: "通知失败",
        restore: "恢复",
        restoring: "恢复中...",
        deletedAdmin: "已删除",
        deleteComment: "删除",
        deleteConfirm: "确定要删除这条评论吗？（可以恢复）",
        deleting: "删除中...",
        imageLoadFailed: "图片加载失败，查看原图",
    },
    en: {
        justNow: "just now",
        minutesAgo: "{n}m ago",
        hoursAgo: "{n}h ago",
        daysAgo: "{n}d ago",
        adminBadge: "Author",
        deleted: "This comment has been deleted",
        pinnedComment: "Pinned comment",
        pinBadge: "Pinned",
        pinAction: "Pin",
        unpinAction: "Unpin",
        editedAt: "Edited {time}",
        edited: "(edited)",
        editComment: "Edit comment",
        edit: "Edit",
        unpinComment: "Unpin comment",
        pinComment: "Pin comment",
        replyTo: "Reply to {name}",
        reply: "Reply",
        editTimeRemaining: "{n} min left to edit",
        editWindowClosed: "Edit window closed",
        editContent: "Edit comment content",
        cancel: "Cancel",
        save: "Save",
        replyPlaceholder: "Reply to {name}...",
        commentPlaceholder: "Write a comment... Markdown supported",
        signInWith: "Sign in with",
        linkTelegram: "Link Telegram",
        linkGitHub: "Link GitHub",
        linkGoogle: "Link Google",
        linkDiscord: "Link Discord",
        logout: "Log out",
        namePlaceholder: "Name *",
        emailPlaceholder: "Email (optional, for avatar)",
        websitePlaceholder: "Website (optional)",
        markdownSupported: "Markdown supported",
        submitReply: "Reply",
        submitComment: "Post comment",
        commentCount: "{n} comments",
        sortLabel: "Sort comments",
        sortLatest: "Latest",
        sortOldest: "Oldest",
        emptyTitle: "No comments yet",
        emptySubtitle: "Be the first to comment",
        contentEmpty: "Content cannot be empty",
        saving: "Saving...",
        saveFailed: "Save failed, please try again",
        unpinning: "Unpinning...",
        pinning: "Pinning...",
        fillContent: "Please enter a comment",
        deletedCannotReply: "This comment has been deleted and cannot be replied to",
        fillNameAndContent: "Please enter your name and comment",
        submitting: "Submitting...",
        submitFailed: "Submit failed, please try again",
        loadFailed: "Failed to load comments",
        reload: "Reload",
        loginFailed: "Login failed, please try again",
        authErrorAlreadyLinked: "This account is already linked to another user",
        authErrorCancelled: "Sign-in was cancelled",
        authErrorDenied: "Authorization was denied, please try again",
        authErrorLoginRequired: "Please sign in before linking an account",
        authErrorLinkFailed: "Failed to link account, please try again",
        authErrorTelegramFailed: "Telegram sign-in failed, please try again",
        authLoadFailed: "Failed to load sign-in options",
        retryAuth: "Retry",
        retryingAuth: "Loading...",
        dismiss: "Dismiss",
        setEmail: "Set email",
        editEmail: "Edit email",
        emailLabel: "Notify email",
        emailSaving: "Saving...",
        emailSaveFailed: "Save failed",
        emailPlaceholderNotify: "Email for reply notifications",
        emailSent: "Notified",
        emailFailed: "Notify failed",
        restore: "Restore",
        restoring: "Restoring...",
        deletedAdmin: "Deleted",
        deleteComment: "Delete",
        deleteConfirm: "Delete this comment? (can be restored)",
        deleting: "Deleting...",
        imageLoadFailed: "Image failed to load; view original",
    },
};

function ct(key: string, values?: Record<string, string | number>): string {
    const locale = getCommentLocale();
    let str = commentUi[locale][key] ?? commentUi.zh[key] ?? key;
    if (values) {
        for (const [k, v] of Object.entries(values)) {
            str = str.replace(`{${k}}`, String(v));
        }
    }
    return str;
}

// --- Types ---

interface CommentNode {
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

interface CommentsResponse {
    comments: CommentNode[];
    total: number;
}

interface AuthUser {
    id: string;
    name: string;
    avatar_url: string | null;
    role: string;
    linkedProviders: string[];
}

interface AuthProviders {
    github: boolean;
    google: boolean;
    discord: boolean;
    telegram: "oidc" | "widget" | false;
    telegramBotUsername?: string;
}

const DEFAULT_AUTH_PROVIDERS: AuthProviders = {
    github: false,
    google: false,
    discord: false,
    telegram: false,
};

type CommentSort = "latest" | "oldest";

// --- State ---

let currentUser: AuthUser | null = null;
let authProviders: AuthProviders = { ...DEFAULT_AUTH_PROVIDERS };
let authFetchFailed = false;
let authInitGeneration = 0;
let activeAuthError: string | null = null;
let activeTelegramForm: HTMLFormElement | null = null;
let currentSort: CommentSort = "latest";
let hashNavigationBound = false;

function renderMarkdown(raw: string): string {
    return renderCommentMarkdown(raw);
}

// --- Avatar helpers ---

/** Mask email for display: "lowbee.icu@outlook.com" → "low***@outlook.com" */
function maskEmail(email: string): string {
    const [local, domain] = email.split("@");
    if (!domain) return "***";
    const visible = local.slice(0, Math.min(3, local.length));
    return `${visible}***@${domain}`;
}

const pendingAvatarFallbacks: string[][] = [];

function bindAvatarFallbacks(container: HTMLElement): void {
    const avatars = container.querySelectorAll<HTMLImageElement>("img.comment-avatar");
    bindOrderedImageFallbacks(avatars, pendingAvatarFallbacks);
    pendingAvatarFallbacks.length = 0;
}

function bindCommentImageFallbacks(container: HTMLElement): void {
    for (const image of container.querySelectorAll<HTMLImageElement>(
        "img.comment-image:not([data-fallback-bound])",
    )) {
        image.dataset.fallbackBound = "true";
        image.addEventListener(
            "error",
            () => {
                const link = document.createElement("a");
                link.className = "comment-image-fallback";
                link.href = image.src;
                link.target = "_blank";
                link.rel = "nofollow noopener noreferrer";
                link.textContent = ct("imageLoadFailed");
                image.replaceWith(link);
            },
            { once: true },
        );
    }
}

// --- Auth helpers ---

async function fetchAuthState(): Promise<{
    user: AuthUser | null;
    providers: AuthProviders;
    failed: boolean;
}> {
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

function resolveAuthErrorMessage(code: string): string {
    switch (code) {
        case "account_already_linked":
            return ct("authErrorAlreadyLinked");
        case "auth_cancelled":
            return ct("authErrorCancelled");
        case "oauth_denied":
            return ct("authErrorDenied");
        case "login_required":
        case "link_session_mismatch":
            return ct("authErrorLoginRequired");
        default:
            return ct("loginFailed");
    }
}

async function logout(): Promise<boolean> {
    try {
        const res = await fetch("/api/auth/logout", { method: "POST" });
        return res.ok;
    } catch {
        return false;
    }
}

// --- API helpers ---

async function fetchComments(slug: string, sort: CommentSort): Promise<CommentsResponse> {
    const res = await fetch(
        `/api/comments?slug=${encodeURIComponent(slug)}&sort=${encodeURIComponent(sort)}`,
    );
    if (!res.ok) return { comments: [], total: 0 };
    return res.json();
}

async function postComment(
    data: Record<string, string | null>,
): Promise<{ comment?: CommentNode; error?: string }> {
    const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
    });
    return res.json();
}

async function editComment(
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

async function setCommentPinned(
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

async function setUserEmail(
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

async function setAnonEmail(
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

// --- Time formatting ---

function formatTime(iso: string): string {
    const date = new Date(iso);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    const diffHour = Math.floor(diffMs / 3600000);
    const diffDay = Math.floor(diffMs / 86400000);

    if (diffMin < 1) return ct("justNow");
    if (diffMin < 60) return ct("minutesAgo", { n: diffMin });
    if (diffHour < 24) return ct("hoursAgo", { n: diffHour });
    if (diffDay < 30) return ct("daysAgo", { n: diffDay });

    const dateLocale = getCommentLocale() === "en" ? "en-US" : "zh-CN";
    return date.toLocaleDateString(dateLocale, {
        year: "numeric",
        month: "short",
        day: "numeric",
    });
}

// --- DOM rendering ---

const CONTAINER_SELECTOR = "#comment-section";

function createAuthorEl(comment: CommentNode): string {
    const name = escapeHtml(comment.author);
    const adminBadge = comment.is_admin
        ? ` <span class="comment-badge">${ct("adminBadge")}</span>`
        : "";

    if (comment.website && !comment.user_id) {
        const href = escapeHtml(comment.website);
        return `<a href="${href}" target="_blank" rel="nofollow noopener" class="comment-author comment-author--linked">${name}</a>${adminBadge}`;
    }
    return `<span class="comment-author">${name}</span>${adminBadge}`;
}

const _escapeDiv = document.createElement("div");
function escapeHtml(str: string): string {
    _escapeDiv.textContent = str;
    return _escapeDiv.innerHTML;
}

function renderCommentCard(comment: CommentNode, isReply = false, parentOverride?: string): string {
    const replyClass = isReply ? " comment-card--reply" : "";

    if (comment.status === "deleted") {
        const isAdminUser = currentUser?.role === "admin";
        if (!isAdminUser || !comment.content) {
            // Non-admin or no content: show placeholder
            return `
				<div id="comment-${escapeHtml(comment.id)}" class="comment-card comment-card--deleted${replyClass}" data-comment-id="${escapeHtml(comment.id)}">
					<p style="font-style:italic;font-size:var(--font-size-sm);color:var(--color-text-muted)">${ct("deleted")}</p>
				</div>`;
        }
        // Admin: show full content with restore option
        const deletedContent = renderMarkdown(comment.content);
        const authorEl = createAuthorEl(comment);
        const time = formatTime(comment.created_at);
        return `
			<div id="comment-${escapeHtml(comment.id)}" class="comment-card comment-card--deleted-admin${replyClass}" data-comment-id="${escapeHtml(comment.id)}">
				<div style="display:flex;gap:0.75rem">
					<div style="min-width:0;flex:1">
						<div class="comment-header">
							${authorEl}
							<span class="comment-badge" style="background:color-mix(in srgb, #ef4444 14%, transparent);color:#ef4444">${ct("deletedAdmin")}</span>
							<span class="comment-time-sep" style="color:var(--color-text-muted);opacity:0.4">·</span>
							<time class="comment-time" datetime="${comment.created_at}">${time}</time>
						</div>
						<div class="comment-body" style="opacity:0.5">${deletedContent}</div>
						<div class="comment-actions">
							<button type="button" class="comment-restore-btn" data-restore-id="${comment.id}">${ct("restore")}</button>
						</div>
					</div>
				</div>
			</div>`;
    }

    const { src: avatarSrc, fallbacks } = getCommentAvatarSources({
        author: comment.author,
        avatarUrl: comment.avatar_url,
        gravatarHash: comment.gravatar_hash,
        website: comment.website,
    });
    pendingAvatarFallbacks.push(fallbacks);

    const authorEl = createAuthorEl(comment);
    const pinBadge =
        !isReply && comment.is_pinned
            ? `<span class="comment-pin-badge" title="${ct("pinnedComment")}">${ct("pinBadge")}</span>`
            : "";
    const time = formatTime(comment.created_at);
    const contentHtml = renderMarkdown(comment.content);
    const avatarClass = isReply ? "comment-avatar--sm" : "comment-avatar--md";
    const replyParent = parentOverride || comment.id;

    const isEditableByCurrentUser =
        currentUser && comment.user_id === currentUser.id && comment.status !== "deleted";
    const isAdminUser = currentUser?.role === "admin";
    const isPinEditable = !isReply && Boolean(isAdminUser) && comment.status !== "deleted";
    const editedIndicator = comment.updated_at
        ? `<span class="comment-edited-indicator" title="${ct("editedAt", { time: formatTime(comment.updated_at) })}">${ct("edited")}</span>`
        : "";
    const editBtn = isEditableByCurrentUser
        ? `<button
							type="button"
							class="edit-btn comment-edit-btn"
							data-edit-id="${comment.id}"
							data-edit-content="${escapeHtml(comment.content)}"
							data-created-at="${comment.created_at}"
							aria-label="${ct("editComment")}"
						>
							${ct("edit")}
						</button>`
        : "";
    const pinBtn = isPinEditable
        ? `<button
							type="button"
							class="comment-pin-btn"
							data-pin-id="${comment.id}"
							data-pin-state="${comment.is_pinned ? "1" : "0"}"
							aria-label="${comment.is_pinned ? ct("unpinComment") : ct("pinComment")}"
						>
							${comment.is_pinned ? ct("unpinAction") : ct("pinAction")}
						</button>`
        : "";

    const deleteBtn =
        isAdminUser && comment.status !== "deleted"
            ? `<button type="button" class="comment-delete-btn" data-delete-id="${comment.id}">${ct("deleteComment")}</button>`
            : "";

    // Admin-only: email management for OAuth users (excluding self) and anonymous commenters
    const isOAuthOther = comment.user_id && comment.user_id !== currentUser?.id;
    const isAnon = !comment.user_id;
    const isEmailEditable =
        Boolean(isAdminUser) && (isOAuthOther || isAnon) && comment.status !== "deleted";

    // Admin email: split into header badge (masked address) and action button
    let emailBadge = "";
    let emailBtn = "";
    if (isEmailEditable) {
        const hasEmail = comment.user_id ? comment.user_email : comment.email;
        if (hasEmail) {
            emailBadge = `<span class="comment-email-display" title="${ct("emailLabel")}">${maskEmail(hasEmail)}</span>`;
        }
        if (comment.user_id) {
            emailBtn = `<button type="button" class="comment-email-btn" data-email-user="${comment.user_id}" data-email-current="${escapeHtml(comment.user_email || "")}">${hasEmail ? ct("editEmail") : ct("setEmail")}</button>`;
        } else {
            emailBtn = `<button type="button" class="comment-email-btn" data-email-anon="1" data-email-author="${escapeHtml(comment.author)}" data-email-website="${escapeHtml(comment.website || "")}" data-email-current="${escapeHtml(comment.email || "")}">${hasEmail ? ct("editEmail") : ct("setEmail")}</button>`;
        }
    }

    return `
		<div id="comment-${escapeHtml(comment.id)}" class="comment-card${replyClass}" data-comment-id="${escapeHtml(comment.id)}">
			<div style="display:flex;gap:0.75rem">
					<img
						src="${avatarSrc}"
						alt=""
						class="comment-avatar ${avatarClass}"
						loading="lazy"
					/>
				<div style="min-width:0;flex:1">
					<div class="comment-header">
						${authorEl}
						${pinBadge}
						${emailBadge ? `<span class="comment-time-sep" style="color:var(--color-text-muted);opacity:0.4">·</span>${emailBadge}` : ""}
						<span class="comment-time-sep" style="color:var(--color-text-muted);opacity:0.4">·</span>
						<time class="comment-time" datetime="${comment.created_at}">${time}</time>
						${editedIndicator}
						${comment.email_notified === "sent" ? `<span class="comment-email-sent" title="${ct("emailSent")}">✉</span>` : ""}${comment.email_notified === "failed" ? `<span class="comment-email-failed" title="${ct("emailFailed")}">✉</span>` : ""}
					</div>
					<div class="comment-body" data-comment-body="${comment.id}">
						${contentHtml}
					</div>
					<div class="comment-actions">
						<button
							type="button"
							class="reply-btn comment-reply-btn"
							data-reply-to="${comment.id}"
							data-reply-author="${escapeHtml(comment.author)}"
							data-reply-parent="${replyParent}"
							aria-label="${ct("replyTo", { name: escapeHtml(comment.author) })}"
						>
							${ct("reply")}
						</button>
						${pinBtn}
						${editBtn}
						${emailBtn}
						${deleteBtn}
					</div>
				</div>
			</div>
		</div>`;
}

const EDIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

function renderEditForm(commentId: string, originalContent: string, createdAt: string): string {
    const remaining = Math.max(0, EDIT_WINDOW_MS - (Date.now() - new Date(createdAt).getTime()));
    const remainingMin = Math.ceil(remaining / 60000);
    const timeHint =
        remaining > 0 ? ct("editTimeRemaining", { n: remainingMin }) : ct("editWindowClosed");

    return `
		<div class="comment-edit-form" data-edit-form="${commentId}">
			<textarea
				class="comment-input comment-edit-textarea"
				rows="4"
				maxlength="5000"
				aria-label="${ct("editContent")}"
			>${escapeHtml(originalContent)}</textarea>
			<div class="comment-edit-footer">
				<span class="comment-form-hint">${timeHint}</span>
				<div class="comment-form-actions">
					<button type="button" class="comment-cancel-btn comment-edit-cancel" data-edit-id="${commentId}">${ct("cancel")}</button>
					<button type="button" class="comment-submit-btn comment-edit-save" data-edit-id="${commentId}">${ct("save")}</button>
				</div>
			</div>
			<p class="comment-error comment-edit-error" role="alert" style="display:none"></p>
		</div>`;
}

const PROVIDER_ICONS = {
    github: `<svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14" aria-hidden="true"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/></svg>`,
    google: `<svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14" aria-hidden="true"><path d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z"/></svg>`,
    telegram: `<svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14" aria-hidden="true"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>`,
    discord: `<svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14" aria-hidden="true"><path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/></svg>`,
} as const;

function renderLoginBar(redirect: string): string {
    if (authFetchFailed) {
        return `
        <div class="comment-login-bar comment-login-bar--retry">
            <span class="comment-login-label">${ct("authLoadFailed")}</span>
            <button type="button" class="retry-auth-btn comment-login-link">${ct("retryAuth")}</button>
        </div>`;
    }

    const buttons: string[] = [];

    if (authProviders.github) {
        buttons.push(
            `<a href="/api/auth/github?redirect=${redirect}" class="comment-login-link" data-auth-provider="github">${PROVIDER_ICONS.github}GitHub</a>`,
        );
    }
    if (authProviders.google) {
        buttons.push(
            `<a href="/api/auth/google?redirect=${redirect}" class="comment-login-link" data-auth-provider="google">${PROVIDER_ICONS.google}Google</a>`,
        );
    }
    if (authProviders.telegram === "oidc") {
        buttons.push(
            `<a href="/api/auth/telegram?redirect=${redirect}" class="comment-login-link" data-auth-provider="telegram">${PROVIDER_ICONS.telegram}Telegram</a>`,
        );
    } else if (authProviders.telegram === "widget") {
        buttons.push(
            `<span class="telegram-login-slot"><button type="button" class="telegram-login-btn comment-login-link" data-auth-provider="telegram">${PROVIDER_ICONS.telegram}Telegram</button></span>`,
        );
    }
    if (authProviders.discord) {
        buttons.push(
            `<a href="/api/auth/discord?redirect=${redirect}" class="comment-login-link" data-auth-provider="discord">${PROVIDER_ICONS.discord}Discord</a>`,
        );
    }

    if (buttons.length === 0) return "";

    return `
        <div class="comment-login-bar">
            <span class="comment-login-label">${ct("signInWith")}</span>
            <div class="comment-login-providers">${buttons.join("")}</div>
        </div>`;
}

function renderAuthBanner(): string {
    if (!activeAuthError) return "";
    return `
        <div class="comment-auth-banner" role="alert">
            <span>${escapeHtml(activeAuthError)}</span>
            <button type="button" class="comment-auth-banner-close" aria-label="${ct("dismiss")}">×</button>
        </div>`;
}

function renderUserBar(redirect: string): string {
    if (!currentUser) return "";
    const avatarSources = getCommentAvatarSources({
        author: currentUser.name,
        avatarUrl: currentUser.avatar_url,
        gravatarHash: null,
        website: null,
    });
    const adminBadge =
        currentUser.role === "admin"
            ? ` <span class="comment-badge">${ct("adminBadge")}</span>`
            : "";

    const linkButtons: string[] = [];
    if (authProviders.github && !currentUser.linkedProviders.includes("github")) {
        linkButtons.push(
            `<a href="/api/auth/github?mode=link&redirect=${redirect}" class="comment-inline-action" data-link-provider="github">${ct("linkGitHub")}</a>`,
        );
    }
    if (authProviders.google && !currentUser.linkedProviders.includes("google")) {
        linkButtons.push(
            `<a href="/api/auth/google?mode=link&redirect=${redirect}" class="comment-inline-action" data-link-provider="google">${ct("linkGoogle")}</a>`,
        );
    }
    if (authProviders.telegram && !currentUser.linkedProviders.includes("telegram")) {
        if (authProviders.telegram === "oidc") {
            linkButtons.push(
                `<a href="/api/auth/telegram?mode=link&redirect=${redirect}" class="comment-inline-action" data-link-provider="telegram">${ct("linkTelegram")}</a>`,
            );
        } else {
            linkButtons.push(
                `<span class="telegram-link-slot"><button type="button" class="link-telegram-btn comment-inline-action" data-link-provider="telegram">${ct("linkTelegram")}</button></span>`,
            );
        }
    }
    if (authProviders.discord && !currentUser.linkedProviders.includes("discord")) {
        linkButtons.push(
            `<a href="/api/auth/discord?mode=link&redirect=${redirect}" class="comment-inline-action" data-link-provider="discord">${ct("linkDiscord")}</a>`,
        );
    }

    const linkSection =
        linkButtons.length > 0
            ? `<span class="comment-inline-sep">·</span>${linkButtons.join('<span class="comment-inline-sep">·</span>')}`
            : "";

    return `
        <div class="comment-user-bar">
            <img src="${escapeHtml(avatarSources.src)}" alt="" class="comment-user-avatar" />
            <div class="user-meta">
                <span class="user-name">${escapeHtml(currentUser.name)}</span>
                ${adminBadge}
                <span class="comment-inline-sep">·</span>
                <button type="button" class="logout-btn comment-inline-action comment-inline-action--danger">${ct("logout")}</button>
                ${linkSection}
            </div>
        </div>`;
}

// Unified comment form: auth is integrated, not separate
function renderCommentForm(parentId?: string, replyAuthor?: string): string {
    const prefix = replyAuthor ? `@${replyAuthor} ` : "";
    const formClass = parentId ? "comment-form comment-form--reply" : "comment-form";
    const cancelBtn = parentId
        ? `<button type="button" class="cancel-reply-btn comment-cancel-btn">${ct("cancel")}</button>`
        : "";

    const placeholder = parentId
        ? ct("replyPlaceholder", { name: replyAuthor || "" })
        : ct("commentPlaceholder");

    const redirect = encodeURIComponent(window.location.pathname);

    // Logged-in: show user bar above textarea
    // Not logged in: show enabled OAuth login bar + anonymous identity fields
    const userBar = currentUser ? renderUserBar(redirect) : "";
    const loginBar = currentUser ? "" : renderLoginBar(redirect);
    const identityFields = currentUser
        ? ""
        : `
            <div class="comment-form-fields">
                <input type="text" name="author" placeholder="${ct("namePlaceholder")}" required maxlength="50" class="comment-input" />
                <input type="email" name="email" placeholder="${ct("emailPlaceholder")}" maxlength="200" class="comment-input" />
                <input type="url" name="website" placeholder="${ct("websitePlaceholder")}" maxlength="200" class="comment-input" />
            </div>`;

    return `
		<form class="${formClass}" data-parent-id="${parentId || ""}">
			${userBar}
			${loginBar}
			${identityFields}
			<textarea
				name="content"
				placeholder="${escapeHtml(placeholder)}"
				required
				maxlength="5000"
				rows="${parentId ? "3" : "4"}"
				class="comment-input"
				style="margin-top:var(--space-3)"
			>${prefix}</textarea>
			<div class="comment-form-footer">
				<span class="comment-form-hint">${ct("markdownSupported")}</span>
				<div class="comment-form-actions">
					${cancelBtn}
					<button type="submit" class="submit-btn comment-submit-btn">${parentId ? ct("submitReply") : ct("submitComment")}</button>
				</div>
			</div>
			<p class="form-error comment-error" role="alert" style="display:none"></p>
		</form>`;
}

function renderLoadingSkeleton(): string {
    return `
		<div class="comment-skeleton" aria-busy="true" aria-label="Loading comments">
			<div class="comment-skeleton-item">
				<div class="comment-skeleton-avatar"></div>
				<div class="comment-skeleton-content">
					<div class="comment-skeleton-line comment-skeleton-line--short"></div>
					<div class="comment-skeleton-line comment-skeleton-line--long"></div>
					<div class="comment-skeleton-line comment-skeleton-line--medium"></div>
				</div>
			</div>
			<div class="comment-skeleton-item">
				<div class="comment-skeleton-avatar"></div>
				<div class="comment-skeleton-content">
					<div class="comment-skeleton-line comment-skeleton-line--short"></div>
					<div class="comment-skeleton-line comment-skeleton-line--medium"></div>
				</div>
			</div>
			<div class="comment-skeleton-item">
				<div class="comment-skeleton-avatar"></div>
				<div class="comment-skeleton-content">
					<div class="comment-skeleton-line comment-skeleton-line--short"></div>
					<div class="comment-skeleton-line comment-skeleton-line--long"></div>
				</div>
			</div>
		</div>`;
}

function renderSortToolbar(total: number): string {
    const latestActive = currentSort === "latest" ? " comment-sort-btn--active" : "";
    const oldestActive = currentSort === "oldest" ? " comment-sort-btn--active" : "";

    return `
		<div class="comment-toolbar">
			<div class="comment-count">${ct("commentCount", { n: total })}</div>
			<div class="comment-sort" role="group" aria-label="${ct("sortLabel")}">
				<button type="button" class="comment-sort-btn${latestActive}" data-sort="latest">${ct("sortLatest")}</button>
				<button type="button" class="comment-sort-btn${oldestActive}" data-sort="oldest">${ct("sortOldest")}</button>
			</div>
		</div>`;
}

function renderCommentList(data: CommentsResponse): string {
    pendingAvatarFallbacks.length = 0;
    const authBanner = renderAuthBanner();
    if (data.comments.length === 0) {
        return `
			${authBanner}
			${renderSortToolbar(data.total)}
			<div class="comment-empty">
				<div class="comment-empty-illustration">
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
						<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
					</svg>
				</div>
				<p class="comment-empty-title">${ct("emptyTitle")}</p>
				<p class="comment-empty-subtitle">${ct("emptySubtitle")}</p>
			</div>
			${renderCommentForm()}`;
    }

    let html = authBanner + renderSortToolbar(data.total);
    html += '<div class="comment-list">';
    for (let i = 0; i < data.comments.length; i++) {
        const comment = data.comments[i];
        html += `<div class="comment-thread" style="--thread-index:${i}">`;
        html += renderCommentCard(comment);
        if (comment.replies.length > 0) {
            html += '<div class="comment-replies">';
            for (const reply of comment.replies) {
                html += renderCommentCard(reply, true, comment.id);
            }
            html += "</div>";
        }
        html += "</div>";
    }
    html += "</div>";
    html += renderCommentForm();
    return html;
}

// --- Telegram Widget ---

declare global {
    interface Window {
        onTelegramAuth: (user: Record<string, unknown>) => void;
    }
}

function showAuthFeedbackError(message: string): void {
    const errorEl = activeTelegramForm?.isConnected
        ? activeTelegramForm.querySelector<HTMLElement>(".form-error")
        : null;
    if (errorEl) {
        showError(errorEl, message);
        return;
    }
    activeTelegramForm = null;

    activeAuthError = message;
    const container = document.querySelector<HTMLElement>(CONTAINER_SELECTOR);
    if (!container) return;

    container.querySelector(".comment-auth-banner")?.remove();
    container.insertAdjacentHTML("afterbegin", renderAuthBanner());
}

function mountTelegramWidget(slot: HTMLElement, form: HTMLFormElement): void {
    activeTelegramForm = form;
    const errorEl = form.querySelector<HTMLElement>(".form-error");
    if (errorEl) hideError(errorEl);

    const botUsername = authProviders.telegramBotUsername || "tomoko_aibot";
    slot.innerHTML = "";
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.setAttribute("data-telegram-login", botUsername);
    script.setAttribute("data-size", "medium");
    script.setAttribute("data-onauth", "onTelegramAuth(user)");
    script.setAttribute("data-request-access", "write");
    script.addEventListener("error", () => {
        showAuthFeedbackError(ct("authErrorTelegramFailed"));
    });
    slot.appendChild(script);
}

async function handleTelegramAuth(telegramData: Record<string, unknown>) {
    try {
        const res = await fetch("/api/auth/telegram/callback", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(telegramData),
        });
        if (res.ok) {
            window.location.reload();
            return;
        }
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        showAuthFeedbackError(data.error || ct("authErrorTelegramFailed"));
    } catch {
        showAuthFeedbackError(ct("authErrorTelegramFailed"));
    }
}

async function handleTelegramLink(telegramData: Record<string, unknown>) {
    try {
        const res = await fetch("/api/auth/link/telegram", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(telegramData),
        });
        if (res.ok) {
            window.location.reload();
            return;
        }
        if (res.status === 409) {
            showAuthFeedbackError(ct("authErrorAlreadyLinked"));
            return;
        }
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        showAuthFeedbackError(data.error || ct("authErrorLinkFailed"));
    } catch {
        showAuthFeedbackError(ct("authErrorLinkFailed"));
    }
}

window.onTelegramAuth = (user: Record<string, unknown>) => {
    if (currentUser) {
        handleTelegramLink(user);
    } else {
        handleTelegramAuth(user);
    }
};

// --- Event handling ---

function bindFormAuthEvents(form: HTMLFormElement) {
    // Bind user-bar avatar fallback if logged in
    if (currentUser) {
        const avatarImg = form.querySelector<HTMLImageElement>(".comment-user-avatar");
        if (avatarImg && avatarImg.dataset.authBound !== "true") {
            avatarImg.dataset.authBound = "true";
            const { fallbacks } = getCommentAvatarSources({
                author: currentUser.name,
                avatarUrl: currentUser.avatar_url,
                gravatarHash: null,
                website: null,
            });
            bindImageFallbacks(avatarImg, fallbacks);
        }
    }

    // Logout button (inside form user bar)
    const logoutBtn = form.querySelector<HTMLButtonElement>(".logout-btn");
    if (logoutBtn && logoutBtn.dataset.authBound !== "true") {
        logoutBtn.dataset.authBound = "true";
        logoutBtn.addEventListener("click", async () => {
            const ok = await logout();
            if (ok) {
                currentUser = null;
                window.location.reload();
            }
        });
    }

    // Link Telegram button (widget fallback mode, scoped to this form's slot)
    const linkTelegramBtn = form.querySelector<HTMLButtonElement>(".link-telegram-btn");
    if (linkTelegramBtn && linkTelegramBtn.dataset.authBound !== "true") {
        linkTelegramBtn.dataset.authBound = "true";
        linkTelegramBtn.addEventListener("click", () => {
            const slot = form.querySelector<HTMLElement>(".telegram-link-slot");
            if (slot) {
                mountTelegramWidget(slot, form);
            }
        });
    }

    // Telegram login button (widget fallback mode, scoped to this form's slot)
    const loginTelegramBtn = form.querySelector<HTMLButtonElement>(".telegram-login-btn");
    if (loginTelegramBtn && loginTelegramBtn.dataset.authBound !== "true") {
        loginTelegramBtn.dataset.authBound = "true";
        loginTelegramBtn.addEventListener("click", () => {
            const slot = form.querySelector<HTMLElement>(".telegram-login-slot");
            if (slot) {
                mountTelegramWidget(slot, form);
            }
        });
    }
}

function updateFormsAfterAuthRetry(container: HTMLElement): void {
    const redirect = encodeURIComponent(window.location.pathname);

    if (currentUser) {
        const userBarHtml = renderUserBar(redirect);
        for (const form of container.querySelectorAll<HTMLFormElement>(".comment-form")) {
            form.querySelector(".comment-login-bar")?.remove();
            form.querySelector(".comment-form-fields")?.remove();
            form.querySelector(".comment-user-bar")?.remove();
            form.insertAdjacentHTML("afterbegin", userBarHtml);
            bindFormAuthEvents(form);
        }
        return;
    }

    const nextLoginBarHtml = renderLoginBar(redirect);
    for (const form of container.querySelectorAll<HTMLFormElement>(".comment-form")) {
        const existingBar = form.querySelector(".comment-login-bar");
        if (existingBar) {
            if (nextLoginBarHtml) {
                existingBar.outerHTML = nextLoginBarHtml;
            } else {
                existingBar.remove();
            }
        } else if (nextLoginBarHtml) {
            form.insertAdjacentHTML("afterbegin", nextLoginBarHtml);
        }
        bindFormAuthEvents(form);
    }
}

function openReplyFormForCard(
    container: HTMLElement,
    slug: string,
    card: Element,
    parentId: string,
    replyTo: string,
    replyAuthor: string,
    initialContent?: string,
): HTMLFormElement {
    for (const f of container.querySelectorAll(
        ".comment-form[data-parent-id]:not([data-parent-id=''])",
    )) {
        f.remove();
    }

    const formHtml = renderCommentForm(parentId, replyAuthor);
    const thread = card.closest(".comment-thread");
    const insertTarget = thread || card;
    insertTarget.insertAdjacentHTML("afterend", formHtml);

    const newForm = insertTarget.nextElementSibling as HTMLFormElement;
    if (newForm) {
        newForm.dataset.replyAuthor = replyAuthor;
        if (replyTo && replyTo !== parentId) {
            newForm.dataset.replyTo = replyTo;
        }
        const textarea = newForm.querySelector<HTMLTextAreaElement>("textarea");
        if (textarea && initialContent !== undefined) {
            textarea.value = initialContent;
        }
        newForm.querySelector(".cancel-reply-btn")?.addEventListener("click", () => {
            newForm.remove();
        });
        bindFormSubmit(newForm, slug, container);
        bindFormAuthEvents(newForm);
    }
    return newForm;
}

function bindEditEvents(container: HTMLElement) {
    if (container.dataset.editEventsBound === "true") {
        return;
    }
    container.dataset.editEventsBound = "true";

    container.addEventListener("click", async (e) => {
        const target = e.target as HTMLElement;

        // Open edit form
        if (target.classList.contains("edit-btn")) {
            e.preventDefault();
            const commentId = target.dataset.editId ?? "";
            const originalContent = target.dataset.editContent ?? "";
            const createdAt = target.dataset.createdAt ?? "";

            // Remove any existing edit form for this comment
            container.querySelector(`[data-edit-form="${commentId}"]`)?.remove();

            const bodyEl = container.querySelector(`[data-comment-body="${commentId}"]`);
            if (!bodyEl) return;

            bodyEl.insertAdjacentHTML(
                "afterend",
                renderEditForm(commentId, originalContent, createdAt),
            );
            const form = container.querySelector(`[data-edit-form="${commentId}"]`);
            (form?.querySelector(".comment-edit-textarea") as HTMLTextAreaElement)?.focus();
            return;
        }

        // Cancel edit
        if (target.classList.contains("comment-edit-cancel")) {
            e.preventDefault();
            const commentId = target.dataset.editId ?? "";
            container.querySelector(`[data-edit-form="${commentId}"]`)?.remove();
            return;
        }

        // Save edit
        if (target.classList.contains("comment-edit-save")) {
            e.preventDefault();
            const commentId = target.dataset.editId ?? "";
            const form = container.querySelector(`[data-edit-form="${commentId}"]`);
            if (!form) return;

            const textarea = form.querySelector<HTMLTextAreaElement>(".comment-edit-textarea");
            const errorEl = form.querySelector<HTMLElement>(".comment-edit-error");
            const saveBtn = target as HTMLButtonElement;
            if (!textarea || !errorEl) return;

            const newContent = textarea.value.trim();
            if (!newContent) {
                errorEl.textContent = ct("contentEmpty");
                errorEl.style.display = "block";
                return;
            }

            saveBtn.disabled = true;
            saveBtn.textContent = ct("saving");
            errorEl.style.display = "none";

            try {
                const result = await editComment(commentId, newContent);
                if (result.error) {
                    errorEl.textContent = result.error;
                    errorEl.style.display = "block";
                    saveBtn.disabled = false;
                    saveBtn.textContent = ct("save");
                    return;
                }

                // Update the comment body in-place
                const bodyEl = container.querySelector(`[data-comment-body="${commentId}"]`);
                if (bodyEl) {
                    bodyEl.innerHTML = renderMarkdown(newContent);
                    bindCommentImageFallbacks(bodyEl as HTMLElement);
                }

                // Update edit button's data-edit-content for future edits
                const editBtn = container.querySelector<HTMLButtonElement>(
                    `.edit-btn[data-edit-id="${commentId}"]`,
                );
                if (editBtn) {
                    editBtn.dataset.editContent = newContent;
                }

                // Add/update edited indicator in header
                const card = container.querySelector(`[data-comment-id="${commentId}"]`);
                if (card && result.updated_at) {
                    const existing = card.querySelector(".comment-edited-indicator");
                    const indicator = `<span class="comment-edited-indicator" title="${ct("editedAt", { time: formatTime(result.updated_at) })}">${ct("edited")}</span>`;
                    if (existing) {
                        existing.outerHTML = indicator;
                    } else {
                        card.querySelector(".comment-header")?.insertAdjacentHTML(
                            "beforeend",
                            indicator,
                        );
                    }
                }

                // Remove edit form
                form.remove();
            } catch {
                errorEl.textContent = ct("saveFailed");
                errorEl.style.display = "block";
                saveBtn.disabled = false;
                saveBtn.textContent = ct("save");
            }
        }
    });
}

function bindModerationEvents(container: HTMLElement, slug: string) {
    if (container.dataset.moderationEventsBound === "true") {
        return;
    }
    container.dataset.moderationEventsBound = "true";

    container.addEventListener("click", async (e) => {
        const target = e.target as HTMLElement;

        // Handle pin button
        const pinBtn = target.closest<HTMLButtonElement>(".comment-pin-btn");
        if (pinBtn) {
            e.preventDefault();
            const commentId = pinBtn.dataset.pinId ?? "";
            const currentlyPinned = pinBtn.dataset.pinState === "1";

            pinBtn.disabled = true;
            pinBtn.textContent = currentlyPinned ? ct("unpinning") : ct("pinning");

            try {
                const result = await setCommentPinned(commentId, !currentlyPinned);
                if (result.error) {
                    console.error("Pin failed:", result.error);
                    pinBtn.disabled = false;
                    pinBtn.textContent = currentlyPinned ? ct("unpinAction") : ct("pinAction");
                    return;
                }

                await loadComments(container, slug);
            } catch {
                console.error("Pin operation failed");
                pinBtn.disabled = false;
                pinBtn.textContent = currentlyPinned ? ct("unpinAction") : ct("pinAction");
            }
            return;
        }

        // Handle email button — toggle inline email input (OAuth or anonymous)
        const emailBtn = target.closest<HTMLButtonElement>(".comment-email-btn");
        if (emailBtn) {
            e.preventDefault();
            const isAnon = emailBtn.dataset.emailAnon === "1";
            const userId = emailBtn.dataset.emailUser ?? "";
            const anonAuthor = emailBtn.dataset.emailAuthor ?? "";
            const anonWebsite = emailBtn.dataset.emailWebsite ?? "";
            const currentEmail = emailBtn.dataset.emailCurrent ?? "";
            const actionsDiv = emailBtn.closest(".comment-actions");
            if (!actionsDiv) return;

            // Remove any existing email form
            actionsDiv.querySelector(".comment-email-form")?.remove();

            const formHtml = `<div class="comment-email-form" style="display:flex;gap:0.5rem;align-items:center;margin-top:0.5rem;width:100%">
                <input type="email" class="comment-email-input" value="${currentEmail}" placeholder="${ct("emailPlaceholderNotify")}" style="flex:1;padding:4px 8px;border:1px solid var(--color-border);border-radius:4px;font-size:13px;background:var(--color-bg-surface);color:var(--color-text-primary)">
                <button type="button" class="comment-email-save" style="padding:4px 12px;font-size:13px;border-radius:4px;background:var(--color-text-primary);color:var(--color-bg-surface);border:none;cursor:pointer">${ct("save")}</button>
                <button type="button" class="comment-email-cancel" style="padding:4px 8px;font-size:13px;cursor:pointer;background:none;border:none;color:var(--color-text-muted)">${ct("cancel")}</button>
            </div>`;
            actionsDiv.insertAdjacentHTML("beforeend", formHtml);

            const input = actionsDiv.querySelector<HTMLInputElement>(".comment-email-input");
            input?.focus();

            // Save handler — dispatch to the right API
            const saveBtn = actionsDiv.querySelector<HTMLButtonElement>(".comment-email-save");
            saveBtn?.addEventListener("click", async () => {
                const email = input?.value.trim() || null;
                saveBtn.disabled = true;
                saveBtn.textContent = ct("emailSaving");

                try {
                    const result = isAnon
                        ? await setAnonEmail(anonAuthor, anonWebsite || null, email)
                        : await setUserEmail(userId, email);
                    if (result.error) {
                        console.error("Email save failed:", result.error);
                        saveBtn.textContent = ct("emailSaveFailed");
                        saveBtn.disabled = false;
                        return;
                    }
                    await loadComments(container, slug);
                } catch {
                    saveBtn.textContent = ct("emailSaveFailed");
                    saveBtn.disabled = false;
                }
            });

            // Cancel handler
            actionsDiv.querySelector(".comment-email-cancel")?.addEventListener("click", () => {
                actionsDiv.querySelector(".comment-email-form")?.remove();
            });

            return;
        }

        // Handle delete button (soft delete)
        const deleteBtn = target.closest<HTMLButtonElement>(".comment-delete-btn");
        if (deleteBtn) {
            e.preventDefault();
            if (!confirm(ct("deleteConfirm"))) return;
            const commentId = deleteBtn.dataset.deleteId ?? "";
            deleteBtn.disabled = true;
            deleteBtn.textContent = ct("deleting");

            try {
                const res = await fetch(`/api/comments/${commentId}`, { method: "DELETE" });
                if (res.ok) {
                    await loadComments(container, slug);
                } else {
                    deleteBtn.disabled = false;
                    deleteBtn.textContent = ct("deleteComment");
                }
            } catch {
                deleteBtn.disabled = false;
                deleteBtn.textContent = ct("deleteComment");
            }
            return;
        }

        // Handle restore button (un-delete)
        const restoreBtn = target.closest<HTMLButtonElement>(".comment-restore-btn");
        if (restoreBtn) {
            e.preventDefault();
            const commentId = restoreBtn.dataset.restoreId ?? "";
            restoreBtn.disabled = true;
            restoreBtn.textContent = ct("restoring");

            try {
                const res = await fetch(`/api/comments/${commentId}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ status: "visible" }),
                });
                if (res.ok) {
                    await loadComments(container, slug);
                } else {
                    restoreBtn.disabled = false;
                    restoreBtn.textContent = ct("restore");
                }
            } catch {
                restoreBtn.disabled = false;
                restoreBtn.textContent = ct("restore");
            }
            return;
        }
    });
}

function bindEvents(container: HTMLElement, slug: string) {
    if (container.dataset.eventsBound !== "true") {
        container.dataset.eventsBound = "true";

        // Reply + sort + auth-banner dismiss actions (delegated)
        container.addEventListener("click", async (e) => {
            const target = e.target as HTMLElement;

            const closeBannerBtn = target.closest<HTMLButtonElement>(".comment-auth-banner-close");
            if (closeBannerBtn) {
                e.preventDefault();
                activeAuthError = null;
                closeBannerBtn.closest(".comment-auth-banner")?.remove();
                return;
            }

            const retryAuthBtn = target.closest<HTMLButtonElement>(".retry-auth-btn");
            if (retryAuthBtn) {
                e.preventDefault();
                const generation = authInitGeneration;
                for (const btn of container.querySelectorAll<HTMLButtonElement>(
                    ".retry-auth-btn",
                )) {
                    btn.disabled = true;
                    btn.textContent = ct("retryingAuth");
                }

                const authState = await fetchAuthState();
                if (generation !== authInitGeneration || !container.isConnected) return;

                currentUser = authState.user;
                authProviders = authState.providers;
                authFetchFailed = authState.failed;

                if (authState.failed) {
                    for (const btn of container.querySelectorAll<HTMLButtonElement>(
                        ".retry-auth-btn",
                    )) {
                        btn.disabled = false;
                        btn.textContent = ct("retryAuth");
                    }
                    return;
                }

                // Update login/user bars in place first so drafts & open reply forms are never lost
                updateFormsAfterAuthRetry(container);

                if (!currentUser) {
                    return;
                }

                bindEditEvents(container);
                if (currentUser.role === "admin") {
                    bindModerationEvents(container, slug);
                }

                // Refresh comment actions (edit/moderation buttons) safely without destroying drafts
                try {
                    const res = await fetch(
                        `/api/comments?slug=${encodeURIComponent(slug)}&sort=${encodeURIComponent(currentSort)}`,
                    );
                    if (!res.ok) return;
                    const data = (await res.json()) as CommentsResponse;
                    if (generation !== authInitGeneration || !container.isConnected) return;

                    // Snapshot live drafts right before re-rendering so edits or reply cancellations
                    // made while /api/comments was in flight are preserved accurately.
                    const mainDraft =
                        container.querySelector<HTMLTextAreaElement>(
                            ".comment-form[data-parent-id=''] textarea[name='content']",
                        )?.value ?? "";
                    const openReplyForm = container.querySelector<HTMLFormElement>(
                        ".comment-form[data-parent-id]:not([data-parent-id=''])",
                    );
                    const replySnapshot = openReplyForm
                        ? {
                              parentId: openReplyForm.dataset.parentId ?? "",
                              replyTo: openReplyForm.dataset.replyTo ?? "",
                              replyAuthor: openReplyForm.dataset.replyAuthor ?? "",
                              content:
                                  openReplyForm.querySelector<HTMLTextAreaElement>(
                                      "textarea[name='content']",
                                  )?.value ?? "",
                          }
                        : null;

                    container.innerHTML = renderCommentList(data);
                    bindAvatarFallbacks(container);
                    bindCommentImageFallbacks(container);
                    bindEvents(container, slug);

                    const nextMainTextarea = container.querySelector<HTMLTextAreaElement>(
                        ".comment-form[data-parent-id=''] textarea[name='content']",
                    );
                    if (nextMainTextarea && mainDraft) {
                        nextMainTextarea.value = mainDraft;
                    }
                    if (replySnapshot?.parentId) {
                        const targetCard = container.querySelector(
                            `[data-comment-id="${replySnapshot.replyTo || replySnapshot.parentId}"]`,
                        );
                        if (targetCard) {
                            openReplyFormForCard(
                                container,
                                slug,
                                targetCard,
                                replySnapshot.parentId,
                                replySnapshot.replyTo,
                                replySnapshot.replyAuthor,
                                replySnapshot.content,
                            );
                        }
                    }
                } catch {
                    // Keep the in-place upgraded forms and typed drafts intact on transient refresh failure
                }
                return;
            }

            const sortBtn = target.closest<HTMLButtonElement>(".comment-sort-btn");
            if (sortBtn) {
                e.preventDefault();
                const nextSort = sortBtn.dataset.sort === "oldest" ? "oldest" : "latest";
                if (nextSort === currentSort) return;
                currentSort = nextSort;
                await loadComments(container, slug);
                return;
            }

            const replyBtn = target.closest<HTMLButtonElement>(".reply-btn");
            if (!replyBtn) return;

            e.preventDefault();
            const parentId = replyBtn.dataset.replyParent ?? "";
            const replyTo = replyBtn.dataset.replyTo ?? "";
            const replyAuthor = replyBtn.dataset.replyAuthor ?? "";

            const card = replyBtn.closest(".comment-card");
            if (!card) return;
            const newForm = openReplyFormForCard(
                container,
                slug,
                card,
                parentId,
                replyTo,
                replyAuthor,
            );
            newForm?.querySelector("textarea")?.focus();
        });
    }

    // Bind submit + auth events for main form
    const mainForm = container.querySelector<HTMLFormElement>(".comment-form[data-parent-id='']");
    if (mainForm) {
        bindFormSubmit(mainForm, slug, container);
        bindFormAuthEvents(mainForm);
    }

    // Bind edit events (only relevant when user is logged in)
    if (currentUser) {
        bindEditEvents(container);
        if (currentUser.role === "admin") {
            bindModerationEvents(container, slug);
        }
    }
}

function bindFormSubmit(form: HTMLFormElement, slug: string, container: HTMLElement) {
    form.addEventListener("submit", async (e) => {
        e.preventDefault();

        const submitBtn = form.querySelector<HTMLButtonElement>(".submit-btn");
        const errorEl = form.querySelector<HTMLElement>(".form-error");
        if (!submitBtn || !errorEl) return;

        const formData = new FormData(form);
        const content = (formData.get("content") as string)?.trim();
        const parentId = form.dataset.parentId || null;

        if (!content) {
            showError(errorEl, ct("fillContent"));
            return;
        }

        if (parentId) {
            const parentCard = container.querySelector(`[data-comment-id="${parentId}"]`);
            if (!parentCard) {
                showError(errorEl, ct("deletedCannotReply"));
                return;
            }
        }

        const replyTo = form.dataset.replyTo || null;
        const postData: Record<string, string | null> = {
            slug,
            parent_id: parentId,
            content,
            post_title: document.title,
            ...(replyTo ? { reply_to: replyTo } : {}),
        };

        if (!currentUser) {
            const author = (formData.get("author") as string)?.trim();
            if (!author) {
                showError(errorEl, ct("fillNameAndContent"));
                return;
            }
            postData.author = author;
            postData.email = (formData.get("email") as string)?.trim() || null;
            postData.website = (formData.get("website") as string)?.trim() || null;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = ct("submitting");
        hideError(errorEl);

        try {
            const result = await postComment(postData);

            if (result.error) {
                showError(errorEl, result.error);
                submitBtn.disabled = false;
                submitBtn.textContent = parentId ? ct("submitReply") : ct("submitComment");
                return;
            }

            await loadComments(container, slug);
        } catch {
            showError(errorEl, ct("submitFailed"));
            submitBtn.disabled = false;
            submitBtn.textContent = parentId ? ct("submitReply") : ct("submitComment");
        }
    });
}

function showError(el: HTMLElement, msg: string) {
    el.textContent = msg;
    el.style.display = "block";
}

function hideError(el: HTMLElement) {
    el.textContent = "";
    el.style.display = "none";
}

// --- Main init ---

function revealLinkedComment(): void {
    if (!window.location.hash.startsWith("#comment-")) return;
    let targetId: string;
    try {
        targetId = decodeURIComponent(window.location.hash.slice(1));
    } catch {
        return;
    }
    const target = document.getElementById(targetId);
    if (!target?.closest(CONTAINER_SELECTOR)) return;

    target.scrollIntoView({ block: "center" });
    target.classList.add("comment-card--linked");
    window.setTimeout(() => target.classList.remove("comment-card--linked"), 2400);
}

function bindCommentHashNavigation(): void {
    if (hashNavigationBound) return;
    hashNavigationBound = true;
    window.addEventListener("hashchange", revealLinkedComment);
}

async function loadComments(container: HTMLElement, slug: string, generation = authInitGeneration) {
    container.innerHTML = renderLoadingSkeleton();

    try {
        const data = await fetchComments(slug, currentSort);
        if (generation !== authInitGeneration || !container.isConnected) return;
        container.innerHTML = renderCommentList(data);
        bindAvatarFallbacks(container);
        bindCommentImageFallbacks(container);
        bindEvents(container, slug);
        requestAnimationFrame(revealLinkedComment);
    } catch {
        if (generation !== authInitGeneration || !container.isConnected) return;
        container.innerHTML =
            '<div style="text-align:center;padding:var(--space-4)">' +
            `<p style="font-size:var(--font-size-sm);color:var(--color-danger);margin:0 0 var(--space-3)">${ct("loadFailed")}</p>` +
            `<button type="button" class="comment-retry-btn" style="font-size:var(--font-size-sm);padding:var(--space-2) var(--space-4);border:1px solid var(--color-border-soft);border-radius:var(--radius-md);background:var(--color-bg-surface);color:var(--color-text-secondary);cursor:pointer">${ct("reload")}</button>` +
            "</div>";
        container.querySelector(".comment-retry-btn")?.addEventListener("click", () => {
            loadComments(container, slug, generation);
        });
    }
}

async function initCommentSection() {
    const container = document.querySelector<HTMLElement>(CONTAINER_SELECTOR);
    if (!container) return;

    const slug = container.dataset.commentSlug;
    if (!slug) return;

    const generation = ++authInitGeneration;

    // Reset transient auth state across Astro view transitions; keep URL error only if present
    const pageUrl = new URL(window.location.href);
    const authError = pageUrl.searchParams.get("auth_error");
    activeTelegramForm = null;
    if (authError) {
        activeAuthError = resolveAuthErrorMessage(authError);
        pageUrl.searchParams.delete("auth_error");
        history.replaceState(null, "", pageUrl.toString());
    } else {
        activeAuthError = null;
    }

    // Fetch auth state and enabled providers before rendering (auth is integrated into the form)
    authFetchFailed = false;
    const authState = await fetchAuthState();
    if (generation !== authInitGeneration || !container.isConnected) return;

    currentUser = authState.user;
    authProviders = authState.providers;
    authFetchFailed = authState.failed;
    bindCommentHashNavigation();
    loadComments(container, slug, generation);
}

export { initCommentSection };
