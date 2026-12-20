#!/usr/bin/env node
/**
 * 日中の照合が、トップの年つきの更新の行（home.aiIntro.updated、4言語）の CDN の差（数分）では落ちず、許容を超える差・文言の違いでは落ちること
 *
 * この行の時刻は /api/races/today の scrapedAt（RPC の NOW()）で、ボットとブラウザが CDN の別の時点の材料を読むと
 * 分がずれる。月日の「レースデータ更新: 12/08 22:42」と同じ許容（既定10分）で見る（12/3〜12/8 に毎日落ちた、2026-12-09）。
 * ネットワークにもブラウザにも繋がない。
 */
import { findMissing } from "../lib/botHtmlParity.js";

const ORIGIN = "https://www.boat-ai.jp";
let failed = 0;
const check = (label, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(
    `${ok ? "OK " : "NG "} ${label}${ok ? "" : `: ${JSON.stringify(actual)} != ${JSON.stringify(expected)}`}`,
  );
};

const LINES = {
  ja: (d, hm) => `2026年12月${d}日 ${hm} データ更新`,
  en: (d, hm) => `Data updated 2026-12-${d} ${hm} JST`,
  "zh-TW": (d, hm) => `2026年12月${d}日 ${hm}（日本時間）資料更新`,
  ko: (d, hm) => `2026년 12월 ${d}일 ${hm}(일본 시간) 데이터 업데이트`,
};
const DATA_LINE =
  "データ: ボートレース公式サイトで公表の出走表・結果をもとに当サイトが集計";
const missingOf = (botText, humanText, opts) =>
  findMissing(
    {
      texts: [botText],
      hrefs: [],
      head: { title: "", description: "", canonicals: [] },
    },
    {
      text: `${DATA_LINE} ${humanText}`,
      hrefs: [],
      head: { title: "", description: "", canonicals: [] },
    },
    ORIGIN,
    opts,
  ).filter((m) => m.kind === "text");

for (const [lang, line] of Object.entries(LINES)) {
  const human = line(8, "22:46");
  check(`${lang}: 同じ時刻なら通る`, missingOf(line(8, "22:46"), human), []);
  check(
    `${lang}: 4分前でも通る（CDN の差）`,
    missingOf(line(8, "22:42"), human),
    [],
  );
  check(
    `${lang}: 7分後でも通る（CDN の差）`,
    missingOf(line(8, "22:53"), human),
    [],
  );
  check(
    `${lang}: 30分ずれると落ちる`,
    missingOf(line(8, "23:16"), human).length,
    1,
  );
  check(
    `${lang}: 日が違えば時刻が近くても落ちる`,
    missingOf(line(7, "22:46"), human).length,
    1,
  );
  check(
    `${lang}: 許容を0分にすると4分の差で落ちる`,
    missingOf(line(8, "22:42"), human, { stampToleranceMin: 0 }).length,
    1,
  );
}
// 日をまたぐ差（23:58 と 0:03）も分で数える
check(
  "日をまたいでも5分の差は通る",
  missingOf(LINES.ja(8, "23:58"), LINES.ja(9, "00:03")),
  [],
);
// 数字の間・前後の文言が違えば落ちる
check(
  "後ろの文言が違えば落ちる",
  missingOf("2026年12月8日 22:42 オッズ更新", LINES.ja(8, "22:46")).length,
  1,
);
check(
  "前の文言が違えば落ちる",
  missingOf("Odds updated 2026-12-8 22:42 JST", LINES.en(8, "22:46")).length,
  1,
);
check(
  "区切りが違えば落ちる",
  missingOf("2026/12/8 22:42 データ更新", LINES.ja(8, "22:46")).length,
  1,
);
// 時刻を含まない文は今までどおり、そのまま含まれるかだけで見る
check("時刻の無い文は含まれれば通る", missingOf(DATA_LINE, ""), []);

if (failed > 0) {
  console.error(`verify-bot-html-parity-ymd-stamp: ${failed} 件失敗`);
  process.exit(1);
}
console.log("verify-bot-html-parity-ymd-stamp: OK");
