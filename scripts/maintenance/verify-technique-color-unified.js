/**
 * 超展開データの勝ち手の帯と、選手別決まり手のグラフで、同じ決まり手が同じ色になることを守る
 * （オーナー 2026-12-16「超展開と選手別決まり手のグラフの色を揃えられないの」）。
 */
import assert from "node:assert/strict";
import { attackTechniqueColor as attackTechColor, techniqueColor } from "../../src/utils/techniqueColors.js";

const PAIRS = [
  ["makuri", "まくり"],
  ["makurizashi", "まくり差し"],
  ["sashi", "差し"],
];
for (const [key, name] of PAIRS) {
  assert.equal(attackTechColor(key), techniqueColor(name), `${name} の色が揃っていない`);
}
assert.equal(new Set(PAIRS.map(([k]) => attackTechColor(k))).size, 3, "3つの決まり手が別の色");
console.log("verify-technique-color-unified: OK");
