import { getCommentAvatarSources } from "../../utils/avatarFallback";
import { renderCommentMarkdown } from "../../utils/commentMarkdown";
import { ct, formatTime, getCommentLocale } from "./i18n";
import type {
    AuthProviders,
    AuthUser,
    CommentLocale,
    CommentNode,
    CommentRenderState,
    CommentSort,
    CommentsResponse,
} from "./types";

const EDIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

const PROVIDER_ICONS = {
    github: `<svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14" aria-hidden="true"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/></svg>`,
    google: `<svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14" aria-hidden="true"><path d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z"/></svg>`,
    telegram: `<svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14" aria-hidden="true"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>`,
    discord: `<svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14" aria-hidden="true"><path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/></svg>`,
} as const;

export function escapeHtml(str: string): string {
    return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

/** Mask email for display: "lowbee.icu@outlook.com" → "low***@outlook.com" */
export function maskEmail(email: string): string {
    const [local, domain] = email.split("@");
    if (!domain) return "***";
    const visible = local.slice(0, Math.min(3, local.length));
    return `${visible}***@${domain}`;
}

function createAuthorEl(comment: CommentNode, locale: CommentLocale): string {
    const name = escapeHtml(comment.author);
    const adminBadge = comment.is_admin
        ? ` <span class="comment-badge">${ct("adminBadge", undefined, locale)}</span>`
        : "";

    if (comment.website && !comment.user_id) {
        const href = escapeHtml(comment.website);
        return `<a href="${href}" target="_blank" rel="nofollow noopener" class="comment-author comment-author--linked">${name}</a>${adminBadge}`;
    }
    return `<span class="comment-author">${name}</span>${adminBadge}`;
}

export function renderAuthErrorBanner(
    activeAuthError: string | null,
    locale: CommentLocale = getCommentLocale(),
): string {
    if (!activeAuthError) return "";
    return `
        <div class="comment-auth-banner" role="alert">
            <span>${escapeHtml(activeAuthError)}</span>
            <button type="button" class="comment-auth-banner-close" aria-label="${ct("dismiss", undefined, locale)}">×</button>
        </div>`;
}

export function renderLoginBar(
    redirect: string,
    authProviders: AuthProviders,
    authFetchFailed: boolean,
    locale: CommentLocale = getCommentLocale(),
): string {
    if (authFetchFailed) {
        return `
        <div class="comment-login-bar comment-login-bar--retry">
            <span class="comment-login-label">${ct("authLoadFailed", undefined, locale)}</span>
            <button type="button" class="retry-auth-btn comment-login-link">${ct("retryAuth", undefined, locale)}</button>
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
            <span class="comment-login-label">${ct("signInWith", undefined, locale)}</span>
            <div class="comment-login-providers">${buttons.join("")}</div>
        </div>`;
}

export function renderUserBar(
    currentUser: AuthUser | null,
    authProviders: AuthProviders,
    redirect: string,
    locale: CommentLocale = getCommentLocale(),
): string {
    if (!currentUser) return "";
    const avatarSources = getCommentAvatarSources({
        author: currentUser.name,
        avatarUrl: currentUser.avatar_url,
        gravatarHash: null,
        website: null,
    });
    const adminBadge =
        currentUser.role === "admin"
            ? ` <span class="comment-badge">${ct("adminBadge", undefined, locale)}</span>`
            : "";

    const linkButtons: string[] = [];
    if (authProviders.github && !currentUser.linkedProviders.includes("github")) {
        linkButtons.push(
            `<a href="/api/auth/github?mode=link&redirect=${redirect}" class="comment-inline-action" data-link-provider="github">${ct("linkGitHub", undefined, locale)}</a>`,
        );
    }
    if (authProviders.google && !currentUser.linkedProviders.includes("google")) {
        linkButtons.push(
            `<a href="/api/auth/google?mode=link&redirect=${redirect}" class="comment-inline-action" data-link-provider="google">${ct("linkGoogle", undefined, locale)}</a>`,
        );
    }
    if (authProviders.telegram && !currentUser.linkedProviders.includes("telegram")) {
        if (authProviders.telegram === "oidc") {
            linkButtons.push(
                `<a href="/api/auth/telegram?mode=link&redirect=${redirect}" class="comment-inline-action" data-link-provider="telegram">${ct("linkTelegram", undefined, locale)}</a>`,
            );
        } else {
            linkButtons.push(
                `<span class="telegram-link-slot"><button type="button" class="link-telegram-btn comment-inline-action" data-link-provider="telegram">${ct("linkTelegram", undefined, locale)}</button></span>`,
            );
        }
    }
    if (authProviders.discord && !currentUser.linkedProviders.includes("discord")) {
        linkButtons.push(
            `<a href="/api/auth/discord?mode=link&redirect=${redirect}" class="comment-inline-action" data-link-provider="discord">${ct("linkDiscord", undefined, locale)}</a>`,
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
                <button type="button" class="logout-btn comment-inline-action comment-inline-action--danger">${ct("logout", undefined, locale)}</button>
                ${linkSection}
            </div>
        </div>`;
}

// Unified comment form: auth is integrated, not separate
export function renderCommentForm(
    state: Pick<
        CommentRenderState,
        "currentUser" | "authProviders" | "authFetchFailed" | "redirect" | "locale"
    >,
    parentId?: string,
    replyAuthor?: string,
): string {
    const locale = state.locale ?? getCommentLocale();
    const prefix = replyAuthor ? `@${replyAuthor} ` : "";
    const formClass = parentId ? "comment-form comment-form--reply" : "comment-form";
    const cancelBtn = parentId
        ? `<button type="button" class="cancel-reply-btn comment-cancel-btn">${ct("cancel", undefined, locale)}</button>`
        : "";

    const placeholder = parentId
        ? ct("replyPlaceholder", { name: replyAuthor || "" }, locale)
        : ct("commentPlaceholder", undefined, locale);

    const userBar = state.currentUser
        ? renderUserBar(state.currentUser, state.authProviders, state.redirect, locale)
        : "";
    const loginBar = state.currentUser
        ? ""
        : renderLoginBar(state.redirect, state.authProviders, state.authFetchFailed, locale);
    const identityFields = state.currentUser
        ? ""
        : `
            <div class="comment-form-fields">
                <input type="text" name="author" placeholder="${ct("namePlaceholder", undefined, locale)}" required maxlength="50" class="comment-input" />
                <input type="email" name="email" placeholder="${ct("emailPlaceholder", undefined, locale)}" maxlength="200" class="comment-input" />
                <input type="url" name="website" placeholder="${ct("websitePlaceholder", undefined, locale)}" maxlength="200" class="comment-input" />
            </div>`;

    return `
		<form class="${formClass}" data-parent-id="${escapeHtml(parentId || "")}">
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
			>${escapeHtml(prefix)}</textarea>
			<div class="comment-form-footer">
				<span class="comment-form-hint">${ct("markdownSupported", undefined, locale)}</span>
				<div class="comment-form-actions">
					${cancelBtn}
					<button type="submit" class="submit-btn comment-submit-btn">${parentId ? ct("submitReply", undefined, locale) : ct("submitComment", undefined, locale)}</button>
				</div>
			</div>
			<p class="form-error comment-error" role="alert" style="display:none"></p>
		</form>`;
}

export function renderCommentCard(
    comment: CommentNode,
    options: {
        currentUser: AuthUser | null;
        isReply?: boolean;
        parentOverride?: string;
        locale?: CommentLocale;
        avatarFallbacks?: string[][];
    },
): string {
    const { currentUser, isReply = false, parentOverride, avatarFallbacks } = options;
    const locale = options.locale ?? getCommentLocale();
    const replyClass = isReply ? " comment-card--reply" : "";

    if (comment.status === "deleted") {
        const isAdminUser = currentUser?.role === "admin";
        if (!isAdminUser || !comment.content) {
            return `
				<div id="comment-${escapeHtml(comment.id)}" class="comment-card comment-card--deleted${replyClass}" data-comment-id="${escapeHtml(comment.id)}">
					<p style="font-style:italic;font-size:var(--font-size-sm);color:var(--color-text-muted)">${ct("deleted", undefined, locale)}</p>
				</div>`;
        }
        const deletedContent = renderCommentMarkdown(comment.content);
        const authorEl = createAuthorEl(comment, locale);
        const time = formatTime(comment.created_at, locale);
        return `
			<div id="comment-${escapeHtml(comment.id)}" class="comment-card comment-card--deleted-admin${replyClass}" data-comment-id="${escapeHtml(comment.id)}">
				<div style="display:flex;gap:0.75rem">
					<div style="min-width:0;flex:1">
						<div class="comment-header">
							${authorEl}
							<span class="comment-badge" style="background:color-mix(in srgb, #ef4444 14%, transparent);color:#ef4444">${ct("deletedAdmin", undefined, locale)}</span>
							<span class="comment-time-sep" style="color:var(--color-text-muted);opacity:0.4">·</span>
							<time class="comment-time" datetime="${escapeHtml(comment.created_at)}">${time}</time>
						</div>
						<div class="comment-body" style="opacity:0.5">${deletedContent}</div>
						<div class="comment-actions">
							<button type="button" class="comment-restore-btn" data-restore-id="${escapeHtml(comment.id)}">${ct("restore", undefined, locale)}</button>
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
    avatarFallbacks?.push(fallbacks);

    const authorEl = createAuthorEl(comment, locale);
    const pinBadge =
        !isReply && comment.is_pinned
            ? `<span class="comment-pin-badge" title="${ct("pinnedComment", undefined, locale)}">${ct("pinBadge", undefined, locale)}</span>`
            : "";
    const time = formatTime(comment.created_at, locale);
    const contentHtml = renderCommentMarkdown(comment.content);
    const avatarClass = isReply ? "comment-avatar--sm" : "comment-avatar--md";
    const replyParent = parentOverride || comment.id;

    const isEditableByCurrentUser =
        currentUser && comment.user_id === currentUser.id && comment.status !== "deleted";
    const isAdminUser = currentUser?.role === "admin";
    const isPinEditable = !isReply && Boolean(isAdminUser) && comment.status !== "deleted";
    const editedIndicator = comment.updated_at
        ? `<span class="comment-edited-indicator" title="${ct("editedAt", { time: formatTime(comment.updated_at, locale) }, locale)}">${ct("edited", undefined, locale)}</span>`
        : "";
    const editBtn = isEditableByCurrentUser
        ? `<button
							type="button"
							class="edit-btn comment-edit-btn"
							data-edit-id="${escapeHtml(comment.id)}"
							data-edit-content="${escapeHtml(comment.content)}"
							data-created-at="${escapeHtml(comment.created_at)}"
							aria-label="${ct("editComment", undefined, locale)}"
						>
							${ct("edit", undefined, locale)}
						</button>`
        : "";
    const pinBtn = isPinEditable
        ? `<button
							type="button"
							class="comment-pin-btn"
							data-pin-id="${escapeHtml(comment.id)}"
							data-pin-state="${comment.is_pinned ? "1" : "0"}"
							aria-label="${comment.is_pinned ? ct("unpinComment", undefined, locale) : ct("pinComment", undefined, locale)}"
						>
							${comment.is_pinned ? ct("unpinAction", undefined, locale) : ct("pinAction", undefined, locale)}
						</button>`
        : "";

    const deleteBtn =
        isAdminUser && comment.status !== "deleted"
            ? `<button type="button" class="comment-delete-btn" data-delete-id="${escapeHtml(comment.id)}">${ct("deleteComment", undefined, locale)}</button>`
            : "";

    const isOAuthOther = comment.user_id && comment.user_id !== currentUser?.id;
    const isAnon = !comment.user_id;
    const isEmailEditable =
        Boolean(isAdminUser) && (isOAuthOther || isAnon) && comment.status !== "deleted";

    let emailBadge = "";
    let emailBtn = "";
    if (isEmailEditable) {
        const hasEmail = comment.user_id ? comment.user_email : comment.email;
        if (hasEmail) {
            emailBadge = `<span class="comment-email-display" title="${ct("emailLabel", undefined, locale)}">${escapeHtml(maskEmail(hasEmail))}</span>`;
        }
        if (comment.user_id) {
            emailBtn = `<button type="button" class="comment-email-btn" data-email-user="${escapeHtml(comment.user_id)}" data-email-current="${escapeHtml(comment.user_email || "")}">${hasEmail ? ct("editEmail", undefined, locale) : ct("setEmail", undefined, locale)}</button>`;
        } else {
            emailBtn = `<button type="button" class="comment-email-btn" data-email-anon="1" data-email-author="${escapeHtml(comment.author)}" data-email-website="${escapeHtml(comment.website || "")}" data-email-current="${escapeHtml(comment.email || "")}">${hasEmail ? ct("editEmail", undefined, locale) : ct("setEmail", undefined, locale)}</button>`;
        }
    }

    return `
		<div id="comment-${escapeHtml(comment.id)}" class="comment-card${replyClass}" data-comment-id="${escapeHtml(comment.id)}">
			<div style="display:flex;gap:0.75rem">
					<img
						src="${escapeHtml(avatarSrc)}"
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
						<time class="comment-time" datetime="${escapeHtml(comment.created_at)}">${time}</time>
						${editedIndicator}
						${comment.email_notified === "sent" ? `<span class="comment-email-sent" title="${ct("emailSent", undefined, locale)}">✉</span>` : ""}${comment.email_notified === "failed" ? `<span class="comment-email-failed" title="${ct("emailFailed", undefined, locale)}">✉</span>` : ""}
					</div>
					<div class="comment-body" data-comment-body="${escapeHtml(comment.id)}">
						${contentHtml}
					</div>
					<div class="comment-actions">
						<button
							type="button"
							class="reply-btn comment-reply-btn"
							data-reply-to="${escapeHtml(comment.id)}"
							data-reply-author="${escapeHtml(comment.author)}"
							data-reply-parent="${escapeHtml(replyParent)}"
							aria-label="${ct("replyTo", { name: escapeHtml(comment.author) }, locale)}"
						>
							${ct("reply", undefined, locale)}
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

export function renderEditForm(
    commentId: string,
    originalContent: string,
    createdAt: string,
    locale: CommentLocale = getCommentLocale(),
    nowMs: number = Date.now(),
): string {
    const remaining = Math.max(0, EDIT_WINDOW_MS - (nowMs - new Date(createdAt).getTime()));
    const remainingMin = Math.ceil(remaining / 60000);
    const timeHint =
        remaining > 0
            ? ct("editTimeRemaining", { n: remainingMin }, locale)
            : ct("editWindowClosed", undefined, locale);

    return `
		<div class="comment-edit-form" data-edit-form="${escapeHtml(commentId)}">
			<textarea
				class="comment-input comment-edit-textarea"
				rows="4"
				maxlength="5000"
				aria-label="${ct("editContent", undefined, locale)}"
			>${escapeHtml(originalContent)}</textarea>
			<div class="comment-edit-footer">
				<span class="comment-form-hint">${timeHint}</span>
				<div class="comment-form-actions">
					<button type="button" class="comment-cancel-btn comment-edit-cancel" data-edit-id="${escapeHtml(commentId)}">${ct("cancel", undefined, locale)}</button>
					<button type="button" class="comment-submit-btn comment-edit-save" data-edit-id="${escapeHtml(commentId)}">${ct("save", undefined, locale)}</button>
				</div>
			</div>
			<p class="comment-error comment-edit-error" role="alert" style="display:none"></p>
		</div>`;
}

export function renderInlineEmailForm(
    currentEmail: string,
    locale: CommentLocale = getCommentLocale(),
): string {
    return `<div class="comment-email-form" style="display:flex;gap:0.5rem;align-items:center;margin-top:0.5rem;width:100%">
        <input type="email" class="comment-email-input" value="${escapeHtml(currentEmail)}" placeholder="${ct("emailPlaceholderNotify", undefined, locale)}" style="flex:1;padding:4px 8px;border:1px solid var(--color-border);border-radius:4px;font-size:13px;background:var(--color-bg-surface);color:var(--color-text-primary)">
        <button type="button" class="comment-email-save" style="padding:4px 12px;font-size:13px;border-radius:4px;background:var(--color-text-primary);color:var(--color-bg-surface);border:none;cursor:pointer">${ct("save", undefined, locale)}</button>
        <button type="button" class="comment-email-cancel" style="padding:4px 8px;font-size:13px;cursor:pointer;background:none;border:none;color:var(--color-text-muted)">${ct("cancel", undefined, locale)}</button>
    </div>`;
}

export function renderLoadingSkeleton(): string {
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

export function renderLoadError(locale: CommentLocale = getCommentLocale()): string {
    return (
        '<div style="text-align:center;padding:var(--space-4)">' +
        `<p style="font-size:var(--font-size-sm);color:var(--color-danger);margin:0 0 var(--space-3)">${ct("loadFailed", undefined, locale)}</p>` +
        `<button type="button" class="comment-retry-btn" style="font-size:var(--font-size-sm);padding:var(--space-2) var(--space-4);border:1px solid var(--color-border-soft);border-radius:var(--radius-md);background:var(--color-bg-surface);color:var(--color-text-secondary);cursor:pointer">${ct("reload", undefined, locale)}</button>` +
        "</div>"
    );
}

function renderSortToolbar(total: number, currentSort: CommentSort, locale: CommentLocale): string {
    const latestActive = currentSort === "latest" ? " comment-sort-btn--active" : "";
    const oldestActive = currentSort === "oldest" ? " comment-sort-btn--active" : "";

    return `
		<div class="comment-toolbar">
			<div class="comment-count">${ct("commentCount", { n: total }, locale)}</div>
			<div class="comment-sort" role="group" aria-label="${ct("sortLabel", undefined, locale)}">
				<button type="button" class="comment-sort-btn${latestActive}" data-sort="latest">${ct("sortLatest", undefined, locale)}</button>
				<button type="button" class="comment-sort-btn${oldestActive}" data-sort="oldest">${ct("sortOldest", undefined, locale)}</button>
			</div>
		</div>`;
}

export function renderCommentList(
    data: CommentsResponse,
    state: CommentRenderState,
): { html: string; avatarFallbacks: string[][] } {
    const locale = state.locale ?? getCommentLocale();
    const avatarFallbacks: string[][] = [];
    const authBanner = renderAuthErrorBanner(state.activeAuthError, locale);

    if (data.comments.length === 0) {
        const html = `
			${authBanner}
			${renderSortToolbar(data.total, state.currentSort, locale)}
			<div class="comment-empty">
				<div class="comment-empty-illustration">
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
						<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
					</svg>
				</div>
				<p class="comment-empty-title">${ct("emptyTitle", undefined, locale)}</p>
				<p class="comment-empty-subtitle">${ct("emptySubtitle", undefined, locale)}</p>
			</div>
			${renderCommentForm(state)}`;
        return { html, avatarFallbacks };
    }

    let html = authBanner + renderSortToolbar(data.total, state.currentSort, locale);
    html += '<div class="comment-list">';
    for (let i = 0; i < data.comments.length; i++) {
        const comment = data.comments[i];
        html += `<div class="comment-thread" style="--thread-index:${i}">`;
        html += renderCommentCard(comment, {
            currentUser: state.currentUser,
            locale,
            avatarFallbacks,
        });
        if (comment.replies.length > 0) {
            html += '<div class="comment-replies">';
            for (const reply of comment.replies) {
                html += renderCommentCard(reply, {
                    currentUser: state.currentUser,
                    isReply: true,
                    parentOverride: comment.id,
                    locale,
                    avatarFallbacks,
                });
            }
            html += "</div>";
        }
        html += "</div>";
    }
    html += "</div>";
    html += renderCommentForm(state);
    return { html, avatarFallbacks };
}
