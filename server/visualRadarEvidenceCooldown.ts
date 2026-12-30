import fs from "node:fs";
import path from "node:path";
import { singaporeIssueDate } from "../shared/visualRadarQuality";
import { normalizeDedupUrl, type IntelItem } from "./intelItem";
import { atomicJson, stableHash } from "./visualRadarRunStore";

const DAY = 86_400_000;
const COOLDOWN_DAYS = 7;
const HISTORY_DAYS = 30;
type Observation = { day: number; failedDays: number };
type Files = { runs: string; agentBatch: string };

const localDay = (at: string) => Date.parse(singaporeIssueDate(at)) / DAY;
const keyFor = (url: string) => stableHash(normalizeDedupUrl(url));

function readCache(file: string) {
  try {
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    // This optional cache is not a publication checkpoint or an evidence source.
    console.warn("正文冷却记录不可用，本次按已有批次重新统计");
  }
}

// Count at most one failure per URL and China calendar date, including across
// process restarts. A successful fetch wins over another failure on the same date.
export function openEvidenceCooldown(files: Files, now: string) {
  const file = path.join(files.runs, "evidence-cooldown.json");
  const today = localDay(now);
  const history = new Map<string, Observation>();
  const saved = readCache(file);
  if (saved?.version === 1 && Array.isArray(saved.entries)) {
    for (const row of saved.entries) {
      if (typeof row?.key !== "string" || !/^[a-f0-9]{64}$/.test(row.key)
        || !Number.isInteger(row.day) || row.day > today || today - row.day >= HISTORY_DAYS
        || ![0, 1, 2].includes(row.failedDays)) continue;
      history.set(row.key, { day: row.day, failedDays: row.failedDays });
    }
  }

  function observe(items: readonly IntelItem[]) {
    for (const item of items) {
      const evidence = item?.sourceEvidence;
      if (!evidence || !["ready", "unavailable"].includes(evidence.status)
        || typeof item.sourceUrl !== "string" || evidence.url !== item.sourceUrl
        || !Number.isFinite(Date.parse(evidence.fetchedAt))) continue;
      const day = localDay(evidence.fetchedAt);
      const key = keyFor(item.sourceUrl);
      const prev = history.get(key);
      if (day > today || today - day >= HISTORY_DAYS || (prev && prev.day > day)) continue;
      if (evidence.status === "ready") history.set(key, { day, failedDays: 0 });
      else if (prev?.day !== day) history.set(key, { day, failedDays: Math.min(2, (prev?.failedDays ?? 0) + 1) });
    }
  }

  // Bootstrap from the last batch, or recover after an interrupted cache write.
  const previous = readCache(files.agentBatch);
  if (Array.isArray(previous?.candidates)) observe(previous.candidates);

  return {
    isCooling(url: string) {
      const last = history.get(keyFor(url));
      return !!last && last.failedDays >= 2 && today - last.day < COOLDOWN_DAYS;
    },
    record(candidates: readonly IntelItem[]) {
      observe(candidates);
      try {
        atomicJson(file, { version: 1, entries: Array.from(history, ([key, row]) => ({ key, ...row })) });
      } catch {
        console.warn("正文冷却记录未能写入，不影响已核验的候选批次");
      }
    },
  };
}
