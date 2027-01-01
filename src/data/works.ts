export interface WorkCredit {
    label: string;
    url: string;
}

export interface WorkEntry {
    id: string;
    title: string;
    description: string;
    url: string;
    host: string;
    preview: string;
    previewVersion?: string;
    previewAlt: string;
    repoUrl?: string;
    credits?: readonly WorkCredit[];
}

export function getWorkPreviewPath(entry: Pick<WorkEntry, "preview" | "previewVersion">): string {
    return entry.previewVersion ? `${entry.preview}?v=${entry.previewVersion}` : entry.preview;
}

const HOME_3D_WORK: WorkEntry = {
    id: "home-3d",
    title: "Niracler 的小窝",
    description:
        "22.8㎡ 一室一厅的交互式 3D/2D 微缩箱庭，支持旋转浏览、设备灯光沙盒试玩与房间物件互动。",
    url: "/room",
    host: "niracler.com/room",
    preview: "/images/works/home-3d.webp",
    previewVersion: "efe52fcd",
    previewAlt:
        "Niracler 的小窝 3D 交互式立体户型预览，呈现 22.8 平方米一室一厅的桌搭外设、智能设备与房间光影",
    repoUrl: "https://github.com/niracler/ha-home-3d",
    credits: [
        { label: "pseudoyu 的 heyanpo", url: "https://heyanpo.com" },
        { label: "pseudoyu.com/house", url: "https://www.pseudoyu.com/house" },
    ],
};

export const ROOM_PREVIEW_PATH = getWorkPreviewPath(HOME_3D_WORK);

export const WORKS: readonly WorkEntry[] = [
    HOME_3D_WORK,
    {
        id: "encore",
        title: "Encore",
        description:
            "把 Codex、Claude Code 等 AI Agent 对话过程转成可分享的交互式回放，带实时上下文观察面板。",
        url: "https://encore.niracler.com",
        host: "encore.niracler.com",
        preview: "/images/works/encore.webp",
        previewAlt:
            "Encore 交互式对话回放界面，左侧展示 Codex 对话时间轴，右侧展示实时上下文快照与明细",
        repoUrl: "https://github.com/niracler/encore",
    },
    {
        id: "ai-literacy-series",
        title: "AI 分享与图解",
        description:
            "收录第 0–7 讲 AI 通识课程、AI 编程分享、图解、开场视频与 Agent 对话实录，从理解模型回答到把任务交给 Agent。",
        url: "https://llm.niracler.com",
        host: "llm.niracler.com",
        preview: "/images/works/ai-literacy-series.webp",
        previewAlt: "AI 分享与图解站点首页，展示第 0 至 7 讲 AI 通识课程与图解目录",
    },
    {
        id: "ai-programming-share",
        title: "AI 编程分享：我之 AI 观",
        description:
            "面向物联网应用软件开发团队的 AI 编程分享文档，整理简史、核心概念、踩坑记录与团队实践。",
        url: "https://ai-programming-share.pages.dev",
        host: "ai-programming-share.pages.dev",
        preview: "/images/works/ai-programming-share.webp",
        previewAlt: "《我之 AI 观》AI 编程分享文档首页，呈现四部分章节概览",
    },
    {
        id: "ai-programming-share-ppt",
        title: "AI 编程分享（Slidev 演示）",
        description:
            "用 Slidev 制作的《我之 AI 观》演讲幻灯片，记录从 Copilot 到 Claude Code 的踩坑经验与认知。",
        url: "https://ai-programming-share-ppt.pages.dev",
        host: "ai-programming-share-ppt.pages.dev",
        preview: "/images/works/ai-programming-share-ppt.webp",
        previewAlt:
            "《我之 AI 观》Slidev 演讲幻灯片封面，副标题为从 Copilot 到 Claude Code 的踩坑之旅",
    },
    {
        id: "ai-tea-topic-draw",
        title: "AI 茶话会抽签",
        description:
            "茶话会投屏抽卡工具，支持粘贴飞书编号列表生成话题池，配合主持人控制台抽取、跳过与记录。",
        url: "https://ai-tea-topic-draw.pages.dev",
        host: "ai-tea-topic-draw.pages.dev",
        preview: "/images/works/ai-tea-topic-draw.webp",
        previewAlt: "AI 茶话会抽签工具界面，左侧为话题抽卡台，右侧为主持人控制台",
    },
    {
        id: "nini-research",
        title: "nini-dev research",
        description:
            "横纵分析法深度研究报告集，由人类定题、AI 并行检索与可视化整理，记录对产品与行业现象的调研。",
        url: "https://nini-research.pages.dev",
        host: "nini-research.pages.dev",
        preview: "/images/works/nini-research.webp",
        previewAlt: "nini-dev research 首页预览，介绍横纵分析法调研流程",
    },
];
