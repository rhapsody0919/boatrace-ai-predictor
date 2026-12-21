/**
 * 選手の枠なり進入率を、全選手の枠ごとの枠なり率と比べる（純関数）。
 * 設計: docs/design/waku-national-window/db-draft.md §8-3（data-scientist 2026-12-11）。
 *
 * - 比べる相手は「その選手の枠の出方で重みを付けた全選手の率」= Σ 選手の枠 b の走数 × 全選手の枠 b の率 ÷ 選手の走数。
 *   全選手の枠ごとの率は 1号艇 約99%〜5号艇 約84% と差が大きく、全体の率と比べると外枠の多い選手を「よく動く」と誤る
 * - 偶然の幅: 走ごとに確率の違う和（ポアソン二項）の正確な分布で、両側5%（片側 2.5%ずつ）を超えたときだけ high・low
 * - 走数が minN（30）未満は "few"（色の判定をしない）
 * - 全選手の側は get_waku_nari_baseline の byBoat（会場は絞らない）。選手の走は computeWakuNariRate と同じ物（実進入コースのある走）
 */

// 片側の線（両側 5%）。compareBaseline.js の Z_LINE=1.96 の上側確率と同じ
const ALPHA_ONE_SIDE = 0.025;
// 色の判定をする最少の走数（設計 §8-3。30走未満は灰）
export const WAKU_NARI_MIN_RUNS = 30;

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

// 成功の確率が走ごとに違う和の分布（dist[k] = P(成功が k 回)）
function poissonBinomial(probs) {
  let dist = [1];
  for (const p of probs) {
    const next = new Array(dist.length + 1).fill(0);
    for (let k = 0; k < dist.length; k += 1) {
      next[k] += dist[k] * (1 - p);
      next[k + 1] += dist[k] * p;
    }
    dist = next;
  }
  return dist;
}

/**
 * @param {Array<{boatNumber: number, actualCourse: number|null|undefined}>} records 選手の走（getRacerScopedRaceStats の戻り値）
 * @param {Record<string, {entries: number, same: number, rate: number|null}>|null|undefined} byBoat 全選手の枠ごと（rate は %）
 * @returns {{rate: number, n: number, baseline: number, diff: number, dir: "high"|"low"|"unclear"|"few"} | null}
 *   選手の走が無い、または選手の走った枠に全選手の率が無いときは null（比べない）
 */
export function compareWakuNari(records, byBoat) {
  const runs = (Array.isArray(records) ? records : []).filter(
    (r) => r.actualCourse !== null && r.actualCourse !== undefined,
  );
  if (runs.length === 0 || !byBoat) return null;
  const probs = [];
  for (const r of runs) {
    const rate = byBoat[String(r.boatNumber)]?.rate;
    if (!isNum(rate)) return null;
    probs.push(Math.min(1, Math.max(0, rate / 100)));
  }
  const n = runs.length;
  const same = runs.filter((r) => r.actualCourse === r.boatNumber).length;
  const rate = (same / n) * 100;
  const baseline = (probs.reduce((a, p) => a + p, 0) / n) * 100;
  const diff = rate - baseline;
  if (n < WAKU_NARI_MIN_RUNS) return { rate, n, baseline, diff, dir: "few" };
  const dist = poissonBinomial(probs);
  const atMost = dist.slice(0, same + 1).reduce((a, v) => a + v, 0);
  const atLeast = dist.slice(same).reduce((a, v) => a + v, 0);
  let dir = "unclear";
  if (diff > 0 && atLeast < ALPHA_ONE_SIDE) dir = "high";
  else if (diff < 0 && atMost < ALPHA_ONE_SIDE) dir = "low";
  return { rate, n, baseline, diff, dir };
}
