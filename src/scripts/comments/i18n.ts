import type { CommentLocale } from "./types";

export function getCommentLocale(): CommentLocale {
    if (typeof document === "undefined") return "zh";
    return document.documentElement.lang === "en" ? "en" : "zh";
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

export function ct(
    key: string,
    values?: Record<string, string | number>,
    locale: CommentLocale = getCommentLocale(),
): string {
    let str = commentUi[locale][key] ?? commentUi.zh[key] ?? key;
    if (values) {
        for (const [k, v] of Object.entries(values)) {
            str = str.replaceAll(`{${k}}`, String(v));
        }
    }
    return str;
}

export function formatTime(
    iso: string,
    locale: CommentLocale = getCommentLocale(),
    now: Date = new Date(),
): string {
    const date = new Date(iso);
    const diffMs = now.getTime() - date.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    const diffHour = Math.floor(diffMs / 3600000);
    const diffDay = Math.floor(diffMs / 86400000);

    if (diffMin < 1) return ct("justNow", undefined, locale);
    if (diffMin < 60) return ct("minutesAgo", { n: diffMin }, locale);
    if (diffHour < 24) return ct("hoursAgo", { n: diffHour }, locale);
    if (diffDay < 30) return ct("daysAgo", { n: diffDay }, locale);

    const dateLocale = locale === "en" ? "en-US" : "zh-CN";
    return date.toLocaleDateString(dateLocale, {
        year: "numeric",
        month: "short",
        day: "numeric",
    });
}

export function resolveAuthErrorMessage(
    code: string,
    locale: CommentLocale = getCommentLocale(),
): string {
    switch (code) {
        case "account_already_linked":
            return ct("authErrorAlreadyLinked", undefined, locale);
        case "auth_cancelled":
            return ct("authErrorCancelled", undefined, locale);
        case "oauth_denied":
            return ct("authErrorDenied", undefined, locale);
        case "login_required":
        case "link_session_mismatch":
            return ct("authErrorLoginRequired", undefined, locale);
        default:
            return ct("loginFailed", undefined, locale);
    }
}
