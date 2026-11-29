/**
 * 開催日の全場の結果・配当の一覧（/races/:date）の行を、その日の予想データ（getPredictions の races）から組む純関数。
 * 公式の「払戻金一覧」と同じく、会場ごとに 1R〜12R の3連単の組番・払戻金・人気と決まり手を並べる。
 * 不成立・中止の判定は src/utils の関数を呼び出し側が渡す（src/pure は src/utils を読まない）。
 */

export const RESULT_ROW = Object.freeze({
  RESULT: "result",
  NO_RACE: "noRace",
  CANCELLED: "cancelled",
  PENDING: "pending",
});

function rowKind(race, { isNoRace, isCancelled }) {
  const r = race.result;
  if (isCancelled(race)) return RESULT_ROW.CANCELLED;
  if (!r?.finished || r.rank1 == null) return RESULT_ROW.PENDING;
  return isNoRace(r) ? RESULT_ROW.NO_RACE : RESULT_ROW.RESULT;
}

function toRow(race, judges) {
  const kind = rowKind(race, judges);
  const done = kind === RESULT_ROW.RESULT;
  const r = race.result;
  const trifecta = done ? r.payouts?.sanrentan : null;
  return {
    raceId: race.raceId,
    raceNumber: race.raceNumber,
    kind,
    order: done ? [r.rank1, r.rank2, r.rank3].filter((n) => n != null) : [],
    technique: done ? (r.winningTechnique ?? null) : null,
    amount: trifecta?.amount ?? null,
    popularity: trifecta?.popularity ?? null,
  };
}

/**
 * @param {Array<object>} races getPredictions(date).races（venueCode・venue・raceNumber・raceId・result）
 * @param {{ isNoRace: (result: object) => boolean, isCancelled: (race: object) => boolean }} judges
 * @returns {Array<{ venueCode: number, venueName: string, rows: Array<object> }>} 会場コード順、行は R の順
 */
export function buildDateResultsList(races, judges) {
  const byVenue = new Map();
  for (const race of races || []) {
    const code = Number(race.venueCode);
    if (!byVenue.has(code)) {
      byVenue.set(code, { venueCode: code, venueName: race.venue, rows: [] });
    }
    byVenue.get(code).rows.push(toRow(race, judges));
  }
  const venues = [...byVenue.values()].sort(
    (a, b) => a.venueCode - b.venueCode,
  );
  for (const v of venues) v.rows.sort((a, b) => a.raceNumber - b.raceNumber);
  return venues;
}

/** 確定した結果が1つでもあるか（無ければ一覧ごと出さない） */
export function hasAnyResult(venues) {
  return venues.some((v) =>
    v.rows.some((row) => row.kind === RESULT_ROW.RESULT),
  );
}
