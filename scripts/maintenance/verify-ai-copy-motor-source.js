#!/usr/bin/env node
/**
 * AI 用のコピーのモーター2連率の行は、値の出所で名前と注記を一緒に出し分ける（全艇が公式なら名前も注記も公式）ことを守る
 *
 * 定義の統一（docs/design/definition-unify/inventory.md §1.2 の1・§1.3、E-1 の続き）。データ出走表の行は #4103 で出し分けた。
 * AI 用のコピーは名前だけを変えると注記（aiCopy.note.motor「過去90日…当サイトで集計」）が残って食い違う（#4103 のファン評価の P2）ので、
 * 行に noteKey を持たせ、buildNotes が noteKey で注記を引く。値は変えない。DB 接続は不要。
 * 使い方: node scripts/maintenance/verify-ai-copy-motor-source.js
 */
import { register } from "node:module";

// 拡張子の無い import（vite の書き方）を読めるように、renderJsx の module hooks を登録する
register(new URL("../lib/renderJsx.js", import.meta.url));
const { buildMotorRow, buildWinRateRow } = await import(new URL("../../src/hooks/useAiCopyTextRows.js", import.meta.url).href);
const { buildNotes } = await import(new URL("../../src/utils/aiCopyText.js", import.meta.url).href);

const results = [];
const expect = (ok, label) => results.push([label, Boolean(ok)]);

const t = (key) => key;
const players = [1, 2, 3].map((n) => ({ number: n, motor2Rate: String(30 + n), winRate: "6.00", grade: "A1" }));
const officialRow = (n, rate) => ({ boat_number: n, rate_source: "official", motor_2rate: rate, official_2rate: rate });
const ownRow = (n, rate, samples) => ({ boat_number: n, rate_source: "recalc", motor_2rate: rate, official_2rate: 30 + n, sample_count: samples });

const motorOf = (motor) => buildMotorRow(t, { players, analysis: { motor } });
const notesOf = (motor) => buildNotes(t, [buildWinRateRow(t, players, { rows: new Map() }), motorOf(motor)]);

// 終わったレース（全艇が公式の値）
const past = motorOf([officialRow(1, 31), officialRow(2, 45.5), officialRow(3, 33)]);
expect(past.label === "dataTable.rowMotorOfficial", "全艇が公式: 名前は公式（rowMotorOfficial）");
expect(past.key === "motor", "全艇が公式: 行の key は motor のまま（表と同じ）");
expect(past.values[1] === "45.5%", "全艇が公式: 値は今までどおり");
const pastNotes = notesOf([officialRow(1, 31), officialRow(2, 45.5), officialRow(3, 33)]);
expect(pastNotes.includes("- dataTable.rowMotorOfficial: aiCopy.note.motorOfficial"), "全艇が公式: 注記も公式の文（名前と同じ行）");
expect(!pastNotes.includes("aiCopy.note.motor\n") && !/aiCopy\.note\.motor$/m.test(pastNotes), "全艇が公式: 自社の注記（過去90日）を出さない");

// 当日のレース（自社の値がある）
const today = [ownRow(1, 52.1, 20), ownRow(2, 33, 0), ownRow(3, 40, 12)];
expect(motorOf(today).label === "dataTable.rowMotor", "自社の値あり: 名前は過去90日（rowMotor）");
// 全艇が自社の値の見本（旧は today を使っていたが、today は艇2が窓の走0で公式の値になる混在だった）
const allOwn = [ownRow(1, 52.1, 20), ownRow(2, 33, 5), ownRow(3, 40, 12)];
expect(notesOf(allOwn).includes("- dataTable.rowMotor: aiCopy.note.motor\n"), "自社の値あり: 注記は自社の文");

// 混在（today: 艇1・3は自社、艇2は窓の走が0で公式の値）: 艇ごとに印を付け、注記も混在の文にする（#4108 のファン評価の P2）
const mixedRow = motorOf(today);
expect(mixedRow.noteKey === "motorMixed", "混在: 注記は混在の文（motorMixed）");
expect(mixedRow.values[1].endsWith("aiCopy.motorOfficialMark"), "混在: 公式の値の艇に「公式」の印を付ける");
expect(!mixedRow.values[0].includes("aiCopy.motorOfficialMark") && !mixedRow.values[2].includes("aiCopy.motorOfficialMark"), "混在: 自社の値の艇には印を付けない");
expect(notesOf(today).includes("- dataTable.rowMotor: aiCopy.note.motorMixed"), "混在: 注記の行は混在の文を引く");
expect(!motorOf(allOwn).values.some((v) => v.includes("aiCopy.motorOfficialMark")), "全艇が自社: 印を付けない");

// ほかの行の注記は key で引くまま
expect(notesOf(today).includes("- dataTable.rowWinRate: aiCopy.note.winRate"), "ほかの行の注記は今までどおり key で引く");

results.forEach(([label, ok]) => console.log(`${ok ? "OK  " : "FAIL"} ${label}`));
const failed = results.filter(([, ok]) => !ok).length;
if (failed) {
  console.error(`\n失敗 ${failed}件`);
  process.exit(1);
}
console.log("\n全ての検証に成功しました");
