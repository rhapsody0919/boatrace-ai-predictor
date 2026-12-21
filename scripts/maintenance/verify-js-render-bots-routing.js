/**
 * JS を動かして SPA を描くクローラー（ShapBot・meta-webindexer）が、日替わりのページで AI 向けの軽いページへ回り、人は回らないことを守る。
 *
 * 2026-12-20〜21 に両者が画面と同じ /api（中継・predictions）を大量に出し、Vercel の費用が増えた（オーナー 2026-12-21「入口でボットを止める」）。
 * UA の出典: ShapBot は Parallel の公式 https://parallel.ai/parallel-web-systems-bots 、meta-webindexer は Meta の文書
 * https://developers.facebook.com/docs/sharing/webmasters/web-crawlers 。
 * vercel.json の no-store の除外との一致は verify-middleware-routing.js が BOT_PAGE_USER_AGENTS 全体で見る。
 */
import { resolveSnapshotPath } from "../../src/config/aiCrawlerBots.js";

const SHAPBOT = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ShapBot/0.1.0";
const META_WEBINDEXER = "meta-webindexer/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)";
const HUMAN_ANDROID =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

const cases = [
  ["ShapBot の / は /api/bot-page/top", resolveSnapshotPath("/", SHAPBOT), "/api/bot-page/top"],
  ["meta-webindexer の / は /api/bot-page/top", resolveSnapshotPath("/", META_WEBINDEXER), "/api/bot-page/top"],
  ["人の Android Chrome の / は振り分けない", resolveSnapshotPath("/", HUMAN_ANDROID), null],
];

const failures = cases.filter(([, actual, expected]) => actual !== expected);
for (const [label, actual, expected] of cases) {
  console.log(`${actual === expected ? "OK" : "NG"}  ${label}${actual === expected ? "" : `（実際 ${actual}、期待 ${expected}）`}`);
}
if (failures.length > 0) {
  console.error(`\nNG: ${failures.length}件失敗`);
  process.exit(1);
}
console.log("\nOK: JS を動かすクローラーは軽いページへ回り、人は回らない");
