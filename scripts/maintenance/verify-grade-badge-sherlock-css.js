#!/usr/bin/env node
/**
 * シャーロックのレースカードの選手の欄で、省略（…）を名前だけに掛け、級の札（RacerGradeBadge）を切らないことの検査。DB 接続は不要。
 *
 * 守ること（オーナー 2026-11-29「級の札は共通の部品に揃える」、部品は #3771。375px で5文字の名前の札が省略で切れた）:
 *   - .sherlock-player-name に text-overflow: ellipsis と overflow: hidden を置く
 *   - .sherlock-player（名前と札を入れる欄）には省略・はみ出しの切り取りを置かない（札まで切れる）
 */
import { readFileSync } from "node:fs";

let failed = 0;
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};

const css = readFileSync(new URL("../../src/components/holmes/HolmesSherlock.css", import.meta.url), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);
// 同じ選択子の規則をすべて（メディアクエリの中も）集める
const rules = (selector) =>
  [...css.matchAll(/(?<=^|[{}])\s*([^{}]+?)\s*\{([^{}]*)\}/g)]
    .filter((m) => m[1].trim() === selector)
    .map((m) => m[2]);

const name = rules(".sherlock-player-name");
check(
  ".sherlock-player-name は名前を省略する（text-overflow: ellipsis・overflow: hidden）",
  name.some((b) => /text-overflow:\s*ellipsis/.test(b) && /overflow:\s*hidden/.test(b)),
);
// 禁じる形の例: .sherlock-player{overflow:hidden} / .sherlock-player{text-overflow:ellipsis}
const CLIP_EXAMPLES = [".sherlock-player{overflow:hidden}", ".sherlock-player{text-overflow:ellipsis}"];
const player = rules(".sherlock-player");
check(
  `.sherlock-player のどの規則も中身を切らない（${CLIP_EXAMPLES.join("・")} の形を置かない）`,
  player.length > 0 && player.every((b) => !/overflow:\s*hidden|text-overflow:/.test(b)),
);

if (failed) {
  console.error(`\n${failed} 件の検査が失敗`);
  process.exit(1);
}
console.log("\nシャーロックの選手の欄の省略: すべて OK");
