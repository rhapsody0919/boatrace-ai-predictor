#!/usr/bin/env node
/**
 * 会場ページの進入コース別の表の「?」（termHints.venueCourseBar）が、全国はこの会場を含む全24会場の値で、1コースの緑・赤はこの会場を除いた全国と比べると書くことを守る
 *
 * 定義の統一（docs/design/definition-unify/inventory.md §3.2 の2・§3.3・§7 の4 の後半、E-4b2）。全国の列の値は24会場の和
 * （src/data/venueSummaryStats.js の national.races 55,604 は24会場の races の和）だが、1コースの判定は会場を除く全国との z
 * （docs/reference/venue-summary-stats.md「全国との比較」）。表の見出しには既にこの「?」があるので、2つ目は置かずに文に足した。
 * 4言語で、足した2つの句がその「?」の文にあり、ファイル全体で1回だけ（ほかの所に同じ説明を写していない）ことを見る。
 * DB 接続は不要。使い方: node scripts/maintenance/verify-venue-course-bar-national.js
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
const PHRASES = {
  ja: ["この会場を含む全24会場の同じ期間の値です", "この会場を除いた全国と比べています"],
  en: ["including this one", "excluding this venue"],
  ko: ["이 경정장을 포함한 전체 24개 경정장의 같은 기간의 값", "이 경정장을 뺀 전국과 비교합니다"],
  "zh-TW": ["包含本賽場在內全24賽場同一期間的數值", "排除本賽場後的全國比較"],
};

for (const [lang, file] of Object.entries(FILES)) {
  const raw = readFileSync(file, "utf8");
  const hint = JSON.parse(raw).termHints?.venueCourseBar ?? "";
  const [includes, excludes] = PHRASES[lang];
  check(`${lang}: 全国はこの会場を含む24会場と書く`, hint.includes(includes));
  check(`${lang}: 1コースの判定はこの会場を除いた全国と比べると書く`, hint.includes(excludes));
  for (const p of PHRASES[lang]) {
    check(`${lang}: 「${p}」はファイル全体で1回だけ（venueCourseBar の中）`, raw.split(p).length - 1 === 1);
  }
}

if (failures.length) {
  console.error(`\n失敗 ${failures.length}件`);
  process.exit(1);
}
console.log("\n全ての検証に成功しました");
