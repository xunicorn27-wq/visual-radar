import path from "node:path";
import fs from "node:fs";
import { loadProjectEnv } from "../server/env";
import { resolveProjectPaths } from "../server/paths";
import { dailyWindow, waitForSend } from "../server/visualRadarSchedule";
import { checkedIssueId, readRun } from "../server/visualRadarRunStore";
import { readDelivery } from "../server/visualRadarDelivery";

const root = path.resolve(import.meta.dirname, "..");
const id = checkedIssueId(process.argv[2] || "");
const window = dailyWindow();
console.log(window);
if (!window.scheduled || window.issueId !== id) throw new Error("仅允许当期运行日");
loadProjectEnv(root);
const files = resolveProjectPaths(root);
function checkState() {
  const receipt = readDelivery(files.delivery, id);
  if (fs.existsSync(path.join(files.delivery, id + ".lock")) || (receipt && receipt.status !== "sent"))
    throw new Error("本期有发送锁或未决记录，禁止自动重试");
  if (receipt) {
    console.log({ issueId: id, alreadySent: true, sentByThisCommand: false });
    process.exit(0);
  }
  const { validated, deployed } = readRun(files.runs, id).checkpoints;
  if (!validated || validated.fingerprint !== deployed?.fingerprint) throw new Error("请先完成 publish:verify");
}
checkState();
if (process.argv[3] !== "--send") {
  console.log({ ready: true, sentByThisCommand: false });
  process.exit(0);
}

const secret = process.env.CRON_SECRET;
const port = Number(process.env.PORT || 3099);
if (!secret || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error("本机服务配置不完整");
const url = "http://127.0.0.1:" + port + "/api/";
await waitForSend(id);
const health = await fetch(url + "health", { redirect: "error", signal: AbortSignal.timeout(5000) });
if (!health.ok || (await health.json()).service !== "visual-radar") throw new Error("本机服务不可用");
checkState();
console.log(await waitForSend(id));
const response = await fetch(url + "visual-radar/issues/" + id + "/send-wecom", {
  method: "POST", headers: { "x-cron-secret": secret }, redirect: "error", signal: AbortSignal.timeout(120000),
});
if (!response.ok) throw new Error("发送未确认，禁止自动重试，HTTP " + response.status);
const result = await response.json();
if (result.sent !== true || readDelivery(files.delivery, id)?.status !== "sent")
  throw new Error("缺少成功回执，禁止自动重试");
console.log({ issueId: id, sent: true, alreadySent: result.alreadySent === true });
