#!/usr/bin/env node
/**
 * 思考アシストのモーター2連率（出走表の公式の値）には金枠を付けない（M 規則2、オーナー 2026-12-07、docs/design/gold-best-of-six/result.md）。
 * 効き目を確かめた全国勝率・展示タイムの金は今のまま。bestBoats（src/pure/predictionAssistScope.js）を呼んで見る。DB・ネット不要
 */
import { bestBoats } from "../../src/pure/predictionAssistScope.js";

const v = (xs) => xs.map((value, i) => ({ boat: i + 1, value }));
const errors = [];
const motor = [...bestBoats("motor_2", v([30.1, 45.6, 33, 28, 40, 35]))];
if (motor.length !== 0) errors.push(`モーター2連率に金が付いた: ${motor.join()}`);
const nat = [...bestBoats("nat_win", v([5.1, 6.4, 6.3, 4, 5, 5]))].join();
if (nat !== "2") errors.push(`全国勝率の金が変わった: ${nat}`);
const exh = [...bestBoats("exh_time", v([6.8, 6.75, 6.7, 6.9, 6.85, 6.77]))].join();
if (exh !== "3") errors.push(`展示タイムの金が変わった: ${exh}`);
if (errors.length > 0) {
  console.error(`❌ 思考アシストの金:\n${errors.join("\n")}`);
  process.exit(1);
}
console.log("✅ 思考アシストのモーター2連率（公式）に金を付けず、全国勝率・展示タイムの金は今のまま");
