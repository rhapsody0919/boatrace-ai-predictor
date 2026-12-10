/**
 * 朝のジョブの新人の部分（rookie_daily・rookie_milestones の前日の分）を組み立てる純関数（docs/design/outer-boats-alert/plan.md §4・§5、db-draft、spec FR-2）。
 * 読み書きはしない。材料は RPC outer_alert_racer_history の first（最初の走の日）と rookie_runs（新人の has_result の走、着が無ければ pos=7）。
 *
 * - 節目の数え方は scripts/lib/rookieMilestones.js の scanMilestones（過去分の CLI と同じ関数）。前日より前の節目は state の done に入れ、
 *   前日の分だけを数え直す。07:40 の回が書いた前日の節目を done に入れないのは、結果の訂正で消えた節目を見つけるため
 * - 走の数: scanMilestones は race_facts の番組の艇を数え、RPC は run_facts の走を数える。run_facts は番組の艇ごとに1行なので同じ数になる
 */
import { ROOKIE_DAYS, ROOKIE_MIN, scanMilestones } from "./rookieMilestones.js";

const DAY_MS = 86400e3;
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const key = (m) => `${m.racer_id}|${m.kind}|${m.race_id}`;

/** 新人か（登番 > ROOKIE_MIN で、その日に最初の走から730日以内。最初の走が無ければその日が初出） */
export const isRookieOn = (rid, first, day) => rid > ROOKIE_MIN && (first ?? day) >= addDays(day, -ROOKIE_DAYS);

/** RPC の rookie_runs を選手ごとに分ける（純関数） */
export function runsByRacer(rookieRuns) {
  const out = new Map();
  for (const run of rookieRuns ?? []) out.set(run.r, [...(out.get(run.r) ?? []), run]);
  return out;
}

/**
 * 前日の節目の書き方（純関数）
 * @param {{ facts: object[], day: string, first: Map<number,string>, runs: Map<number,object[]>, existing: object[] }} input
 *   facts は前日の race_facts（race_id・race_date・has_result・is_final・racer_ids・finish_order）、first と runs は p_before=前日 の RPC、
 *   existing はその選手たちの rookie_milestones の行
 * @returns {{ insert: object[], remove: object[] }} remove は前日に記録されたが数え直すと無い（結果の訂正で消えた・替わった）節目
 */
export function planMilestones({ facts, day, first, runs, existing }) {
  const state = new Map();
  const racers = new Set(facts.flatMap((f) => f.racer_ids ?? []).filter((r) => r != null));
  for (const rid of racers) {
    const done = new Set(existing.filter((m) => m.racer_id === rid && m.achieved_on < day).map((m) => m.kind));
    state.set(rid, { first: first.get(rid) ?? day, n: runs.get(rid)?.length ?? 0, done });
  }
  const insert = scanMilestones(facts, { state });
  const kept = new Set(insert.map(key));
  return { insert, remove: existing.filter((m) => m.achieved_on === day && !kept.has(key(m))) };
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
