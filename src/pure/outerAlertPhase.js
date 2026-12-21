/**
 * トップと /today の「外枠が絡みやすいレース」「今日走る新人」が、いまの時刻と件数でどの面を出すか。
 * 今日の予想の行は朝の cron（JST 07:40・08:10）が書くので、それまでの「0件」は「基準を超えた艇がいない」ではなく「まだ出ていない」
 * （12/14 の GSC の描画で、深夜に偽の「アラートなし」が見えた）。0件と未生成はデータだけでは区別できないので、時刻で分ける。
 * 区切りは目安（根拠なし）: cron の遅れを見て 09:00 まで。それ以降の0件は「基準を超えた艇がいない」のまま。
 */
export const PREDICTION_READY_HHMM = "09:00";

/** 予想がまだ出ていない時間帯か（nowHHMM は JST の "HH:MM"。null は今日でない面で、出ている扱い） */
export const isBeforeReady = (nowHHMM) => nowHHMM !== null && nowHHMM < PREDICTION_READY_HHMM;

/**
 * アラートの節の面。notReady: 朝の予想の前（昨日の結果を添える）／none: 出ていて0件／upcoming: 締切前がある／closed: 全部締切の後
 * @param {{count: number, openCount: number, nowHHMM: string|null}} p
 * @returns {"notReady"|"none"|"upcoming"|"closed"}
 */
export function alertPhase({ count, openCount, nowHHMM }) {
  if (count === 0) return isBeforeReady(nowHHMM) ? "notReady" : "none";
  return openCount > 0 ? "upcoming" : "closed";
}

/**
 * 新人の節の面。total は今日走る新人の数、openCount は締切前の人数。
 * @param {{total: number, openCount: number, nowHHMM: string|null}} p
 * @returns {"notReady"|"none"|"upcoming"|"closed"}
 */
export function rookiePhase({ total, openCount, nowHHMM }) {
  if (total === 0) return isBeforeReady(nowHHMM) ? "notReady" : "none";
  return openCount > 0 ? "upcoming" : "closed";
}
