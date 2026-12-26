import { getCollection } from "astro:content";
import type { APIRoute } from "astro";
import { buildPostMetaMap } from "../utils/postMeta";

export const prerender = true;

export const GET: APIRoute = async () => {
    const [blogPosts, monthlyPosts, tilPosts] = await Promise.all([
        getCollection("blog"),
        getCollection("monthly"),
        getCollection("til"),
    ]);

    const postMetaMap = buildPostMetaMap([...blogPosts, ...monthlyPosts, ...tilPosts]);
    return Response.json(postMetaMap);
};
