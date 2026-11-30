#!/usr/bin/env node
/**
 * 枠情報の「全期間」の集計期間の見せ方（plan.md §14 案B、オーナー 2026-11-30）: 日付の範囲・出どころは「?」の頭の period に渡し、
 * 注の文に日付を埋め込まない。説明（termHints）と期間の文が4言語にあり、部品が period を渡していることの検査
 */
import fs from "node:fs";

const read = (p) => fs.readFileSync(p, "utf8");
const errors = [];
const src = read("src/components/race/RaceWakuInfoTabGrid.jsx");
for (const key of ["wakuAllPeriod"]) {
  if (!src.includes(key)) errors.push(`src/components/race/RaceWakuInfoTabGrid.jsx: 「?」の用語 ${key} が無い`);
}
if (!/period=\{/.test(src)) errors.push("src/components/race/RaceWakuInfoTabGrid.jsx: 「?」に period を渡していない");
const at = (o, path) => path.split(".").reduce((x, k) => x?.[k], o);
for (const lang of ["ja", "en", "ko", "zh-TW"]) {
  const dict = JSON.parse(read(`src/locales/${lang}/common.json`));
  for (const path of ["termHints.wakuAllPeriod","wakuInfo.periodAll","wakuInfo.periodCaveat"]) {
    if (typeof at(dict, path) !== "string" || at(dict, path).length === 0) errors.push(`${lang}: ${path} が無い`);
  }
  for (const path of ["wakuInfo.periodCaveat"]) {
    if (/\{\{(date|from|to|start|end)\}\}/.test(at(dict, path) ?? "")) errors.push(`${lang}: ${path} に日付を埋め込まない（「?」の頭へ）`);
  }
}
if (errors.length > 0) {
  console.error(`verify-period-display-waku-all: NG\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log("verify-period-display-waku-all: OK");
