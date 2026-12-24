// 守る物: /my の出走表の行の選び（MyEntryRowSheet）の案内文 beforeHint が書くパネル名は、レースのタブの今のパネル名（myBoard.raceParts.myRace_before）と一致する。4言語。
// 12/23 に「直前情報」と書いたまま、パネル名が「展示」に変わっていた
import { readFileSync } from "node:fs";

const LANGS = ["ja", "en", "ko", "zh-TW"];
const problems = [];
for (const lang of LANGS) {
  const my = JSON.parse(readFileSync(new URL(`../../src/locales/${lang}/common.json`, import.meta.url), "utf8")).myBoard;
  const panel = my.raceParts.myRace_before;
  const hint = my.raceBody.entry.rows.beforeHint;
  // 「展示タイム」のように文の中の語と取り違えないよう、パネル名として書かれた形（鉤括弧・en は「名 panel」）で見る
  const named = lang === "en" ? `${panel} panel` : `「${panel}」`;
  if (!hint.includes(named)) problems.push(`${lang}: beforeHint「${hint}」に、今のパネル名 ${named} が無い`);
}
if (problems.length) {
  console.error(`NG: ${problems.join("\n")}`);
  process.exit(1);
}
console.log(`OK: 出走表の行の案内文は、${LANGS.length}言語とも今のパネル名を書いている`);
