/**
 * /today の紹介の行に、確定した結果を足すための判定（docs/design/today-results/design.md §2〜§4）。
 * 紹介は朝の保存の行（morning_digest_rows）だけで決まり、ここは結果を「事実」として添えるだけ。
 * 結果の値（着順・決まり手）を事前の判定に混ぜない。当たり外れの印・配当は作らない（design §3）。
 */

/** 決まり手の言葉。紹介の節と同じ言葉で比べる */
export const NIGE_TECHNIQUE = "逃げ";
export const MAKURI_TECHNIQUE = "まくり";

/** 節ごとに数える対象（nigashi・featured は事実を添えるだけで数えない） */
const COUNTED = { nige: NIGE_TECHNIQUE, makuri: MAKURI_TECHNIQUE };

/**
 * race_results の1行を、画面が使う形にする。rank1 が無い行は「結果なし」（null）。
 * @param {object|null|undefined} row race_results の行（rank1〜6 は艇番、actual_course_N は艇番Nの実進入）
 * @returns {{finishByBoat: Map<number, number>, technique: string|null, courseByBoat: Map<number, number>}|null}
 */
export function resultOf(row) {
  if (row == null || row.rank1 == null) return null;
  const finishByBoat = new Map();
  const courseByBoat = new Map();
  for (let k = 1; k <= 6; k += 1) {
    if (row[`rank${k}`] != null) finishByBoat.set(Number(row[`rank${k}`]), k);
    if (row[`actual_course_${k}`] != null) courseByBoat.set(k, Number(row[`actual_course_${k}`]));
  }
  return { finishByBoat, technique: row.winning_technique ?? null, courseByBoat };
}

/**
 * 紹介の1行の結果。state は pending（結果待ち）・cancelled（中止）・finished（確定）。
 * finished のとき finish は N着（完走しなかった艇は null＝着なし）。
 * hit は逃げ・まくりの節だけ（その艇が1着、かつ決まり手が節の言葉）。分母に入るかは counted:
 * 実進入が紹介のコースと違った走は分母から外す（design §5 の未決の定義②。実進入が分からない走も外す）。
 *
 * @param {string} section 'nige'|'makuri'|'nigashi'|'featured' など
 * @param {{boat_number?: number|null, course?: number|null}} row 朝の保存の行
 * @param {ReturnType<typeof resultOf>} result
 * @param {boolean} [cancelled] races.cancellation_status が確定の中止か
 */
export function judgeDigestRow(section, row, result, cancelled = false) {
  if (result == null) return { state: cancelled ? "cancelled" : "pending" };
  const boat = row.boat_number;
  const finish = boat == null ? null : (result.finishByBoat.get(Number(boat)) ?? null);
  const word = COUNTED[section];
  if (word == null) return { state: "finished", finish, technique: result.technique, hit: null, counted: false };
  const course = boat == null ? null : (result.courseByBoat.get(Number(boat)) ?? null);
  const counted = row.course != null && course === Number(row.course);
  return { state: "finished", finish, technique: result.technique, hit: counted ? finish === 1 && result.technique === word : null, counted };
}

/**
 * 節ごとの件数（節の頭の「確定 m件」と答え合わせの材料）。紹介 n件・結果待ち・中止・確定 m件・うち分母に入る件・当たり k件。
 * @param {Array<ReturnType<typeof judgeDigestRow>>} judged
 */
export function tallyJudged(judged) {
  const t = { total: judged.length, pending: 0, cancelled: 0, finished: 0, counted: 0, hit: 0 };
  for (const j of judged) {
    if (j.state === "pending") t.pending += 1;
    else if (j.state === "cancelled") t.cancelled += 1;
    else {
      t.finished += 1;
      if (j.counted) t.counted += 1;
      if (j.hit === true) t.hit += 1;
    }
  }
  return t;
}
