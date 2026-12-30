import type { VisualCultureTopic, VisualRadarArchiveStory, VisualRadarSelectedStory } from "./api";
import { VISUAL_METHODS, type VisualMethod } from "../../../shared/visualRadarQuality";

export { VISUAL_METHODS };
export function normalizeVisualMethod(value: string | null): VisualMethod | "all" {
  return VISUAL_METHODS.includes(value as VisualMethod) ? value as VisualMethod : "all";
}
export function filterArchiveFacets(stories: readonly VisualRadarArchiveStory[], method: VisualMethod | "all", verifiedOnly: boolean, featuredOnly: boolean) {
  return stories.filter((story) => (method === "all" || (story.verified === true && story.visualMethods?.includes(method)))
    && (!verifiedOnly || story.verified === true) && (!featuredOnly || story.featured === true));
}

export function creativeHint(application?: string) {
  const text = (application || "").replace(/^(创作建议|编辑建议)[：:]\s*/, "").trim();
  const sentence = text.match(/^.*?[。！？]/)?.[0] || text;
  return sentence.length > 84 ? `${sentence.slice(0, 82)}…` : sentence;
}

export const ARCHIVE_TOPICS: Record<VisualCultureTopic, string> = {
  photography: "摄影", styling: "造型", outfit: "搭配", exhibition: "展览",
  creator: "创作者", fashion_culture: "时尚文化", magazine: "出版", tool: "工具",
};

export function normalizeArchiveTopic(value: string | null): VisualCultureTopic | "all" {
  return value && Object.hasOwn(ARCHIVE_TOPICS, value) ? value as VisualCultureTopic : "all";
}

function searchTerms(query: string) {
  return query.normalize("NFKC").trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
}

function methodText(story: VisualRadarArchiveStory) {
  return story.verified && story.visualMethod ? story.visualMethod.replace(/^编辑分析[：:]\s*/, "").trim() : "";
}

export function methodMatch(story: VisualRadarArchiveStory, query: string) {
  const text = methodText(story);
  if (!text || !query.trim()) return null;
  const terms = searchTerms(query);
  const matches = (sentence: string) => {
    const normalized = sentence.normalize("NFKC").toLocaleLowerCase();
    return terms.some(term => normalized.includes(term));
  };
  if (!matches(text)) return null;
  const sentences = (text.match(/[^。！？]+[。！？]*/gu) || []).filter(matches);
  const excerpt = sentences.length === 1 ? sentences[0] : text;
  // React renders each part as text. A captured literal match sits at each odd index.
  const literals = terms.sort((a, b) => b.length - a.length).map(term => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return excerpt.split(new RegExp("(" + literals.join("|") + ")", "iu"));
}

export function filterArchiveStories(
  stories: readonly VisualRadarArchiveStory[], query: string, topic: VisualCultureTopic | "all",
  extraText: (story: VisualRadarArchiveStory) => string = () => "",
) {
  const terms = searchTerms(query);
  return stories.filter((story) => {
    if (topic !== "all" && topic !== story.topic) return false;
    const text = [story.title, story.originalTitle, story.summary, story.source,
      story.issueDate, ARCHIVE_TOPICS[story.topic], ...story.keywords, methodText(story), story.application || "", extraText(story)]
      .join(" ").normalize("NFKC").toLocaleLowerCase();
    return terms.every((term) => text.includes(term));
  });
}

export type ArchiveSort = "newest" | "oldest" | "saved";
export function normalizeArchiveMonth(value: string | null) {
  return value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : "all";
}
export function normalizeArchiveSort(value: string | null, savedOnly = false): ArchiveSort {
  if (value === "oldest") return "oldest";
  if (value === "newest") return "newest";
  return savedOnly ? "saved" : "newest";
}
export function sortArchiveStories<T extends VisualRadarArchiveStory>(stories: readonly T[], sort: ArchiveSort, savedDates: ReadonlyMap<string, string> = new Map()): T[] {
  return [...stories].sort((a, b) => {
    const left = sort === "saved" ? savedDates.get(`${a.issueId}/${a.id}`) || a.issueDate : a.issueDate;
    const right = sort === "saved" ? savedDates.get(`${b.issueId}/${b.id}`) || b.issueDate : b.issueDate;
    return sort === "oldest" ? left.localeCompare(right) : right.localeCompare(left);
  });
}
export function archiveStoryFromSelection({ item, analysis }: VisualRadarSelectedStory, issueId: string, featured = false): VisualRadarArchiveStory {
  return {
    id: item.id, issueId, issueDate: issueId,
    title: analysis.chineseTitle || item.title, summary: analysis.chineseSummary || item.text,
    originalTitle: item.title, source: item.sourceAccount || "Visual Radar",
    topic: analysis.primaryTopic, keywords: [...new Set([...(analysis.editorial?.visualTags || []), ...analysis.trendKeywords])], thumbnailUrl: item.thumbnailUrl || null,
    visualMethods: analysis.editorial?.status === "verified" ? analysis.editorial.visualTags : [],
    visualMethod: analysis.editorial?.status === "verified" ? analysis.editorial.visualMethod : "",
    verified: analysis.editorial?.status === "verified", featured,
    application: analysis.editorial?.status === "verified" ? analysis.editorial.application : "",
    revisionAt: analysis.analyzedAt,
  };
}
