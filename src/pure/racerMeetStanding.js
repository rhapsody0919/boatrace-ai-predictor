// 選手ページの「今節」の段（2026-11-30 オーナー承認のモック）: 節の全員の得点率を高い順に並べ、
// その選手の位置と準優の目安までの差を組む。取得は meetQueries2.js の getMeetScoreboard（今節タブと同じ board）。
// 順位は buildMeetRanking、目安は今節タブ（RaceMeetTabModel の buildStageModel・buildSeriesModel）と同じく
// 「順位の対象の選手の slots 位の得点率」。まだ1走もしていない選手がいる間は目安を出さない（BOA-690）
import {
  buildMeetRanking,
  SEMIFINAL_DEFAULT_SLOTS,
  SEMIFINAL_SPLIT_DEFAULT_SLOTS,
  countsForSeriesScore,
  pointsNeededForBorder,
} from "./seriesPoints.js";

// SG と G2 の併催の節（seriesBoards）は、その選手の開催の母集団・枠数・予選の終わり・まだ走っていない選手に
// 差し替える。節のページの seriesViewsOf（src/pages/MeetPage.jsx）と同じ差し替え。G2 の goal は優勝戦の目安
function viewOf(board, racerId) {
  const own = board.seriesBoards?.find((s) => s.racerIds.map(String).includes(racerId));
  if (!own) return { board, goal: "semifinal" };
  const ids = own.racerIds.map(String);
  return {
    goal: own.goal,
    board: {
      ...board,
      seriesRacerIds: own.racerIds,
      semifinalSlots: own.slots,
      prelimEndRaceId: own.prelimEndRaceId,
      notYetStartedRacerIds: (board.notYetStartedRacerIds ?? []).filter((id) => ids.includes(String(id))),
    },
  };
}

// 画面は小数2桁で出すので、差も2桁に丸めた値どうしで引く（8.17 − 6.40 と見た目の引き算を合わせる）
const round2 = (v) => Math.round(v * 100) / 100;

/**
 * @param {object|null} board getMeetScoreboard の戻り値
 * @param {string|number} racerId 登録番号
 * @param {string} raceId board を取った基準のレース（予選の後かを今節タブと同じ countsForSeriesScore で決める）
 * @returns {null|{bars: Array<{racerId: string, playerName: string, rank: number, rate: number, runs: number}>,
 *   meIndex: number, slots: number, border: number|null, gap: number|null, yMax: number,
 *   remaining: number|null, prelimOver: boolean, goal: string}}
 *   その選手が順位の対象にいなければ null（途中帰郷・賞典除外・まだ走っていない）
 */
export function racerMeetStandingOf(rawBoard, racerId, raceId) {
  if (!rawBoard) return null;
  const { board, goal } = viewOf(rawBoard, String(racerId));
  const ranked = barsOf(board, String(racerId));
  if (!ranked) return null;
  const { bars, meIndex } = ranked;
  const slots = slotsOf(board);
  const prelimOver = prelimOverOf(board, raceId);
  const border = (prelimOver || notYetStartedOf(board) === 0) && bars.length >= slots ? bars[slots - 1].rate : null;
  const me = bars[meIndex];
  const remaining = board.remainingPrelimRunsByRacer?.[me.racerId] ?? null;
  const maxPoints = board.remainingPrelimMaxPointsByRacer?.[me.racerId] ?? null;
  return {
    bars, meIndex, slots, border, prelimOver, goal, remaining,
    gap: border === null ? null : round2(round2(me.rate) - round2(border)),
    // 棒の高さの上限。予選の配点の1着は10点だが、ドリーム戦（12点）等で10を超える得点率がありうる
    yMax: Math.max(10, Math.ceil(bars[0].rate)),
    tie: border === null ? null : tieOf(bars, slots),
    // 今の目安のままなら、残りの予選で要る点（公式の「必要得点」と同じ式）
    needed: prelimOver ? null : (pointsNeededForBorder(me, border, remaining, maxPoints)?.needed ?? null),
  };
}

/**
 * 順位の対象から外れた理由（buildMeetRanking の excludedReason）。理由が分からなければ null（走がまだ集計に無い等。対象外と呼ばない）
 * @returns {null|"flying"|"lateStart"|"awardExcluded"|"withdrawn"|"officialWithdrawn"}
 */
export function excludedReasonOf(rawBoard, racerId) {
  if (!rawBoard) return null;
  const { board } = viewOf(rawBoard, String(racerId));
  const row = buildMeetRanking(board).find((r) => String(r.racerId) === String(racerId));
  return row?.withdrawn ? (row.excludedReason ?? "withdrawn") : null;
}

// 選手責任の出遅れは賞典除外に、公式の備考の途中帰郷は途中帰郷に寄せる。知らない理由は null（訳のキーを出さない）
const REASON_KEYS = { flying: "flying", awardExcluded: "awardExcluded", lateStart: "awardExcluded", withdrawn: "withdrawn", officialWithdrawn: "withdrawn" };

/** excludedReasonOf の理由 → 訳のキー meetTab.excludedReason_* の末尾 */
export const excludedReasonKey = (reason) => (Object.hasOwn(REASON_KEYS, reason) ? REASON_KEYS[reason] : null);

// 順位の対象の棒（高い順）と本人の位置。同率の中の並びは取り込みの順で選考の順ではないので、本人の棒は同率の塊の先頭に置く
function barsOf(board, racerId) {
  const bars = buildMeetRanking(board)
    .filter((r) => !r.withdrawn)
    .map(({ racerId: id, playerName, rank, rate, runs, points }) => ({ racerId: String(id), playerName, rank, rate, runs, points }));
  const found = bars.findIndex((b) => b.racerId === racerId);
  if (found < 0) return null;
  const meIndex = bars.findIndex((b) => b.rank === bars[found].rank);
  bars.splice(meIndex, 0, ...bars.splice(found, 1));
  return { bars, meIndex };
}

const seriesIdsOf = (board) => (board.seriesRacerIds ? new Set(board.seriesRacerIds.map(String)) : null);
const slotsOf = (board) =>
  board.semifinalSlots ?? (board.seriesRacerIds ? SEMIFINAL_SPLIT_DEFAULT_SLOTS : SEMIFINAL_DEFAULT_SLOTS);
function notYetStartedOf(board) {
  const ids = seriesIdsOf(board);
  return (board.notYetStartedRacerIds ?? []).filter((id) => !ids || ids.has(String(id))).length;
}

// 予選の後か。架空の {日}-{会場}-99（今日の走が全部終わった）が予選の最終日以降なら、その日の予選は締まっている
function prelimOverOf(board, raceId) {
  const end = board.prelimEndRaceId ?? null;
  if (end && raceId.endsWith("-99") && raceId.slice(0, 10) >= end.slice(0, 10)) return true;
  return !countsForSeriesScore(board.currentStage ?? null, raceId, end);
}

// 準優の線が同率で割れているか（節のページの borderTieOf と同じ数え方。src/utils は読めないので写す）
function tieOf(bars, slots) {
  const rank = bars[slots - 1].rank;
  const tied = bars.filter((b) => b.rank === rank).length;
  const seats = slots - (rank - 1);
  return tied > seats ? { rank, tied, seats } : null;
}

/** 図の横の位置（0〜1）に一番近い棒の番号。指でなぞったときに使う */
export function barIndexAt(fraction, count) {
  if (count <= 0) return -1;
  const i = Math.floor(fraction * count);
  return Math.min(count - 1, Math.max(0, i));
}

/**
 * 節の基準のレース（board は基準より前の結果を数え、基準から後を残りの予選に数える）。今日まだ結果の無い走が
 * あればその走。全部終わっていれば節のページ（pickMeetAnchor）と同じ架空の {今日}-{会場}-99 で今日の全レースを数える
 * @param {Array<{raceId: string, finish: string|null}>} runs 今日の走（race_id の昇順、1つ以上）
 */
export function baseRaceIdOf(runs) {
  const next = runs.find((r) => r.finish === null);
  return next ? next.raceId : `${runs[0].raceId.slice(0, 14)}99`;
}
