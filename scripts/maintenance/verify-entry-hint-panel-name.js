// 守る物: /my の出走表の行の選び（MyEntryRowSheet）の案内文 beforeHint が書くパネル名は、レースのタブの今のパネル名（MyRaceBoard の題が引く訳）と一致する。4言語。
// 12/23 に「直前情報」と書いたまま、パネル名が「展示」に変わっていた
import { readFileSync } from "node:fs";
import { MY_RACE_CARDS } from "../../src/pure/myRaceParts.js";

const PANEL_CARD = "myRace.before"; // 展示タイム・展示ST の行が出るパネル（MyRaceBefore.jsx）
const LANGS = ["ja", "en", "ko", "zh-TW"];
// MyRaceBoard.jsx の raceNameKey と同じ規則（card の id の「.」を「_」にして myBoard.raceParts. に続ける）
const raceNameKey = (card) => `myBoard.raceParts.${card.replaceAll(".", "_")}`;
const get = (obj, path) => path.split(".").reduce((o, k) => o?.[k], obj);
const problems = [];
if (!MY_RACE_CARDS.includes(PANEL_CARD)) problems.push(`部品 ${PANEL_CARD} が表に無い。案内文の指す先を確かめ直す`);
for (const lang of LANGS) {
  const dict = JSON.parse(readFileSync(new URL(`../../src/locales/${lang}/common.json`, import.meta.url), "utf8"));
  const panel = get(dict, raceNameKey(PANEL_CARD));
  const hint = get(dict, "myBoard.raceBody.entry.rows.beforeHint");
  if (typeof panel !== "string" || typeof hint !== "string") { problems.push(`${lang}: パネル名か案内文の訳が無い`); continue; }
  // 「展示タイム」のように文の中の語と取り違えないよう、パネル名として書かれた形（鉤括弧・en は「名 panel」）で見る
  const named = lang === "en" ? `${panel} panel` : `「${panel}」`;
  if (!hint.includes(named)) problems.push(`${lang}: beforeHint「${hint}」に、今のパネル名 ${named} が無い`);
}
if (problems.length) {
  console.error(`NG: ${problems.join("\n")}`);
  process.exit(1);
}
console.log(`OK: 出走表の行の案内文は、${LANGS.length}言語とも今のパネル名を書いている`);
