import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { dailyWindow } from "../server/visualRadarSchedule";
import { readRun, stableHash } from "../server/visualRadarRunStore";
import { updateSourceHealth } from "../server/visualRadarSourceHealth";
import { readDelivery } from "../server/visualRadarDelivery";

const items = "data/visual_radar_items.json";
const batch = "data/visual_radar_agent_batch.json";
const health = "data/visual_radar_source_health.json";
const output = "data/visual_radar_agent_output.json";

// Run after fetching origin/main. Leave disjoint edits in place so the next
// refresh retains source history and the new prepare replaces the old batch.
export function archiveCollection(root: string, today: string) {
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
  const status = () => git("status", "--porcelain=v1", "-z");
  const before = status();
  if (!before) return null;
  const changes = before.split("\0").filter(Boolean);
  if (changes.some(s => !s.startsWith(" M ") || ![items, batch, health].includes(s.slice(3))))
    throw new Error("存在非采集改动或已暂存文件，保留原状");
  const paths = changes.map(s => s.slice(3));
  const runs = path.join(root, "data/runs");
  const read = (file: string) => {
    const full = path.join(root, file);
    if (!fs.lstatSync(full).isFile()) throw new Error("采集文件类型异常");
    return fs.readFileSync(full);
  };
  const saved = new Map(paths.map(file => [file, read(file)]));
  const parse = (file: string) => JSON.parse((saved.get(file) ?? read(file)).toString());
  const collection = parse(items);
  for (const file of paths) {
    const value = parse(file);
    const id = dailyWindow(new Date(value.generatedAt)).issueId;
    if (id > today) throw new Error("采集日期异常");
    const checkpoints = readRun(runs, id).checkpoints;
    const stage = file === items ? "collected" : file === batch ? "prepared" : "health";
    let expected = checkpoints[stage]?.fingerprint;
    // Older runs only recorded items and batch. Replay their health update.
    if (file === health && !expected && checkpoints.collected?.fingerprint === stableHash(collection)) {
      expected = stableHash(updateSourceHealth(JSON.parse(git("show", "HEAD:" + health)), collection));
    }
    if (!expected || expected !== stableHash(value)) throw new Error("采集内容与运行记录不符，保留原状");
  }
  if (fs.existsSync(path.join(root, output))) saved.set(output, read(output));
  git("check-ignore", "-q", "data/runs/recovery-probe/");
  const backup = fs.mkdtempSync(path.join(runs, "recovery-" + today + "-"));
  for (const [file, bytes] of saved) {
    const dest = path.join(backup, path.basename(file));
    fs.writeFileSync(dest, bytes, { flag: "wx", mode: 0o600 });
    if (!fs.readFileSync(dest).equals(bytes)) throw new Error("采集备份校验失败");
  }
  const upstream = git("diff", "--name-only", "-z", "HEAD", "origin/main", "--", ...paths).split("\0");
  const overlap = paths.filter(file => upstream.includes(file));
  if (status() !== before || paths.some(file => !read(file).equals(saved.get(file)!)))
    throw new Error("备份期间文件已变化，保留原状");
  if (overlap.length) git("restore", "--worktree", "--", ...overlap);
  return { backup, paths, overlap };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const root = path.resolve(import.meta.dirname, "..");
  const now = dailyWindow();
  console.log(now);
  if (!now.scheduled) throw new Error("非运行日");
  if (execFileSync("git", ["branch", "--show-current"], { cwd: root, encoding: "utf8" }).trim() !== "feature/codex-pages")
    throw new Error("请使用专用工作树");
  const dir = path.join(root, "data/delivery");
  const receipt = readDelivery(dir, now.issueId);
  if (fs.existsSync(path.join(dir, now.issueId + ".lock")) || (receipt && receipt.status !== "sent"))
    throw new Error("发送状态待核对，禁止自动重试");
  if (receipt) console.log({ alreadySent: true });
  else {
    execFileSync("git", ["merge-base", "--is-ancestor", "HEAD", "origin/main"], { cwd: root });
    console.log({ alreadySent: false, recovery: archiveCollection(root, now.issueId) });
  }
}
