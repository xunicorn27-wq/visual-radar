import { checkedIssueId } from "./visualRadarRunStore";

const china = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai", dateStyle: "short", timeStyle: "medium", hourCycle: "h23",
});
const anchor = Date.parse("2026-11-18T00:00:00Z");

export function dailyWindow(now = new Date()) {
  const shanghai = china.format(now);
  const issueId = checkedIssueId(shanghai.slice(0, 10));
  const elapsed = Date.parse(issueId) - anchor;
  const scheduled = elapsed >= 0 && elapsed % (2 * 86400000) === 0;
  const waitMs = Math.max(0, Date.parse(issueId + "T09:30:00+08:00") - now.getTime());
  return { utc: now.toISOString(), shanghai, issueId, scheduled, waitMs };
}

export async function waitForSend(issueId: string) {
  for (;;) {
    const current = dailyWindow();
    if (!current.scheduled || current.issueId !== issueId) throw new Error("非本期运行日，禁止发送");
    if (!current.waitMs) return current;
    await new Promise(resolve => setTimeout(resolve, Math.min(current.waitMs, 60_000)));
  }
}
