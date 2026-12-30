import type { VisualRadarArchive } from "../../../server/visualRadarArchive";
import type { EditorialEvidence } from "../../../shared/visualRadarQuality";
import type { HealthArtifact } from "../../../server/visualRadarSourceHealth";
import type { EventGroup, EventSource } from "../../../server/visualRadarEventDedup";
import type { buildVisualRadarQualityChecklist } from "../../../server/visualRadarQualityChecklist";
export type IssueQualityReport = ReturnType<typeof buildVisualRadarQualityChecklist>;
export type { HealthArtifact, SourceHealth } from "../../../server/visualRadarSourceHealth";
export type { VisualRadarArchive, VisualRadarArchiveStory, VisualRadarArchiveEdition } from "../../../server/visualRadarArchive";

export type VisualCultureTopic =
  | "creator" | "exhibition" | "fashion_culture" | "magazine"
  | "outfit" | "photography" | "styling" | "tool";

export interface IntelItem {
  eventStartsAt?: string | null;
  eventEndsAt?: string | null;
  capturedAt: string;
  contentHash: string;
  dedupKey: string;
  hashtags?: string[];
  id: string;
  interpretation: unknown;
  keywords?: string[];
  lang?: string | null;
  market: "EU" | "global" | "HK" | "JP" | "SG" | "US";
  mediaUrls: string[];
  metrics: Record<string, number | boolean | null>;
  postedAt?: string | null;
  provenance: { authenticity: string; evidenceUrl?: string | null; label: string };
  schemaVersion: "1";
  signalType: string | null;
  source: string;
  sourceAccount?: string | null;
  sourceType: string;
  sourceUrl: string;
  text: string;
  thumbnailUrl?: string | null;
  tier: string | null;
  title: string;
  viviaScore: number | null;
}

export interface VisualRadarArtifact {
  health?: { healthy: number; attempted: number; coreHealthy: number; coreTotal: number; alerts: string[] };
  failures: Array<{ error: string; feedUrl: string; sourceId: string }>;
  generatedAt: string;
  items: IntelItem[];
  schemaVersion: "1";
}

export interface VisualRadarAnalysis {
  editorial?: EditorialEvidence;
  analyzedAt: string;
  chineseSummary: string | null;
  chineseTitle: string | null;
  contentHash: string;
  itemId: string;
  model: string;
  primaryTopic: VisualCultureTopic;
  promptVersion: string;
  score: number;
  scoreBreakdown: Record<string, number>;
  selectionRationale: string | null;
  status: "success";
  trendKeywords: string[];
}

export interface VisualRadarAnalysisArtifact {
  analyses: VisualRadarAnalysis[];
  failures: Array<{ error: string; itemId: string }>;
  generatedAt: string;
  promptVersion: string;
}

export interface VisualRadarSelectedStory {
  relatedSources?: EventSource[];
  analysis: VisualRadarAnalysis;
  item: IntelItem;
  window: "24h" | "72h" | "upcoming" | "reference" | "unknown";
}

export interface VisualRadarIssue {
  theme?: import("../../../shared/visualRadarTheme").IssueTheme;
  eventGroups?: EventGroup[];
  featuredStoryIds: string[];
  generatedAt: string;
  id: string;
  issueDate: string;
  metadata: { models: string[]; promptVersion: string; selectionPolicy?: "editorial-v2" };
  skipped: Array<{ itemId: string; reason: string }>;
  stats: {
    bySource: Record<string, number>;
    byTopic: Partial<Record<VisualCultureTopic, number>>;
    storyCount: number;
  };
  stories: VisualRadarSelectedStory[];
  title: string;
}

export interface VisualRadarIssueSummary {
  generatedAt: string;
  id: string;
  issueDate: string;
  storyCount: number;
  title: string;
  topStories: string[];
}

export interface VisualRadarIssueDetail {
  issue: VisualRadarIssue;
  navigation: { nextId: string | null; previousId: string | null };
}

export interface IntelSourceRegistrySnapshot {
  coverage: Record<string, Record<string, number>>;
  generatedAt: string;
  sources: Array<{ authenticity: string; id: string; label: string }>;
  summary: { live: number; planned: number; total: number };
}

export interface VisualRadarAgentBatch {
  candidates: IntelItem[];
  generatedAt: string;
  instructions: string[];
  stage: "value_screening";
  status: "prepared";
  summary: { cached: number; candidates: number; excluded: number; total: number };
}

export interface VisualRadarAnalyzeResponse {
  artifact: VisualRadarAnalysisArtifact;
  summary: { analyzed: number; cached: number; failed: number; totalEligible: number };
}

export const visualRadarStaticMode =
  import.meta.env.VITE_VISUAL_RADAR_DATA_MODE === "static";

type VisualRadarReadResource = "analysis" | "items" | "issue" | "issues" | "sources" | "archive";

export function buildVisualRadarReadUrl(
  resource: VisualRadarReadResource,
  options: { baseUrl: string; issueId?: string; staticMode: boolean }
) {
  if (!options.staticMode) {
    return resource === "issue"
      ? `/api/visual-radar/issues/${encodeURIComponent(options.issueId || "")}`
      : `/api/visual-radar/${resource}`;
  }

  const baseUrl = options.baseUrl.endsWith("/")
    ? options.baseUrl
    : `${options.baseUrl}/`;
  if (resource === "issues") return `${baseUrl}public-data/issues/index.json`;
  if (resource === "archive") return `${baseUrl}public-data/archive.json`;
  if (resource === "issue") {
    return `${baseUrl}public-data/issues/${encodeURIComponent(options.issueId || "")}.json`;
  }
  throw new Error(`静态站点不提供 ${resource} 数据`);
}

async function req<T>(url: string, options: RequestInit = {}, secret?: string): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set("Content-Type", "application/json");
  if (secret) headers.set("x-cron-secret", secret);
  const response = await fetch(url, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.detail || payload.error || `请求失败：${response.status}`);
  }
  return payload as T;
}

export const getVisualRadarSources = () => req<IntelSourceRegistrySnapshot>("/api/visual-radar/sources");
export const getVisualRadarSourceHealth = (secret: string, signal?: AbortSignal) =>
  req<HealthArtifact | { sources: []; summary: null }>("/api/visual-radar/source-health", { signal }, secret);
export const getVisualRadarItems = () => req<VisualRadarArtifact>("/api/visual-radar/items");
export const getVisualRadarAnalysis = () => req<VisualRadarAnalysisArtifact>("/api/visual-radar/analysis");
const visualRadarReadOptions = {
  baseUrl: import.meta.env.BASE_URL,
  staticMode: visualRadarStaticMode,
};

export const getVisualRadarIssues = () =>
  req<VisualRadarIssueSummary[]>(
    buildVisualRadarReadUrl("issues", visualRadarReadOptions)
  );
export const getVisualRadarArchive = () =>
  req<VisualRadarArchive>(buildVisualRadarReadUrl("archive", visualRadarReadOptions), { cache: "no-cache" });
export const getIssueQuality = (id: string, secret: string, signal?: AbortSignal) =>
  req<IssueQualityReport>(`/api/visual-radar/issues/${encodeURIComponent(id)}/quality`, { signal }, secret);
export const getVisualRadarIssue = (id: string) =>
  req<VisualRadarIssueDetail>(
    buildVisualRadarReadUrl("issue", {
      ...visualRadarReadOptions,
      issueId: id,
    })
  );
export const refreshVisualRadarItems = (secret: string) => req<VisualRadarArtifact>("/api/visual-radar/refresh", { method: "POST" }, secret);
export const analyzeVisualRadarItems = (secret: string) => req<VisualRadarAnalyzeResponse>("/api/visual-radar/analyze", { method: "POST" }, secret);
export const prepareVisualRadarAgentBatch = (secret: string) => req<VisualRadarAgentBatch>("/api/visual-radar/agent/prepare", { method: "POST" }, secret);
export const generateVisualRadarIssue = (secret: string) => req<VisualRadarIssue>("/api/visual-radar/issues/generate", { method: "POST" }, secret);
export const sendVisualRadarIssue = (id: string, secret: string) => req<{ markdown?: string; sent: boolean; alreadySent?: boolean }>(`/api/visual-radar/issues/${encodeURIComponent(id)}/send-wecom`, { method: "POST" }, secret);
