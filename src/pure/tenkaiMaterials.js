/**
 * 展開の材料カード（案A）の行の組み立て（純関数）。設計: docs/design/race-tenkai-materials/spec.md
 *
 * 事実の数え上げだけを返す。判定の名前・順位・良し悪しは作らない（wall-course23.md、x-axes-sashi-makuri.md）。
 * 走（records）はレース前に絞った本人の走（実進入コース付き）。決まり手の並びは呼び手が引数で渡す
 * （src/pure から src/utils は読めない）。
 */

export const MIN_RELIABLE_RUNS = 30;
const OUTSIDE_MAKURI = ["まくり", "まくり差し"];
const ATTACK = ["まくり", "差し", "まくり差し"];

/**
 * 2・3コースの艇の「外の艇がまくり系で1着」の級ごとの目安（%）。検証期間（2024年以降）の全国の事象の率
 * （docs/design/course-grid-six-boats/analysis/wall-course23.md、data/analysis/wall-course23/result.json の
 * fact_test_event_rate_by_cls を四捨五入）。選手の札にはしない。F・出遅れのレースを除く
 */
export const OUTSIDE_MAKURI_REFERENCE = Object.freeze({
  2: Object.freeze([
    { grade: "A1", pct: 19 },
    { grade: "A2", pct: 23 },
    { grade: "B1", pct: 27 },
    { grade: "B2", pct: 30 },
  ]),
  3: Object.freeze([
    { grade: "A1", pct: 10 },
    { grade: "A2", pct: 13 },
    { grade: "B1", pct: 16 },
    { grade: "B2", pct: 18 },
  ]),
});

// 表示で一度だけまるめる（ここで丸めた値をもう一度丸めると 5/11 が 46% になる）
const pctOf = (count, n) => (n > 0 ? (count / n) * 100 : null);

// 同じレースの展示タイムの昇順。同タイムは同順位。タイムが無い艇は null
function exhibitionOf(rows, boat) {
  if (!Array.isArray(rows)) return { rank: null, time: null };
  const timed = rows.filter((r) => r.exhibition_time != null && r.is_absent !== true);
  const mine = timed.find((r) => Number(r.boat_number) === boat)?.exhibition_time;
  if (mine == null) return { rank: null, time: null };
  return { rank: timed.filter((r) => r.exhibition_time < mine).length + 1, time: Number(mine) };
}

function averageSt(records) {
  const sts = records.map((r) => r.startTiming).filter((v) => typeof v === "number");
  return sts.length === 0 ? null : sts.reduce((a, b) => a + b, 0) / sts.length;
}

// 外の艇のまくり系の1着（2・3コースだけ）。1着の艇のコースが欠けた走は分母からも外す
function outsideMakuri(inCourse, course) {
  if (course !== 2 && course !== 3) return null;
  const known = inCourse.filter((r) => Number.isInteger(r.winnerCourse));
  const count = known.filter(
    (r) => r.winnerCourse > course && OUTSIDE_MAKURI.includes(r.winningTechnique),
  ).length;
  return { n: known.length, count, reference: OUTSIDE_MAKURI_REFERENCE[course] };
}

// 縦線の期待（%）。1コースは逃げ、2〜6コースはまくりだけ。NULL・行なしは null（縦線を外す）
function expectedOf(expectedRows, course) {
  const row = expectedRows?.[course];
  const raw = course === 1 ? row?.nige_expected : row?.makuri_expected;
  // Number(null) は 0 になり、期待なしを「期待0%」の縦線にしてしまうので先に外す
  const value = raw == null || raw === "" ? NaN : Number(raw);
  return Number.isFinite(value) ? { technique: course === 1 ? "逃げ" : "まくり", pct: value } : null;
}

/**
 * @param {object} input
 * @param {Array<{number: number, racerId?: number|null, name?: string, grade?: string}>} input.players
 * @param {Record<string, Array<object>>} input.scopedBefore racerId → レース前の走
 * @param {(boat: number) => number} input.courseOf 艇番 → 想定コース
 * @param {Array<object>|null} input.exhibitionRows exhibition_data の行。null＝取得失敗か未取得
 * @param {Record<string, Record<number, object>>|null} input.expectedByRacer racerId → コース → 期待の行。null＝失敗
 * @param {string[]} input.techniqueOrder 決まり手の並び（公式の順）
 * @returns {Array<object>} 想定コース順（同じコースは艇番順）。走が取得中・失敗の艇は records が配列でない
 */
export function buildTenkaiRows({ players, scopedBefore, courseOf, exhibitionRows, expectedByRacer, techniqueOrder }) {
  // 欠場の艇は行を出さない（展示の行の is_absent。出すと繰り上がった艇と同じコースに2行並ぶ）
  const absent = new Set(
    (Array.isArray(exhibitionRows) ? exhibitionRows : []).filter((r) => r.is_absent === true).map((r) => Number(r.boat_number)),
  );
  return players
    .filter((p) => p.racerId != null && !absent.has(Number(p.number)))
    .map((p) => {
      const course = courseOf(p.number);
      const all = scopedBefore?.[p.racerId];
      const base = { boat: p.number, name: p.name, grade: p.grade ?? null, course };
      if (!Array.isArray(all)) return { ...base, records: all === null ? "failed" : "loading" };
      const inCourse = all.filter((r) => r.actualCourse === course);
      const n = inCourse.length;
      const wins = (course === 1 ? ["逃げ"] : techniqueOrder.filter((t) => ATTACK.includes(t))).map(
        (technique) => ({
          technique,
          count: inCourse.filter((r) => r.rank1 === r.boatNumber && r.winningTechnique === technique).length,
        }),
      );
      const total = wins.reduce((sum, w) => sum + w.count, 0);
      return {
        ...base,
        records: "ready",
        n,
        reliable: n >= MIN_RELIABLE_RUNS,
        wins,
        total,
        pct: pctOf(total, n),
        expected: expectedByRacer ? expectedOf(expectedByRacer[p.racerId], course) : null,
        exhibition: exhibitionOf(exhibitionRows, p.number),
        avgSt: averageSt(all),
        outside: outsideMakuri(inCourse, course),
      };
    })
    .sort((a, b) => a.course - b.course || a.boat - b.boat);
}
