/**
 * 小窝手账（Rhodia 便笺本）内容数据，由人工独立维护。
 *
 * 翻页顺序固定为：扉页（第 1 页）→ entries[0]（最新）→ entries[1] → …
 * 以后每月新增小物件或彩蛋时，只需往 `entries` 数组最前面插入一条即可，
 * 不需要改动 `public/room-embed/room.json` 或卡片代码。
 */

export interface RoomJournalLink {
    readonly label: string;
    readonly url: string;
}

export interface RoomJournalPreface {
    readonly label: string;
    readonly title: string;
    readonly note: string;
    readonly links?: readonly RoomJournalLink[];
}

export interface RoomJournalEntry {
    readonly date: string;
    readonly title: string;
    readonly note: string;
    /** 可选：绑定到 room.json 中的设备或展品 ID，点击「去看看」会飞镜头并触发互动 */
    readonly target?: string;
    readonly action_label?: string;
    readonly links?: readonly RoomJournalLink[];
}

export interface RoomJournalConfig {
    readonly label: string;
    readonly title: string;
    readonly trigger_exhibit: string;
    readonly preface: RoomJournalPreface;
    readonly entries: readonly RoomJournalEntry[];
}

export const ROOM_JOURNAL: RoomJournalConfig = {
    label: "小窝手账",
    title: "小窝手账",
    trigger_exhibit: "ex_rhodia",
    preface: {
        label: "扉页",
        title: "把 22.8 ㎡ 搬进浏览器",
        note: "最早刷到 pseudoyu 的 3D 小屋（和他致谢的 heyanpo）时一眼心动，在便笺本上画下草图，动手搭出了这间可互动的微缩箱庭。",
        links: [
            { label: "pseudoyu 的小屋", url: "https://www.pseudoyu.com/house" },
            { label: "heyanpo", url: "https://heyanpo.com" },
            { label: "Hakoniwa 源码", url: "https://github.com/niracler/hakoniwa" },
        ],
    },
    entries: [
        {
            date: "2026.12",
            title: "竖屏顶上的雾雨魔理沙",
            note: "给书桌添了魔理沙玩偶和一排日常物件，累了点她试试看。",
            target: "ex_marisa",
            action_label: "去书桌看看",
        },
        {
            date: "2026.12",
            title: "两只跨房呼应的宜家鲨鱼",
            note: "床头摆了 100cm 大鲨鱼，桌角放了 55cm 小鲨鱼——点一下小鲨鱼，卧室里那只也会跟着甩尾巴。",
            target: "ex_blahaj_mini",
            action_label: "去桌角看看",
        },
    ],
};
