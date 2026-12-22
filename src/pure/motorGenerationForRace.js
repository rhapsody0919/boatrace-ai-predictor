/**
 * そのレースの日に有効だったモーター世代の開始日を選ぶ（BOA-1776）。
 *
 * 会場のモーター入替の後に、入替前の日のレースへ「最新の世代の開始日」を渡すと、
 * 取得の範囲が「開始日以降かつレース日以前」と逆転して0行になる。
 * 日付を渡したときは「その日以前で最新の使用開始日」を返す（入替日の当日は新世代）。
 * その日以前の履歴が無い（履歴より古いレース）ときは最新の開始日を返す。
 * 呼び手の「レース日 < 開始日」の判定で入替前（前の世代）と扱われる、従来どおりの形。
 * 日付が無い（今日・日付不問）ときは最新の開始日。行が無ければ null。
 * @param {ReadonlyArray<{start_date: string}>|null|undefined} rows
 * @param {string|null|undefined} date YYYY-MM-DD または race_id（先頭10文字を使う）
 * @returns {string|null} YYYY-MM-DD
 */
export function motorGenerationStartForRace(rows, date = null) {
  const starts = (rows ?? []).map((r) => r.start_date);
  const latest = starts.reduce((a, s) => (a === null || s > a ? s : a), null);
  if (!date) return latest;
  const raceDate = date.slice(0, 10);
  const asOf = starts.reduce(
    (a, s) => (s <= raceDate && (a === null || s > a) ? s : a),
    null,
  );
  return asOf ?? latest;
}
