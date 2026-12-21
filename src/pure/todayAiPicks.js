/**
 * トップと /today の「今日の AI予想」（承認モック版14、docs/design/outer-boats-alert/mock/approved.md の承認範囲1）の組み立て。
 * 材料は朝の生成が書いた outer_alert_predictions の p_win（艇番の順の6つ、合計1）。締切の後は書き換えない。
 *
 * - 1レース＝艇番の順の6マス。% は整数に丸め、いちばん高い艇（同じ値は艇番の小さい方）に枠を付ける
 * - 3着以内は出さない（押すとレース詳細の AI予想タブ）。精度・回収率・的中率は言わない
 * - 中止のレース・欠場の艇がいるレースは外す（アラートの一覧と同じ。src/pure/outerAlert.js）
 * - 並びは締切の早い順。締切前だけ・全部・会場の絞りは画面の状態（filterPicks）
 */
import { argmaxBoat } from "./outerAlertTrifecta.js";

/**
 * 畳んだ行の1行の文の後半（「1R 1着の見込みが最も高いのは1号艇（30%）」）。畳んだ行の画面と、生の HTML の本文（段1b の rawBody.js）が
 * 同じ文字を読む（畳んだ行＝本文の1行。開くとチップに置き換わる）。% は一覧と同じ丸め（shown）
 * @param {ReturnType<typeof listPicks>[number]} it
 */
export const pickLineTail = (it) => `${it.race_number}R 1着の見込みが最も高いのは${it.fav}号艇（${it.shown[it.fav - 1]}%）`;

const hhmmOf = (start) => String(start ?? "").slice(0, 5);
const isValidWin = (p) => Array.isArray(p) && p.length === 6 && p.every((x) => typeof x === "number" && Number.isFinite(x));

/**
 * @param {{predictions: {race_id: string, p_win: number[]}[], races: Map<string, {venue_code:number, race_number:number, start_time:string|null, cancelled:boolean}>, absentRaceIds: Set<string>}} day
 * @returns {{race_id: string, venue_code: number, race_number: number, start_time: string|null, pcts: number[], shown: string[], fav: number}[] 締切の早い順
 */
export function listPicks({ predictions, races, absentRaceIds }) {
  const items = [];
  for (const row of predictions) {
    const race = races.get(row.race_id);
    if (!race || race.cancelled || absentRaceIds.has(row.race_id) || !isValidWin(row.p_win)) continue;
    const pcts = row.p_win.map((x) => Math.round(x * 100));
    // 丸めた%が、いちばん高い艇と同じ艇がほかにもいるときは、そのレースだけ小数1桁で出す（枠の理由が見えるように）
    const tied = pcts.filter((x) => x === Math.max(...pcts)).length > 1;
    items.push({
      race_id: row.race_id,
      venue_code: race.venue_code,
      race_number: race.race_number,
      start_time: hhmmOf(race.start_time) || null,
      pcts,
      shown: row.p_win.map((x) => (tied ? (x * 100).toFixed(1) : String(Math.round(x * 100)))),
      fav: argmaxBoat(row.p_win),
    });
  }
  return items.sort(
    (x, y) =>
      String(x.start_time ?? "99:99").localeCompare(String(y.start_time ?? "99:99")) || x.race_id.localeCompare(y.race_id),
  );
}

/**
 * 絞り込み。onlyOpen は締切前だけ（nowHHMM より後の発走）、venue は会場コード（null で全会場）
 * @param {ReturnType<typeof listPicks>} items
 */
export function filterPicks(items, { onlyOpen, venue, nowHHMM }) {
  return items.filter(
    (it) => (venue === null || it.venue_code === venue) && (!onlyOpen || (it.start_time !== null && it.start_time > nowHHMM)),
  );
}

/** 絞りの選択肢に出す会場コード（出る順ではなくコード順） */
export const venuesOf = (items) => [...new Set(items.map((it) => it.venue_code))].sort((a, b) => a - b);
