#!/usr/bin/env node
/**
 * 思考アシストの展示ST・オリジナル展示の直線・半周ラップには金枠を付けない（M 規則2、オーナー 2026-12-09、docs/design/gold-best-of-six/in-db-result.md）。
 * 効き目を確かめたオリジナル展示の一周・まわり足、展示タイムの金は今のまま。bestBoats（src/pure/predictionAssistScope.js）を呼んで見る。DB・ネット不要
 */
import { bestBoats } from "../../src/pure/predictionAssistScope.js";

const v = (xs) => xs.map((value, i) => ({ boat: i + 1, value }));
const errors = [];
const none = (metric, xs) => {
  const got = [...bestBoats(metric, v(xs))];
  if (got.length !== 0) errors.push(`${metric} に金が付いた: ${got.join()}`);
};
const keep = (metric, xs, want) => {
  const got = [...bestBoats(metric, v(xs))].join();
  if (got !== want) errors.push(`${metric} の金が変わった: ${got}（期待 ${want}）`);
};
none("exh_st", [0.12, 0.05, 0.1, 0.2, 0.15, 0.18]);
none("ox_straight", [6.9, 6.8, 6.75, 7, 6.95, 6.85]);
none("ox_half_lap", [11.2, 11.1, 11.4, 11.3, 11, 11.5]);
keep("ox_lap", [36.4, 37.2, 37.5, 37, 36.6, 37.4], "1");
keep("ox_turn", [5.8, 5.63, 5.97, 5.73, 6.03, 5.73], "2");
keep("exh_time", [6.8, 6.75, 6.7, 6.9, 6.85, 6.77], "3");
if (errors.length > 0) {
  console.error(`❌ 思考アシストの金:\n${errors.join("\n")}`);
  process.exit(1);
}
console.log("✅ 思考アシストの展示ST・直線・半周ラップに金を付けず、一周・まわり足・展示タイムの金は今のまま");
