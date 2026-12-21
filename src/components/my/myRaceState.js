/**
 * /my のレースの1行の状態と前後の R（今日のボードの「気になるレース」とレースボードの上の札が同じ判定を使う。
 * docs/design/my-dashboard/spec.md §5・race-board.md §2）。React の部品は入れない
 */
import { hasRaceResult, isRaceCancelled } from "../../utils/raceCancellation.js";

/** 「HH:MM 時点」は締切と同じ日本時間で書く（端末の時計の地域に依らない）。気になるレースとレースボードの上の札が使う */
export const HHMM_JST = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/**
 * 展示の値が1艇でもあるか。当日体重だけの行（展示の前でも書かれる、BOA-500）は数えない。
 * 105_data_health_coverage_exhibition_row.sql と同じ基準（展示タイムか ST のどちらかが値）
 */
export const hasExhibitionValue = (race) =>
  (race.exhibitionData ?? []).some(
    (ed) => (ed.exhibition_time ?? ed.exhibitionTime ?? null) !== null || (ed.start_timing ?? ed.startTiming ?? null) !== null,
  );

/**
 * レースの状態の札: 中止・結果（1着）・締切済・展示あり／展示前（spec §5）。
 * nowHHMM は今日の時刻。前の日のレースは呼び手が "24:00"（どの締切より後）を渡す
 */
export function raceStateLabel(race, nowHHMM, t) {
  // 中止は共通の判定だけ（tentative は中止にしない・結果があれば中止にしない、BOA-542）
  if (isRaceCancelled(race)) return t("myBoard.pins.cancelled");
  if (hasRaceResult(race)) return t("myBoard.pins.winner", { boat: race.result.rank1 });
  const closed = nowHHMM && race.startTime && race.startTime.slice(0, 5) <= nowHHMM;
  if (closed) return t("myBoard.pins.closed");
  return t(hasExhibitionValue(race) ? "myBoard.pins.exhibited" : "myBoard.pins.beforeExhibition");
}

/**
 * 同じ場の前と次の R（race-board.md §2「前のR」「次のR」）。その日の予測にある R だけから選ぶので、
 * 1R の前・最終 R の次は null。中止の R も飛ばさない（札に「中止」と出るので、選んだ人がそれと分かる）
 */
export function neighborRaces(races, race) {
  const same = (races ?? []).filter((r) => r.venueCode === race.venueCode && r.raceNumber !== race.raceNumber);
  const before = same.filter((r) => r.raceNumber < race.raceNumber);
  const after = same.filter((r) => r.raceNumber > race.raceNumber);
  const pick = (list, better) => list.reduce((best, r) => (best === null || better(r, best) ? r : best), null);
  return {
    prev: pick(before, (r, best) => r.raceNumber > best.raceNumber),
    next: pick(after, (r, best) => r.raceNumber < best.raceNumber),
  };
}
