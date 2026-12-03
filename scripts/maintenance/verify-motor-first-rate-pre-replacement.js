#!/usr/bin/env node
/**
 * モータ情報の一覧の会場サイトの値（1着率・優出数・優勝数）: 「N走中」が使用開始日からレースの日までに走れる数（暦日 ×2）を超える艇の行は、3つとも「—」にし、「入れ替え前を含む」の印は出さない。超えない艇・使用開始日が無い艇は値を出す（オーナー方針「入れ替え後のデータだけを出す」2026-12-03。旧: 超える艇に印を付けて値を出していた、#4094）。
 * 純関数 exceedsPostReplacementRuns（境目・使用開始日なし・日付の境）と、描いた行のセル（MotorVenueStatCells）で見る（DB・ネット不要）。
 */
import i18next from "i18next";
import { createRequire } from "node:module";
import { initReactI18next } from "react-i18next";
import { renderJsx } from "../lib/renderJsx.js";
import { exceedsPostReplacementRuns, maxRunsSinceGeneration } from "../../src/pure/motorPostReplacementRuns.js";

// 訳（JSON）は読むだけ。製品のソースは読まない
const loadLocale = (lang) => createRequire(import.meta.url)(`../../src/locales/${lang}/common.json`);
const locales = Object.fromEntries(["ja", "en", "ko", "zh-TW"].map((lang) => [lang, loadLocale(lang)]));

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

// 行のセル: 215 走（児島 9/30 7R の固定データ）の艇は 1着率・優出数・優勝数が「—」。印は出さない
const noop = () => "";
const cells = (row, extra) =>
  renderJsx(ROW_LIST, {
    row,
    i: 0,
    view: {
      showFirstPlaceRate: true, showFinalCount: true, showChampionshipCount: true,
      firstPlaceRates: [row.first_place_count !== null && row.race_count ? (row.first_place_count / row.race_count) * 100 : null],
      finalCountRankClass: noop, championshipCountRankClass: noop,
      venueStatsFailedCell: "取得失敗", listPowerIndex: () => ({ value: 1.2, n: 20 }), firstMeet: false,
    },
    ...extra,
  }, { exportName: "MotorVenueStatCells" });
// 1着率・機力指数・優出数・優勝数の4つの td の字と、印の有無
const rateCells = async (row, extra) => {
  const v = await cells(row, extra);
  const tds = [...v.container.querySelectorAll("td")];
  const out = {
    first: tds[0].textContent.replace("\u200b", ""),
    reason: tds[0].querySelector(".motor-rate1-dash-reason")?.textContent.replace("\u200b", "") ?? null,
    reasonClass: tds[0].querySelector(".motor-rate1-dash-reason")?.className ?? "",
    reasonOnOthers: tds.slice(1).some((td) => td.querySelector(".motor-rate1-dash-reason") !== null),
    final: tds[2].textContent,
    champ: tds[3].textContent,
    mark: v.container.querySelector(".motor-rate1-pre") !== null || v.container.textContent.includes("入れ替え前を含む"),
  };
  await v.unmount();
  return out;
};
const kojima = { generationStart: "2026-08-06", raceDate: "2026-09-30" };
const full = { race_count: 215, first_place_count: 40, final_count: 3, championship_count: 1 };
const over = await rateCells(full, kojima);
check("112 走を超える 215 走の艇は、1着率・優出数・優勝数が「—」で、1着率の「—」の下だけに理由の札「入れ替え直後」が付く（印は出ない）", over.first === "—入れ替え直後" && over.reason === "入れ替え直後" && over.reasonClass.includes("motor-waku-n") && over.reasonOnOthers === false && over.final === "—" && over.champ === "—" && over.mark === false, JSON.stringify(over));
const within = await rateCells({ ...full, race_count: 100, first_place_count: 20 }, kojima);
check("超えない艇（100 走）は値を出す（「—」にしない）", within.reason === null && within.first === "20.0%100走中" && within.final === "3" && within.champ === "1" && within.mark === false, JSON.stringify(within));
const edge = await rateCells({ ...full, race_count: 112, first_place_count: 20 }, kojima);
check("境目ちょうど（112 走）は値を出す", edge.first === "17.9%112走中" && edge.final === "3", JSON.stringify(edge));
const noStart = await rateCells(full, { generationStart: null, raceDate: "2026-09-30" });
check("使用開始日が無い艇は値を出す（判定しない）", noStart.reason === null && noStart.first === "18.6%215走中" && noStart.final === "3", JSON.stringify(noStart));
const noProps = await rateCells(full, {});
check("使用開始日・レースの日を渡さないと値を出す（既定は判定なし）", noProps.first === "18.6%215走中" && noProps.mark === false, JSON.stringify(noProps));
const failed = await rateCells({ ...full, venue_stats_failed: true }, kojima);
check("会場公式の成績の取得失敗の行は「取得失敗」のまま（「—」にしない）", failed.reason === null && failed.first === "取得失敗" && failed.final === "取得失敗" && failed.champ === "取得失敗", JSON.stringify(failed));
const noRate = await rateCells({ race_count: null, first_place_count: null, final_count: null, championship_count: null }, kojima);
check("1着率が無い（-）の行は「-」のまま", noRate.first === "-" && noRate.final === "-", JSON.stringify(noRate));

// 訳: 理由の札は4言語にある
for (const [lang, res] of Object.entries(locales)) {
  check(`${lang}: 理由の札の訳がある`, typeof res.analysis.motor.firstPlaceDashReason === "string" && res.analysis.motor.firstPlaceDashReason.length > 0);
}

if (ng.length > 0) {
  console.error(`verify-motor-first-rate-pre-replacement: ${ng.length} 件 NG`);
  process.exit(1);
}
console.log("verify-motor-first-rate-pre-replacement: OK");
