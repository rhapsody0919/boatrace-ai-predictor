#!/usr/bin/env node
/**
 * データ出走表（DataRaceTable）の「級別・勝率」のセルの選手の級を、共通の札（RacerGradeBadge）で出すことの検査。DB 接続は不要。
 *
 * 守ること（オーナー 2026-11-29「級の札は共通の部品に揃える」「級の札の見た目はそれで良い」、部品は #3771）:
 *   - セルの飾り（RaceGradeAdornment）は racer-grade-badge racer-grade-<級> の札を出し、F・L の印はその後ろ
 *   - 級が無い選手は札を出さない
 *   - 行の定義（buildBasicRatioRows）は、飾りを渡されたら .drt-grade の中に飾りだけを出し、級の字を重ねない。
 *     渡されなければ級を字で出す（AI 用のコピーは字のまま）
 *   - データ出走表は飾りとして RaceGradeAdornment を渡す
 *   - 札の字の大きさは .drt-grade に合わせる（広い画面で 13px にする決まりを札にも効かせる。e2e/race-detail-wide-screen.spec.js）
 */
import { readFileSync } from "node:fs";
import { renderJsx } from "../lib/renderJsx.js";

let failed = 0;
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};

const ADORN = new URL("../../src/components/race/RaceGradeAdornment.jsx", import.meta.url);
const html = async (props) => (await renderJsx(ADORN, props)).container.innerHTML;

const a1 = await html({ grade: "A1", flyingRow: { f_count: 1, l_count: 0 }, currentMeet: false });
check(
  "A1 で F1 の選手は racer-grade-a1 の札、F の印はその後ろ",
  /^<span class="racer-grade-badge racer-grade-a1">A1<\/span><[^>]+>[^<]*F/.test(a1),
);
check(
  "B2 の選手は racer-grade-b2 の札",
  (await html({ grade: "B2" })).startsWith('<span class="racer-grade-badge racer-grade-b2">B2</span>'),
);
check("級が無い選手は札を出さない", !(await html({ grade: null })).includes("racer-grade-badge"));

const React = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { buildBasicRatioRows } = await import(
  new URL("../../src/components/race/raceIndicatorsRowDefs.jsx", import.meta.url).href
);
const player = { number: 1, grade: "A1", win_rate: 7.5 };
const cell = (gradeBadge) =>
  renderToStaticMarkup(buildBasicRatioRows({ t: (k) => k, players: [player], gradeBadge })[0].render(player));
check(
  "行の定義は、飾りを渡されたら .drt-grade の中に飾りだけ（級の字を重ねない）",
  cell(() => React.createElement("i", null, "飾り")).includes('<span class="drt-grade"><i>飾り</i></span>'),
);
check(
  "行の定義は、飾りが無ければ級を字で出す（AI 用のコピー）",
  cell(null).includes('<span class="drt-grade">A1</span>'),
);

const table = readFileSync(new URL("../../src/components/race/DataRaceTable.jsx", import.meta.url), "utf8");
check(
  "データ出走表は飾りとして RaceGradeAdornment を渡す",
  /gradeBadge:\s*\(p\)\s*=>\s*\(\s*<RaceGradeAdornment\b/.test(table),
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
console.log("\nデータ出走表の級の札: すべて OK");
