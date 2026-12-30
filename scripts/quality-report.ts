import fs from "node:fs";
import path from "node:path";
import { resolveProjectPaths } from "../server/paths";
import { loadProjectEnv } from "../server/env";
import { prepareVisualRadarAgentBatch } from "../server/visualRadarAgentBatch";
import { readVisualRadarAnalysisArtifact } from "../server/visualRadarAnalysisStore";
import { readVisualRadarArtifact } from "../server/visualRadarStore";
import { openEvidenceCooldown } from "../server/visualRadarEvidenceCooldown";
import { updateSourceHealth } from "../server/visualRadarSourceHealth";

const root = path.resolve(import.meta.dirname, ".."); loadProjectEnv(root);
const files = resolveProjectPaths(root);
const items = readVisualRadarArtifact(files.items);
const lastHealth = fs.existsSync(files.sourceHealth) ? JSON.parse(fs.readFileSync(files.sourceHealth, "utf8")) : null;
const health = lastHealth?.generatedAt === items.generatedAt ? lastHealth : updateSourceHealth(null, items);
const bySource = new Map<string, { ready: number; unavailable: number }>();
for (const item of items.items) {
  const status = item.sourceEvidence?.status;
  if (status !== "ready" && status !== "unavailable") continue;
  const source = item.sourceAccount || "未标明来源";
  const counts = bySource.get(source) || { ready: 0, unavailable: 0 };
  counts[status]++;
  bySource.set(source, counts);
}
const cooldown = openEvidenceCooldown(files, items.generatedAt);
const analyses = readVisualRadarAnalysisArtifact(files.analysis);
const batch = prepareVisualRadarAgentBatch({ itemsArtifact: items, analysisArtifact: analyses, now: items.generatedAt, isCooling: cooldown.isCooling });
console.log(JSON.stringify({ collectionAt: items.generatedAt, health: health.summary, screening: batch.screening, summary: batch.summary,
  evidenceBySource: Object.fromEntries(bySource),
  verifiedAnalyses: analyses.analyses.filter((a) => a.editorial?.status === "verified").length,
  legacyAnalyses: analyses.analyses.filter((a) => !a.editorial).length,
  note: "正文记录来自已采集条目；筛选为应用当前规则及冷却的回放，并非原始批次。不会联网或累加失败。" }, null, 2));
