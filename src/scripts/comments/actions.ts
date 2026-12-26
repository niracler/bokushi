import { renderCommentMarkdown } from "../../utils/commentMarkdown";
import {
    deleteComment,
    editComment,
    restoreComment,
    setAnonEmail,
    setCommentPinned,
    setUserEmail,
} from "./api";
import { ct, formatTime } from "./i18n";
import { renderEditForm, renderInlineEmailForm } from "./render";

function showActionError(el: HTMLElement, msg: string): void {
    el.textContent = msg;
    el.style.display = "block";
}

export function bindEditEvents(
    container: HTMLElement,
    bindCommentImageFallbacks: (root: HTMLElement) => void,
): void {
    if (container.dataset.editEventsBound === "true") {
        return;
    }
    container.dataset.editEventsBound = "true";

    container.addEventListener("click", async (e) => {
        const target = e.target as HTMLElement;

        if (target.classList.contains("edit-btn")) {
            e.preventDefault();
            const commentId = target.dataset.editId ?? "";
            const originalContent = target.dataset.editContent ?? "";
            const createdAt = target.dataset.createdAt ?? "";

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

        if (target.classList.contains("comment-edit-cancel")) {
            e.preventDefault();
            const commentId = target.dataset.editId ?? "";
            container.querySelector(`[data-edit-form="${commentId}"]`)?.remove();
            return;
        }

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
                showActionError(errorEl, ct("contentEmpty"));
                return;
            }

            saveBtn.disabled = true;
            saveBtn.textContent = ct("saving");
            errorEl.style.display = "none";

            try {
                const result = await editComment(commentId, newContent);
                if (result.error) {
                    showActionError(errorEl, result.error);
                    saveBtn.disabled = false;
                    saveBtn.textContent = ct("save");
                    return;
                }

                const bodyEl = container.querySelector(`[data-comment-body="${commentId}"]`);
                if (bodyEl) {
                    bodyEl.innerHTML = renderCommentMarkdown(newContent);
                    bindCommentImageFallbacks(bodyEl as HTMLElement);
                }

                const editBtn = container.querySelector<HTMLButtonElement>(
                    `.edit-btn[data-edit-id="${commentId}"]`,
                );
                if (editBtn) {
                    editBtn.dataset.editContent = newContent;
                }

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

                form.remove();
            } catch {
                showActionError(errorEl, ct("saveFailed"));
                saveBtn.disabled = false;
                saveBtn.textContent = ct("save");
            }
        }
    });
}

export function bindModerationEvents(container: HTMLElement, reload: () => Promise<void>): void {
    if (container.dataset.moderationEventsBound === "true") {
        return;
    }
    container.dataset.moderationEventsBound = "true";

    container.addEventListener("click", async (e) => {
        const target = e.target as HTMLElement;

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

                await reload();
            } catch {
                console.error("Pin operation failed");
                pinBtn.disabled = false;
                pinBtn.textContent = currentlyPinned ? ct("unpinAction") : ct("pinAction");
            }
            return;
        }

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

            actionsDiv.querySelector(".comment-email-form")?.remove();
            actionsDiv.insertAdjacentHTML("beforeend", renderInlineEmailForm(currentEmail));

            const input = actionsDiv.querySelector<HTMLInputElement>(".comment-email-input");
            input?.focus();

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
                    await reload();
                } catch {
                    saveBtn.textContent = ct("emailSaveFailed");
                    saveBtn.disabled = false;
                }
            });

            actionsDiv.querySelector(".comment-email-cancel")?.addEventListener("click", () => {
                actionsDiv.querySelector(".comment-email-form")?.remove();
            });
            return;
        }

        const deleteBtn = target.closest<HTMLButtonElement>(".comment-delete-btn");
        if (deleteBtn) {
            e.preventDefault();
            if (!confirm(ct("deleteConfirm"))) return;
            const commentId = deleteBtn.dataset.deleteId ?? "";
            deleteBtn.disabled = true;
            deleteBtn.textContent = ct("deleting");

            try {
                if (await deleteComment(commentId)) {
                    await reload();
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

        const restoreBtn = target.closest<HTMLButtonElement>(".comment-restore-btn");
        if (restoreBtn) {
            e.preventDefault();
            const commentId = restoreBtn.dataset.restoreId ?? "";
            restoreBtn.disabled = true;
            restoreBtn.textContent = ct("restoring");

            try {
                if (await restoreComment(commentId)) {
                    await reload();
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
