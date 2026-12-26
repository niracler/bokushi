import { DEFAULT_POST_SOCIAL_IMAGE } from "../consts";
import { extractDescription } from "./extractDescription";

export interface PostMeta {
    title: string;
    description: string;
    image: string;
}

export type PostMetaMap = Record<string, PostMeta>;

export interface PostMetaSource {
    id: string;
    body?: string;
    data: {
        title: string;
        description?: string;
        socialImage?: string;
    };
}

export function buildPostMetaMap(posts: readonly PostMetaSource[]): PostMetaMap {
    return posts.reduce<PostMetaMap>((acc, post) => {
        const description = post.data.description || extractDescription(post.body || "");
        acc[post.id] = {
            title: post.data.title,
            description,
            image: post.data.socialImage || DEFAULT_POST_SOCIAL_IMAGE,
        };
        return acc;
    }, {});
}
