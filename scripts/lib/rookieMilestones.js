/**
 * 新人の節目（初勝利・初優出・初の3着内）を race_facts の行から数える（docs/design/outer-boats-alert/plan.md §4、db-draft の rookie_milestones、spec FR-2）。
 * 読み書きはしない純関数。過去分の CLI（scripts/maintenance/backfill-rookie-milestones.js）と朝のジョブが同じ関数を通す。
 *
 * - 新人: 登番 > rookieMin（5069、plan §2）で、その走の日に最初の走（has_result のレースの最初の日）から730日以内
 * - 走の数（run_no）: has_result のレースで番組に載った走を race_id の順に数える（欠場・失格の走も数える。研究の history() の n_runs と同じ）
 * - 着: finish_order の中の位置（研究の pos と同じ）。初優出は優勝戦（race_facts.is_final）の番組に載ったこと（欠場でも優出）
 * - 一度記録した節目は二度と出さない（state の done）
 */
export const MILESTONE_KINDS = Object.freeze(["first_win", "first_final", "first_top3"]);
export const ROOKIE_MIN = 5069;
export const ROOKIE_DAYS = 730;

const DAY_MS = 86400e3;
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** その走で満たした節目（純関数） */
export function kindsOf({ pos, isFinal }) {
  return MILESTONE_KINDS.filter((k) => (k === "first_win" ? pos === 1 : k === "first_top3" ? pos >= 1 && pos <= 3 : isFinal === true));
}

/**
 * レースを race_id の順に読み、新しく達した節目を返す。state を書き換える（選手 → { first, n, done }）。
 * @param {Array<{race_id: string, race_date: string, has_result: boolean, is_final: boolean|null, racer_ids: Array<number|null>, finish_order: number[]|null}>} races
 * @param {{ state?: Map<number, {first: string, n: number, done: Set<string>}>, rookieMin?: number }} [options]
 */
export function scanMilestones(races, { state = new Map(), rookieMin = ROOKIE_MIN } = {}) {
  const found = [];
  const sorted = [...races].filter((r) => r.has_result).sort((a, b) => (a.race_id < b.race_id ? -1 : 1));
  for (const race of sorted) {
    (race.racer_ids ?? []).forEach((rid, i) => {
      if (rid == null) return;
      const st = state.get(rid) ?? { first: race.race_date, n: 0, done: new Set() };
      st.n += 1;
      state.set(rid, st);
      const days = daysBetween(st.first, race.race_date);
      if (!(rid > rookieMin) || days > ROOKIE_DAYS) return;
      const pos = Array.isArray(race.finish_order) ? race.finish_order.indexOf(i + 1) + 1 : 0;
      for (const kind of kindsOf({ pos, isFinal: race.is_final })) {
        if (st.done.has(kind)) continue;
        st.done.add(kind);
        found.push({ racer_id: rid, kind, achieved_on: race.race_date, race_id: race.race_id, days_since_debut: days, run_no: st.n });
      }
    });
  }
  return found;
}
