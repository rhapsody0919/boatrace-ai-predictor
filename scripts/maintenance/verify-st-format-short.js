/**
 * ST の公式の書き方（.15・F.01）を src/pure/dataFormat.js の formatStShort の1つに寄せ、寄せた所の表記が変わらないことを守る
 *
 * 定義の統一（docs/design/definition-unify/inventory.md §4.3 の4、§7 の6）。先頭の 0 を落とす
 * `.replace(/^0/, "")` が部品ごとに散っていたのを1つの関数にした。数字の見え方は変えない。DB 接続は不要。
 * 使い方: node scripts/maintenance/verify-st-format-short.js
 */
import { renderJsx } from "../lib/renderJsx.js";

const { formatStShort } = await import(new URL("../../src/pure/dataFormat.js", import.meta.url).href);
const { formatExhibitionSt } = await import(new URL("../../src/utils/formatters.js", import.meta.url).href);
const { formationStText } = await import(new URL("../../src/components/race/startFormation.js", import.meta.url).href);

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

// レース結果の表の ST の欄（描いた表。1号艇がフライング .01、2号艇が 0.12、3号艇は ST 無し）
const players = [1, 2, 3].map((n) => ({ number: n, name: `選手 ${n}`, grade: null }));
const rows = [1, 2, 3].map((n) => ({ key: String(n), position: n, boat: n, time: "1'50\"0" }));
const { container } = await renderJsx(
  new URL("../../src/components/race/RaceResultTable.jsx", import.meta.url),
  {
    rows,
    players,
    startTimingByBoat: new Map([
      [1, { startTiming: 0.01, isFlying: true }],
      [2, { startTiming: 0.12, isFlying: false }],
    ]),
    fastestStartTiming: null,
    isNoRace: false,
    t: (k) => k,
  },
  { exportName: "RaceResultTable" },
);
const stTexts = [...container.querySelectorAll(".rr-st-value")].map((el) => el.textContent);
check(
  `レース結果の表: フライングは「F.01」、そうでなければ「0.12」（描いた ST: ${stTexts.join("・")}）`,
  stTexts.length === 2 && stTexts[0] === "F.01" && stTexts[1] === "0.12",
);

if (failures.length > 0) {
  console.error(`\n${failures.length} 件の失敗`);
  process.exit(1);
}
console.log("\nすべて成功");
