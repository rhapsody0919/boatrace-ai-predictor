/** MotorConditionChart の表示の値（一覧の棒・会場内順位の欄・機力指数の色）（MotorConditionChart.jsx から本文を字のまま移した） */
import { isVenueStatsBeforeGeneration } from "../../pure/motorPostReplacementRuns.js";
import { exhibitionTimeAxis } from "../../utils/chartDomain";
import { SMALL_SAMPLE_THRESHOLD } from "../../pure/basicInfoStats.js";
import { powerIndexTone } from "../../utils/smallSampleRate";
import { getTodayJST } from "../../utils/dateUtils";
import {
  isClippedByGeneration,
  isVenueRankSnapshotBeforeGeneration,
  officialTallyState,
} from "../../utils/motorGeneration";
import { motorRateView } from "../../utils/motorFreshRate";
import { bestOf } from "../../utils/bestOf";
import {
  computeRateView as computeMotorRateView,
  computeStatColumns as computeMotorStatColumns,
  computePeriodView,
  computeRankClasses,
  computeTrendView,
  listPowerIndexOf,
  makeVenueColsLabel,
} from "../../pure/motorChartView.js";

// 機力指数の色（小標本は枠番別成績と同じ参考値の色。BOA-549）
// 機力指数の符号で緑・赤を付けない（plan.md §14: 色は偶然の幅を超えた所だけ。機力指数には幅が無い）。
// 走数が少ない参考値の印だけ残す（BOA-549）
export const POWER_INDEX_TONE_CLASS = {
  small: "is-small-sample",
};

const RATE_DEPS = { motorRateView, bestOf };

const PERIOD_DEPS = { getTodayJST, isClippedByGeneration };

const TREND_DEPS = { officialTallyState, exhibitionTimeAxis };

// 棒にする2連率と、その値ラベル・最良の印・一覧の機力指数（整形は src/pure/motorChartView.js）
function computeRateView(breakdown, freshness, explainBoat, t) {
  // 棒にする2連率。公式（節時点。過去レースは2連率の列そのものが公式値、BOA-329）が 0 の艇は、
  // 現世代でこのレースより前の自前の値（BOA-830、2026-10-11 ユーザー決定）。まだ走っていない艇は棒なし
  const rateViews = breakdown.map(motorRateView);
  // 一覧の機力指数（listPowerIndex）。過去レースは公式に相当する値が無く「-」だったが、新しいモーターの
  // 入れ替えから間もない間は自前の値を出す（BOA-830「機力指数はこの間も自前」）
  return {
    ...computeMotorRateView(
      { breakdown, rateViews, freshness, explainBoat, t },
      RATE_DEPS,
    ),
    listPowerIndex: listPowerIndexOf,
  };
}

// 会場内順位の1セル（BOA-428）。会場サイトの値を出さない会場（戸田・平和島・浜名湖・宮島）と、
// その日以前のスナップショットが無いときは列ごと畳む。取得の失敗は列を残して印を出す
// （列が黙って消えると、データが無い会場と区別できない）
function venueRankCellOf({ t, venueRanks, selectedRace, generationStart }, motorNumber) {
  if (venueRanks?.state === "error") {
    return t("analysis.motor.venueRankError");
  }
  if (
    isVenueRankSnapshotBeforeGeneration({
      raceDate: selectedRace?.slice(0, 10) ?? null,
      scrapedDate: venueRanks?.scrapedDate ?? null,
      generationStart,
    })
  ) {
    return "—";
  }
  const hit = venueRanks?.ranks.get(motorNumber);
  // スナップショットに載っていないモーター（入れ替え直後の会場で欠けることがある）
  if (!hit) return "-";
  // 母数（/60）は小さく添える。375px で列幅を詰めるため（BOA-428）
  return (
    <>
      <span className="motor-venue-rank-main">
        {t(
          hit.tied > 1
            ? "analysis.motor.venueRankCellTied"
            : "analysis.motor.venueRankCell",
          { rank: hit.rank },
        )}
      </span>
      {/* 母数の前で折り返せるようにする（「タイ」と「/」の間は、そのままでは折れない） */}
      <wbr />
      <span className="motor-venue-rank-total">
        {t("analysis.motor.venueRankTotal", { total: venueRanks.total })}
      </span>
    </>
  );
}

// 入れ替え前のモーターの成績を含む艇（使用開始日からの日数では走れない数の走・使用開始日より前のスナップショット）は、
// 会場サイトの値を「—」にして出さない
export const isPreReplacement = (row, generationStart, raceDate) =>
  !row.venue_stats_failed &&
  isVenueStatsBeforeGeneration({ scrapedDate: row.scraped_date ?? null, raceCount: row.race_count, generationStart, raceDate });

// 「—」にした艇の優出数・優勝数は、金枠の最大の比べに入れない（出さない値が、出ている艇の金枠を消さない）
const rankBreakdown = (breakdown, generationStart, raceDate) =>
  breakdown.map((r) =>
    isPreReplacement(r, generationStart, raceDate) ? { ...r, final_count: null, championship_count: null } : r,
  );

// 一覧の列を出すか（優出数・優勝数・1着率・前検タイム。src/pure/motorChartView.js）と、失敗の札
function computeStatColumns(breakdown, t) {
  const venueStatsFailedCell = (
    <span className="motor-stat-failed">
      {t("analysis.motor.venueStatsFailedCell")}
    </span>
  );
  return { ...computeMotorStatColumns(breakdown), venueStatsFailedCell };
}

// 前検タイムは、今節タブ（RaceMeetTabModel の bestPretest）と同じ決まりで、6艇で最も速い値に金の枠（同じ値は全部、表示の2桁で比べる）。
// 金の効き目を確かめた指標（M 規則2、オーナー 2026-12-09）。金の読み方（「?」と単独のページの注記）は、金の付いたセルがあるときだけ出す
function pretestGold(breakdown, ranks) {
  const bestPretest = bestOf(
    breakdown.map((r) => ({
      boat: r.boat_number,
      value: r.pretest_time === null || r.pretest_time === undefined ? null : Number(r.pretest_time),
    })),
    "min",
    { digits: 2 },
  );
  return { bestPretest, hasHighlightedCell: ranks.hasHighlightedCell || bestPretest.size > 0 };
}

// 画面に出す値を state から導く
export function useMotorView(m) {
  const {
    t, breakdown, venueRanks, selectedRace, generationStart, venues,
    selectedVenue, drillDownMotor, meetParts, partsBoat, powerIndex,
  } = m;
  const currentParts = meetParts?.raceId === selectedRace ? meetParts.rows : [];
  const expandedParts = currentParts.find((row) => row.boat === partsBoat);
  const trend = computeTrendView(m, TREND_DEPS);
  const rate = computeRateView(breakdown, m.freshness, m.explainBoat, t);
  // 会場内順位の列（BOA-428）。取得の失敗は列を残して印を出す
  const showVenueRank =
    venueRanks?.state === "ok" || venueRanks?.state === "error";
  const venueRankCell = (motorNumber) =>
    venueRankCellOf({ t, venueRanks, selectedRace, generationStart }, motorNumber);
  // BOA-301: embedded時のFR-2/3枠番グリッドで強調表示する「今日の艇番」。
  // 今日のレースはまだ実施前のため実進入コース(actual_course)は存在せず、
  // このレースへの割り当て艇番をそのまま暫定的な枠として使う
  const todayHighlightCourse =
    drillDownMotor !== null
      ? (breakdown.find((r) => r.motor_number === drillDownMotor)
          ?.boat_number ?? null)
      : null;
  const cols = computeStatColumns(breakdown, t);
  const ranks = computeRankClasses(rankBreakdown(breakdown, generationStart, selectedRace?.slice(0, 10) ?? null), RATE_DEPS);
  const drillPowerIndexTone = powerIndexTone(
    powerIndex?.power_index,
    powerIndex?.sample_count,
    SMALL_SAMPLE_THRESHOLD,
  );
  return {
    currentParts, expandedParts, ...trend, ...rate, showVenueRank, venueRankCell,
    todayHighlightCourse, ...cols,
    ...ranks,
    ...pretestGold(breakdown, ranks),
    drillPowerIndexTone, venueColsLabel: makeVenueColsLabel(t, cols),
    ...computePeriodView(m, PERIOD_DEPS),
    // ディープリンク先の会場が「本日開催中」の一覧に無い（過去レースへ飛んだとき）。
    // 選択肢に足し、見出しから「本日開催中」を外す（BOA-428・BOA-719）
    venueOffToday: selectedVenue !== null && !venues.includes(selectedVenue),
  };
}
