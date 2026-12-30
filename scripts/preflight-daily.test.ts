import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { afterEach, expect, it, vi } from "vitest";
import { archiveCollection } from "./preflight-daily";
import { checkpoint, stableHash } from "../server/visualRadarRunStore";
import { dailyWindow, waitForSend } from "../server/visualRadarSchedule";

const roots: string[] = [];
afterEach(() => {
  vi.useRealTimers();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "radar-preflight-"));
  roots.push(root);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
  const runs = path.join(root, "data/runs");
  fs.mkdirSync(runs, { recursive: true });
  fs.writeFileSync(path.join(root, ".gitignore"), "data/runs/\ndata/visual_radar_agent_output.json\n");
  const file = (k: string) => path.join(root, "data/visual_radar_" + k + ".json");
  const write = (k: string, value: unknown) => fs.writeFileSync(file(k), JSON.stringify(value));
  const names = ["source_health", "items", "agent_batch"];
  git("init", "-q");
  for (const k of names) write(k, {});
  git("add", ".");
  git("-c", "user.name=Test", "-c", "user.email=test@example.org", "commit", "-qm", "base");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  const stages = ["health", "collected", "prepared"] as const;
  names.forEach((k, i) => {
    const value = { generatedAt: "2026-12-28T01:16:00Z", kind: k };
    write(k, value);
    checkpoint(runs, "2026-12-28", stages[i], stableHash(value));
  });
  write("agent_output", { analyses: [] });
  return { root, file, git, names, write };
}

it("backs up the entire failed batch and keeps source history available to refresh", () => {
  const { root, file, names } = fixture();
  const result = archiveCollection(root, "2026-12-30")!;
  for (const k of [...names, "agent_output"]) {
    expect(fs.readFileSync(path.join(result.backup, path.basename(file(k))))).toEqual(fs.readFileSync(file(k)));
  }
  expect(result.overlap).toEqual([]);
});

it("preserves a conflicting collection before fast-forwarding upstream data", () => {
  const { root, file, git } = fixture();
  const prior = fs.readFileSync(file("items"));
  fs.writeFileSync(file("items"), '{"upstream":true}');
  git("add", "data/visual_radar_items.json");
  git("-c", "user.name=Test", "-c", "user.email=test@example.org", "commit", "-qm", "upstream");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  git("switch", "-q", "--detach", "HEAD^");
  fs.writeFileSync(file("items"), prior);
  const result = archiveCollection(root, "2026-12-30")!;
  expect(result.overlap).toEqual(["data/visual_radar_items.json"]);
  expect(fs.readFileSync(path.join(result.backup, "visual_radar_items.json"))).toEqual(prior);
  git("merge", "--ff-only", "origin/main");
  expect(JSON.parse(fs.readFileSync(file("items"), "utf8"))).toEqual({ upstream: true });
});

it("never rolls back changed, staged or unrelated data", () => {
  const { root, file, write, git } = fixture();
  write("items", { generatedAt: "2026-12-28T01:16:00Z", edited: true });
  expect(() => archiveCollection(root, "2026-12-30")).toThrow("不符");
  git("add", "data/visual_radar_items.json");
  expect(() => archiveCollection(root, "2026-12-30")).toThrow("已暂存");
  expect(JSON.parse(fs.readFileSync(file("items"), "utf8")).edited).toBe(true);
});

it("waits through 09:29:59 in Shanghai and accepts a late completion on the same cycle day", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-01-01T01:29:59Z"));
  const waiting = waitForSend("2027-01-01");
  await vi.advanceTimersByTimeAsync(1000);
  expect(await waiting).toMatchObject({ shanghai: "2027-01-01 09:30:00", waitMs: 0 });
  vi.setSystemTime(new Date("2027-01-01T01:39:00Z"));
  expect((await waitForSend("2027-01-01")).waitMs).toBe(0);
  vi.setSystemTime(new Date("2027-01-01T16:01:00Z"));
  await expect(waitForSend("2027-01-01")).rejects.toThrow("非本期");
  expect(dailyWindow().scheduled).toBe(false);
  expect(dailyWindow(new Date("2027-01-03T01:20:00Z"))).toMatchObject({ scheduled: true, waitMs: 600000 });
});
