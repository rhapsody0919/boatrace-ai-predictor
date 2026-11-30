#!/usr/bin/env node
/**
 * 今日の注目のカード2つ（DigestRaceCard・FeaturedRaceCard）の選手の級を、共通の札（RacerGradeBadge）で出すことの検査。DB 接続は不要。
 *
 * 守ること（オーナー 2026-11-29「級の札は共通の部品に揃える」「級の札の見た目はそれで良い」、部品は #3771）:
 *   - 選手の名前の欄に racer-grade-badge racer-grade-<級> の札を出す
 *   - 級が無い行は札を出さない
 *   - 級を独自の紺地に金の札（.digest-card__grade・.featured-race__grade）で出さない
 */
import { renderJsx } from "../lib/renderJsx.js";
import { registerJsxPageStubs } from "./verifyData/jsx-page-stubs.js";

let failed = 0;
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};

// 訳は読まない（t は鍵を返す。級の札は訳に依らない）
// 言語の設定（languages.js）が読む記事の表は import.meta.glob を使うので、写しに差し替える
registerJsxPageStubs();
// 先に部品を1つ描いて .jsx を読む仕組みを登録する（カードは Router の中で描く）
await renderJsx(new URL("../../src/components/racer/RacerGradeBadge.jsx", import.meta.url), { grade: null });
const { createElement } = await import("react");

// 部品は字そのままのパスで読む（guard-weakening が読み先の製品を見つけられるように）
const CARDS = {
  DigestRaceCard: (await import("../../src/components/digest/DigestRaceCard.jsx")).default,
  FeaturedRaceCard: (await import("../../src/components/digest/FeaturedRaceCard.jsx")).default,
};
const draw = async (card, grade) => {
  const Card = CARDS[card];
  const row = {
    race_id: "2026-11-29-02-06",
    race_date: "2026-11-29",
    venue_code: 2,
    race_number: 6,
    racer_name: "丹下 将",
    racer_id: 4444,
    grade,
    boat_number: 1,
    course: 1,
    detail: {},
  };
  const original = console.error;
  console.error = () => {}; // Router の外の警告など、試験の外の話は黙らせる
  try {
    const { container } = await renderJsx(
      new URL(import.meta.resolve("react-router-dom")),
      { children: createElement(Card, { row }) },
      { exportName: "MemoryRouter" },
    );
    return container;
  } finally {
    console.error = original;
  }
};

for (const card of Object.keys(CARDS)) {
  for (const grade of ["A1", "B2"]) {
    const c = await draw(card, grade);
    const badge = c.querySelector(".racer-grade-badge");
    check(
      `${card}: ${grade} の選手に racer-grade-${grade.toLowerCase()} の札`,
      badge?.textContent === grade && badge.className === `racer-grade-badge racer-grade-${grade.toLowerCase()}`,
    );
    check(
      `${card}: ${grade} の選手に独自の紺地に金の札が無い`,
      c.querySelector(".digest-card__grade, .featured-race__grade") === null,
    );
  }
  const none = await draw(card, null);
  check(`${card}: 級が無い行は札を出さない`, none.querySelector(".racer-grade-badge") === null);
}

if (failed) {
  console.error(`\n${failed} 件の検査が失敗`);
  process.exit(1);
}
console.log("\n今日の注目のカードの級の札: すべて OK");
process.exit(0);
