#!/usr/bin/env node
/**
 * レース結果の表（RaceResultTable）の選手の級を、共通の札（RacerGradeBadge）で出すことの検査。DB 接続は不要。
 *
 * 守ること（オーナー 2026-11-29「級の札は共通の部品に揃える」「級の札の見た目はそれで良い」、部品は #3771）:
 *   - 級のある行は、名前（.rr-name-text）の中に racer-grade-badge racer-grade-<級> の札を出す
 *   - 級が無い行は札を出さない
 *   - 級を素の <small> の字で出さない（見た目が部品とずれる）
 * 名前の欄の字（「丹下 将B1」）と切れないことは e2e/race-result-display-fixes.spec.js が見る。
 */
import { renderJsx } from "../lib/renderJsx.js";

let failed = 0;
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};

const GRADES = ["A1", "A2", "B1", "B2", null, "B1"];
const players = GRADES.map((grade, i) => ({ number: i + 1, name: `選手 ${i + 1}`, grade }));
const rows = GRADES.map((_, i) => ({ key: String(i + 1), position: i + 1, boat: i + 1, time: "1'50\"0" }));

const { container } = await renderJsx(
  new URL("../../src/components/race/RaceResultTable.jsx", import.meta.url),
  { rows, players, startTimingByBoat: new Map(), fastestStartTiming: null, isNoRace: false, t: (k) => k },
  { exportName: "RaceResultTable" },
);

const names = [...container.querySelectorAll(".rr-name-text")];
check("6行の名前がある", names.length === 6);
check(
  "級のある行は、名前の中に racer-grade-<級> の札",
  [0, 1, 2, 3, 5].every((i) => {
    const badge = names[i]?.querySelector(".racer-grade-badge");
    return (
      badge?.textContent === GRADES[i] &&
      badge.className === `racer-grade-badge racer-grade-${GRADES[i].toLowerCase()}`
    );
  }),
);
check("級が無い行は札を出さない", names[4]?.querySelector(".racer-grade-badge") === null);
check("級を素の <small> の字で出さない", container.querySelector(".rr-name small") === null);

if (failed) {
  console.error(`\n${failed} 件の検査が失敗`);
  process.exit(1);
}
console.log("\nレース結果の表の級の札: すべて OK");
