#!/usr/bin/env node
/**
 * /ai-prediction の固定の節の材料（src/pure/aiPredictionPage.js）が、出典の値と合うことを守る。
 * 公開前の検証の件数・割合（5号艇 5,487件中3,985件、6号艇 5,599件中3,819件）、回収の表（単勝6つ・3連単2つ、どれも100%未満）、
 * title に「回収率」「的中率」を入れない（2026-12-14 オーナー決定）、避ける語が文に無いこと。
 * DB・ネットワークは使わない（関数を直に呼ぶ）。
 */
import assert from "node:assert/strict";
import {
  AI_PREDICTION_TITLE,
  AI_PREDICTION_DESCRIPTION,
  AI_PREDICTION_AVOID,
  AI_PREDICTION_ROI,
  backtestRows,
} from "../../src/pure/aiPredictionPage.js";

const rows = backtestRows();
const total = (boat) => rows.find((r) => r.boat === boat && r.total);
assert.equal(total(5).n, 5487, "5号艇の件数");
assert.equal(total(5).hit, 3985, "5号艇の3着以内");
assert.equal(total(5).rate, 73);
assert.equal(total(6).n, 5599, "6号艇の件数");
assert.equal(total(6).hit, 3819, "6号艇の3着以内");
assert.equal(total(6).rate, 68);
assert.equal(rows.length, 8, "艇ごとに3帯と合計");

const roi = AI_PREDICTION_ROI;
assert.equal(roi.win.length, 6, "単勝は1〜6号艇");
for (const v of [...roi.win, roi.trifectaWith56, roi.trifectaWithout56]) {
  assert.ok(v < 100, `回収が100%未満でない: ${v}`);
}
assert.equal(roi.races, 261342);
assert.ok(roi.period.startsWith("2019"), "回収の期間は2019年4月から（stat-findings の2020は誤り）");

for (const word of ["回収率", "的中率"]) {
  assert.ok(!AI_PREDICTION_TITLE.includes(word), `title に「${word}」を入れない`);
}
for (const text of [AI_PREDICTION_TITLE, AI_PREDICTION_DESCRIPTION]) {
  for (const w of AI_PREDICTION_AVOID) assert.ok(!text.includes(w), `避ける語「${w}」が title・description にある`);
}
assert.ok(AI_PREDICTION_DESCRIPTION.includes("測っていません"), "description で未測定を先に言う");

console.log("verify-ai-prediction-page: ok");
