#!/usr/bin/env node
/**
 * 基本情報タブの「前期」は、レースの日の属する期の1つ前の算出期（5/1〜10/31・11/1〜4/30）の走だけを数えることを守る
 *
 * 設計: docs/design/period-units/spec.md（オーナー 2026-12-22、チップは「公式（過去6か月）・今期・前期」）。
 * 区切りは公式の級別審査の期間（用語辞典「級別審査」）。境目の日（4/30→5/1・10/31→11/1・年またぎ）と、
 * 基準の日を JST で取ること（BOA-469 と同じ）を見る。DB 接続は不要。
 * 使い方: node scripts/maintenance/verify-period-units-prev-term.js
 */
import assert from "node:assert/strict";
import {
  previousTermRange,
  currentTermStart,
  filterRecords,
  PERIODS,
} from "../../src/pure/basicInfoStats.js";

let failed = 0;
const check = (name, actual, expected) => {
  try {
    assert.deepEqual(actual, expected);
    console.log(`OK   ${name}`);
  } catch {
    failed += 1;
    console.error(`NG   ${name}\n     実際: ${JSON.stringify(actual)}\n     期待: ${JSON.stringify(expected)}`);
  }
};

// --- 前期の範囲（基準の日がどの期にあるかで、1つ前の期が決まる）
check("12/22（後期の途中）の前期は 5/1〜10/31", previousTermRange("2026-12-22"), { from: "2026-05-01", to: "2026-10-31" });
check("11/1（後期の初日）の前期は 5/1〜10/31", previousTermRange("2026-11-01"), { from: "2026-05-01", to: "2026-10-31" });
check("10/31（前期の最終日）の前期は前年 11/1〜4/30", previousTermRange("2026-10-31"), { from: "2025-11-01", to: "2026-04-30" });
check("5/1（前期の初日）の前期は前年 11/1〜4/30", previousTermRange("2026-05-01"), { from: "2025-11-01", to: "2026-04-30" });
check("4/30（後期の最終日）の前期は前年 5/1〜10/31", previousTermRange("2026-04-30"), { from: "2025-05-01", to: "2025-10-31" });
check("1/5（年をまたいだ後期）の前期は前年 5/1〜10/31", previousTermRange("2027-01-05"), { from: "2026-05-01", to: "2026-10-31" });
// 期はレースの日で決まる（RaceBasicInfoTab の periodAnchor）。今日 12/22 のレースなら今期は 11/1〜（今期の注記の始まり）
check("12/22 のレースの今期は 11/1 から", currentTermStart("2026-12-22"), "2026-11-01");
check("日付でない値は null", previousTermRange(""), null);

// --- チップの並び
check("チップは 公式・今期・前期", PERIODS, ["official", "term", "prevTerm"]);

// --- filterRecords の prevTerm は前期の両端を含み、外を落とす
const rec = (date) => ({ raceId: `${date}-04-01`, date, venueCode: 4, boatNumber: 1, raceGrade: "ippan" });
const dates = ["2026-04-30", "2026-05-01", "2026-10-31", "2026-11-01", "2026-12-21"];
const at = (iso) => ({ venueCode: 4, scope: "national", grade: "all", period: "prevTerm", now: new Date(iso) });
check(
  "12/22 のレース: 前期は 5/1〜10/31 の走だけ",
  filterRecords(dates.map(rec), at("2026-12-22T12:00:00+09:00")).map((r) => r.date),
  ["2026-05-01", "2026-10-31"],
);
check(
  "今期は 11/1 以降の走だけ（前期と重ならない）",
  filterRecords(dates.map(rec), { ...at("2026-12-22T12:00:00+09:00"), period: "term" }).map((r) => r.date),
  ["2026-11-01", "2026-12-21"],
);
// JST 11/1 の 0〜9時は UTC では 10/31。基準を UTC で取ると前期が1つ古くなる
check(
  "JST 11/1 の早朝（UTC は 10/31）でも、前期は 5/1〜10/31",
  filterRecords(dates.map(rec), at("2026-11-01T03:00:00+09:00")).map((r) => r.date),
  ["2026-05-01", "2026-10-31"],
);

if (failed > 0) {
  console.error(`\nverify-period-units-prev-term: ${failed} 件が NG`);
  process.exit(1);
}
console.log("\nverify-period-units-prev-term: OK");
