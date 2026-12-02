#!/usr/bin/env node
/**
 * 選手が今回と同じ枠番で走ったレースの1着率（1着数/出走数）を「枠番1着率」と呼び、「枠番勝率」（勝率＝着順点の平均と紛れる）と書かないことを守る
 *
 * 定義の統一（E の追加、取りまとめ 2026-12-02）。一覧カードの出走表の行（dataTable.rowCourseRate）・列（table.wakuWinRate）・
 * 「?」（termHints.courseRate）と、分析ツールの説明。#4043 の「1号艇の1着率」と同じ線（docs/knowledge/glossary.md の勝率と1着率）。
 * 言葉は wording-editor の推しどおり（ja 枠番1着率・en Lane 1st-place rate・ko 번호 1착률・zh-TW 艇號第1名率）。値は変えない。
 * 4言語のファイル全体で旧称が無いことと、行・列の名前を見る。DB 接続は不要。
 * 使い方: node scripts/maintenance/verify-waku-first-rate-name.js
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
const OLD = { ja: "枠番勝率", en: "Lane win rate", ko: "번호 승률", "zh-TW": "艇號勝率" };
const NAME = { ja: "枠番1着率", en: "Lane 1st-place rate", ko: "번호 1착률", "zh-TW": "艇號第1名率" };

for (const [lang, file] of Object.entries(FILES)) {
  const raw = readFileSync(file, "utf8");
  const c = JSON.parse(raw);
  // en の「per-lane win rate」は別の機能（会場×グレードの艇番別）の言葉なので除く
  const oldRe = new RegExp(`(?<!per-)${OLD[lang]}`, "i");
  check(`${lang}: ファイル全体に旧称「${OLD[lang]}」が無い（大文字・小文字を問わず）`, !oldRe.test(raw));
  check(`${lang}: 列の名前は「${NAME[lang]}」`, c.table?.wakuWinRate === NAME[lang]);
  check(`${lang}: 行の名前は「${NAME[lang]}」で始まる`, (c.dataTable?.rowCourseRate ?? "").startsWith(NAME[lang]));
}
const ja = JSON.parse(readFileSync(FILES.ja, "utf8"));
check("ja: 行の名前は「枠番1着率（直近1年）」", ja.dataTable.rowCourseRate === "枠番1着率（直近1年）");
check("ja: 「?」は1着率で、1着数/出走数と書く", ja.termHints.courseRate.includes("1着率（1着数/出走数）"));
// 分析ツールの注記は期間（直近1年）を書き、内部の名前（racerStats）を出さない（ファン評価 #4072 の P2）
for (const [lang, file] of Object.entries(FILES)) {
  const note = JSON.parse(readFileSync(file, "utf8")).analysis?.raceCard?.note ?? "";
  check(`${lang}: 分析ツールの注記に内部の名前「racerStats」を出さない`, !note.includes("racerStats"));
}
check("ja: 分析ツールの注記は「直近1年」と書く", ja.analysis.raceCard.note.includes("直近1年"));

if (failures.length) {
  console.error(`\n失敗 ${failures.length}件`);
  process.exit(1);
}
console.log("\n全ての検証に成功しました");
