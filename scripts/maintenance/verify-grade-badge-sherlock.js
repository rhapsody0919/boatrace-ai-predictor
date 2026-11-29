#!/usr/bin/env node
/**
 * シャーロックのレースカード（HolmesSherlockRaceCard）の各艇の選手の級を、共通の札（RacerGradeBadge）で出すことの検査。DB 接続は不要。
 *
 * 守ること（オーナー 2026-11-29「級の札は共通の部品に揃える」「級の札の見た目はそれで良い」、部品は #3771）:
 *   - 各艇の選手の欄（.sherlock-player）に racer-grade-badge racer-grade-<級> の札を出す
 *   - 級が無い艇は札を出さない
 *   - 級を素の字（.sherlock-grade）で出さない
 *   - 名前は .sherlock-player-name に入れ、省略（…）は名前だけに掛ける（札は切らない。375px で5文字の名前の札が切れた）
 */
import { readFileSync } from "node:fs";
import { renderJsx } from "../lib/renderJsx.js";

let failed = 0;
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};

const GRADES = ["A1", "A2", "B1", "B2", null, "B1"];
const race = {
  venueName: "戸田",
  raceNumber: 6,
  startTime: "15:30",
  topPick: 1,
  bestEv: null,
  hasExhibition: true,
  hasOdds: false,
  boats: GRADES.map((grade, i) => ({ boatNumber: i + 1, playerName: `選手${i + 1}`, grade, prob: 0.3 - i * 0.04, odds: null, ev: null })),
};
const { container } = await renderJsx(
  new URL("../../src/components/holmes/HolmesSherlockRaceCard.jsx", import.meta.url),
  { race },
);

const players = [...container.querySelectorAll(".sherlock-player")];
check("6艇の選手の欄がある", players.length === 6);
check(
  "級のある艇は選手の欄に racer-grade-<級> の札",
  [0, 1, 2, 3, 5].every((i) => {
    const badge = players[i]?.querySelector(".racer-grade-badge");
    return badge?.textContent === GRADES[i] && badge.className === `racer-grade-badge racer-grade-${GRADES[i].toLowerCase()}`;
  }),
);
check("級が無い艇は札を出さない", players[4]?.querySelector(".racer-grade-badge") === null);
check("級を素の字（.sherlock-grade）で出さない", container.querySelector(".sherlock-grade") === null);
check(
  "名前は .sherlock-player-name に入り、札はその後ろ（名前の外）",
  players.every((el, i) => el.querySelector(".sherlock-player-name")?.textContent === `選手${i + 1}`) &&
    players[0].querySelector(".sherlock-player-name + .racer-grade-badge") !== null,
);
const css = readFileSync(new URL("../../src/components/holmes/HolmesSherlock.css", import.meta.url), "utf8");
check(
  "省略（text-overflow: ellipsis）は名前（.sherlock-player-name）だけに掛ける",
  /\.sherlock-player-name\s*\{[^}]*text-overflow:\s*ellipsis/.test(css) &&
    !/\.sherlock-player\s*\{[^}]*text-overflow/.test(css),
);

if (failed) {
  console.error(`\n${failed} 件の検査が失敗`);
  process.exit(1);
}
console.log("\nシャーロックのレースカードの級の札: すべて OK");
