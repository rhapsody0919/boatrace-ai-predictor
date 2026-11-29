#!/usr/bin/env node
/**
 * 枠別情報の1コースのカード（Course1LossCard・NigashiCard）の選手の級を、共通の札（RacerGradeBadge）で出すことの検査。DB 接続は不要。
 *
 * 守ること（オーナー 2026-11-29「級の札は共通の部品に揃える」「級の札の見た目はそれで良い」、部品は #3771）:
 *   - 選手の行（.course1-loss-who）の名前の後ろに racer-grade-badge racer-grade-<級> の札を出す
 *   - 級が無い選手は札を出さない
 *   - 級を素の字（.course1-loss-grade）で出さない
 */
import { renderJsx } from "../lib/renderJsx.js";

let failed = 0;
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};

// 部品のパスは字そのままで書く（guard-weakening が読み先の製品を見つけられるように）
const CARDS = {
  Course1LossCard: new URL("../../src/components/race/Course1LossCard.jsx", import.meta.url),
  NigashiCard: new URL("../../src/components/race/NigashiCard.jsx", import.meta.url),
};
const who = async (card, grade) => {
  const original = console.error;
  console.error = () => {}; // 訳の仕組み（i18next）の初期化の無い警告は試験の外の話なので黙らせる
  try {
    // records が undefined（読み込み中）でも選手の行は出る。取得の中身はこの検査の外
    const { container } = await renderJsx(
      CARDS[card],
      { player: { name: "丹下 将", grade }, records: undefined, now: new Date("2026-11-29T00:00:00Z") },
    );
    return container.querySelector(".course1-loss-who");
  } finally {
    console.error = original;
  }
};

for (const card of Object.keys(CARDS)) {
  for (const grade of ["A1", "B2"]) {
    const row = await who(card, grade);
    const badge = row?.querySelector(".course1-loss-name + .racer-grade-badge");
    check(
      `${card}: ${grade} の選手は名前の後ろに racer-grade-${grade.toLowerCase()} の札`,
      badge?.textContent === grade && badge.className === `racer-grade-badge racer-grade-${grade.toLowerCase()}`,
    );
    check(`${card}: ${grade} の選手は素の字（.course1-loss-grade）が無い`, row?.querySelector(".course1-loss-grade") === null);
  }
  const none = await who(card, null);
  check(`${card}: 級が無い選手は札を出さない`, none !== null && none.querySelector(".racer-grade-badge") === null);
}

if (failed) {
  console.error(`\n${failed} 件の検査が失敗`);
  process.exit(1);
}
console.log("\n1コースのカードの級の札: すべて OK");
