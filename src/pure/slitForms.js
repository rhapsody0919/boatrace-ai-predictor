/**
 * スリットの形の判定（純粋関数）。src/utils/analogyScenario.js（凍結）から移した。動きは変えない。
 * 画面は analogyScenario.js の再 export 経由、Node の側（scripts）は src/pure から直に読める。
 * - スリットの7形: round(ST×100) の整数で比べる（.5 は上へ。JS の Math.round と同じ）。F の ST は負
 * - Python の scripts/ml/analogy/v16_defs.py と同じ定義（verify-analogy-facts.js が固定データで検査する）
 */

export const SLIT_FORMS = ["flat", "wall", "d2", "d3", "kado", "d1", "dash"];

const isMissing = (v) => v === null || v === undefined || Number.isNaN(v);

/** 6桁で丸めてから .5 を上へ（Python の v16_defs._round_half_up と同じ） */
export const roundHalfUp = (x) => Math.floor(Math.round(x * 1e6) / 1e6 + 0.5);

/** ST（秒）→ 1/100秒の整数 */
export const stCent = (st) => roundHalfUp(st * 100);

/**
 * スリットの強さの段（1/100秒の整数）。1段目は龍神ソナーと同じ線、2段目は BOA-635 の「約半艇身」
 * （docs/design/past-rate-check/spec.md「スリットの判定」）。横一線・内3艇そろうは段で変わらない
 */
export const SLIT_LEVELS = {
  1: { dent: 5, kado: 3, out: 5 },
  2: { dent: 8, kado: 5, out: 8 },
};

/**
 * コース順の ST（F は負）→ 7形の当否。1艇でも欠ければすべて false。形は重なりうる
 * @param {(number|null)[]} stByCourse
 * @param {1|2} [level] 強さの段（既定は1段目＝龍神ソナーの線）
 * @returns {Record<string, boolean>}
 */
export function slitForms(stByCourse, level = 1) {
  if (stByCourse.length !== 6 || stByCourse.some(isMissing))
    return Object.fromEntries(SLIT_FORMS.map((f) => [f, false]));
  const { dent, kado, out } = SLIT_LEVELS[level];
  const c = stByCourse.map(stCent);
  const max = (a) => Math.max(...a);
  const min = (a) => Math.min(...a);
  const sum = (a) => a.reduce((s, v) => s + v, 0);
  const inner = c.slice(0, 3);
  return {
    flat: max(c) - min(c) <= 6,
    wall: max(inner) - min(inner) <= 2,
    // 凹み: 両隣より dent 以上遅い（2026-10-06 ユーザー決定、BOA-777。Python の v16_defs と同じ）
    d2: c[1] - Math.max(c[0], c[2]) >= dent,
    d3: c[2] - Math.max(c[1], c[3]) >= dent,
    kado: min(inner) - c[3] >= kado,
    d1: c[0] - c[1] >= dent,
    dash: sum(inner) - sum(c.slice(3)) >= 3 * out,
  };
}
