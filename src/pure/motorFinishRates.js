/**
 * モーターの1着率・2連率・3連率を、走ごとの着順から集計する（BOA-1744 会場ページの今節のモーター、
 * BOA-1743 モーター調子の1着率。2つの票で同じ関数を使う、2026-12-01 レーン A と合意）。
 *
 * 分母に入れる走（counted）は呼ぶ側が決めて渡す。この関数は counted の走だけを足す。
 * - counted の約束（部品化の取りまとめが 2026-12-01 に確定）: 結果の出たレース（`isUsableRaceResult`、
 *   src/utils/raceResultUsable.js。不成立・未確定を除く）で、その艇の進入コース
 *   （`race_results.actual_course_<艇番>`）がある走。欠場は分母に入れない。失格等の着の付かない走は入れる
 * - 根拠: 公式の出走表のモーター2連率（`race_entries.motor_2rate`）は、節の初日に固まる前節までの通算で、
 *   節の終わりに更新される。節の初日の値と、その前の節までの自前の通算を本番で比べると（2026-12-01、7会場）、
 *   ほぼ合った（平均の差は0.1〜0.3点）。欠場を分母から除くと、7会場中6会場でさらに公式に近づいた
 * - モーター調子の使用履歴（getMotorUsageHistory v3、BOA-549）は欠場も分母に入れるので、数え方が違う
 * - 判定は src/utils にあり、src/pure から読めない（pure-no-up）ので、サービスの層で counted を付けてから渡す
 */

/**
 * @param {Array<{finish: number|null, counted: boolean}>} runs finish は着（1〜6）。着が付かなければ null
 * @returns {{runs: number, rate1: number|null, rate2: number|null, rate3: number|null}}
 *   runs は数えた走の数。rate は百分率（0〜100）で、数えた走が0なら null
 */
export function finishRates(runs) {
  let n = 0;
  const hits = [0, 0, 0];
  for (const r of runs) {
    if (!r.counted) continue;
    n += 1;
    if (r.finish === null) continue;
    for (let k = 0; k < 3; k += 1) if (r.finish <= k + 1) hits[k] += 1;
  }
  const rate = (h) => (n === 0 ? null : (100 * h) / n);
  return { runs: n, rate1: rate(hits[0]), rate2: rate(hits[1]), rate3: rate(hits[2]) };
}
