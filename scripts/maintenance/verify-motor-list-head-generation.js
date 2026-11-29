#!/usr/bin/env node
/**
 * モーター調子の一覧の2連率・3連率の見出しが、入れ替え後で切り詰めた行では「過去90日」と書かず「入れ替え後 M/D〜」と書くことを守る。
 *
 * 期間を使用開始日で切り詰めた（clipped_by_generation）基は、数えた走が90日分ではない。見出しの「過去90日」は実際の範囲と合わない
 * （AGENTS の落とし穴「札の呼び名と実際の範囲を合わせる」。docs/design/definition-unify/windows-inventory.md §9 Q1、オーナー 2026-11-29）。
 * 本物の部品を ja の訳で描いて見る（scripts/maintenance/verifyData/motor-tab-readability-render.js）。DB・通信なし。
 */
import assert from "node:assert/strict";
import { drawMotor, tJa } from "./verifyData/motor-tab-readability-render.js";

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

// 1. 切り詰めた行があるとき: 始まりの日を書き、「過去90日」と書かない
{
  const got = await heads({ breakdown: [row(1, true), row(2, true)], periodDays: 90 });
  assert.ok(got.includes("2連率（入れ替え後 10/1〜）"), `2連率の見出し: ${got.join(" / ")}`);
  assert.ok(got.includes("3連率（入れ替え後 10/1〜）"), `3連率の見出し: ${got.join(" / ")}`);
  assert.ok(!got.some((h) => h.includes(tJa("analysis.motor.period90"))), `過去90日が残る: ${got.join(" / ")}`);
}

// 2. 切り詰めていないとき: 前のまま（選んだ期間）
{
  const got90 = await heads({ breakdown: [row(1, false)], periodDays: 90 });
  assert.ok(got90.includes("2連率（過去90日）"), got90.join(" / "));
  const got30 = await heads({ breakdown: [row(1, false)], periodDays: 30 });
  assert.ok(got30.includes("2連率（直近1ヶ月）"), got30.join(" / "));
}

// 3. 使用開始日が分からないときは日付の無い見出しを作らない（前のまま）
{
  const got = await heads({ breakdown: [row(1, true)], periodDays: 90, generationStart: null });
  assert.ok(got.includes("2連率（過去90日）"), got.join(" / "));
}

console.log("OK: モーター調子の一覧の見出しは、入れ替え後で切り詰めた行では始まりの日を書く");
