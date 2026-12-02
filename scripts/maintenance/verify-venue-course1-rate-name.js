#!/usr/bin/env node
/**
 * 分析ツールの「風と1コースの1着率」と会場ランキングの説明は、主語どおりの名前（1コースの1着率／1号艇の1着率）を使い「イン逃げ率」「1号艇勝率」と書かないことを守る
 *
 * 定義の統一（docs/design/definition-unify/inventory.md §3.2 の3・§3.3・§7 の4）。「風とイン逃げ率」の中身は進入コース1の1着率で
 * 逃げではなく、会場ランキングの90日の値は艇番1の1着率で選手の「勝率」（点）ではない。名前だけを直し、値は変えない。
 * 見る所: 分析ツールのタブ名・機能の名前と説明・「…について」・風の画面の文（weatherInEscape.*）。4言語。DB 接続は不要。
 * 使い方: node scripts/maintenance/verify-venue-course1-rate-name.js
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
const load = (lang) => JSON.parse(readFileSync(FILES[lang], "utf8"));

// 見る文（キーの道）。会場ランキングの説明は features・info の3つ
const texts = (c) => [
  c.analysisPage.tabs.weather,
  c.analysisPage.features.weather.name,
  c.analysisPage.info.weather.title,
  c.analysisPage.features.venueranking.description,
  c.analysisPage.info.venueranking.dataView,
  JSON.stringify(c.analysisPage.info.venueranking.tips),
  JSON.stringify(c.weatherInEscape),
].join("\n");

// ファイル全体で使わない語（どの画面にも残っていない。新しく足した文にも書かない）
const BANNED_ANYWHERE = {
  ja: ["イン逃げ率", "イン逃げ成功率", "1号艇勝率"],
  en: ["boat 1 win rate"],
  ko: ["1번 보트 승률"],
  "zh-TW": ["內道逃走率"],
};
for (const [lang, words] of Object.entries(BANNED_ANYWHERE)) {
  const whole = readFileSync(FILES[lang], "utf8");
  for (const w of words) check(`${lang}: ファイル全体に「${w}」と書かない`, !whole.includes(w));
}
// 見る文の中だけで使わない語（zh-TW の出目の画面の「1號艇勝率」は別の機能の列名で、この PR の外）
check("zh-TW: 分析ツールの文に「1號艇勝率」と書かない", !texts(load("zh-TW")).includes("1號艇勝率"));

const ja = load("ja");
check("ja: タブ名は「🌬️ 風と1コースの1着率」", ja.analysisPage.tabs.weather === "🌬️ 風と1コースの1着率");
check("ja: 機能の名前は「風と1コースの1着率」", ja.analysisPage.features.weather.name === "風と1コースの1着率");
check("ja: 会場ランキングの説明は「直近90日の1号艇の1着率」", ja.analysisPage.features.venueranking.description.includes("直近90日の1号艇の1着率"));
check("ja: 本日の指標は「1号艇の逃げ率」（ランキングの札と同じ）", ja.analysisPage.info.venueranking.dataView.includes("1号艇の逃げ率"));
const zh = load("zh-TW");
check("zh-TW: タブ名は「🌬️ 風與1道第1名率」", zh.analysisPage.tabs.weather === "🌬️ 風與1道第1名率");

if (failures.length) {
  console.error(`\n失敗 ${failures.length}件`);
  process.exit(1);
}
console.log("\n全ての検証に成功しました");
