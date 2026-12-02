#!/usr/bin/env node
/**
 * モーター2連率の値ごとに出所（自社の過去90日／公式の節の時点）を返し、公式の値には公式の定義（名前・「?」）があることを守る
 *
 * 定義の統一（docs/design/definition-unify/inventory.md §1.2 の1・§1.3・§7 の1、前半）。値と名前を同じ所から出すための土台で、
 * 画面（データ出走表の行・AI 用のコピー）はまだ使わない（後半の PR で名前を出し分ける）。値そのものは変えない。DB 接続は不要。
 * 使い方: node scripts/maintenance/verify-motor-rate-source.js
 */
import { readFileSync } from "node:fs";
import { getIndicator } from "../../src/pure/indicatorRegistry.js";
import { allMotorOfficial, motorRateSource } from "../../src/pure/indicatorMotor.js";

const failures = [];
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures.push(label);
};

// 出所: 自社は当日以降の行で窓の走が1以上のときだけ
check("当日の行・窓の走あり → 自社", motorRateSource({ rate_source: "recalc", sample_count: 12 }) === "own");
check("当日の行・窓の走0（公式の値に差し替え済み）→ 公式", motorRateSource({ rate_source: "recalc", sample_count: 0 }) === "official");
check("当日の行・走数が分からない → 公式", motorRateSource({ rate_source: "recalc", sample_count: null }) === "official");
check("終わったレースの行 → 公式", motorRateSource({ rate_source: "official" }) === "official");
check("行が無い（取れない）→ 公式", motorRateSource(undefined) === "official");

// select は値を今までどおりにし、出所を足す
const own = getIndicator("motor.twoRate.last90d");
const players = [1, 2, 3].map((n) => ({ number: n, motor2Rate: String(30 + n) }));
const values = own.select({
  players,
  analysis: {
    motor: [
      { boat_number: 1, rate_source: "recalc", sample_count: 20, motor_2rate: 52.1 },
      { boat_number: 2, rate_source: "recalc", sample_count: 0, motor_2rate: 32 },
    ],
  },
});
check("値は今までどおり（自社の値）", values.get(1).value === 52.1 && values.get(1).source === "own");
check("値は今までどおり（差し替え済みの公式の値）", values.get(2).value === 32 && values.get(2).source === "official");
check("値は今までどおり（行が無い艇は出走表の公式の値）", values.get(3).value === 33 && values.get(3).source === "official");
check("自社の値が1艇でもあれば全艇公式ではない", allMotorOfficial(values) === false);
const past = own.select({ players, analysis: { motor: [] } });
check("全艇が公式の値なら全艇公式", allMotorOfficial(past) === true);
check("値が1つも無ければ全艇公式としない", allMotorOfficial(own.select({ players: [{ number: 1, motor2Rate: null }], analysis: null })) === false);

// 公式の定義（名前・「?」）と訳
const official = getIndicator("motor.twoRate.official");
check("公式の定義がある（kind official・F-041）", official?.kind === "official" && official?.family === "F-041");
check("公式の定義の名前は dataTable.rowMotorOfficial、「?」は motorOfficial", official?.text.label === "dataTable.rowMotorOfficial" && official?.text.hint === "motorOfficial");
check("公式の定義の値は自社の定義と同じ select", official?.select === own.select);
// 読み先は固定の文字列で書く（guard-weakening が読み先を見つけられるように）
const FILES = {
  ja: new URL("../../src/locales/ja/common.json", import.meta.url),
  en: new URL("../../src/locales/en/common.json", import.meta.url),
  ko: new URL("../../src/locales/ko/common.json", import.meta.url),
  "zh-TW": new URL("../../src/locales/zh-TW/common.json", import.meta.url),
};
for (const [lang, file] of Object.entries(FILES)) {
  const c = JSON.parse(readFileSync(file, "utf8"));
  check(`${lang}: 名前と「?」の訳がある`, Boolean(c.dataTable?.rowMotorOfficial) && Boolean(c.termHints?.motorOfficial));
}
const ja = JSON.parse(readFileSync(FILES.ja, "utf8"));
check("ja の名前は龍神ソナーと同じ「モーター2連率（公式・節の時点）」", ja.dataTable.rowMotorOfficial === "モーター2連率（公式・節の時点）");

if (failures.length) {
  console.error(`\n失敗 ${failures.length}件`);
  process.exit(1);
}
console.log("\n全ての検証に成功しました");
