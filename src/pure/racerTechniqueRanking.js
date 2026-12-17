/**
 * 決まり手別の1着率ランキング（まくり・まくり差し・差し）の計算（純関数）。元の行は表 racer_course_technique_stats の
 * 選手×実際の進入コース（1〜6）の行にある、直近365日の4列（docs/design/racer-technique-ranking/db-draft.md）。
 * 率 = そのコース群の走のうち、その決まり手で1着になった走の割合（枠番でなく実際の進入コースで数える）。素の率で並べる。
 * 逃げは作らない（1コースの1着率の全国順位へリンク）。抜きは作らない。偶然の幅の帯は出さず、全国平均・率・k/n だけ（§14）。
 * 90走・コース群は目安（根拠なし。信頼性は90走で 0.64・0.58・0.49、data-scientist 2026-12-16）。
 */
export const TECHNIQUE_MIN_RUNS = 90;

/** 決まり手ごとのコース群と、行の列の名前。まくり＝2〜5コース、まくり差し＝3〜5、差し＝2〜4（オーナー決定 2026-12-17） */
export const TECHNIQUES = Object.freeze({
  makuri: { label: "まくり", courses: [2, 3, 4, 5], column: "makuri_365" },
  makurizashi: { label: "まくり差し", courses: [3, 4, 5], column: "makurizashi_365" },
  sashi: { label: "差し", courses: [2, 3, 4], column: "sashi_365" },
});

const num = (v) => (v === null || v === undefined ? NaN : Number(v));
// 率を同じ順位にする桁（画面に出す 0.1pt の桁で比べる）
const DIGITS = 3;

/**
 * 全国の率（その決まり手のコース群で、全選手の走のうち何割がその決まり手の1着か）。物差しの縦線に使う
 * @returns {{rate: number, runs: number, wins: number}|null} 走が無ければ null
 */
export function nationalTechniqueRate(rows, technique) {
  const spec = TECHNIQUES[technique];
  if (!spec) throw new Error(`知らない決まり手: ${technique}（makuri・makurizashi・sashi のどれか）`);
  let runs = 0;
  let wins = 0;
  for (const r of rows ?? []) {
    if (!spec.courses.includes(num(r.course))) continue;
    runs += num(r.runs_365) || 0;
    wins += num(r[spec.column]) || 0;
  }
  return runs > 0 ? { rate: wins / runs, runs, wins } : null;
}

/**
 * 選手ごとにコース群の走と1着を足し、90走以上の選手を率の高い順に並べて順位を付ける。同じ率（出す桁で丸めた値）は同じ順位（1, 2, 2, 4 …）、
 * 同じ順位の中は登録番号の順。
 * @param {object[]} rows racer_course_technique_stats の行（racer_id・course・runs_365・makuri_365・makurizashi_365・sashi_365）
 * @param {{technique: "makuri"|"makurizashi"|"sashi", limit?: number}} options limit は上位だけ返す（低い側の一覧は作らない）
 * @returns {Array<{racerId:number, runs:number, wins:number, rate:number, rank:number}>}
 */
export function buildTechniqueRanking(rows, { technique, limit = Infinity }) {
  const spec = TECHNIQUES[technique];
  if (!spec) throw new Error(`知らない決まり手: ${technique}（makuri・makurizashi・sashi のどれか）`);
  const byRacer = new Map();
  for (const r of rows ?? []) {
    if (!spec.courses.includes(num(r.course))) continue;
    const cur = byRacer.get(num(r.racer_id)) ?? { runs: 0, wins: 0 };
    cur.runs += num(r.runs_365) || 0;
    cur.wins += num(r[spec.column]) || 0;
    byRacer.set(num(r.racer_id), cur);
  }
  const items = [...byRacer]
    .filter(([, v]) => v.runs >= TECHNIQUE_MIN_RUNS)
    .map(([racerId, v]) => ({ racerId, runs: v.runs, wins: v.wins, rate: v.wins / v.runs }))
    .map((m) => ({ m, k: Number(m.rate.toFixed(DIGITS)) }));
  items.sort((a, b) => b.k - a.k || a.m.racerId - b.m.racerId);
  let rank = 0;
  return items
    .map(({ m, k }, i) => {
      if (i === 0 || k !== items[i - 1].k) rank = i + 1;
      return { ...m, rank };
    })
    .filter((it) => it.rank <= limit);
}
