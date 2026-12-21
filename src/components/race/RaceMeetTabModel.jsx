/**
 * RaceMeetTab の表示に要る値を、取得済みの節のデータ（board・records）から
 * 組み立てる純関数（副作用なし）。画面の節ごとの部品へは `buildMeetModel` の結果を渡す。
 */
import { bestOf } from "../../utils/bestOf";
import {
  mdOf,
  buildTrendModel,
  buildSelectedModel,
  makeSparkLabel,
} from "./RaceMeetTabTrendModel";
import { buildRankingModel, buildForecastModel } from "../../pure/meetRows.js";
import {
  buildMeetRanking,
  countsForSeriesScore,
  isExcludedStage,
  SEMIFINAL_DEFAULT_SLOTS,
  SEMIFINAL_SPLIT_DEFAULT_SLOTS,
  MEET_SMALL_SAMPLE_RUNS,
  meetRateBestCandidates,
  FINISH_ABSENT,
} from "../../pure/seriesPoints.js";
import { jointViewForRace } from "../../pure/jointMeetSeries.js";
import { pretestTableTotalOf } from "../../pure/pretestRankOf.js";

// 順位の対象外の理由 → 画面の文言キー（meetTab.<key> と meetTab.<key>Title）。BOA-587
export const EXCLUDED_LABEL_KEY = {
  withdrawn: "withdrawn",
  // 公式の備考による途中帰郷（説明の文だけ当社の推定と分ける）
  officialWithdrawn: "withdrawnOfficial",
  awardExcluded: "awardExcluded",
  flying: "flyingExcluded",
};

// 準優の目安（上から slots 位）の中か。順位の対象外は rank が null で、
// `null <= 18` は true になるため、比べる前に外す（BOA-587 ファン評価1周目）
export const rankInBorder = (row, slots) =>
  row.rank !== null && row.rank !== undefined && row.rank <= slots;

const bestCls = (set, boat) => (set.has(boat) ? " ind-best" : "");

// Ｗ開催の節は母集団が半分（24人前後）になるので、既定値も分ける。
// 通常の18を当てると「24人中18位まで」という緩すぎる線になる（BOA-511）
function buildStageModel(board, raceId) {
  const slots =
    board?.semifinalSlots ??
    (board?.seriesRacerIds
      ? SEMIFINAL_SPLIT_DEFAULT_SLOTS
      : SEMIFINAL_DEFAULT_SLOTS);
  const stage = board?.currentStage ?? "";
  // **表示中のレースが得点率を動かすか**。予選が締まった後の一般戦・特別選抜戦・
  // 準優・優勝戦では動かない（公式の得点率一覧も予選終了時点で止まる）。
  // 表示中レースの種別だけを見ていると、最終日の「特別選抜戦」で
  // 「今日の着順で得点率はこう動く」「準優の目安」を出してしまう。
  // 判定は得点率の集計と同じ `countsForSeriesScore` を使う（BOA-457）
  const prelimEndRaceId = board?.prelimEndRaceId ?? null;
  return {
    slots,
    stage,
    prelimEndRaceId,
    isAfterPrelim: isExcludedStage(stage),
    prelimOver: !countsForSeriesScore(stage, raceId, prelimEndRaceId),
  };
}

function buildPrelimEndModel(board, prelimEndRaceId) {
  // 丸一日レースが無かった日（中止・順延、BOA-636）。「9/22」の形で持つ
  const noRaceDays = board?.noRaceDays ?? [];
  return {
    prelimEndDate: prelimEndRaceId ? mdOf(prelimEndRaceId) : null,
    prelimEndDay: board?.prelimEndDay ?? null,
    noRaceDays,
    // 予選終了の日より前の、レースが無かった日。日目と日付の数が合わない理由になる
    noRaceDaysBeforePrelimEnd: prelimEndRaceId
      ? noRaceDays.filter((d) => d < prelimEndRaceId.slice(0, 10))
      : [],
  };
}

// 目安を出している時点の走数（順位の対象の選手の中央値）。「◯走時点の目安」と断る
function medianRunsOf(rankedOnly) {
  const runs = rankedOnly.map((r) => r.runs).sort((a, b) => a - b);
  return runs.length > 0 ? runs[Math.floor(runs.length / 2)] : 0;
}

// 男女Ｗ優勝戦の節の人数。節全体では何人いるかで、分けたときに
// 「なぜ半分になったのか」を数で示す
function buildEntrantModel(board, ranking, seriesSplit, seriesIdSet) {
  // `buildMeetRanking` を分けずにもう一度通すだけ（追加クエリ0本・48人ぶんの計算）
  // 出場者は出走表から数える（得点率の母集団ではなく。BOA-660）。取れなければ従来どおり
  const entrantIds = board?.meetEntrantIds ?? null;
  const entrantCount = Math.max(
    entrantIds
      ? entrantIds.filter((id) => !seriesIdSet || seriesIdSet.has(id)).length
      : 0,
    ranking.length,
  );
  const meetTotal = entrantIds
    ? entrantIds.length
    : seriesSplit
      ? buildMeetRanking({ ...board, seriesRacerIds: null }).length
      : ranking.length;
  // 前検の列の見出しの N は、展示の線と同じく前検の表の人数（出走表の累計ではない。M2）
  const pretestTotal = pretestTableTotalOf(board?.pretestRankedCountByDate);
  return { entrantCount, meetTotal, pretestTotal };
}

function buildSeriesModel(board, ranking, rankedOnly, slots) {
  // 男女Ｗ優勝戦の節か（サービス層が同じシリーズの選手だけを渡してくる）
  const seriesSplit = Boolean(board?.seriesRacerIds);
  const seriesIdSet = seriesSplit ? new Set(board.seriesRacerIds) : null;
  // **この節をまだ1走もしていない選手**の数（BOA-690）。この選手がいる間（ふつうは
  // 初日の途中）は順位の対象がそろっておらず、目安が意味を持たない（下関の初日に
  // 「準優の目安は18位（2.00）」と出た）。2日目以降は出したまま、走数で断る
  const notYetStarted = (board?.notYetStartedRacerIds ?? []).filter(
    (id) => !seriesIdSet || seriesIdSet.has(id),
  ).length;
  return {
    seriesSplit,
    ...buildEntrantModel(board, ranking, seriesSplit, seriesIdSet),
    border: rankedOnly[slots - 1]?.rate,
    notYetStarted,
    bordersReady: notYetStarted === 0,
    medianRuns: medianRunsOf(rankedOnly),
  };
}

function buildBorderFlags(f) {
  const { isCancelled, isAfterPrelim, prelimOver, bordersReady, border, mine } =
    f;
  return {
    // 表のボーダー表示は「節全体の順位」なので、選んだ選手の走数に依存しない
    showBorderBadge:
      !isCancelled &&
      !isAfterPrelim &&
      !prelimOver &&
      bordersReady &&
      border !== undefined,
    // まだ全員が1走していないので目安を伏せている間（BOA-690）
    borderPendingShown:
      !bordersReady && !isCancelled && !isAfterPrelim && !prelimOver,
    showBorder:
      !isCancelled &&
      bordersReady &&
      !isAfterPrelim &&
      !prelimOver &&
      mine &&
      mine.runs >= MEET_SMALL_SAMPLE_RUNS,
  };
}

// 6艇の今節の最良（同値は全部）に金枠を付ける（race-detail-ui-unify R1、モック承認済み）。
// 得点率は高いほど、節内順位・前検タイムは低いほど良い。表示と同じ桁で比べる。
// 欠場・未出走の行は得点率・順位が出ないので候補に入らない。
// 走数が少ない（⚠）艇の得点率・順位は比べるが、最良でも金枠を付けない（繰り下げもしない）。
// 初日に1走だけの「⚠10.00」が最良に光っていた（PR #1187 ファン評価1周目。
// 基本情報の横棒と同じく、当てにならない値を最良として光らせない）
function buildBestModel({ sortedPlayers, ranking, slots, pretestOf }) {
  const compareRows = sortedPlayers
    .map((p) => ({
      boat: p.number,
      row: ranking.find((r) => r.racerId === p.racerId),
    }))
    .filter((x) => x.row);
  return {
    // 表の6艇に準優の目安内の艇がいるか（いなければ点線が引かれない。BOA-756）
    tableHasInBorder: compareRows.some(({ row }) => rankInBorder(row, slots)),
    // 公式の途中帰郷は得点率を「—」で出すので候補から外す（BOA-872）
    bestRate: bestOf(meetRateBestCandidates(compareRows), "max", {
      digits: 2,
    }),
    bestRank: bestOf(
      compareRows.map(({ boat, row }) => ({
        boat,
        value: row.rank,
        hidden: row.runs < MEET_SMALL_SAMPLE_RUNS,
      })),
      "min",
    ),
    bestPretest: bestOf(
      sortedPlayers.map((p) => {
        const time = pretestOf(p.racerId)?.pretest_time;
        return {
          boat: p.number,
          value: time === null || time === undefined ? null : Number(time),
        };
      }),
      "min",
      { digits: 2 },
    ),
  };
}

// 表の印の説明に要る真偽。印が表の6艇に出ているときだけ断る
function buildLegendFlags(f) {
  const { sortedPlayers, ranking, absentOnly, postPrelimFlying } = f;
  // 表の6艇のうちの選手か（凡例の出し分け。節の誰かに該当者が居るだけで出すと、
  // 表に無い印の説明を読ませることになる。BOA-660）
  const inTable = (r) => sortedPlayers.some((p) => p.racerId === r.racerId);
  return {
    inTable,
    // 表の印の説明（人数の行の後ろの段落に出す。BOA-714）
    showPostPrelimFlyingNote: sortedPlayers.some((p) =>
      ranking.some(
        (r) =>
          r.racerId === p.racerId &&
          r.rank !== null &&
          postPrelimFlying.has(r.racerId),
      ),
    ),
    showAbsentNote: absentOnly.some(inTable),
    showBestLegend: f.bestRate.size + f.bestRank.size + f.bestPretest.size > 0,
    showSmallSampleLegend: ranking
      .filter(inTable)
      .some((r) => r.runs < MEET_SMALL_SAMPLE_RUNS),
  };
}

// 準優の目安（ボーダーの得点率と何位か）だけを、今節タブの表と同じ決め方で返す（思考アシストの R-205 が使う）。
// 予選が締まった後・まだ全員が1走していない間は、今節タブと同じく出さない（null）
export function meetBorderOf(board, raceId) {
  const stageModel = buildStageModel(board, raceId);
  const rk = buildRankingModel(board, []);
  const series = buildSeriesModel(board, rk.ranking, rk.rankedOnly, stageModel.slots);
  const { showBorderBadge } = buildBorderFlags({ isCancelled: false, ...stageModel, ...series, mine: null });
  return showBorderBadge ? { rate: series.border, slots: stageModel.slots } : null;
}

// 節の取得結果（board）と選んだ選手の履歴（records）から、画面の各部品が使う値を作る
export function buildMeetModel(rawArgs) {
  // SG と G2 の併催は、6艇が属する開催の母集団・枠数・予選の終わりに差し替える（G3 の残2。節のページと同じ2表）
  const { board, jointGoal } = jointViewForRace(
    rawArgs.board,
    (rawArgs.sortedPlayers ?? []).map((p) => p.racerId),
  );
  const args = { ...rawArgs, board };
  const { sortedPlayers, selectedPlayer, raceId, t } = args;
  const pretestOf = (racerId) => board?.pretestByRacer?.[racerId] ?? null;
  const stageModel = buildStageModel(board, raceId);
  const prelimEnd = buildPrelimEndModel(board, stageModel.prelimEndRaceId);
  const rk = buildRankingModel(board, sortedPlayers);
  const series = buildSeriesModel(board, rk.ranking, rk.rankedOnly, stageModel.slots);
  const mine = rk.ranking.find((r) => r.racerId === selectedPlayer?.racerId);
  const flags = buildBorderFlags({ ...args, ...stageModel, ...series, mine });
  const pick = { ...args, ...stageModel, ...series, ...rk, ...prelimEnd, ...flags, pretestOf };
  const best = buildBestModel({ ...pick });
  return {
    ...stageModel,
    ...prelimEnd,
    ...rk,
    ...series,
    ...flags,
    ...best,
    ...buildLegendFlags({ ...pick, ...best }),
    ...buildForecastModel(pick),
    ...buildTrendModel({ ...pick }),
    ...buildSelectedModel(pick),
    mine,
    board,
    jointGoal,
    pretestOf,
    bestCls,
    // 同率が何人いるか。節の序盤は得点率の刻みが粗く（3走なら0.33刻み）
    // 「11位」が3人並ぶ。順位だけ見せると分解能を過信させる
    tiedCount: (rank) =>
      rk.ranking.filter((r) => r.rank !== null && r.rank === rank).length,
    mdList: (days) => days.map(mdOf).join(t("meetTab.listSeparator")),
    sparkLabel: makeSparkLabel(t),
  };
}

// 表の印の説明。印が表の6艇に出ているときだけ断る（セルの title はタッチ端末で
// 読めない）。予選後F（BOA-626）、全走欠場（BOA-504）、今節初戦・未出走（BOA-660）、
// 着順の「欠」とその分母（BOA-504）
export function buildMarkNotes(m) {
  const { t, ranking, absentOnly, inTable, notYetRun, isCancelled } = m;
  const showFinishAbsentNote = [...ranking, ...absentOnly]
    .filter(inTable)
    .some((r) => r.finishes.includes(FINISH_ABSENT));
  return [
    m.showPostPrelimFlyingNote && t("meetTab.postPrelimFlyingNote"),
    m.showAbsentNote && t("meetTab.absentNote"),
    notYetRun.length > 0 &&
      t(
        isCancelled
          ? "meetTab.notYetRunCancelledNote"
          : "meetTab.notYetRunNote",
      ),
    showFinishAbsentNote && t("meetTab.finishAbsentNote"),
  ].filter(Boolean);
}
