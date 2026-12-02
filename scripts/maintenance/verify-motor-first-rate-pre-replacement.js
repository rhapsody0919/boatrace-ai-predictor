#!/usr/bin/env node
/**
 * モータ情報の一覧の1着率: 「N走中」が使用開始日からレースの日までに走れる数（暦日 ×2）を超える艇の行にだけ「入れ替え前を含む」を出し、超えない艇・使用開始日が無い艇には出さない（#4094 のファン評価 P2、オーナー決定 2026-12-02）。
 * 純関数 exceedsPostReplacementRuns（境目・使用開始日なし・日付の境）と、描いた行のセル（MotorVenueStatCells）で見る（DB・ネット不要）。
 */
import i18next from "i18next";
import { readFileSync } from "node:fs";
import { initReactI18next } from "react-i18next";
import { renderJsx } from "../lib/renderJsx.js";
import { exceedsPostReplacementRuns, maxRunsSinceGeneration } from "../../src/pure/motorPostReplacementRuns.js";

// 訳（JSON）は読むだけ。製品のソースは読まない
const loadLocale = (lang) => JSON.parse(readFileSync(new URL(`../../src/locales/${lang}/common.json`, import.meta.url), "utf8"));
const locales = Object.fromEntries(["ja", "en", "ko", "zh-TW"].map((lang) => [lang, loadLocale(lang)]));
const ja = locales.ja;

const ROW_LIST = new URL("../../src/components/analysis/MotorConditionListRow.jsx", import.meta.url);

const ng = [];
function check(name, ok, detail = "") {
  console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : ` ${detail}`}`);
  if (!ok) ng.push(name);
}
// 純関数。児島 9/30 のレース、使用開始日 8/6: 暦日の差 55 日 + 1 = 56 日 × 2 = 112 走
check("上限は (暦日の差 + 1) × 2（児島 8/6〜9/30 は 112 走）", maxRunsSinceGeneration("2026-08-06", "2026-09-30") === 112, String(maxRunsSinceGeneration("2026-08-06", "2026-09-30")));
check("境目ちょうど（112 走）は超えない", exceedsPostReplacementRuns(112, "2026-08-06", "2026-09-30") === false);
check("113 走は超える", exceedsPostReplacementRuns(113, "2026-08-06", "2026-09-30") === true);
check("児島 9/30 の 215 走は超える", exceedsPostReplacementRuns(215, "2026-08-06", "2026-09-30") === true);
check("使用開始日の当日のレースは上限 2 走（3 走で超える）", exceedsPostReplacementRuns(2, "2026-08-06", "2026-08-06") === false && exceedsPostReplacementRuns(3, "2026-08-06", "2026-08-06") === true);
check("使用開始日が無い・読めない艇は判定しない", exceedsPostReplacementRuns(999, null, "2026-09-30") === false && exceedsPostReplacementRuns(999, "", "2026-09-30") === false && exceedsPostReplacementRuns(999, "2026/08/06", "2026-09-30") === false);
check("レースの日が無い・使用開始日より前なら判定しない", exceedsPostReplacementRuns(999, "2026-08-06", null) === false && exceedsPostReplacementRuns(999, "2026-08-06", "2026-08-05") === false);
check("race_count が無い（null）なら判定しない", exceedsPostReplacementRuns(null, "2026-08-06", "2026-09-30") === false && exceedsPostReplacementRuns(undefined, "2026-08-06", "2026-09-30") === false);
// 日付の境: 月またぎ・年またぎ・うるう日を暦日で数える（UTC・ローカルの時刻に依らない）
check("月またぎ: 1/31〜2/1 は 2 日 = 4 走", maxRunsSinceGeneration("2026-01-31", "2026-02-01") === 4);
check("年またぎ: 12/31〜1/1 は 2 日 = 4 走", maxRunsSinceGeneration("2026-12-31", "2027-01-01") === 4);
check("うるう日: 2028-02-28〜03-01 は 3 日 = 6 走", maxRunsSinceGeneration("2028-02-28", "2028-03-01") === 6);

await i18next.use(initReactI18next).init({
  lng: "ja",
  resources: Object.fromEntries(Object.entries(locales).map(([lang, res]) => [lang, { common: res }])),
  defaultNS: "common",
  ns: ["common"],
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

// 行のセル: 215 走（児島 9/30 7R の固定データ）の艇だけに印が付く
const noop = () => "";
const cells = (row, extra) =>
  renderJsx(ROW_LIST, {
    row,
    i: 0,
    view: {
      showFirstPlaceRate: true, showFinalCount: false, showChampionshipCount: false,
      firstPlaceRates: [row.first_place_count !== null && row.race_count ? (row.first_place_count / row.race_count) * 100 : null],
      finalCountRankClass: noop, championshipCountRankClass: noop,
      venueStatsFailedCell: "取得失敗", listPowerIndex: () => ({ value: 1.2, n: 20 }), firstMeet: false,
    },
    ...extra,
  }, { exportName: "MotorVenueStatCells" });
const rateCell = async (row, extra) => {
  const v = await cells(row, extra);
  const td = v.container.querySelector("td");
  const out = { text: td.textContent, mark: td.querySelector(".motor-rate1-pre")?.textContent.replace("​", "") ?? null, markClass: td.querySelector(".motor-rate1-pre")?.className ?? null };
  await v.unmount();
  return out;
};
const kojima = { generationStart: "2026-08-06", raceDate: "2026-09-30" };
const over = await rateCell({ race_count: 215, first_place_count: 40 }, kojima);
check("112 走を超える 215 走の艇は「215走中」の後に「入れ替え前を含む」", over.mark === "入れ替え前を含む" && over.text.replace("​", "") === "18.6%215走中入れ替え前を含む", JSON.stringify(over));
check("印は小さな灰の字（motor-waku-n）", over.markClass?.includes("motor-waku-n") === true);
const within = await rateCell({ race_count: 100, first_place_count: 20 }, kojima);
check("超えない艇（100 走）には出さない", within.mark === null && within.text === "20.0%100走中", JSON.stringify(within));
const edge = await rateCell({ race_count: 112, first_place_count: 20 }, kojima);
check("境目ちょうど（112 走）には出さない", edge.mark === null, JSON.stringify(edge));
const noStart = await rateCell({ race_count: 215, first_place_count: 40 }, { generationStart: null, raceDate: "2026-09-30" });
check("使用開始日が無い艇には出さない", noStart.mark === null && noStart.text === "18.6%215走中", JSON.stringify(noStart));
const noProps = await rateCell({ race_count: 215, first_place_count: 40 }, {});
check("使用開始日・レースの日を渡さないと出さない（既定は判定なし）", noProps.mark === null, JSON.stringify(noProps));
const failed = await rateCell({ race_count: 215, first_place_count: 40, venue_stats_failed: true }, kojima);
check("会場公式の成績の取得失敗の行には出さない", failed.mark === null && failed.text === "取得失敗", JSON.stringify(failed));
const noRate = await rateCell({ race_count: null, first_place_count: null }, kojima);
check("1着率が無い（-）の行には出さない", noRate.mark === null && noRate.text === "-", JSON.stringify(noRate));

// 訳: 4言語とも印の文がある。「入れ替え前」を含む（ja）
for (const [lang, res] of Object.entries(locales)) {
  check(`${lang}: 印の訳がある`, typeof res.analysis.motor.firstPlaceIncludesPreReplacement === "string" && res.analysis.motor.firstPlaceIncludesPreReplacement.length > 0);
}
check("ja: 印の訳は「入れ替え前を含む」（折り返しの ZWSP だけ許す）", ja.analysis.motor.firstPlaceIncludesPreReplacement.replace("​", "") === "入れ替え前を含む");

if (ng.length > 0) {
  console.error(`verify-motor-first-rate-pre-replacement: ${ng.length} 件 NG`);
  process.exit(1);
}
console.log("verify-motor-first-rate-pre-replacement: OK");
