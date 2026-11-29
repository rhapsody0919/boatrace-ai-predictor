#!/usr/bin/env node
/**
 * 出走表の指標の表（raceIndicatorsRowDefs の「級別・勝率」の行）の選手の級を、共通の札（RacerGradeBadge）で出すことの検査。DB 接続は不要。
 *
 * 守ること（オーナー 2026-11-29「級の札は共通の部品に揃える」「級の札の見た目はそれで良い」、部品は #3771）:
 *   - 級別・勝率のセルの .drt-grade の中に racer-grade-badge racer-grade-<級> の札を出し、F・L の印（gradeBadge）はその後ろ
 *   - 級が無い選手は札を出さない
 *   - 札の字の大きさは .drt-grade に合わせる（広い画面で 13px にする決まりを札にも効かせる。e2e/race-detail-wide-screen.spec.js）
 */
import { readFileSync } from "node:fs";
import { renderJsx } from "../lib/renderJsx.js";

let failed = 0;
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};

// renderJsx の module hooks（.jsx を読む仕組み）を先に登録する
await renderJsx(new URL("../../src/components/racer/RacerGradeBadge.jsx", import.meta.url), { grade: null });
const React = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { buildBasicRatioRows } = await import(
  new URL("../../src/components/race/raceIndicatorsRowDefs.jsx", import.meta.url).href
);

const players = [
  { number: 1, grade: "A1", win_rate: 7.5 },
  { number: 2, grade: "B2", win_rate: 4.1 },
  { number: 3, grade: null, win_rate: 5.0 },
];
const rows = buildBasicRatioRows({
  t: (k) => k,
  players,
  gradeBadge: () => React.createElement("span", { className: "flying-mark" }, "F1"),
});
const cell = (p) => renderToStaticMarkup(rows[0].render(p));

const a1 = cell(players[0]);
check(
  "A1 の選手は .drt-grade の中に racer-grade-a1 の札、F・L の印はその後ろ",
  /<span class="drt-grade"><span class="racer-grade-badge racer-grade-a1">A1<\/span><span class="flying-mark">F1<\/span><\/span>/.test(a1),
);
check(
  "B2 の選手は racer-grade-b2 の札",
  cell(players[1]).includes('<span class="racer-grade-badge racer-grade-b2">B2</span>'),
);
const none = cell(players[2]);
check(
  "級が無い選手は札を出さない（印だけ）",
  !none.includes("racer-grade-badge") && none.includes('<span class="drt-grade"><span class="flying-mark">'),
);

const css = readFileSync(new URL("../../src/components/race/DataRaceTable.css", import.meta.url), "utf8");
check(
  "札の字の大きさは .drt-grade に合わせる（font-size: inherit）",
  /\.drt-grade \.racer-grade-badge\s*\{[^}]*font-size:\s*inherit/.test(css),
);

if (failed) {
  console.error(`\n${failed} 件の検査が失敗`);
  process.exit(1);
}
console.log("\n出走表の指標の表の級の札: すべて OK");
