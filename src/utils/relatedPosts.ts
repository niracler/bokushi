import { parsePostId } from "./i18n";

export interface RelatedPostData {
    title: string;
    description?: string;
    pubDate: Date;
    tags?: readonly string[];
    relatedSlugs?: readonly string[];
    hidden?: boolean;
}

export interface RelatedPostCandidate {
    id: string;
    collection: string;
    data: RelatedPostData;
}

export interface GetRelatedPostsOptions {
    limit?: number;
    manualSlugs?: readonly string[];
    minScore?: number;
}

const DEFAULT_LIMIT = 3;
const LEXICAL_WEIGHT = 8;
const COLLECTION_AFFINITY = 0.25;
const SCORE_EPSILON = 1e-9;

const EN_STOPWORDS = new Set([
    "a",
    "an",
    "the",
    "and",
    "or",
    "but",
    "if",
    "then",
    "of",
    "to",
    "in",
    "on",
    "at",
    "by",
    "for",
    "with",
    "from",
    "as",
    "is",
    "are",
    "was",
    "were",
    "be",
    "been",
    "being",
    "this",
    "that",
    "these",
    "those",
    "it",
    "its",
    "my",
    "your",
    "our",
    "their",
    "we",
    "you",
    "they",
    "he",
    "she",
    "his",
    "her",
    "not",
    "no",
    "so",
    "do",
    "does",
    "did",
    "how",
    "what",
    "why",
]);

function postKey(post: RelatedPostCandidate): string {
    return `${post.collection}:${post.id}`;
}

function normalizeTags(tags?: readonly string[]): Set<string> {
    const normalized = new Set<string>();
    if (!tags) return normalized;
    for (const tag of tags) {
        const cleaned = tag.trim().toLowerCase();
        if (cleaned) normalized.add(cleaned);
    }
    return normalized;
}

/**
 * Extract deduplicated lexical tokens from title + description:
 * - CJK character bigrams for Chinese text
 * - Lowercase alphanumeric tokens (length >= 2, containing a letter, non-stopword) for English/tech terms
 */
export function extractLexicalTokens(text: string): Set<string> {
    const tokens = new Set<string>();
    if (!text) return tokens;

    const lower = text.toLowerCase();

    for (const match of lower.matchAll(/[\u3400-\u4dbf\u4e00-\u9fff]+/g)) {
        const run = match[0];
        for (let i = 0; i < run.length - 1; i++) {
            tokens.add(run.slice(i, i + 2));
        }
    }

    for (const match of lower.matchAll(/[a-z0-9]+/g)) {
        const word = match[0];
        if (word.length < 2) continue;
        if (!/[a-z]/.test(word)) continue;
        if (EN_STOPWORDS.has(word)) continue;
        tokens.add(word);
    }

    return tokens;
}

function lexicalText(post: RelatedPostCandidate): string {
    return post.data.description ? `${post.data.title} ${post.data.description}` : post.data.title;
}

function computeIdf(docCount: number, docFreq: number): number {
    return Math.log((docCount + 1) / Math.max(docFreq, 1));
}

/**
 * Select deterministic related posts at build time:
 * 1. Manually curated slugs first (exact order, excluding self, hidden, missing, cross-locale, duplicates).
 * 2. Backfill up to `limit` using IDF-weighted tag overlap + title/description lexical similarity
 *    + small same-collection affinity, filtered by relevance > 0 and sorted deterministically.
 */
export function getRelatedPosts<T extends RelatedPostCandidate>(
    currentPost: T,
    allPosts: readonly T[],
    options?: GetRelatedPostsOptions,
): T[] {
    const limit = options?.limit ?? DEFAULT_LIMIT;
    if (limit <= 0) return [];

    const minScore = options?.minScore ?? 0;
    const { locale: currentLocale } = parsePostId(currentPost.id);
    const currentKey = postKey(currentPost);

    // Deduplicate allPosts while preserving only visible posts in the same locale.
    const seenKeys = new Set<string>();
    const visibleSameLocale: T[] = [];
    for (const post of allPosts) {
        const key = postKey(post);
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        if (post.data.hidden) continue;
        if (parsePostId(post.id).locale !== currentLocale) continue;
        visibleSameLocale.push(post);
    }

    const candidates = visibleSameLocale.filter((post) => postKey(post) !== currentKey);
    if (candidates.length === 0) return [];

    const selected: T[] = [];
    const selectedKeys = new Set<string>([currentKey]);

    const manualSlugs = options?.manualSlugs ?? currentPost.data.relatedSlugs ?? [];
    for (const rawSlug of manualSlugs) {
        if (selected.length >= limit) break;
        const normalizedSlug = rawSlug.trim();
        if (!normalizedSlug) continue;

        const match = candidates.find((candidate) => {
            const key = postKey(candidate);
            if (selectedKeys.has(key)) return false;
            const parsed = parsePostId(candidate.id);
            return parsed.slug === normalizedSlug || candidate.id === normalizedSlug;
        });

        if (match) {
            selected.push(match);
            selectedKeys.add(postKey(match));
        }
    }

    const remainingSlots = limit - selected.length;
    if (remainingSlots <= 0) return selected;

    const docCount = Math.max(visibleSameLocale.length, 1);
    const tagDf = new Map<string, number>();
    const tokenDf = new Map<string, number>();
    const postTags = new Map<string, Set<string>>();
    const postTokens = new Map<string, Set<string>>();

    for (const post of visibleSameLocale) {
        const key = postKey(post);
        const tags = normalizeTags(post.data.tags);
        const tokens = extractLexicalTokens(lexicalText(post));
        postTags.set(key, tags);
        postTokens.set(key, tokens);

        for (const tag of tags) {
            tagDf.set(tag, (tagDf.get(tag) ?? 0) + 1);
        }
        for (const token of tokens) {
            tokenDf.set(token, (tokenDf.get(token) ?? 0) + 1);
        }
    }

    const currentTags = postTags.get(currentKey) ?? normalizeTags(currentPost.data.tags);
    const currentTokens =
        postTokens.get(currentKey) ?? extractLexicalTokens(lexicalText(currentPost));

    let currentTokenNormSq = 0;
    for (const token of currentTokens) {
        const weight = computeIdf(docCount, tokenDf.get(token) ?? 1);
        currentTokenNormSq += weight * weight;
    }
    const currentTokenNorm = Math.sqrt(currentTokenNormSq);

    const scored: { post: T; score: number }[] = [];

    for (const candidate of candidates) {
        const key = postKey(candidate);
        if (selectedKeys.has(key)) continue;

        const candidateTags = postTags.get(key) ?? new Set<string>();
        const candidateTokens = postTokens.get(key) ?? new Set<string>();

        let tagScore = 0;
        for (const tag of currentTags) {
            if (candidateTags.has(tag)) {
                const weight = computeIdf(docCount, tagDf.get(tag) ?? 1);
                tagScore += weight * weight;
            }
        }

        let lexicalScore = 0;
        if (currentTokenNorm > 0 && candidateTokens.size > 0) {
            let dot = 0;
            let candidateTokenNormSq = 0;
            for (const token of candidateTokens) {
                const weight = computeIdf(docCount, tokenDf.get(token) ?? 1);
                candidateTokenNormSq += weight * weight;
                if (currentTokens.has(token)) {
                    dot += weight * weight;
                }
            }
            if (dot > 0 && candidateTokenNormSq > 0) {
                lexicalScore =
                    (dot / (currentTokenNorm * Math.sqrt(candidateTokenNormSq))) * LEXICAL_WEIGHT;
            }
        }

        const relevanceScore = tagScore + lexicalScore;
        if (relevanceScore <= 0) continue;

        const collectionBonus =
            candidate.collection === currentPost.collection ? COLLECTION_AFFINITY : 0;
        const totalScore = relevanceScore + collectionBonus;

        const passesThreshold = minScore > 0 ? totalScore >= minScore : totalScore > 0;
        if (!passesThreshold) continue;

        scored.push({ post: candidate, score: totalScore });
    }

    scored.sort((a, b) => {
        if (Math.abs(b.score - a.score) > SCORE_EPSILON) {
            return b.score - a.score;
        }
        const dateDiff = b.post.data.pubDate.valueOf() - a.post.data.pubDate.valueOf();
        if (dateDiff !== 0) return dateDiff;

        const slugDiff = parsePostId(a.post.id).slug.localeCompare(parsePostId(b.post.id).slug);
        if (slugDiff !== 0) return slugDiff;

        const idDiff = a.post.id.localeCompare(b.post.id);
        if (idDiff !== 0) return idDiff;

        return a.post.collection.localeCompare(b.post.collection);
    });

    return [...selected, ...scored.slice(0, remainingSlots).map((entry) => entry.post)];
}
