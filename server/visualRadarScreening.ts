import type { IntelItem } from "./intelItem";
import { VISUAL_CULTURE_SOURCES } from "./visualCultureSourceCatalog";
import { classifyFreshness } from "../shared/visualRadarQuality";

export const SCREENING_GROUPS = ["photography", "exhibition", "design", "tool", "fashion"] as const;
export type ScreeningGroup = typeof SCREENING_GROUPS[number];

const sourceRoles = new Map(VISUAL_CULTURE_SOURCES.map(source => [source.label, source.role]));
const topics: [ScreeningGroup, RegExp][] = [
  ["exhibition", /\b(exhibitions?|museum|curator|gallery|biennale|art installations?|contemporary art|arts? festivals?)\b|展覧|展览|展覽|个展|個展|美術館|전시|미술관/],
  ["photography", /\b(photograph\w*|photos?|photobooks?|photoshoots?|portraits?|polaroids?|cinematography|image-makers?)\b|写真|摄影|攝影|사진|포토/],
  ["design", /\b(typograph\w*|graphics?|architecture|architects?|interiors?|visual identity|typefaces?|designs|design studio|furniture|ceramics?|sculptures?|set design|industrial design|packaging|brand identity)\b|设计|設計|建築|家具|陶器|陶艺|デザイン|디자인|건축|가구|도자기/],
  ["tool", /\b(lighting|pixels?|cameras?|world models?|generative|software|image editing)\b|布光|工具|相机|照明|조명|카메라/],
  ["fashion", /\b(runway|campaigns?|collections?|couture|styling|fashion|outfits?|costumes?|street style|beauty looks?|ready-to-wear|jeans|jewell?ery)\b|時裝|时装|造型|搭配|衣装|コレクション|ファッション|ストリートスタイル|ドレス|패션|컬렉션|스타일|옷차림|옷 입|청바지/],
];

function topicOf(text: string) {
  return topics.find(([, pattern]) => pattern.test(text))?.[0];
}

const shopping = /add to cart|best .*\b(buy|shop)\b|gift guide|best gifts|best shampoos|best cleansers|おすすめ\d+選|购物清单/;
const lifestyle = /\b(horoscopes?|zodiac|blood sugar|weight loss|skin[ -]?care|circadian rhythm|better sleep|eat and drink|where to eat|best restaurants?|recipes?|food guides?|supplements?|wellness|longevity|collagen production)\b|运势|减肥|星座|血糖|星占|寿命|护肤|美食推荐|保健品|食谱|求人媒体|スキンケア|美容液|운세|혈당|연애 조언|오래 산다|컨디션.{0,12}습관|미식가|맛집|스킨케어/;
const lifestyleSummary = /\b(biohacking|menstrual health|culinary happenings|dietary supplements)\b|\bchef\b.{0,70}\b(eats?|recipes?)\b/;
const creativeProcess = /\b(projects?|process|interview|techniques?|making|archive|craft|on location|behind the scenes)\b|工艺|制作|访谈|取材/;

export function screenCandidate(item: IntelItem): { group: ScreeningGroup; relevance: number; rejected: boolean } {
  const role = sourceRoles.get(item.sourceAccount || "");
  const specialist = role === "tool_vendor" ? "tool" : role === "institution" ? "exhibition" : role === "photography" ? "photography" : undefined;
  const title = item.title.normalize("NFKC").toLowerCase();
  const summary = item.text.slice(0, 1400).normalize("NFKC").toLowerCase()
    .replace(/<[^>]*>|\b(?:photograph(?:ed|y) by|photos? (?:credits?|by))\b|\b(?:photography|photos?)\s*:/g, " ");
  // Keywords describe the whole publication. A mixed magazine's photography tag
  // is not evidence that a particular story is about photography.
  const headline = topicOf(title);
  const subject = headline || topicOf(summary);
  const rejected = shopping.test(title) || (!specialist && !headline &&
    (lifestyle.test(title) || (!subject && lifestyleSummary.test(summary))));
  const relevance = (specialist === "tool" ? 20 : specialist ? 35 : 0)
    + (headline ? 25 : subject ? 10 : 0)
    + Math.min(15, Math.floor(summary.length / 80))
    + (creativeProcess.test(title + " " + summary) ? 15 : 0);
  // Keep short, ambiguous magazine teasers in the general pool below any clear topic.
  if (!specialist && !subject) return { group: "fashion", relevance: relevance / 4, rejected };
  return { group: specialist || subject || "fashion", relevance, rejected };
}

export function balanceCandidates(items: readonly IntelItem[], limit: number, now = new Date().toISOString()) {
  const ranked = items.map(item => ({
    item, ...screenCandidate(item),
    latest: classifyFreshness(item, now).kind === "latest",
    postedAt: Date.parse(item.postedAt || "") || 0,
  })).filter(entry => !entry.rejected).sort((a, b) =>
    Number(b.latest) - Number(a.latest) || b.relevance - a.relevance ||
    b.postedAt - a.postedAt || a.item.id.localeCompare(b.item.id));
  const pools = SCREENING_GROUPS.map(group => ranked.filter(entry => entry.group === group));
  const selected: IntelItem[] = [];
  const sourceCounts = new Map<string, number>();
  const cap = Math.max(1, Math.ceil(limit / 10));
  const referenceCap = Math.floor(limit * 0.25);
  let referenceCount = 0;
  let added = true;
  while (selected.length < limit && added) {
    added = false;
    for (const pool of pools) {
      if (selected.length >= limit) break;
      const index = pool.findIndex(({ item, latest }) =>
        (sourceCounts.get(item.sourceAccount || item.sourceUrl) || 0) < cap && (latest || referenceCount < referenceCap));
      if (index < 0) continue;
      const [{ item, latest }] = pool.splice(index, 1);
      selected.push(item);
      added = true;
      if (!latest) referenceCount += 1;
      const key = item.sourceAccount || item.sourceUrl;
      sourceCounts.set(key, (sourceCounts.get(key) || 0) + 1);
    }
  }
  return selected;
}
