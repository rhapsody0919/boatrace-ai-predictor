#!/usr/bin/env node
/**
 * 分析モーターのコース別成績の集計期間の見せ方（plan.md §14 案B、オーナー 2026-11-30）: 日付の範囲・出どころは「?」の頭の period に渡し、
 * 注の文に日付を埋め込まない。説明（termHints）と期間の文が4言語にあり、部品が period を渡していることの検査
 */
import fs from "node:fs";

const read = (p) => fs.readFileSync(p, "utf8");
const errors = [];
const src = read("src/components/analysis/MotorWakuStatsGrid.jsx");
for (const key of ["motorWakuStats","period-tag"]) {
  if (!src.includes(key)) errors.push(`src/components/analysis/MotorWakuStatsGrid.jsx: 「?」の用語 ${key} が無い`);
}
if (!/period=\{/.test(src)) errors.push("src/components/analysis/MotorWakuStatsGrid.jsx: 「?」に period を渡していない");
const at = (o, path) => path.split(".").reduce((x, k) => x?.[k], o);
for (const lang of ["ja", "en", "ko", "zh-TW"]) {
  const dict = JSON.parse(read(`src/locales/${lang}/common.json`));
  for (const path of ["termHints.motorWakuStats","analysis.motor.periodSinceGeneration","analysis.motor.wakuStatsWindowNote"]) {
    if (typeof at(dict, path) !== "string" || at(dict, path).length === 0) errors.push(`${lang}: ${path} が無い`);
  }
  for (const path of ["analysis.motor.wakuStatsWindowNote"]) {
    if (/\{\{(date|from|to|start|end)\}\}/.test(at(dict, path) ?? "")) errors.push(`${lang}: ${path} に日付を埋め込まない（「?」の頭へ）`);
  }
}
if (errors.length > 0) {
  console.error(`verify-period-display-motor-waku: NG\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log("verify-period-display-motor-waku: OK");
