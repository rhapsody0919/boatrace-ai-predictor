/**
 * コース別の決まり手の表の色の物差し（全国の同じコースの値）を数える。純関数。
 * 1レース1行（tech・wc＝1着艇の進入コース）から、コースごとの回数を出す。画面の率は回数÷races。
 * - 分母は、そのコースの走数でなく「1着艇の進入が分かる全レース数」。欠場で艇の居ないコースは6コースでも1%ほどで、
 *   率の差は最大0.02pt（data-scientist 2026-12-26、公式の成績の写し）
 * - 1コースは win=逃げで1着、sashi・makuri・makurizashi は1コース以外の艇がその決まり手で勝ったレース（1コースの 差され 等）
 * - 2〜6コースは win=1着（決まり手を問わない）、ほかはそのコースの艇がその決まり手で勝ったレース
 */
const TECHNIQUE_OF = { sashi: "差し", makuri: "まくり", makurizashi: "まくり差し" };

export function countCourseTechniques(races) {
  const known = races.filter((r) => r.wc != null);
  const courses = {};
  for (let course = 1; course <= 6; course += 1) {
    const won = known.filter((r) => r.wc === course);
    const counted = course === 1 ? known.filter((r) => r.wc !== 1) : won;
    courses[course] = {
      win: course === 1 ? won.filter((r) => r.tech === "逃げ").length : won.length,
      ...Object.fromEntries(
        Object.entries(TECHNIQUE_OF).map(([key, name]) => [key, counted.filter((r) => r.tech === name).length]),
      ),
    };
  }
  return { races: known.length, courses };
}

/**
 * src/data/courseTechniqueNational.js の中身
 * @param {{from: string, to: string, races: object[]}} args 窓の両端と、窓の中のレース
 */
export function renderCourseTechniqueNational({ from, to, races }) {
  const counted = countCourseTechniques(races);
  if (counted.races === 0) throw new Error(`全国の値にするレースが0件（${from}〜${to}）`);
  return `// 生成物。scripts/analysis/venue-summary-stats/count-venue-techniques.mjs の --national-js で作る（手で直さない）
export const COURSE_TECHNIQUE_NATIONAL = ${JSON.stringify({ from, to, ...counted }, null, 2)};
`;
}
