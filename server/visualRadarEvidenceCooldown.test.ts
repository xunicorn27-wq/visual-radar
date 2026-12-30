import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createIntelItem, emptyIntelMetrics } from "./intelItem";
import { prepareVisualRadarAgentBatch } from "./visualRadarAgentBatch";
import { openEvidenceCooldown } from "./visualRadarEvidenceCooldown";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "visual-radar-cooldown-"));
  roots.push(root);
  return { runs: path.join(root, "runs"), agentBatch: path.join(root, "batch.json") };
}

const now = "2027-01-03T01:20:00Z";
function article(id: string) {
  return createIntelItem({
    id, title: "Studio photography project " + id, text: "Photography techniques " + id,
    capturedAt: now, postedAt: now, sourceUrl: "https://example.com/" + id,
    sourceAccount: "Publication " + id, source: "website", sourceType: "inspiration", signalType: "inspiration_signal",
    market: "global", mediaUrls: [], metrics: emptyIntelMetrics(),
    provenance: { authenticity: "live", label: "source" },
  });
}

function probe(fetchedAt: string, status: "ready" | "unavailable" = "unavailable") {
  const item = article("a");
  return { ...item, sourceEvidence: { status, url: item.sourceUrl, fetchedAt } };
}

describe("candidate evidence cooldown", () => {
  it("counts distinct China dates, ignores repeat attempts, retries after seven days and resets on success", () => {
    const files = fixture();
    const url = article("a").sourceUrl;
    const first = "2026-12-31T16:01:00Z";
    const retry = "2027-01-01T01:20:00Z";
    const second = "2027-01-01T16:00:00Z";
    const expired = "2027-01-08T16:00:00Z";
    openEvidenceCooldown(files, first).record([probe(first), probe(first)]);
    openEvidenceCooldown(files, retry).record([probe(retry)]);
    expect(openEvidenceCooldown(files, second).isCooling(url)).toBe(false);
    openEvidenceCooldown(files, second).record([probe(second)]);
    expect(openEvidenceCooldown(files, "2027-01-08T15:59:59Z").isCooling(url + "/?utm_source=mail#body")).toBe(true);
    expect(openEvidenceCooldown(files, now).isCooling(url + "?id=other")).toBe(false);
    const ready = openEvidenceCooldown(files, expired);
    expect(ready.isCooling(url)).toBe(false);
    ready.record([probe(expired, "ready")]);
    const later = "2027-01-11T01:20:00Z";
    openEvidenceCooldown(files, later).record([probe(later)]);
    expect(openEvidenceCooldown(files, later).isCooling(url)).toBe(false);
  });

  it("seeds from the previous batch just once and fills a freed slot without changing caps or source material", () => {
    const files = fixture();
    const prior = "2026-12-30T01:20:00Z";
    fs.writeFileSync(files.agentBatch, JSON.stringify({ candidates: [probe(prior)] }));
    const next = "2027-01-01T01:20:00Z";
    const history = openEvidenceCooldown(files, next);
    expect(history.isCooling(article("a").sourceUrl)).toBe(false);
    history.record([probe(next)]);
    const items = ["a", "b", "c", "d"].map(article);
    items[1].sourceAccount = items[2].sourceAccount;
    const input = {
      itemsArtifact: { generatedAt: now, items, schemaVersion: "1" as const, failures: [] },
      analysisArtifact: { generatedAt: now, analyses: [], failures: [], promptVersion: "visual-daily-v1" },
      now, maxCandidates: 2,
    };
    expect(prepareVisualRadarAgentBatch(input).candidates.map(x => x.id)).toEqual(["a", "b"]);
    const batch = prepareVisualRadarAgentBatch({ ...input, isCooling: openEvidenceCooldown(files, now).isCooling });
    expect(batch.candidates.map(x => x.id)).toEqual(["b", "d"]);
    expect(batch.screening).toMatchObject({ cooldown: 1, eligible: 4, deferred: 2 });
    expect(batch.summary).toMatchObject({ total: 4, candidates: 2, excluded: 2 });
    expect(items.map(x => x.id)).toEqual(["a", "b", "c", "d"]);
    expect(fs.readFileSync(path.join(files.runs, "evidence-cooldown.json"), "utf8")).not.toContain("example.com");
  });
});
