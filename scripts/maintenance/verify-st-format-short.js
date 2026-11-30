/**
 * ST の公式の書き方（.15・F.01）を src/pure/dataFormat.js の formatStShort の1つに寄せ、寄せた所の表記が変わらないことを守る
 *
 * 定義の統一（docs/design/definition-unify/inventory.md §4.3 の4、§7 の6）。先頭の 0 を落とす
 * `.replace(/^0/, "")` が部品ごとに散っていたのを1つの関数にした。数字の見え方は変えない。
 * 使い方: node scripts/maintenance/verify-st-format-short.js
 */
import { readFileSync } from "node:fs";

const DATA_FORMAT = new URL("../../src/pure/dataFormat.js", import.meta.url);
const FORMATTERS = new URL("../../src/utils/formatters.js", import.meta.url);
const FORMATION = new URL("../../src/components/race/startFormation.js", import.meta.url);
const RESULT_TABLE = new URL("../../src/components/race/RaceResultTable.jsx", import.meta.url);
const HISTORY_TABLE = new URL("../../src/components/race/RaceHistoryTable.jsx", import.meta.url);

const { formatStShort } = await import(DATA_FORMAT.href);
const { formatExhibitionSt } = await import(FORMATTERS.href);
const { formationStText } = await import(FORMATION.href);

const failures = [];
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures.push(label);
};

check(
  "formatStShort: 0.15 は「.15」、0.01 は「.01」、0 は「.00」",
  formatStShort(0.15) === ".15" && formatStShort(0.01) === ".01" && formatStShort(0) === ".00",
);
check(
  "formatStShort: 1 秒以上は 0 を落とさない（1.05 は「1.05」）、文字の値も数にして書く",
  formatStShort(1.05) === "1.05" && formatStShort("0.2") === ".20",
);
check(
  "スタート隊形: フライングは「F.01」、そうでなければ「0.12」",
  formationStText(0.01, true) === "F.01" && formationStText(0.12, false) === "0.12",
);
check(
  "展示ST: 印つきは「F.01」「L」、印なしは「0.12」、値も印も無ければ null",
  formatExhibitionSt(0.01, "F") === "F.01" &&
    formatExhibitionSt(null, "L") === "L" &&
    formatExhibitionSt(0.12, null) === "0.12" &&
    formatExhibitionSt(null, null) === null,
);
for (const url of [FORMATTERS, FORMATION, RESULT_TABLE, HISTORY_TABLE]) {
  const src = readFileSync(url, "utf8");
  check(
    `${url.pathname.split("/src/")[1]}: ST の 0 を自前で落とさず formatStShort を使う`,
    src.includes("formatStShort(") && !src.includes(".replace(/^0/"),
  );
}

if (failures.length > 0) {
  console.error(`\n${failures.length} 件の失敗`);
  process.exit(1);
}
console.log("\nすべて成功");
