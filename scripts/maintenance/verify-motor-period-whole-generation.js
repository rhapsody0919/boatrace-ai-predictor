#!/usr/bin/env node
/**
 * モーター調子（分析ツール・レース詳細のモータ情報）に「過去90日／直近1ヶ月」の切り替えが無く、期間が入れ替えから全部（null）であることを守る。
 *
 * オーナー 2026-11-29（docs/design/definition-unify/windows-inventory.md §9 Q1・Q3）: 自社のモーター2連率・3連率・機力指数は入れ替えから
 * 前のレースまで全部を数え、期間の切り替えは外す。本物の部品と hook を ja の訳で描いて見る（verifyData/motor-tab-readability-render.js）。
 * DB・通信なし。
 */
import assert from "node:assert/strict";
import { drawPart, motorState, tJa } from "./verifyData/motor-tab-readability-render.js";
import { renderJsx } from "../lib/renderJsx.js";

// 製品のファイルは verify からの相対で書く（guard-weakening が辿る）
const CONTROLS = new URL("../../src/components/analysis/MotorConditionControls.jsx", import.meta.url).href;
const LOAD = new URL("../../src/components/analysis/motorConditionLoad.js", import.meta.url).href;
const VIEW = new URL("../../src/components/analysis/motorConditionView.jsx", import.meta.url).href;
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const RACE = `${today}-15-03`;

// 1. 期間の state は null で、切り替える口（setPeriodDays）を出さない
{
  await drawPart(CONTROLS, { m: motorState(), v: {} }, () => null, "PeriodControls");
  const [{ createElement }, { useMotorStates }] = await Promise.all([
    import("react"),
    import(LOAD),
  ]);
  let state = null;
  function Probe() {
    state = useMotorStates(null);
    return null;
  }
  const view = await renderJsx(new URL(import.meta.resolve("react-router-dom")), { children: createElement(Probe) }, { exportName: "MemoryRouter" });
  await view.unmount();
  assert.equal(state.periodDays, null, "periodDays は null（入れ替えから全部）");
  assert.equal("setPeriodDays" in state, false, "期間を切り替える口が残っている");
}

// 2. 当日のレース・入れ替えから30日を過ぎた会場（前は切り替えを出していた条件）でも、切り替えのボタンを出さない
{
  // useMotorView は hook を使わない関数（名前だけ use で始まる）なので、別名で呼ぶ
  const { useMotorView: motorViewOf } = await import(VIEW);
  const breakdown = [1, 2].map((boat) => ({
    race_id: RACE, boat_number: boat, motor_number: 10 + boat, rate_source: "recalc",
    motor_2rate: 40, motor_3rate: 60, sample_count: 120, power_index: 1, clipped_by_generation: true,
  }));
  const m = motorState({ breakdown, selectedRace: RACE, generationStart: "2026-04-12", periodDays: null });
  const v = motorViewOf(m);
  assert.equal(v.showPeriodToggle, true, "前提: 前は切り替えを出す条件（当日のレース）");
  const got = await drawPart(
    CONTROLS,
    { m, v },
    (c) => ({
      toggle: c.querySelectorAll(".period-toggle, .period-toggle-btn").length,
      text: c.textContent,
    }),
    "PeriodControls",
  );
  assert.equal(got.toggle, 0, "期間の切り替えのボタンが残っている");
  assert.ok(!got.text.includes(tJa("analysis.motor.period90")), `過去90日の字が残る: ${got.text}`);
  assert.ok(!got.text.includes(tJa("analysis.motor.period30")), `直近1ヶ月の字が残る: ${got.text}`);
  assert.ok(got.text.includes("2026/4/12"), `使用開始日の行が無い: ${got.text}`);
}

// 3. 表の下の注記は「選択中の期間」と書かない（選べる期間はもう無い）
for (const lang of ["ja", "en", "zh-TW", "ko"]) {
  const { default: dict } = await import(`../../src/locales/${lang}/common.json`, { with: { type: "json" } });
  const note = dict.analysis.motor.officialSourceNote;
  assert.ok(!/選択中の期間|selected period|所選期間|선택한 기간/.test(note), `${lang}: ${note}`);
}

console.log("OK: モーター調子の期間は入れ替えから全部で、切り替えを出さない");
