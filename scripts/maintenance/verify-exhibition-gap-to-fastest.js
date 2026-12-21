#!/usr/bin/env node
/**
 * 直前情報の表の値の下の「一番速い艇との差」src/pure/exhibitionGapToFastest.js が、表示の桁で比べ、同タイムの最速を全部「最速」にすることを守る。
 * 6艇の位置の図の代わり（オーナー 2026-12-16 案A）。DB 接続は不要。
 *
 * 守ること:
 *   - 差は小数2桁に丸めた値どうしの差（6.804 と 6.80 は同じ。浮動小数の誤差で +0.01 にならない）
 *   - 同じ一番速い値の艇は全部 fastest、差の字は null（呼び手が「最速」を出す）。ほかは「+0.08」
 *   - 値の無い艇（null・NaN）は Map に入れない
 *   - 値が1艇だけ・全艇同値の行は空の Map（差に意味が無い）
 */
import { exhibitionGapToFastest, formatGapToFastest } from "../../src/pure/exhibitionGapToFastest.js";

const failures = [];
const check = (name, actual, expected) => {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) failures.push(`${name}: 期待 ${e} / 実際 ${a}`);
};
const vals = (list) => new Map(list.map((v, i) => [i + 1, { value: v }]));
const asObj = (m) => Object.fromEntries([...m].map(([b, e]) => [b, [e.fastest, formatGapToFastest(e)]]));

check(
  "差は最速からの秒、同タイムの最速は全部「最速」、値の無い艇は外す",
  asObj(exhibitionGapToFastest(vals([6.8, 6.77, 6.85, 6.77, null, 6.9]))),
  { 1: [false, "+0.03"], 2: [true, null], 3: [false, "+0.08"], 4: [true, null], 6: [false, "+0.13"] },
);
check(
  "表示の桁で丸めてから比べる（6.804 は 6.80 と同じ最速、浮動小数で +0.01 にしない）",
  asObj(exhibitionGapToFastest(vals([6.804, 6.8, 6.9, 7.1]))),
  { 1: [true, null], 2: [true, null], 3: [false, "+0.10"], 4: [false, "+0.30"] },
);
check("一周の桁（37.xx）でも差は小数2桁", asObj(exhibitionGapToFastest(vals([37.12, 37.45]))), { 1: [true, null], 2: [false, "+0.33"] });
check("値が1艇だけは空", exhibitionGapToFastest(vals([null, 6.8, Number.NaN])).size, 0);
check("全艇同値は空", exhibitionGapToFastest(vals([6.8, 6.8, 6.8])).size, 0);
check("values が無ければ空", exhibitionGapToFastest(undefined).size, 0);
check("差の字は entry が無ければ null", formatGapToFastest(undefined), null);

if (failures.length > 0) {
  console.error(`verify-exhibition-gap-to-fastest: NG（${failures.length} 件）`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log("verify-exhibition-gap-to-fastest: OK");
