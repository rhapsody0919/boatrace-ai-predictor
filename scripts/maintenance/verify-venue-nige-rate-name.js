#!/usr/bin/env node
/**
 * 会場ランキングの本日の指標は4言語とも札と同じ「1号艇の逃げ率」の語で書き、読み込み画面の豆知識は「1号艇の1着率」と書き、風の画面のリードは1コースが進入コースであることを言うことを守る
 *
 * 定義の統一（docs/design/definition-unify/inventory.md §3.2 の3と4・§3.3）の続き。本日の指標 nigeRate は1号艇が「逃げ」で1着に
 * なった率（src/services/venueQueries2.js、艇番で数える）で、札は「1号艇の逃げ率」。en・ko・zh-TW の説明だけ「逃げの成功率」と
 * 書いていた。読み込み画面の豆知識の「1号艇勝率」は1着の割合で、選手の勝率（着順の点）と紛れる。値は変えない。DB 接続は不要。
 * 使い方: node scripts/maintenance/verify-venue-nige-rate-name.js
 */
import { readFileSync } from "node:fs";

const failures = [];
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures.push(label);
};
// 読み先は固定の文字列で書く（guard-weakening が読み先を見つけられるように）
const FILES = {
  ja: new URL("../../src/locales/ja/common.json", import.meta.url),
  en: new URL("../../src/locales/en/common.json", import.meta.url),
  ko: new URL("../../src/locales/ko/common.json", import.meta.url),
  "zh-TW": new URL("../../src/locales/zh-TW/common.json", import.meta.url),
};
const LOADING = new URL("../../src/components/LoadingScreen.jsx", import.meta.url);
const load = (lang) => JSON.parse(readFileSync(FILES[lang], "utf8"));

// 本日の指標の説明（会場ランキングの「…について」）は札（venueRanking の nige）と同じ語を使い、「成功率」と書かない
const NIGE = {
  en: { label: "Boat 1 Nige rate", word: "boat 1 Nige rate", banned: "Nige success rate" },
  ko: { label: "1번 보트 인빠지기율", word: "1번 보트 인빠지기율", banned: "인빠지기 성공률" },
  "zh-TW": { label: "1號艇逃走率", word: "1號艇逃走率", banned: "逃走成功率" },
};
for (const [lang, n] of Object.entries(NIGE)) {
  const c = load(lang);
  const dataView = c.analysisPage.info.venueranking.dataView;
  check(`${lang}: 説明に「${n.banned}」と書かない`, !dataView.includes(n.banned));
  check(`${lang}: 説明は札と同じ「${n.word}」の語を使う`, dataView.includes(n.word));
  check(`${lang}: 札（ファイルの中）は「${n.label}」のまま`, readFileSync(FILES[lang], "utf8").includes(`"nige": "${n.label}"`));
}
check("en: 説明の90日の値は「1st-place rate」（win rate と書かない）", !load("en").analysisPage.info.venueranking.dataView.includes("boat 1's win rate"));

// 風の画面のリード: 旧称の括弧を書かず、1コースは進入コース（1号艇とは限らない）と言う
const LEAD = {
  ja: ["1号艇とは限りません", "イン逃げ"],
  en: ["not always boat 1", "win rate"],
  ko: ["1번 보트가 아닐 수도 있습니다", "도망률"],
  "zh-TW": ["不一定是1號艇", "逃走率"],
};
for (const [lang, [must, banned]] of Object.entries(LEAD)) {
  const lead = load(lang).weatherInEscape.lead;
  check(`${lang}: 風のリードは1コースが1号艇とは限らないと言う`, lead.includes(must));
  check(`${lang}: 風のリードに旧称「${banned}」を書かない`, !lead.includes(banned));
}

// 読み込み画面の豆知識（ja の直書き）
const loading = readFileSync(LOADING, "utf8");
check("LoadingScreen: 「1号艇勝率」「1号艇の勝率」と書かない", !loading.includes("1号艇勝率") && !loading.includes("1号艇の勝率"));
check("LoadingScreen: 「1号艇の1着率」と書く", loading.includes("1号艇の1着率"));
// 大村は直近1年で3位（徳山・下関・大村が約6割、data/analysis/venue-course-win-rate の 12m）。「全国最高」と言い切らない
check("LoadingScreen: 「全国最高」と書かない", !loading.includes("全国最高"));

if (failures.length) {
  console.error(`\n失敗 ${failures.length}件`);
  process.exit(1);
}
console.log("\n全ての検証に成功しました");
