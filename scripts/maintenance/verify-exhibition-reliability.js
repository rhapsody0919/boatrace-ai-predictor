#!/usr/bin/env node
/**
 * 「展示と本番の合い方」src/pure/exhibitionReliability.js が、展示のレース内順位（同タイムは同順位）・上位／下位の3着以内率・
 * 母数の線（全体30走・各10走、目安）・ST の符号つき平均を正しく数えることを守る。DB 接続は不要。
 *
 * 守ること:
 *   - 順位は小さいほど速く、同タイムは同順位で次を飛ばす。値のある艇が5艇未満なら順位を付けない
 *   - F・L・欠場の走と、順位・着順の無い走は数えない
 *   - 全体30走未満、または上位・下位が10走未満の側は率が null（走数は返す）
 *   - ST は本番−展示の符号つき（正=本番が遅め）。片方が無い走は数えず、30走未満は平均 null
 */
import { exhibitionRanksOfRace, tierRatesOf, stGapOf } from "../../src/pure/exhibitionReliability.js";

const failures = [];
const check = (name, actual, expected) => {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) failures.push(`${name}: 期待 ${e} / 実際 ${a}`);
};

check(
  "同タイムは同順位で次を飛ばす・値の無い艇は外す",
  Object.fromEntries(exhibitionRanksOfRace(new Map([[1, 6.8], [2, 6.77], [3, 6.8], [4, 6.9], [5, 6.77], [6, null]]))),
  { 1: 3, 2: 1, 3: 3, 4: 5, 5: 1 },
);
check("5艇未満は順位なし", exhibitionRanksOfRace(new Map([[1, 6.8], [2, 6.7], [3, 6.9], [4, 6.8]])).size, 0);

const mk = (n, rank, finish, mark = null) => Array.from({ length: n }, () => ({ exhibitionRank: rank, finishRank: finish, finishMark: mark }));
// 上位1位の走 12（3着以内 9）、下位6位の走 12（3着以内 4）、中位3位の走 8 → 合計32
const runs = [...mk(9, 1, 1), ...mk(3, 2, 5), ...mk(4, 6, 2), ...mk(8, 5, 6), ...mk(8, 3, 4)];
const r = tierRatesOf(runs);
check("件数", [r.total, r.upper.n, r.upper.in3, r.lower.n, r.lower.in3], [32, 12, 9, 12, 4]);
check("率", [r.upper.rate, r.lower.rate], [0.75, 1 / 3]);
check("F・L・欠場と順位なし・着順なしは数えない", tierRatesOf([...runs, ...mk(5, 1, 1, "F"), ...mk(5, 1, 1, "L"), ...mk(5, 1, null, "欠"), ...mk(3, null, 1)]).total, 32);
check("全体30走未満は率なし（走数は返す）", [tierRatesOf(runs.slice(0, 20)).upper.rate, tierRatesOf(runs.slice(0, 20)).upper.n], [null, 12]);
check("下位10走未満は下位だけ率なし", [tierRatesOf([...mk(9, 1, 1), ...mk(3, 2, 5), ...mk(9, 6, 2), ...mk(12, 3, 4)]).upper.rate, tierRatesOf([...mk(9, 1, 1), ...mk(3, 2, 5), ...mk(9, 6, 2), ...mk(12, 3, 4)]).lower.rate], [0.75, null]);

const st = (n, ex, actual) => Array.from({ length: n }, () => ({ exhibitionSt: ex, startTiming: actual }));
const g = stGapOf([...st(20, 0.12, 0.15), ...st(10, 0.16, 0.12), ...st(5, null, 0.1), ...st(5, 0.1, null)]);
check("ST の件数と平均（本番−展示）", [g.n, Math.round(g.meanSigned * 1000) / 1000, Math.round(g.meanAbs * 1000) / 1000], [30, 0.007, 0.033]);
check("ST は30走未満で平均なし", stGapOf(st(29, 0.1, 0.1)).meanSigned, null);

if (failures.length > 0) {
  console.error(`verify-exhibition-reliability: NG（${failures.length} 件）`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log("verify-exhibition-reliability: OK");
