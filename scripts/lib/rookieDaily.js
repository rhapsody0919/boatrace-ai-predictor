/**
 * 朝のジョブの新人の部分（rookie_daily・rookie_milestones の前日の分）を組み立てる純関数（docs/design/outer-boats-alert/plan.md §4・§5、db-draft、spec FR-2）。
 * 読み書きはしない。材料は RPC outer_alert_racer_history の first（最初の走の日）と rookie_runs（新人の has_result の走、着が無ければ pos=7）。
 *
 * - 節目の数え方は scripts/lib/rookieMilestones.js の scanMilestones（過去分の CLI と同じ関数）。毎回、直近 MILESTONE_WINDOW_DAYS 日を数え直す
 *   （取り逃した日・08:10 より後の結果の訂正を次の朝に取り直す）。窓の始まりより前の節目だけを state の done に入れる
 * - 窓の中の節目は数え直した値で上書きし（替わった race・run_no も直す）、数え直すと無い節目は、そのレースの結果が今もそろっているとき
 *   だけ消す（訂正で消えた）。レースが無い・結果が無いときは消さずに throw する（race_facts は30分ごとに作り直され、一時的に欠けうる）
 * - 走の数: scanMilestones は race_facts の番組の艇を数え、RPC は run_facts の走を数える。run_facts は番組の艇ごとに1行なので同じ数になる
 */
import { ROOKIE_DAYS, ROOKIE_MIN, scanMilestones } from "./rookieMilestones.js";

const DAY_MS = 86400e3;
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const key = (m) => `${m.racer_id}|${m.kind}`;
/** 節目を数え直す窓の日数（取り逃しを取り直す長さ。画面の「直近7日」に合わせた目安、根拠なし） */
export const MILESTONE_WINDOW_DAYS = 7;

/** 新人か（登番 > ROOKIE_MIN で、その日に最初の走から730日以内。最初の走が無ければその日が初出） */
export const isRookieOn = (rid, first, day) => rid > ROOKIE_MIN && (first ?? day) >= addDays(day, -ROOKIE_DAYS);

/** RPC の rookie_runs を選手ごとに分ける（純関数） */
export function runsByRacer(rookieRuns) {
  const out = new Map();
  for (const run of rookieRuns ?? []) out.set(run.r, [...(out.get(run.r) ?? []), run]);
  return out;
}

/**
 * 窓の中の節目の書き方（純関数）
 * @param {{ facts: object[], from: string, first: Map<number,string>, runs: Map<number,object[]>, existing: object[] }} input
 *   facts は窓（from〜前日）の race_facts（race_id・race_date・has_result・is_final・racer_ids・finish_order）、first と runs は p_before=from の RPC、
 *   existing はその選手たちの rookie_milestones の行
 * @returns {{ upsert: object[], remove: object[] }} upsert は上書きで書く。remove は結果がそろったまま節目でなくなった行
 */
export function planMilestones({ facts, from, first, runs, existing }) {
  const state = new Map();
  const racers = new Set(facts.flatMap((f) => f.racer_ids ?? []).filter((r) => r != null));
  for (const rid of racers) {
    // 最初の走が窓より前に無い選手（窓の中で初出）は state に入れず、scanMilestones が最初のレースの日を初出にする
    if (!first.has(rid)) continue;
    const done = new Set(existing.filter((m) => m.racer_id === rid && m.achieved_on < from).map((m) => m.kind));
    state.set(rid, { first: first.get(rid), n: runs.get(rid)?.length ?? 0, done });
  }
  const upsert = scanMilestones(facts, { state });
  const kept = new Set(upsert.map(key));
  const factOf = new Map(facts.map((f) => [f.race_id, f]));
  const remove = existing.filter((m) => m.achieved_on >= from && !kept.has(key(m)));
  const unsure = remove.find((m) => !(factOf.get(m.race_id)?.has_result && Array.isArray(factOf.get(m.race_id).finish_order)));
  if (unsure) throw new Error(`${unsure.racer_id} の ${unsure.kind}（${unsure.race_id}）: レースの結果が今そろっていないので消せない（race_facts の作り直しの途中か結果の取り消し）`);
  return { upsert, remove };
}

/**
 * 今日の新人の行（rookie_daily。純関数）
 * @param {{ entries: Array<{race_id: string, racer_id: number|null}>, today: string, first: Map<number,string>, runs: Map<number,object[]>, generatedAt: string }} input
 *   first と runs は p_before=今日 の RPC。monthly_top3 の n は着なしの走（pos=7）を含み、top3 は着が1〜3（outer_alert_daily.rookie_monthly_avg と同じ）
 */
export function rookieDailyRows({ entries, today, first, runs, generatedAt }) {
  const raceIds = new Map();
  for (const e of entries) {
    if (e.racer_id == null || !isRookieOn(e.racer_id, first.get(e.racer_id), today)) continue;
    raceIds.set(e.racer_id, new Set([...(raceIds.get(e.racer_id) ?? []), e.race_id]));
  }
  return [...raceIds].sort(([a], [b]) => a - b).map(([rid, ids]) => {
    const mine = runs.get(rid) ?? [];
    const months = new Map();
    for (const run of mine) {
      const m = run.d.slice(0, 7);
      const acc = months.get(m) ?? { m, n: 0, top3: 0 };
      months.set(m, { m, n: acc.n + 1, top3: acc.top3 + (run.pos >= 1 && run.pos <= 3 ? 1 : 0) });
    }
    return {
      race_date: today, racer_id: rid, first_run_date: first.get(rid) ?? today, runs_before: mine.length,
      monthly_top3: [...months.values()].sort((a, b) => (a.m < b.m ? -1 : 1)), race_ids: [...ids].sort(), generated_at: generatedAt,
    };
  });
}
