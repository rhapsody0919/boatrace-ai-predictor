#!/usr/bin/env node
/**
 * モーター調子の一覧の2連率・3連率の見出しが、入れ替え後で切り詰めた行では「過去90日」と書かず「入れ替え後 M/D〜」と書くことを守る。
 *
 * 期間を使用開始日で切り詰めた（clipped_by_generation）基は、数えた走が90日分ではない。見出しの「過去90日」は実際の範囲と合わない
 * （AGENTS の落とし穴「札の呼び名と実際の範囲を合わせる」。docs/design/definition-unify/windows-inventory.md §9 Q1、オーナー 2026-11-29）。
 * 本物の部品を ja の訳で描いて見る（scripts/maintenance/verifyData/motor-tab-readability-render.js）。DB・通信なし。
 * 見出しの部品（MotorListHead）は列の全部を比べ、一覧（MotorConditionList）が見出しへ切り詰めと使用開始日を渡すことはモータ情報ごと描いて見る。
 */
import assert from "node:assert/strict";
import { drawMotor, drawPart, tJa } from "./verifyData/motor-tab-readability-render.js";

const LIST_ROW = new URL("../../src/components/analysis/MotorConditionListRow.jsx", import.meta.url).href;
const ths = (c) => [...c.querySelectorAll("thead th")].map((th) => th.textContent.trim());
const head = (props) =>
  drawPart(LIST_ROW, { firstMeet: false, showVenueRank: false, officialMode: false, hasPretest: false, showFirstPlaceRate: false,
    showFinalCount: false, showChampionshipCount: false, ...props }, ths, "MotorListHead");
const cols = (period) => ["枠番", "選手名", "機番", "公式2連率（節時点）?", `2連率（${period}）`, `3連率（${period}）`, "機力指数"];

// 1. 見出しの部品: 切り詰めたときは始まりの日、切り詰めていないときは選んだ期間、使用開始日が分からなければ前のまま
{
  assert.deepEqual(await head({ periodDays: 90, clippedByGeneration: true, generationStart: "2026-10-01" }), cols("入れ替え後 10/1〜"));
  assert.deepEqual(await head({ periodDays: 30, clippedByGeneration: true, generationStart: "2026-04-12" }), cols("入れ替え後 4/12〜"));
  assert.deepEqual(await head({ periodDays: 90, clippedByGeneration: false, generationStart: "2026-10-01" }), cols("過去90日"));
  assert.deepEqual(await head({ periodDays: 30, clippedByGeneration: false, generationStart: "2026-10-01" }), cols("直近1ヶ月"));
  assert.deepEqual(await head({ periodDays: 90, clippedByGeneration: true, generationStart: null }), cols("過去90日"));
}

// 2. 一覧ごと描いたとき: 切り詰めた行があれば見出しに始まりの日が出て、「過去90日」が残らない
const RACE = "2026-11-20-15-03";
const row = (boat, clipped) => ({
  race_id: RACE,
  boat_number: boat,
  motor_number: 10 + boat,
  rate_source: "recalc",
  motor_2rate: 40,
  motor_3rate: 60,
  sample_count: 20,
  power_index: 1,
  clipped_by_generation: clipped,
  race_count: null,
  first_place_count: null,
  final_count: null,
  championship_count: null,
});
const heads = (over) =>
  drawMotor({ selectedRace: RACE, generationStart: "2026-10-01", ...over }, (c) =>
    [...c.querySelectorAll(".motor-ranking-table thead th")].map((th) => th.textContent.trim()),
  );
{
  const got = await heads({ breakdown: [row(1, true), row(2, true)], periodDays: 90 });
  assert.ok(got.includes("2連率（入れ替え後 10/1〜）"), `2連率の見出し: ${got.join(" / ")}`);
  assert.ok(got.includes("3連率（入れ替え後 10/1〜）"), `3連率の見出し: ${got.join(" / ")}`);
  assert.ok(!got.some((h) => h.includes(tJa("analysis.motor.period90"))), `過去90日が残る: ${got.join(" / ")}`);
  const plain = await heads({ breakdown: [row(1, false)], periodDays: 90 });
  assert.ok(plain.includes("2連率（過去90日）"), plain.join(" / "));
}

console.log("OK: モーター調子の一覧の見出しは、入れ替え後で切り詰めた行では始まりの日を書く");
