#!/usr/bin/env node
/**
 * お気に入りの選手の今日の走（FavoriteRunRow の RunRow）の選手の級を、共通の札（RacerGradeBadge）で出すことの検査。DB 接続は不要。
 *
 * 守ること（オーナー 2026-11-29「級の札は共通の部品に揃える」「級の札の見た目はそれで良い」、部品は #3771）:
 *   - 選手の欄（.favorite-runs__who）の名前の後ろに racer-grade-badge racer-grade-<級> の札を出す
 *   - 級が無い選手は札を出さない
 *   - 級を素の字（.favorite-runs__class）で出さない
 */
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { renderJsx } from "../lib/renderJsx.js";
import { registerJsxPageStubs } from "./verifyData/jsx-page-stubs.js";
import ja from "../../src/locales/ja/common.json" with { type: "json" };

let failed = 0;
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};

await i18next.use(initReactI18next).init({
  lng: "ja",
  resources: { ja: { common: ja } },
  defaultNS: "common",
  ns: ["common"],
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});
// 言語の設定（languages.js）が読む記事の表は import.meta.glob を使うので、写しに差し替える
registerJsxPageStubs();
// 先に部品を1つ描いて .jsx を読む仕組みを登録する（RunRow は Router の中で描く）
await renderJsx(new URL("../../src/components/racer/RacerGradeBadge.jsx", import.meta.url), { grade: null });
const { createElement } = await import("react");
const { RunRow } = await import(new URL("../../src/components/favorites/FavoriteRunRow.jsx", import.meta.url).href);

const who = async (grade) => {
  const row = {
    raceId: "2026-11-29-02-06",
    raceDate: "2026-11-29",
    venueCode: "02",
    venueName: "戸田",
    raceNumber: 6,
    startTime: "15:30",
    boat: 2,
    name: "丹下 将",
    racerId: 4444,
    grade,
    raceGrade: null,
  };
  const { container } = await renderJsx(
    new URL(import.meta.resolve("react-router-dom")),
    { children: createElement("ul", null, createElement(RunRow, { row, state: "upcoming", info: { loading: true } })) },
    { exportName: "MemoryRouter" },
  );
  return container.querySelector(".favorite-runs__who");
};

for (const grade of ["A1", "B1"]) {
  const el = await who(grade);
  const badge = el?.querySelector(".favorite-runs__name + .racer-grade-badge");
  check(
    `${grade} の選手は名前の後ろに racer-grade-${grade.toLowerCase()} の札`,
    badge?.textContent === grade && badge.className === `racer-grade-badge racer-grade-${grade.toLowerCase()}`,
  );
  check(`${grade} の選手は素の字（.favorite-runs__class）が無い`, el?.querySelector(".favorite-runs__class") === null);
}
const none = await who(null);
check("級が無い選手は札を出さない", none !== null && none.querySelector(".racer-grade-badge") === null);

if (failed) {
  console.error(`\n${failed} 件の検査が失敗`);
  process.exit(1);
}
console.log("\nお気に入りの走の級の札: すべて OK");
