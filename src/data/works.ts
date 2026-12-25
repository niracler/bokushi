export type WorkCategoryId = "sites" | "specials" | "opensource";

export type WorkLinkKind = "external" | "internal";

export interface WorkEntry {
    id: string;
    title: string;
    description: string;
    url: string;
    kind: WorkLinkKind;
    host: string;
    preview: string;
    previewAlt: string;
    tags: readonly string[];
    repoUrl?: string;
}

export interface WorkCategory {
    id: WorkCategoryId;
    eyebrow: string;
    title: string;
    description: string;
    items: readonly WorkEntry[];
}

export const WORK_CATEGORIES: readonly WorkCategory[] = [
    {
        id: "sites",
        eyebrow: "CLOUDFLARE",
        title: "独立站点与分享",
        description: "部署在 Cloudflare 上的独立网站、互动工具与技术分享页。",
        items: [
            {
                id: "ai-literacy-series",
                title: "AI 分享与图解",
                description:
                    "收录第 0–7 讲 AI 通识课程、AI 编程分享、图解、开场视频与 Agent 对话实录，从理解模型回答到把任务交给 Agent。",
                url: "https://llm.niracler.com",
                kind: "external",
                host: "llm.niracler.com",
                preview: "/images/works/ai-literacy-series.webp",
                previewAlt: "AI 分享与图解站点首页，展示第 0 至 7 讲 AI 通识课程与图解目录",
                tags: ["AI 通识", "图解", "分享"],
            },
            {
                id: "encore",
                title: "Encore",
                description:
                    "把 Codex、Claude Code 等 AI Agent 对话过程转成可分享的交互式回放，带实时上下文观察面板。",
                url: "https://encore.niracler.com",
                kind: "external",
                host: "encore.niracler.com",
                preview: "/images/works/encore.webp",
                previewAlt: "Encore 案例回放页预览，展示 Codex 与 Claude 对话回放列表",
                repoUrl: "https://github.com/niracler/encore",
                tags: ["Agent", "交互回放", "开源"],
            },
            {
                id: "ai-programming-share",
                title: "AI 编程分享：我之 AI 观",
                description:
                    "面向物联网应用软件开发团队的 AI 编程分享文档，整理简史、核心概念、踩坑记录与团队实践。",
                url: "https://ai-programming-share.pages.dev",
                kind: "external",
                host: "ai-programming-share.pages.dev",
                preview: "/images/works/ai-programming-share.webp",
                previewAlt: "《我之 AI 观》AI 编程分享文档首页，呈现四部分章节概览",
                tags: ["AI 编程", "文档", "分享"],
            },
            {
                id: "ai-programming-share-ppt",
                title: "AI 编程分享（Slidev 演示）",
                description:
                    "用 Slidev 制作的《我之 AI 观》演讲幻灯片，记录从 Copilot 到 Claude Code 的踩坑经验与认知。",
                url: "https://ai-programming-share-ppt.pages.dev",
                kind: "external",
                host: "ai-programming-share-ppt.pages.dev",
                preview: "/images/works/ai-programming-share-ppt.webp",
                previewAlt:
                    "《我之 AI 观》Slidev 演讲幻灯片封面，副标题为从 Copilot 到 Claude Code 的踩坑之旅",
                tags: ["Slidev", "AI 编程", "演示"],
            },
            {
                id: "ai-tea-topic-draw",
                title: "AI 茶话会抽签",
                description:
                    "茶话会投屏抽卡工具，支持粘贴飞书编号列表生成话题池，配合主持人控制台抽取、跳过与记录。",
                url: "https://ai-tea-topic-draw.pages.dev",
                kind: "external",
                host: "ai-tea-topic-draw.pages.dev",
                preview: "/images/works/ai-tea-topic-draw.webp",
                previewAlt: "AI 茶话会抽签工具界面，左侧为话题抽卡台，右侧为主持人控制台",
                tags: ["抽签", "投屏", "小工具"],
            },
            {
                id: "nini-research",
                title: "nini-dev research",
                description:
                    "横纵分析法深度研究报告集，由人类定题、AI 并行检索与可视化整理，记录对产品与行业现象的调研。",
                url: "https://nini-research.pages.dev",
                kind: "external",
                host: "nini-research.pages.dev",
                preview: "/images/works/nini-research.webp",
                previewAlt: "nini-dev research 首页预览，介绍横纵分析法调研流程",
                tags: ["深度研究", "报告", "AI 协作"],
            },
        ],
    },
    {
        id: "specials",
        eyebrow: "BOKUSHI",
        title: "站内专题",
        description: "长在博物志里的专题页面与长期维护的个人收藏。",
        items: [
            {
                id: "trip-japan-2025",
                title: "2025 日本旅行回放",
                description:
                    "按天翻阅《日本七日记》的旅行照片，在地图上回放从深圳出发、经日本往返的完整行程。",
                url: "/trips/japan-2025",
                kind: "internal",
                host: "/trips/japan-2025",
                preview: "/images/works/trip-japan-2025.webp",
                previewAlt: "2025 日本旅行回放页面，展示东亚行程地图与《日本七日记》照片卡片",
                tags: ["旅行", "地图", "回放"],
            },
            {
                id: "channel",
                title: "Telegram 动态流",
                description:
                    "同步自个人 Telegram 频道的剪报本动态流，按天收纳日常想法、链接摘录与随手拍。",
                url: "/channel",
                kind: "internal",
                host: "/channel",
                preview: "/images/works/channel.webp",
                previewAlt: "博物志 Telegram 动态流页面，展示按日整理的日常动态与频道信息栏",
                tags: ["动态", "Telegram", "剪报"],
            },
            {
                id: "mangashots",
                title: "漫画台词表情包",
                description:
                    "收集整理的漫画台词截图与表情包图库，支持按漫画名与台词关键词快速检索。",
                url: "/mangashots",
                kind: "internal",
                host: "/mangashots",
                preview: "/images/works/mangashots.webp",
                previewAlt: "漫画台词表情包图库页面，包含关键词检索栏与多列漫画截图墙",
                tags: ["漫画", "表情包", "检索"],
            },
            {
                id: "plrom",
                title: "心头好清单",
                description:
                    "《人 X 社区 X 物》，持续维护我长期订阅的博主、喜欢的社区与日常离不开的工具和物件。",
                url: "/plrom",
                kind: "internal",
                host: "/plrom",
                preview: "/images/works/plrom.webp",
                previewAlt: "《人 X 社区 X 物》心头好清单页面，记录长期订阅的博主与常用好物",
                repoUrl: "https://github.com/niracler/plrom",
                tags: ["清单", "订阅", "好物"],
            },
            {
                id: "design-spec",
                title: "博物志设计说明书",
                description:
                    "按 Apple HIG 结构整理的本站设计系统文档，记录暖纸色调、字体层级与基础组件。",
                url: "/design",
                kind: "internal",
                host: "/design",
                preview: "/images/works/design-spec.webp",
                previewAlt: "博物志设计说明书页面，展示 Apple HIG 原则表格与设计规范概述",
                tags: ["设计系统", "前端", "文档"],
            },
        ],
    },
    {
        id: "opensource",
        eyebrow: "GITHUB",
        title: "开源与工具",
        description: "公开在 GitHub 上的实用集成、技能包与小机器人。",
        items: [
            {
                id: "github-skill",
                title: "Agent 技能集",
                description:
                    "个人整理的 AI Agent Skills 仓库，把常用工作流、规范与脚本沉淀为可复用的技能包。",
                url: "https://github.com/niracler/skill",
                kind: "external",
                host: "niracler/skill",
                preview: "/images/works/github-skill.webp",
                previewAlt: "GitHub 仓库 niracler/skill 预览卡片，展示 Agent 技能集简介与统计",
                tags: ["Agent", "Skills", "开源"],
            },
            {
                id: "github-ha-dali-center",
                title: "Home Assistant DALI 灯光集成",
                description:
                    "Home Assistant 自定义集成，通过 DALI Center 网关接入并控制 DALI 照明设备。",
                url: "https://github.com/niracler/ha-dali-center",
                kind: "external",
                host: "niracler/ha-dali-center",
                preview: "/images/works/github-ha-dali-center.webp",
                previewAlt:
                    "GitHub 仓库 niracler/ha-dali-center 预览卡片，展示 Home Assistant DALI 集成简介",
                tags: ["Home Assistant", "物联网", "Python"],
            },
            {
                id: "github-mangashot2bot",
                title: "漫画台词机器人",
                description:
                    "把漫画台词用于吐槽生活的检索机器人，同时也是本站漫画表情包图库背后的采集工具。",
                url: "https://github.com/niracler/mangashot2bot",
                kind: "external",
                host: "niracler/mangashot2bot",
                preview: "/images/works/github-mangashot2bot.webp",
                previewAlt: "GitHub 仓库 niracler/mangashot2bot 预览卡片，展示漫画台词机器人简介",
                tags: ["TypeScript", "机器人", "漫画"],
            },
        ],
    },
];
