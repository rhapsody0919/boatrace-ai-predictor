#!/usr/bin/env node
/**
 * 選手が今回と同じ枠番で走ったレースの1着率（1着数/出走数）を「艇番1着率」と呼び（2026-12-03 オーナー決定: 枠番→艇番）、「枠番勝率」（勝率＝着順点の平均と紛れる）と書かないことを守る
 *
 * 定義の統一（E の追加、取りまとめ 2026-12-02）。一覧カードの出走表の行（dataTable.rowCourseRate）・列（table.wakuWinRate）・
 * 「?」（termHints.courseRate）と、分析ツールの説明。#4043 の「1号艇の1着率」と同じ線（docs/knowledge/glossary.md の勝率と1着率）。
 * 言葉は wording-editor の推しどおり（ja 艇番1着率・en Boat # 1st-place rate・ko 번호 1착률・zh-TW 艇號第1名率）。値は変えない。
 * 4言語のファイル全体で旧称が無いことと、行・列の名前を見る。DB 接続は不要。
 * 使い方: node scripts/maintenance/verify-waku-first-rate-name.js
 */
import { readFileSync } from "node:fs";

// 言語ごと: 訳のファイル（固定の文字列。guard-weakening が読み先を見つけられるように）・旧称・新しい名前
const LANGS = [
  ["ja", new URL("../../src/locales/ja/common.json", import.meta.url), "枠番勝率", "艇番1着率"],
  ["en", new URL("../../src/locales/en/common.json", import.meta.url), "Lane win rate", "Boat # 1st-place rate"],
  ["ko", new URL("../../src/locales/ko/common.json", import.meta.url), "번호 승률", "번호 1착률"],
  ["zh-TW", new URL("../../src/locales/zh-TW/common.json", import.meta.url), "艇號勝率", "艇號第1名率"],
];

const bad = [];
const expect = (ok, label) => {
  console.log(ok ? `OK   ${label}` : `FAIL ${label}`);
  if (!ok) bad.push(label);
};

let ja = null;
for (const [lang, file, oldName, name] of LANGS) {
  const raw = readFileSync(file, "utf8");
  const c = JSON.parse(raw);
  if (lang === "ja") ja = c;
  // en の「per-lane win rate」は別の機能（会場×グレードの艇番別）の言葉なので除く
  expect(!new RegExp(`(?<!per-)${oldName}`, "i").test(raw), `${lang}: ファイル全体に旧称「${oldName}」が無い（大文字・小文字を問わず）`);
  expect(c.table?.wakuWinRate === name, `${lang}: 列の名前は「${name}」`);
  expect((c.dataTable?.rowCourseRate ?? "").startsWith(name), `${lang}: 行の名前は「${name}」で始まる`);
  // 分析ツールの注記は内部の名前（racerStats）を出さない（ファン評価 #4072 の P2）
  expect(!(c.analysis?.raceCard?.note ?? "").includes("racerStats"), `${lang}: 分析ツールの注記に内部の名前「racerStats」を出さない`);
}
expect(ja.dataTable.rowCourseRate === "艇番1着率（直近1年）", "ja: 行の名前は「艇番1着率（直近1年）」");
expect(ja.termHints.courseRate.includes("1着率（1着数/出走数）"), "ja: 「?」は1着率で、1着数/出走数と書く");
expect(ja.analysis.raceCard.note.includes("直近1年"), "ja: 分析ツールの注記は「直近1年」と書く");

if (bad.length) {
  console.error(`\n失敗 ${bad.length}件`);
  process.exit(1);
}
console.log("\n全ての検証に成功しました");
