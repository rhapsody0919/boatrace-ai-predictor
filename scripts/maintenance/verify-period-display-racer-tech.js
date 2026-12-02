#!/usr/bin/env node
/**
 * 選手ページの決まり手傾向の集計期間の見せ方（plan.md §14 案B、オーナー 2026-11-30）: 日付の範囲・除いた物は「?」の頭の period に移す。
 * 「?」の説明が4言語にあり、期間の文が部品の足す「集計期間」の見出しを重ねて書かないことの検査
 */
import fs from "node:fs";

const read = (p) => fs.readFileSync(p, "utf8");
const at = (o, path) => path.split(".").reduce((x, k) => x?.[k], o);
const leaves = (o) => (typeof o === "string" ? [o] : o && typeof o === "object" ? Object.values(o).flatMap(leaves) : []);
const FORBIDDEN = ["集計期間: 集計期間","集計期間：集計期間","集計期間: 期間"];
const errors = [];
for (const lang of ["ja", "en", "ko", "zh-TW"]) {
  const dict = JSON.parse(read(`src/locales/${lang}/common.json`));
  const text = at(dict, "termHints.racerTechniqueProfile");
  if (typeof text !== "string" || text.length === 0) errors.push(`${lang}: termHints.racerTechniqueProfile が無い`);
}
const ja = JSON.parse(read("src/locales/ja/common.json"));
for (const text of leaves(ja)) {
  for (const form of FORBIDDEN) if (text.includes(form)) errors.push(`ja: 見出しの重なり（${form}）`);
}
if (errors.length > 0) {
  console.error(`verify-period-display-racer-tech: NG\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log("verify-period-display-racer-tech: OK");
