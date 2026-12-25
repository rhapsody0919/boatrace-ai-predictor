// Bファイル（番組表）の出走表で、2連率 100.00 の艇のモーター・ボート番号と率をくっつけて読まないこと
// 実行: node scripts/maintenance/verify-kb-b-entry-rate.js
// 行は固定幅（番号3桁＋率6桁）。行は公式の番組表の実物と、その率や番号を差し替えた物。
import assert from "node:assert/strict";
import { parseBText } from "../lib/kbFileParserB.js";

// [何の場合か, 出走表の行, [モーター番号, モーター2連率, ボート番号, ボート2連率]]
const CASES = [
  [
    "ボート100.00（番号2桁）",
    "1 5035櫻井　優27埼玉52B1 4.69 25.00 3.33  5.56 68 75.00 66100.00 2            8",
    [68, 75, 66, 100],
  ],
  [
    "モーター100.00（番号2桁）、ボート0.00",
    "4 4201佐竹友樹42埼玉54B1 4.45 27.37 5.05 29.27 33100.00 69  0.00 13             ",
    [33, 100, 69, 0],
  ],
  [
    "ボート100.00（番号1桁）",
    "2 4471新田泰章39広島53A1 6.36 45.32 6.48 51.72 21 30.61  2100.00 212623         ",
    [21, 30.61, 2, 100],
  ],
  [
    "モーター100.00（番号1桁）",
    "2 4637中田友也36埼玉57A2 5.40 36.76 5.86 37.29  8100.00 15 28.57                ",
    [8, 100, 15, 28.57],
  ],
  [
    "モーター・ボートとも100.00（番号3桁と2桁）",
    "3 4276鈴木勝博42愛知54A2 6.79 54.93 0.00  0.00117100.00 10100.00 1 1615      11",
    [117, 100, 10, 100],
  ],
  [
    "99.99",
    "3 4276鈴木勝博42愛知54A2 6.79 54.93 0.00  0.00 60 99.99147 99.99 1 1615      11",
    [60, 99.99, 147, 99.99],
  ],
  [
    "0.00（番号3桁のボート）",
    "1 4524深谷知博36静岡53A1 6.75 40.00 6.96 44.44 17  0.00125  0.00 22213       10",
    [17, 0, 125, 0],
  ],
  [
    "普通の値（番号1桁と3桁）",
    "5 3784中島友和48佐賀53B1 4.36 23.75 4.62 10.34  5 55.56116 44.44 225          7",
    [5, 55.56, 116, 44.44],
  ],
  [
    "当地2連率100.00の後ろに番号3桁",
    "2 4947間庭菜摘32福岡49B1 4.76 20.0010.00100.00141 41.67 65 55.56 332          8",
    [141, 41.67, 65, 55.56],
  ],
];

const RACE_HEADER =
  "　１Ｒ  予選　　　　          Ｈ１８００ｍ  電話投票締切予定１５：１７";
const failures = [];
for (const [label, line, expected] of CASES) {
  const text = ["22BBGN", RACE_HEADER, line, "22BEND"].join("\r\n");
  const entry = parseBText(text).venues[0]?.races[0]?.entries[0];
  const actual = entry
    ? [entry.motor_number, entry.motor_2rate, entry.boat_id, entry.boat_2rate]
    : "行が読めない";
  try {
    assert.deepEqual(actual, expected);
    console.log(`ok   ${label}`);
  } catch (error) {
    if (!(error instanceof assert.AssertionError)) throw error;
    failures.push(label);
    console.error(
      `FAIL ${label}: 期待 ${JSON.stringify(expected)} 実際 ${JSON.stringify(actual)}`,
    );
  }
}
if (failures.length > 0) {
  console.error(`${failures.length}/${CASES.length} 件が失敗`);
  process.exit(1);
}
console.log(`すべて成功（${CASES.length} 件）`);
