/**
 * 締切前の再予想（5・6号艇アラート、ADR-0117）の木の評価と3連単120組の組み立て。研究 cond_model.py の
 * stage_probs・Cond.full と late_update.py の1着の確率の移植。
 *   - 1着: 1本の木の確率（binary の sigmoid）をレースの6艇で和1に割る
 *   - 2着・3着: 条件の艇を除いた候補ごとに、seed の木ごとに確率を候補で和1に割り、seed で平均する（割ってから平均）
 *   - 120組: P(i) × Q2(j | i) × Q3(k | i, j)。和は1
 * 木は compileModel 済みの物を受け取る（Storage の読み込みと sha256 の照合は scripts/lib の側）。
 */
import { predictRaw } from "./lgbmTreeEval.js";
import { stageRows } from "./outerAlertLiveStages.js";

const BOATS = [0, 1, 2, 3, 4, 5];

/** dump_model の objective（例 "binary sigmoid:1"）から確率への変換を作る。binary 以外は拒否する */
function probabilityOf(model) {
  const m = /^binary(?:\s+sigmoid:([0-9.eE+-]+))?/.exec(model.objective);
  if (!m) throw new Error(`締切前の再予想: binary 以外の木には対応していません（objective=${model.objective}）`);
  const sigmoid = m[1] === undefined ? 1 : Number(m[1]);
  return (raw) => 1 / (1 + Math.exp(-sigmoid * raw));
}

const normalize = (ps, what) => {
  const sum = ps.reduce((s, v) => s + v, 0);
  if (!(sum > 0) || !Number.isFinite(sum)) throw new Error(`締切前の再予想: ${what}の確率の和が正でない（${sum}）`);
  return ps.map((v) => v / sum);
};

/**
 * 1着の確率。
 * @param {object} winModel compileModel 済みの1着の木
 * @param {number[][]} x 6艇 × 42列（firstStageMatrix の出力）
 * @returns {{ raw: number[], p: number[] }} 生スコアと、6艇で和1の確率
 */
export function winProbabilities(winModel, x) {
  const toP = probabilityOf(winModel);
  const raw = x.map((row) => predictRaw(winModel, row));
  return { raw, p: normalize(raw.map(toP), "1着") };
}

/**
 * 条件の下の候補の確率（2着の段は cond=[w]、3着の段は cond=[w, j]）。
 * @param {object[]} seedModels compileModel 済みの seed ごとの木
 * @returns {{ q: number[], rawBySeed: number[][], cand: number[] }} q は6艇の並び（条件の艇は0、和は1）
 */
export function conditionalProbabilities(seedModels, x, p, cond) {
  if (!Array.isArray(seedModels) || seedModels.length === 0) throw new Error("締切前の再予想: 条件つきの木が無い");
  const { cand, rows } = stageRows(x, p, cond);
  const rawBySeed = seedModels.map((m) => rows.map((row) => predictRaw(m, row)));
  const perSeed = seedModels.map((m, s) => normalize(rawBySeed[s].map(probabilityOf(m)), `条件 ${cond.join("-")} の候補`));
  const q = new Array(6).fill(0);
  cand.forEach((b, i) => {
    q[b] = perSeed.reduce((s, ps) => s + ps[i], 0) / perSeed.length;
  });
  return { q, rawBySeed, cand };
}

/**
 * 3連単の120組。
 * @param {{ win: object, s2: object[], s3: object[] }} models compileModel 済みの木
 * @param {number[][]} x 6艇 × 42列
 * @returns {{ p: number[], q2: number[][], trifecta: Record<string, number> }} q2[w] は1着が w のときの2着の確率。
 *   trifecta のキーは艇番（1始まり）の "1-2-3"
 */
export function trifectaProbabilities(models, x) {
  const { p } = winProbabilities(models.win, x);
  const q2 = BOATS.map((w) => conditionalProbabilities(models.s2, x, p, [w]).q);
  const trifecta = {};
  for (const w of BOATS) {
    for (const j of BOATS) {
      if (j === w) continue;
      const q3 = conditionalProbabilities(models.s3, x, p, [w, j]).q;
      for (const k of BOATS) {
        if (k === w || k === j) continue;
        trifecta[`${w + 1}-${j + 1}-${k + 1}`] = p[w] * q2[w][j] * q3[k];
      }
    }
  }
  return { p, q2, trifecta };
}
