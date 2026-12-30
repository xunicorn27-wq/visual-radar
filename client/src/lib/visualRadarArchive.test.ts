import { describe, expect, it } from "vitest";
import type { VisualRadarArchiveStory } from "./api";
import { buildVisualRadarReadUrl } from "./api";
import { filterArchiveStories, normalizeArchiveTopic, normalizeArchiveMonth, normalizeArchiveSort, sortArchiveStories, filterArchiveFacets, normalizeVisualMethod, creativeHint, methodMatch } from "./visualRadarArchive";

const stories: VisualRadarArchiveStory[] = [
  { id: "a", issueId: "2026-10-23", issueDate: "2026-10-23", title: "创意肖像", originalTitle: "Portrait light", summary: "柔和光线", source: "Profoto", topic: "photography", keywords: ["布光"], thumbnailUrl: null },
  { id: "b", issueId: "2026-10-21", issueDate: "2026-10-21", title: "影棚新工具", originalTitle: "Studio tools", summary: "布光工具更新", source: "Aputure", topic: "tool", keywords: ["灯具"], thumbnailUrl: null },
];

describe("archive search", () => {
  it("combines methods, evidence and featured filters without treating keyword matches as methods", () => {
    const enriched: VisualRadarArchiveStory[] = [
      { ...stories[0], verified: true, featured: true, visualMethods: ["布光"], application: "创作建议：试试逆光。继续比较材质。" },
      { ...stories[1], verified: true, featured: false, visualMethods: ["材质"] },
      { ...stories[0], id: "legacy", visualMethods: ["布光"] },
    ];
    expect(filterArchiveFacets(enriched, "all", false, false)).toHaveLength(3);
    expect(filterArchiveFacets(enriched, "布光", true, true)).toEqual([enriched[0]]);
    expect(filterArchiveFacets(enriched, "材质", true, true)).toEqual([]);
    expect(filterArchiveFacets(enriched, "all", true, false)).toHaveLength(2);
    expect(filterArchiveStories(enriched, "逆光", "all")).toEqual([enriched[0]]);
    expect(normalizeVisualMethod("布光")).toBe("布光");
    expect(normalizeVisualMethod("fake")).toBe("all");
    expect(creativeHint(enriched[0].application)).toBe("试试逆光。");
    expect(creativeHint()).toBe("");
    expect(creativeHint("长".repeat(100))).toHaveLength(83);
  });
  it("matches verified method prose across sentences, titles and private notes only when supplied", () => {
    const wood = { ...stories[0], verified: true, visualMethod: "编辑分析：用侧光呈现木纹。用近景突出表面。" };
    const lighting = { ...stories[1], verified: true, visualMethod: "分析主光色温。调整阴影。" };
    const archive = [wood, lighting, { ...wood, verified: false }, ...stories];
    expect(filterArchiveStories(archive, "近景　木纹", "all")).toEqual([wood]);
    expect(filterArchiveStories(archive, "色温 主光", "all")).toEqual([lighting]);
    expect(filterArchiveStories(archive, "色温 肖像", "all")).toEqual([]);
    expect(filterArchiveStories(archive, "色温", "photography")).toEqual([]);
    expect(filterArchiveStories(archive, "近景 ＰＲＯＦＯＴＯ", "photography")).toEqual([wood]);
    expect(filterArchiveStories(archive, "自用 近景", "all", () => "自用")).toEqual([wood]);
    expect(methodMatch(wood, "木纹 近景")).toEqual(["用侧光呈现", "木纹", "。用", "近景", "突出表面。"]);
    expect(methodMatch(lighting, "主光")).toEqual(["分析", "主光", "色温。"]);
    expect(methodMatch({ ...wood, visualMethod: "近景，保留木纹。" }, "木纹")).toEqual(["近景，保留", "木纹", "。"]);
    expect(methodMatch(wood, "肖像")).toBeNull();
    expect(methodMatch(wood, "")).toBeNull();
    expect(methodMatch({ ...wood, verified: false }, "木纹")).toBeNull();
    expect(methodMatch({ ...wood, visualMethod: "拍摄 [1.5] 档。" }, "[1.5]")).toEqual(["拍摄 ", "[1.5]", " 档。"]);
  });
  it("matches Chinese, original titles, sources, tags, dates and normalized case", () => {
    for (const query of ["肖像", "portrait", "ＰＲＯＦＯＴＯ", "摄影", "2026-10-23"]) {
      expect(filterArchiveStories(stories, query, "all").map((story) => story.id)).toEqual(["a"]);
    }
    expect(filterArchiveStories(stories, "布光", "all")).toHaveLength(2);
  });
  it("combines every search term with the selected category", () => {
    expect(filterArchiveStories(stories, "  布光   PROFOTO  ", "photography")).toEqual([stories[0]]);
    expect(filterArchiveStories(stories, "布光", "tool")).toEqual([stories[1]]);
    expect(filterArchiveStories(stories, "肖像", "tool")).toEqual([]);
  });
  it("handles empty queries and unsupported URL categories", () => {
    expect(filterArchiveStories(stories, "  ", "all")).toEqual(stories);
    expect(normalizeArchiveTopic("tool")).toBe("tool");
    for (const value of [null, "all", "bad", "constructor", "__proto__"]) expect(normalizeArchiveTopic(value)).toBe("all");
  });
  it("uses the correct archive endpoint for local and project Pages modes", () => {
    expect(buildVisualRadarReadUrl("archive", { staticMode: false, baseUrl: "/" })).toBe("/api/visual-radar/archive");
    expect(buildVisualRadarReadUrl("archive", { staticMode: true, baseUrl: "/visual-radar/" })).toBe("/visual-radar/public-data/archive.json");
  });
  it("searches personal notes only when explicitly supplied", () => {
    expect(filterArchiveStories(stories, "下次拍摄", "all")).toEqual([]);
    expect(filterArchiveStories(stories, "下次拍摄", "all", (story) => story.id === "b" ? "下次拍摄尝试" : "")).toEqual([stories[1]]);
  });
  it("normalizes date filters and sorts without mutating source order", () => {
    expect(normalizeArchiveMonth("2026-10")).toBe("2026-10");
    expect(normalizeArchiveMonth("2026-13")).toBe("all");
    expect(normalizeArchiveMonth(null)).toBe("all");
    expect(normalizeArchiveSort("saved")).toBe("newest");
    expect(normalizeArchiveSort(null, true)).toBe("saved");
    expect(sortArchiveStories(stories, "oldest").map((story) => story.id)).toEqual(["b", "a"]);
    expect(sortArchiveStories(stories, "saved", new Map([["2026-10-21/b", "2026-10-26"], ["2026-10-23/a", "2026-10-25"]])).map((story) => story.id)).toEqual(["b", "a"]);
    expect(stories[0].id).toBe("a");
  });
});
