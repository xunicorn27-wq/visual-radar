import { describe, expect, it } from "vitest";
import { createIntelItem, emptyIntelMetrics } from "./intelItem";
import { balanceCandidates, screenCandidate } from "./visualRadarScreening";

const now = "2026-12-30T01:20:00Z";
function item(title: string, text = "", sourceAccount = "Mixed magazine") {
  return createIntelItem({
    id: title, title, text, sourceAccount, keywords: ["styling", "photography", "magazine"],
    sourceUrl: "https://example.com/article", source: "website", market: "global",
    capturedAt: now, postedAt: now, sourceType: "inspiration", mediaUrls: [],
    signalType: "inspiration_signal", metrics: emptyIntelMetrics(),
  });
}

describe("visual subject screening", () => {
  it("does not turn a publication tag, photo credit or image URL into a photography story", () => {
    const credit = 'Photography by Sam. <img src="https://example.com/photos/portrait.jpg">';
    expect(screenCandidate(item("An unexpected debut", credit)).group).not.toBe("photography");
    expect(screenCandidate(item("An unexpected debut", credit + " New furniture from a small studio.")))
      .toMatchObject({ group: "design", rejected: false });
    expect(screenCandidate(item("A runway collection", "A photographer shares portraits from backstage.")))
      .toMatchObject({ group: "fashion", rejected: false });
  });

  it.each([
    "Brilliant things to eat and drink this January",
    "How to hack your circadian rhythm for better sleep",
    "冬の肌を救う実力派スキンケア",
    "연인이 행복하면 내가 오래 산다? 8년 연구 결과",
    "护肤与美食推荐",
  ])("excludes general lifestyle coverage from the shortlist: %s", title => {
    const candidate = item(title, "Photo by Sam.");
    expect(screenCandidate(candidate).rejected).toBe(true);
    expect(balanceCandidates([candidate], 80, now)).toEqual([]);
  });

  it.each([
    ["The craft of photographing food", "photography"],
    ["Skincare packaging and brand identity", "design"],
    ["A gallery exhibition about wellness", "exhibition"],
    ["How to light a food styling campaign", "fashion"],
    ["餐饮摄影的布光技巧", "photography"],
    ["Ceramics and wooden furniture", "design"],
    ["A new camera for location work", "tool"],
  ])("preserves creative work about everyday subjects: %s", (title, group) => {
    expect(screenCandidate(item(title))).toMatchObject({ group, rejected: false });
  });

  it("protects specialist sources with terse titles and prioritizes clear subjects in mixed magazines", () => {
    const photo = item("Reclamation", "", "PhotoVogue");
    const exhibition = item("Braiding", "", "M+");
    const tool = item("Act-One", "", "Runway Research");
    const fashion = item("Runway collection");
    const design = item("Modern furniture", "", "Design journal");
    const vague = item("One to watch", "An interview about the making of a project. ".repeat(25));
    const selected = balanceCandidates([vague, tool, design, fashion, exhibition, photo], 5, now);
    expect(new Set(selected.map(s => s.id))).toEqual(new Set([photo, exhibition, design, tool, fashion].map(s => s.id)));
  });
});
