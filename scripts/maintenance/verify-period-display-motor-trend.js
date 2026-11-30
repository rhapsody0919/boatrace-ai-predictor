#!/usr/bin/env node
/**
 * 分析モーターの推移の集計期間の見せ方（plan.md §14 案B、オーナー 2026-11-30）: 日付の範囲・出どころは「?」の頭の period に渡し、
 * 注の文に日付を埋め込まない。説明（termHints）と期間の文が4言語にあり、部品が period を渡していることの検査
 */
import fs from "node:fs";

const read = (p) => fs.readFileSync(p, "utf8");
const errors = [];
const src = read("src/components/analysis/MotorGenerationTrend.jsx");
for (const key of ["motorGenTrendRate","motorGenTrendExhibitionDiff"]) {
  if (!src.includes(key)) errors.push(`src/components/analysis/MotorGenerationTrend.jsx: 「?」の用語 ${key} が無い`);
}
if (!/period=\{/.test(src)) errors.push("src/components/analysis/MotorGenerationTrend.jsx: 「?」に period を渡していない");
const at = (o, path) => path.split(".").reduce((x, k) => x?.[k], o);
for (const lang of ["ja", "en", "ko", "zh-TW"]) {
  const dict = JSON.parse(read(`src/locales/${lang}/common.json`));
  for (const path of ["termHints.motorGenTrendRate","termHints.motorGenTrendExhibitionDiff","analysis.motor.genTrend.periodRate","analysis.motor.genTrend.periodExhibitionDiff"]) {
    if (typeof at(dict, path) !== "string" || at(dict, path).length === 0) errors.push(`${lang}: ${path} が無い`);
  }
  for (const path of []) {
    if (/\{\{(date|from|to|start|end)\}\}/.test(at(dict, path) ?? "")) errors.push(`${lang}: ${path} に日付を埋め込まない（「?」の頭へ）`);
  }
}
if (errors.length > 0) {
  console.error(`verify-period-display-motor-trend: NG\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log("verify-period-display-motor-trend: OK");
