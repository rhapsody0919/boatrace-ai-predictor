// 選手ページの「今節」の段（2026-11-30 オーナー承認のモック）: 節の全員の得点率を高い順に並べ、
// その選手の位置と準優の目安までの差を組む。取得は meetQueries2.js の getMeetScoreboard（今節タブと同じ board）。
// 順位は buildMeetRanking、目安は今節タブ（RaceMeetTabModel の buildStageModel・buildSeriesModel）と同じく
// 「順位の対象の選手の slots 位の得点率」。まだ1走もしていない選手がいる間は目安を出さない（BOA-690）
import {
  buildMeetRanking,
  SEMIFINAL_DEFAULT_SLOTS,
  SEMIFINAL_SPLIT_DEFAULT_SLOTS,
  isExcludedStage,
} from "./seriesPoints.js";

// 画面は小数2桁で出すので、差も2桁に丸めた値どうしで引く（8.17 − 6.40 と見た目の引き算を合わせる）
const round2 = (v) => Math.round(v * 100) / 100;

/**
 * @param {object|null} board getMeetScoreboard の戻り値
 * @param {string|number} racerId 登録番号
 * @returns {null|{bars: Array<{racerId: string, playerName: string, rank: number, rate: number, runs: number}>,
 *   meIndex: number, slots: number, border: number|null, gap: number|null, yMax: number,
 *   remaining: number|null, prelimOver: boolean}}
 *   その選手が順位の対象にいなければ null（途中帰郷・賞典除外・まだ走っていない）
 */
export function racerMeetStandingOf(board, racerId) {
  if (!board) return null;
  const bars = buildMeetRanking(board)
    .filter((r) => !r.withdrawn)
    .map(({ racerId: id, playerName, rank, rate, runs }) => ({
      racerId: String(id),
      playerName,
      rank,
      rate,
      runs,
    }));
  const meIndex = bars.findIndex((b) => b.racerId === String(racerId));
  if (meIndex < 0) return null;
  const seriesIds = board.seriesRacerIds ? new Set(board.seriesRacerIds.map(String)) : null;
  const slots =
    board.semifinalSlots ??
    (seriesIds ? SEMIFINAL_SPLIT_DEFAULT_SLOTS : SEMIFINAL_DEFAULT_SLOTS);
  const notYetStarted = (board.notYetStartedRacerIds ?? []).filter(
    (id) => !seriesIds || seriesIds.has(String(id)),
  ).length;
  const prelimOver = isExcludedStage(board.currentStage ?? "");
  const border =
    (prelimOver || notYetStarted === 0) && bars.length >= slots
      ? bars[slots - 1].rate
      : null;
  const me = bars[meIndex];
  return {
    bars,
    meIndex,
    slots,
    border,
    gap: border === null ? null : round2(round2(me.rate) - round2(border)),
    // 棒の高さの上限。予選の配点の1着は10点だが、ドリーム戦（12点）等で10を超える得点率がありうる
    yMax: Math.max(10, Math.ceil(bars[0].rate)),
    remaining: board.remainingPrelimRunsByRacer?.[me.racerId] ?? null,
    prelimOver,
  };
}

/** 図の横の位置（0〜1）に一番近い棒の番号。指でなぞったときに使う */
export function barIndexAt(fraction, count) {
  if (count <= 0) return -1;
  const i = Math.floor(fraction * count);
  return Math.min(count - 1, Math.max(0, i));
}
