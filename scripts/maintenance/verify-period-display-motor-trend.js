#!/usr/bin/env node
/**
 * 分析モーターの推移の集計期間の見せ方（plan.md §14 案B、オーナー 2026-11-30）: 日付の範囲・出どころは「?」の頭の period に移し、注は20字ほどの短い1文にする。
 * 「?」の説明と期間の文が4言語にあり、注が短いままで、「集計期間」の見出しは部品が足すので、期間の文がその見出しを重ねて書かないことの検査
 */
import fs from "node:fs";

const read = (p) => fs.readFileSync(p, "utf8");
const at = (o, path) => path.split(".").reduce((x, k) => x?.[k], o);
const leaves = (o) => (typeof o === "string" ? [o] : o && typeof o === "object" ? Object.values(o).flatMap(leaves) : []);
const FORBIDDEN = ["集計期間: 集計期間","集計期間：集計期間","集計期間: 期間"];
const errors = [];
for (const lang of ["ja", "en", "ko", "zh-TW"]) {
  const dict = JSON.parse(read(`src/locales/${lang}/common.json`));
  for (const path of ["termHints.motorGenTrendRate","termHints.motorGenTrendExhibitionDiff","analysis.motor.genTrend.periodRate","analysis.motor.genTrend.periodExhibitionDiff"]) {
    if (typeof at(dict, path) !== "string" || at(dict, path).length === 0) errors.push(`${lang}: ${path} が無い`);
  }
}
const ja = JSON.parse(read("src/locales/ja/common.json"));
for (const spec of ["analysis.motor.genTrend.periodRate:60"]) {
  const [path, max] = spec.split(":");
  const text = at(ja, path) ?? "";
  if ([...text].length > Number(max)) errors.push(`ja: ${path} は ${max} 字までの短い注（今 ${[...text].length} 字。長い説明は「?」へ）`);
}
for (const text of leaves(ja)) {
  for (const form of FORBIDDEN) if (text.includes(form)) errors.push(`ja: 見出しの重なり（${form}）`);
}
if (errors.length > 0) {
  console.error(`verify-period-display-motor-trend: NG\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log("verify-period-display-motor-trend: OK");
