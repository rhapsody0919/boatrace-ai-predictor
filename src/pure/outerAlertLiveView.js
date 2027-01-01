/**
 * 展示の後に計算し直した AI 予想（outer_alert_live、ADR-0117「画面」）を画面に出すときの組み立て（純粋関数）。
 * 推定はしない。朝の行（outer_alert_predictions）と展示後の行の値を並べるだけで、差は作らない
 * （朝と展示後は別に学んだ木なので、差は比べられない）。
 */

/**
 * 展示後の判定の線と、その線での過去の成績。朝の線（manifest）とは別に持つ。線と成績はここだけで、組で替える。
 * 線: 2020〜2022 で学んだ木で 2023 を予測した3着内の上位5%。
 * 成績: 2024-01-01〜2025-12-02、展示タイムが6艇そろったレース、新人を除く。
 * BASE は同じレース・同じ除き方の、その艇番の全部の3着以内（比べる相手）
 */
export const LIVE_ALERT_LINES = Object.freeze({ 5: 0.6618316671230696, 6: 0.596083577058681 });
export const LIVE_ALERT_RECORD = Object.freeze({ 5: { n: 5413, hit: 3940 }, 6: { n: 5540, hit: 3791 } });
/** 版ごとの線。版を替える時はここに足し、前の版の行は残す（過去のレースを新しい版の線で判定しない） */
export const LIVE_ALERT_LINES_BY_VERSION = Object.freeze({ live1: LIVE_ALERT_LINES });

/**
 * 展示後の版（outer_alert_live.live_model_version、scripts/lib/outerAlertLiveManifest.json の version）ごとの過去の成績。
 * 版を替える時はここに足し、前の版の行は残す（過去のレースに新しい版の成績を付けない）
 */
export const LIVE_ALERT_RECORDS = Object.freeze({ live1: LIVE_ALERT_RECORD });
/** その版の成績。知らない版は null（成績の行を出さない） */
export const liveRecordOf = (version) => (Object.hasOwn(LIVE_ALERT_RECORDS, version ?? "") ? LIVE_ALERT_RECORDS[version] : null);
export const LIVE_ALERT_BASE = Object.freeze({ 5: { n: 83577, hit: 31836 }, 6: { n: 79668, hit: 24183 } });

const isProbs = (v, n) => Array.isArray(v) && v.length === n && v.every((x) => Number.isFinite(x));

/** 展示後の行が朝の行と同じ6人の物か */
const sameRacers = (morning, live) =>
  Array.isArray(live?.racer_ids) && live.racer_ids.every((id, i) => id === morning?.racer_ids?.[i]);

/** 画面の表に使う行。展示後の行が使えれば見込みだけを差し替える（アラートの帯・新人は朝のまま、ADR-0117） */
export function liveMergedRow(morning, live) {
  const usable =
    live &&
    sameRacers(morning, live) &&
    isProbs(live.p_win, 6) &&
    isProbs(live.p_top2, 6) &&
    isProbs(live.p_top3, 6) &&
    isProbs(live.p_trifecta, 120);
  if (!usable) return { row: morning, applied: false };
  const { p_win, p_top2, p_top3, p_trifecta } = live;
  return { row: { ...morning, p_win, p_top2, p_top3, p_trifecta }, applied: true };
}

/** その艇の展示後のアラート。展示後の値が使えないか、線を知らない版なら null（印を出さない）。新人の艇は朝と同じく付けない */
export function liveAlertOn(morning, live, boat) {
  if (!live || !sameRacers(morning, live) || !isProbs(live.p_top3, 6)) return null;
  const version = live.live_model_version ?? "";
  if (!Object.hasOwn(LIVE_ALERT_LINES_BY_VERSION, version)) return null;
  if (morning.p_top3_rookie?.[boat - 1] != null) return false;
  return live.p_top3[boat - 1] >= LIVE_ALERT_LINES_BY_VERSION[version][boat];
}

/**
 * 表の値の印と、展示後の判定で付く艇。after は null（旗が切れていて印なし）・false（朝の値）・true（展示後の値）
 */
export function liveMarks(status, applied, morning, live) {
  const on = applied ? [5, 6].map((boat) => liveAlertOn(morning, live, boat)) : [null];
  return {
    after: status === "off" ? null : applied,
    // 判定できない時（知らない版など）は空の配列でなく null。表の「アラート」の札は朝の艇のまま
    liveBoats: on.includes(null) ? null : [5, 6].filter((_, i) => on[i]),
  };
}
