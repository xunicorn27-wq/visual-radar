import type { IssueTheme } from "../shared/visualRadarTheme";
import { singaporeIssueDate } from "../shared/visualRadarQuality";
import type { VisualRadarAnalysis, VisualRadarAnalysisArtifact } from "./visualRadarAnalysis";
import type { VisualRadarIssue } from "./visualRadarIssue";

// A missing or unusable optional theme must not invalidate a good evidence batch.
export function parseAgentTheme(value: unknown, analyses: readonly VisualRadarAnalysis[]): IssueTheme | undefined {
  if (!value || typeof value !== "object") return;
  const { title, intro, storyIds } = value as Partial<IssueTheme>;
  const plain = (v: unknown, min: number, max: number): v is string =>
    typeof v === "string" && v.trim().length >= min && v.trim().length <= max &&
    /\p{Script=Han}/u.test(v) && !/[<>\p{Cc}]|(?:https?:|www\.)/iu.test(v);
  if (!plain(title, 8, 28) || !plain(intro, 40, 100) || !Array.isArray(storyIds) ||
      storyIds.length < 1 || storyIds.length > 3 || new Set(storyIds).size !== storyIds.length) return;
  if (!storyIds.every(id => analyses.some(a => a.itemId === id && a.editorial?.status === "verified"))) return;
  return { title: title.trim(), intro: intro.trim(), storyIds: [...storyIds] };
}

export function selectIssueTheme(issue: VisualRadarIssue, artifact: VisualRadarAnalysisArtifact): IssueTheme | undefined {
  const { issueTheme, generatedAt } = artifact;
  const current = issue.stories.map(s => s.analysis).filter(a => a.analyzedAt === generatedAt);
  if (issueTheme && Number.isFinite(Date.parse(generatedAt)) && singaporeIssueDate(generatedAt) === issue.issueDate) {
    const theme = parseAgentTheme(issueTheme, current);
    if (theme) return theme;
  }

  // Only describe one confirmed feature if the draft referenced a dropped story.
  const lead = issue.featuredStoryIds.map(id => issue.stories.find(s => s.item.id === id))
    .find(s => s?.analysis.editorial?.status === "verified");
  if (!lead) return;
  const { chineseTitle, editorial, trendKeywords } = lead.analysis;
  const method = editorial!.visualMethod.replace(/^编辑分析[：:]\s*/, "").trim();
  const keywords = trendKeywords.filter(keyword => keyword.length <= 11).slice(0, 2);
  return {
    title: keywords.length === 2 ? keywords.join("与") : chineseTitle || lead.item.title,
    intro: method || lead.analysis.chineseSummary || "",
    storyIds: [lead.item.id],
  };
}
