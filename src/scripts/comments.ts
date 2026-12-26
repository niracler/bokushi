import {
    bindImageFallbacks,
    bindOrderedImageFallbacks,
    getCommentAvatarSources,
} from "../utils/avatarFallback";
import { bindEditEvents, bindModerationEvents } from "./comments/actions";
import {
    fetchAuthState,
    fetchComments,
    fetchCommentsIfOk,
    logout,
    postComment,
} from "./comments/api";
import { ct, resolveAuthErrorMessage } from "./comments/i18n";
import {
    renderAuthErrorBanner,
    renderCommentForm,
    renderCommentList,
    renderLoadError,
    renderLoadingSkeleton,
    renderLoginBar,
    renderUserBar,
} from "./comments/render";
import {
    bindTelegramAuthCallback,
    handleTelegramAuthCallback,
    mountTelegramWidget,
} from "./comments/telegram-widget";
import {
    type AuthProviders,
    type AuthUser,
    type CommentRenderState,
    type CommentSort,
    DEFAULT_AUTH_PROVIDERS,
    type ReplyDraftSnapshot,
} from "./comments/types";

const CONTAINER_SELECTOR = "#comment-section";

let currentUser: AuthUser | null = null;
let authProviders: AuthProviders = { ...DEFAULT_AUTH_PROVIDERS };
let authFetchFailed = false;
let authInitGeneration = 0;
let activeAuthError: string | null = null;
let activeTelegramForm: HTMLFormElement | null = null;
let currentSort: CommentSort = "latest";
let hashNavigationBound = false;

function getRedirectPath(): string {
    return encodeURIComponent(window.location.pathname);
}

function getRenderState(): CommentRenderState {
    return {
        currentUser,
        authProviders,
        authFetchFailed,
        activeAuthError,
        currentSort,
        redirect: getRedirectPath(),
    };
}

function showError(el: HTMLElement, msg: string): void {
    el.textContent = msg;
    el.style.display = "block";
}

function hideError(el: HTMLElement): void {
    el.textContent = "";
    el.style.display = "none";
}

function bindAvatarFallbacks(
    container: HTMLElement,
    avatarFallbacks: readonly (readonly string[])[],
): void {
    const avatars = container.querySelectorAll<HTMLImageElement>("img.comment-avatar");
    bindOrderedImageFallbacks(avatars, avatarFallbacks);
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
    container.insertAdjacentHTML("afterbegin", renderAuthErrorBanner(activeAuthError));
}

function activateTelegramWidget(slot: HTMLElement, form: HTMLFormElement): void {
    activeTelegramForm = form;
    const errorEl = form.querySelector<HTMLElement>(".form-error");
    if (errorEl) hideError(errorEl);

    mountTelegramWidget({
        slot,
        botUsername: authProviders.telegramBotUsername,
        onScriptError: () => showAuthFeedbackError(ct("authErrorTelegramFailed")),
    });
}

bindTelegramAuthCallback((user) => {
    void handleTelegramAuthCallback({
        telegramData: user,
        isLoggedIn: Boolean(currentUser),
        onSuccess: () => window.location.reload(),
        onError: showAuthFeedbackError,
    });
});

function bindFormAuthEvents(form: HTMLFormElement): void {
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

    const linkTelegramBtn = form.querySelector<HTMLButtonElement>(".link-telegram-btn");
    if (linkTelegramBtn && linkTelegramBtn.dataset.authBound !== "true") {
        linkTelegramBtn.dataset.authBound = "true";
        linkTelegramBtn.addEventListener("click", () => {
            const slot = form.querySelector<HTMLElement>(".telegram-link-slot");
            if (slot) {
                activateTelegramWidget(slot, form);
            }
        });
    }

    const loginTelegramBtn = form.querySelector<HTMLButtonElement>(".telegram-login-btn");
    if (loginTelegramBtn && loginTelegramBtn.dataset.authBound !== "true") {
        loginTelegramBtn.dataset.authBound = "true";
        loginTelegramBtn.addEventListener("click", () => {
            const slot = form.querySelector<HTMLElement>(".telegram-login-slot");
            if (slot) {
                activateTelegramWidget(slot, form);
            }
        });
    }
}

function updateFormsAfterAuthRetry(container: HTMLElement): void {
    const redirect = getRedirectPath();

    if (currentUser) {
        const userBarHtml = renderUserBar(currentUser, authProviders, redirect);
        for (const form of container.querySelectorAll<HTMLFormElement>(".comment-form")) {
            form.querySelector(".comment-login-bar")?.remove();
            form.querySelector(".comment-form-fields")?.remove();
            form.querySelector(".comment-user-bar")?.remove();
            form.insertAdjacentHTML("afterbegin", userBarHtml);
            bindFormAuthEvents(form);
        }
        return;
    }

    const nextLoginBarHtml = renderLoginBar(redirect, authProviders, authFetchFailed);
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

    const formHtml = renderCommentForm(getRenderState(), parentId, replyAuthor);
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

function captureReplyDraft(container: HTMLElement): ReplyDraftSnapshot | null {
    const openReplyForm = container.querySelector<HTMLFormElement>(
        ".comment-form[data-parent-id]:not([data-parent-id=''])",
    );
    if (!openReplyForm) return null;

    return {
        parentId: openReplyForm.dataset.parentId ?? "",
        replyTo: openReplyForm.dataset.replyTo ?? "",
        replyAuthor: openReplyForm.dataset.replyAuthor ?? "",
        content:
            openReplyForm.querySelector<HTMLTextAreaElement>("textarea[name='content']")?.value ??
            "",
    };
}

async function handleAuthRetry(container: HTMLElement, slug: string): Promise<void> {
    const generation = authInitGeneration;
    for (const btn of container.querySelectorAll<HTMLButtonElement>(".retry-auth-btn")) {
        btn.disabled = true;
        btn.textContent = ct("retryingAuth");
    }

    const authState = await fetchAuthState();
    if (generation !== authInitGeneration || !container.isConnected) return;

    currentUser = authState.user;
    authProviders = authState.providers;
    authFetchFailed = authState.failed;

    if (authState.failed) {
        for (const btn of container.querySelectorAll<HTMLButtonElement>(".retry-auth-btn")) {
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

    bindEditEvents(container, bindCommentImageFallbacks);
    if (currentUser.role === "admin") {
        bindModerationEvents(container, () => loadComments(container, slug));
    }

    // Refresh comment actions (edit/moderation buttons) safely without destroying drafts
    try {
        const data = await fetchCommentsIfOk(slug, currentSort);
        if (!data || generation !== authInitGeneration || !container.isConnected) return;

        // Snapshot live drafts right before re-rendering so edits or reply cancellations
        // made while /api/comments was in flight are preserved accurately.
        const mainDraft =
            container.querySelector<HTMLTextAreaElement>(
                ".comment-form[data-parent-id=''] textarea[name='content']",
            )?.value ?? "";
        const replySnapshot = captureReplyDraft(container);

        const rendered = renderCommentList(data, getRenderState());
        container.innerHTML = rendered.html;
        bindAvatarFallbacks(container, rendered.avatarFallbacks);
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
}

function bindEvents(container: HTMLElement, slug: string): void {
    if (container.dataset.eventsBound !== "true") {
        container.dataset.eventsBound = "true";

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
                await handleAuthRetry(container, slug);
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

    const mainForm = container.querySelector<HTMLFormElement>(".comment-form[data-parent-id='']");
    if (mainForm) {
        bindFormSubmit(mainForm, slug, container);
        bindFormAuthEvents(mainForm);
    }

    if (currentUser) {
        bindEditEvents(container, bindCommentImageFallbacks);
        if (currentUser.role === "admin") {
            bindModerationEvents(container, () => loadComments(container, slug));
        }
    }
}

function bindFormSubmit(form: HTMLFormElement, slug: string, container: HTMLElement): void {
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

async function loadComments(
    container: HTMLElement,
    slug: string,
    generation = authInitGeneration,
): Promise<void> {
    container.innerHTML = renderLoadingSkeleton();

    try {
        const data = await fetchComments(slug, currentSort);
        if (generation !== authInitGeneration || !container.isConnected) return;
        const rendered = renderCommentList(data, getRenderState());
        container.innerHTML = rendered.html;
        bindAvatarFallbacks(container, rendered.avatarFallbacks);
        bindCommentImageFallbacks(container);
        bindEvents(container, slug);
        requestAnimationFrame(revealLinkedComment);
    } catch {
        if (generation !== authInitGeneration || !container.isConnected) return;
        container.innerHTML = renderLoadError();
        container.querySelector(".comment-retry-btn")?.addEventListener("click", () => {
            loadComments(container, slug, generation);
        });
    }
}

async function initCommentSection(): Promise<void> {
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
