#!/usr/bin/env node
/**
 * 6艇のコース別の表（SixBoatCourseTableRow）の選手の級を、共通の札（RacerGradeBadge）で出すことの検査。DB 接続は不要。
 *
 * 守ること（オーナー 2026-11-29「級の札は共通の部品に揃える」「級の札の見た目はそれで良い」、部品は #3771）:
 *   - 級のある行は、行の見出し（th）に racer-grade-badge racer-grade-<級> の札を出す
 *   - 級が無い行は札を出さない（空の <small> も残さない）
 *   - 行の見出しで級を素の <small> の字で出さない
 */
import { renderJsx } from "../lib/renderJsx.js";

let failed = 0;
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};

const ROW = new URL("../../src/components/race/SixBoatCourseTableRow.jsx", import.meta.url);
const draw = async (grade) => {
  const original = console.error;
  console.error = () => {}; // <tr> を div に描く警告（validateDOMNesting）は試験の外の話なので黙らせる
  try {
    const { container } = await renderJsx(ROW, {
      row: { boat: 1, reliability: "ok", winRate: 40, avg: 25, diff: 15, top2Rate: 55, top3Rate: 70, entries: 40, contiguous: true },
      player: { name: "丹下 将", grade },
      text: (k) => k,
      diffTitle: "",
      isLocal: false,
      focusedBoat: null,
      onFocusBoat: () => {},
    });
    return container.querySelector("th");
  } finally {
    console.error = original;
  }
};

for (const grade of ["A1", "A2", "B1", "B2"]) {
  const th = await draw(grade);
  const badge = th?.querySelector(".racer-grade-badge");
  check(
    `${grade} の行は見出しに racer-grade-${grade.toLowerCase()} の札`,
    badge?.textContent === grade && badge.className === `racer-grade-badge racer-grade-${grade.toLowerCase()}`,
  );
  check(`${grade} の行は見出しに素の <small> の字が無い`, th?.querySelector("small") === null);
}
const none = await draw(null);
check("級が無い行は札も空の <small> も出さない", none?.querySelector(".racer-grade-badge, small") === null);

if (failed) {
  console.error(`\n${failed} 件の検査が失敗`);
  process.exit(1);
}
console.log("\n6艇のコース別の表の級の札: すべて OK");
