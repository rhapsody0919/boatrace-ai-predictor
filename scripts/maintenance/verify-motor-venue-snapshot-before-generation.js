#!/usr/bin/env node
/**
 * モータ情報の会場サイトの値: 使用開始日より前に取ったスナップショット（入れ替えの直後に会場が表を替えていない間）の成績は、走数が上限の内でも一覧で「—」にし、ドリルダウンの成績・会場内順位も出さない（オーナー方針「入れ替え後のデータだけを出す」2026-12-03 の PR3）。
 * 純関数 isVenueStatsBeforeGeneration・maskDrillVenueSnapshot、行の組み立て（scraped_date を運ぶ）、描いた行のセル（MotorVenueStatCells）で見る（DB・ネット不要）。
 * 訳は読まない（札の文言「交換直後」は verify-motor-first-rate-pre-replacement.js が見る）。ここでは札の鍵 dataTable.motorResetNote が付くかだけを見る。
 */
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { renderJsx } from "../lib/renderJsx.js";
import { isVenueStatsBeforeGeneration, maskDrillVenueSnapshot } from "../../src/pure/motorPostReplacementRuns.js";
import { pastMotorRows, recalcMotorRows } from "../../src/pure/raceMotorBreakdown.js";

const ROW_LIST = new URL("../../src/components/analysis/MotorConditionListRow.jsx", import.meta.url);

const ng = [];
function check(name, ok, detail = "") {
  console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : ` ${detail}`}`);
  if (!ok) ng.push(name);
}

// 児島: 使用開始日 12/10、最新のスナップショット 11/16（前のモーター）。12/12 のレース
const kojima = { generationStart: "2026-12-10", raceDate: "2026-12-12" };
const at = (o) => isVenueStatsBeforeGeneration({ ...kojima, ...o });
check("使用開始日より前のスナップショットは、走数が上限の内（4走）でも入れ替え前", at({ scrapedDate: "2026-11-16", raceCount: 4 }) === true);
check("使用開始日の当日以降のスナップショットで走数が上限の内なら入れ替え後", at({ scrapedDate: "2026-12-10", raceCount: 4 }) === false && at({ scrapedDate: "2026-12-11", raceCount: 6 }) === false);
check("取得日が無ければ走数で見る（上限 6 走を超える 7 走は入れ替え前、6 走は後）", at({ scrapedDate: null, raceCount: 7 }) === true && at({ scrapedDate: null, raceCount: 6 }) === false);
check("新しいスナップショットでも走数が上限を超えれば入れ替え前（今の判定を残す）", at({ scrapedDate: "2026-12-11", raceCount: 255 }) === true);
check("前の世代のレース（レースの日が使用開始日より前）は判定しない", at({ raceDate: "2026-11-20", scrapedDate: "2026-11-16", raceCount: 255 }) === false);
check("使用開始日・レースの日が無ければ判定しない", at({ generationStart: null, scrapedDate: "2026-11-16" }) === false && at({ raceDate: null, scrapedDate: "2026-11-16" }) === false);

// ドリルダウン: 古いスナップショットの成績・会場内順位は null、新しい物・取得失敗はそのまま
const oldStats = { scrapedDate: "2026-11-16", raceCount: 255, finalCount: 8, championshipCount: 2, firstPlaceCount: 60, meetCount: 40 };
const oldRank = { rank: 3, tied: 1, total: 60, metric: "top2Rate", value: 40.1, scrapedDate: "2026-11-16" };
const masked = maskDrillVenueSnapshot({ venueStats: oldStats, ranking: oldRank, ...kojima });
check("ドリルダウン: 使用開始日より前のスナップショットの成績・会場内順位は出さない（null）", masked.venueStats === null && masked.ranking === null, JSON.stringify(masked));
const fresh = { ...oldStats, scrapedDate: "2026-12-11", raceCount: 6 };
const freshRank = { ...oldRank, scrapedDate: "2026-12-11" };
const kept = maskDrillVenueSnapshot({ venueStats: fresh, ranking: freshRank, ...kojima });
check("ドリルダウン: 入れ替え後のスナップショットはそのまま", kept.venueStats === fresh && kept.ranking === freshRank);
const failed = { fetchFailed: true };
check("ドリルダウン: 取得失敗はそのまま（失敗の札を出す）", maskDrillVenueSnapshot({ venueStats: failed, ranking: null, ...kojima }).venueStats === failed);
const pastGen = maskDrillVenueSnapshot({ venueStats: oldStats, ranking: oldRank, generationStart: "2026-12-10", raceDate: "2026-11-20" });
check("ドリルダウン: 前の世代のレースは触らない", pastGen.venueStats === oldStats && pastGen.ranking === oldRank);

// 行の組み立て: スナップショットの取得日を行へ運ぶ（無い艇には付けない）
const entry = { racer_id: 1, motor_number: 12, motor_2rate: 30, motor_3rate: 50 };
const past = pastMotorRows([entry, entry], [{ ...oldStats, statsPeriodStart: "2026-04-01" }, null], new Map());
check("過去のレースの行に scraped_date が付く（成績が無い艇には付かない）", past[0].scraped_date === "2026-11-16" && past[0].stats_period_start === "2026-04-01" && !("scraped_date" in past[1]), JSON.stringify(past.map((r) => r.scraped_date)));
const recalc = recalcMotorRows([entry], [null], [oldStats], new Map());
check("当日のレースの行に scraped_date が付く", recalc[0].scraped_date === "2026-11-16" && !("stats_period_start" in recalc[0]));

// 描いた行: 古いスナップショットの艇は 1着率・優出数・優勝数が「—」、新しい艇は値
await i18next.use(initReactI18next).init({
  lng: "ja",
  resources: { ja: { common: {} } },
  defaultNS: "common",
  ns: ["common"],
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});
const noop = () => "";
const rateCells = async (row) => {
  const v = await renderJsx(ROW_LIST, {
    row,
    i: 0,
    ...kojima,
    view: {
      showFirstPlaceRate: true, showFinalCount: true, showChampionshipCount: true,
      firstPlaceRates: [row.race_count ? (row.first_place_count / row.race_count) * 100 : null],
      finalCountRankClass: noop, championshipCountRankClass: noop,
      venueStatsFailedCell: "取得失敗", listPowerIndex: () => ({ value: 1.2, n: 20 }), firstMeet: false,
    },
  }, { exportName: "MotorVenueStatCells" });
  const tds = [...v.container.querySelectorAll("td")];
  const out = { first: tds[0].textContent.replace("​", ""), final: tds[2].textContent, champ: tds[3].textContent };
  await v.unmount();
  return out;
};
const small = { race_count: 4, first_place_count: 1, final_count: 1, championship_count: 0 };
const oldRow = await rateCells({ ...small, scraped_date: "2026-11-16" });
check("一覧: 使用開始日より前のスナップショットの艇は、走数が上限の内でも 1着率・優出数・優勝数が「—」（1着率に札 dataTable.motorResetNote）", oldRow.first === "—dataTable.motorResetNote" && oldRow.final === "—" && oldRow.champ === "—", JSON.stringify(oldRow));
const newRow = await rateCells({ ...small, scraped_date: "2026-12-11" });
check("一覧: 入れ替え後のスナップショットの艇は値を出す", newRow.first === "25.0%analysis.motor.firstPlaceRunsOf" && newRow.final === "1" && newRow.champ === "0", JSON.stringify(newRow));

if (ng.length > 0) {
  console.error(`verify-motor-venue-snapshot-before-generation: ${ng.length} 件 NG`);
  process.exit(1);
}
console.log("verify-motor-venue-snapshot-before-generation: OK");
