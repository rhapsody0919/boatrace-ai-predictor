/**
 * /my のレースボード「直前情報」部品の行を作る純関数（docs/design/my-dashboard/race-board.md §3 `myRace.before`）。
 * 材料は直前情報タブと同じ useRaceAnalysisData の3つ（展示タイム・展示 ST・部品交換）。艇番 1〜6 を順に並べる。
 * 展示の前の展示タイムは過去の平均（avg_exhibition_time）が入るので、今日の展示タイム（exhibition_time）だけを使う。
 */

const BOATS = [1, 2, 3, 4, 5, 6];

const num = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const byBoat = (rows) => new Map((Array.isArray(rows) ? rows : []).map((r) => [Number(r.boat_number), r]));

/**
 * @param {{ exhibitionTime?: object[]|null, stRows?: object[]|null, maintenance?: object[]|null }} src
 * @returns {{ rows: Array<{ boat: number, time: number|null, st: number|null, stFlag: string|null, parts: string[], propeller: boolean }>,
 *   fastest: number[], exhibited: boolean }}
 *   fastest は展示タイムが最も小さい艇（表示の2桁で同じなら全部。全艇同じなら無し）。exhibited は今日の展示タイムが1艇でも出ているか
 */
export function buildBeforeRows({ exhibitionTime, stRows, maintenance } = {}) {
  const ex = byBoat(exhibitionTime);
  const st = byBoat(stRows);
  const mt = byBoat(maintenance);
  const rows = BOATS.map((boat) => ({
    boat,
    time: num(ex.get(boat)?.exhibition_time),
    st: num(st.get(boat)?.exhibition_st),
    stFlag: st.get(boat)?.exhibition_start_flag ?? null,
    parts: Array.isArray(mt.get(boat)?.parts_changed) ? mt.get(boat).parts_changed : [],
    propeller: !!mt.get(boat)?.propeller_change,
  }));
  const times = rows.filter((r) => r.time !== null).map((r) => ({ boat: r.boat, key: r.time.toFixed(2) }));
  const min = times.length > 0 ? times.reduce((m, r) => (r.key < m ? r.key : m), times[0].key) : null;
  const fastest = times.filter((r) => r.key === min).map((r) => r.boat);
  return { rows, fastest: fastest.length === times.length ? [] : fastest, exhibited: times.length > 0 };
}
