#!/usr/bin/env node
/**
 * ピットレポートのコメントの札（RacePitReportSectionParts の PitReportPublished）の選手の級を、共通の札（RacerGradeBadge）で出すことの検査。DB 接続は不要。
 *
 * 守ること（オーナー 2026-11-29「級の札は共通の部品に揃える」「級の札の見た目はそれで良い」、部品は #3771）:
 *   - コメントの見出し（.rpr-comment-head）の名前の後ろに racer-grade-badge racer-grade-<級> の札を出す
 *   - 級が無い選手は札を出さない
 *   - 級を独自の枠（.rpr-racer-rank）で出さない
 */
import { renderJsx } from "../lib/renderJsx.js";

let failed = 0;
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};

const GRADES = ["A1", "B2", null];
const report = {
  capturedAt: null,
  comments: GRADES.map((_, i) => ({ boatNumber: i + 1, racerId: 4000 + i, text: "足は良い", stars: 3, previousRaceNumber: null })),
};
const players = GRADES.map((grade, i) => ({ number: i + 1, name: `選手\u3000${i + 1}`, grade }));
const { container } = await renderJsx(
  new URL("../../src/components/race/RacePitReportSectionParts.jsx", import.meta.url),
  { report, players, focusedBoat: null, heading: null, officialLink: null, t: (k) => k, i18n: { language: "ja" } },
  { exportName: "PitReportPublished" },
);

const heads = [...container.querySelectorAll(".rpr-comment-head")];
check("3件のコメントの見出しがある", heads.length === 3);
for (const i of [0, 1]) {
  const badge = heads[i]?.querySelector(".rpr-racer-name + .racer-grade-badge");
  check(
    `${GRADES[i]} の選手は名前の後ろに racer-grade-${GRADES[i].toLowerCase()} の札`,
    badge?.textContent === GRADES[i] && badge.className === `racer-grade-badge racer-grade-${GRADES[i].toLowerCase()}`,
  );
}
check("級が無い選手は札を出さない", heads[2]?.querySelector(".racer-grade-badge") === null);
check("級を独自の枠（.rpr-racer-rank）で出さない", container.querySelector(".rpr-racer-rank") === null);

if (failed) {
  console.error(`\n${failed} 件の検査が失敗`);
  process.exit(1);
}
console.log("\nピットレポートの級の札: すべて OK");
