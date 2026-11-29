#!/usr/bin/env node
/**
 * 出走の一覧（RaceEntrantsSummary）の選手の級を、共通の札（RacerGradeBadge）で出すことの検査。DB 接続は不要。
 *
 * 守ること（オーナー 2026-11-29「級の札は共通の部品に揃える」「級の札の見た目はそれで良い」、部品は #3771）:
 *   - 級のある選手は、.race-entrants__grade の入れ物の中に racer-grade-badge racer-grade-<級> の札を出す
 *     （入れ物の class と字は e2e/race-entrants-strip.spec.js と verify-bot-race-function.js が見る）
 *   - 級が無い選手は入れ物も札も出さない
 */
import { renderJsx } from "../lib/renderJsx.js";

let failed = 0;
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};

const GRADES = ["A1", "A2", "B1", "B2", null, "B1"];
const players = GRADES.map((grade, i) => ({ number: i + 1, name: `選手${i + 1}`, racerId: 4000 + i, grade }));

// 選手名のリンク（RacerLink）が Router を要るので MemoryRouter で包む。先に部品を1つ描いて .jsx を読む仕組みを登録する
await renderJsx(new URL("../../src/components/racer/RacerGradeBadge.jsx", import.meta.url), { grade: null });
const { createElement } = await import("react");
const { default: RaceEntrantsSummary } = await import(
  new URL("../../src/components/race/RaceEntrantsSummary.jsx", import.meta.url).href
);
const original = console.error;
console.error = () => {}; // 訳の仕組み（i18next）の初期化の無い警告は試験の外の話なので黙らせる
const { container } = await renderJsx(
  new URL(import.meta.resolve("react-router-dom")),
  { children: createElement(RaceEntrantsSummary, { players, raceId: null }) },
  { exportName: "MemoryRouter" },
);
console.error = original;

const items = [...container.querySelectorAll("li")];
check("6人の行がある", items.length === 6);
check(
  "級のある選手は .race-entrants__grade の中に racer-grade-<級> の札",
  [0, 1, 2, 3, 5].every((i) => {
    const badge = items[i]?.querySelector(".race-entrants__grade > .racer-grade-badge");
    return (
      badge?.textContent === GRADES[i] &&
      badge.className === `racer-grade-badge racer-grade-${GRADES[i].toLowerCase()}`
    );
  }),
);
check(
  "級が無い選手は入れ物も札も出さない",
  items[4]?.querySelector(".race-entrants__grade, .racer-grade-badge") === null,
);

if (failed) {
  console.error(`\n${failed} 件の検査が失敗`);
  process.exit(1);
}
console.log("\n出走の一覧の級の札: すべて OK");
