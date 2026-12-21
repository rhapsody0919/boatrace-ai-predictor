#!/usr/bin/env node
/**
 * 金の枠（6艇の最良）は、効き目を確かめた指標と、まだ測れていない指標にだけ付け、確かめて退けた指標には付けない（M 規則2、オーナー 2026-12-07）。
 * 比べる指標の定義の compare.gold（verified・rejected・unmeasured）を、bestOfIndicator が見て rejected の指標に最良を返さない。
 * 根拠は docs/design/gold-best-of-six/result.md（K・B ファイルの19指標の検証）と in-db-result.md（本番で測った16指標）。DB・ネット不要
 */
import { INDICATORS, bestOfIndicator, getIndicator } from "../../src/pure/indicatorRegistry.js";

const errors = [];
const STATUSES = new Set(["verified", "rejected", "unmeasured"]);

// 1. 根拠の欄があれば値は3つのどれか
for (const def of INDICATORS) {
  if (!def.compare?.direction || def.compare.gold === undefined) continue;
  if (!STATUSES.has(def.compare.gold)) {
    errors.push(`${def.id}: compare.gold の値が違う（${def.compare.gold}）`);
  }
}

// 2. 検証で付ける・外すと決めた指標（result.md・in-db-result.md）
const EXPECTED = {
  "racer.winRate.official": "verified",
  "racer.localWinRate.official": "verified",
  "racer.twoRate.official": "verified",
  "motor.twoRate.last90d": "verified",
  "racer.avgSt.last30": "verified",
  "boat.exhibitionTime.today": "verified",
  "racer.avgSt.official": "verified",
  "racer.exStGap.past": "verified",
  "boat.exhibitionSt.today": "rejected",
};
for (const [id, status] of Object.entries(EXPECTED)) {
  const def = getIndicator(id);
  if (!def) errors.push(`${id}: 定義が無い`);
  else if (def.compare?.gold !== status) errors.push(`${id}: ${status} のはずが ${def.compare?.gold}`);
}

// 3. bestOfIndicator の振る舞い: 差のある6艇で、rejected は空、それ以外は最良を返す（rejected の振る舞いは作った定義でも見る）
const probe = { id: "probe", compare: { direction: "max", digits: 1, gold: "rejected" } };
const probeValues = new Map([[1, { value: 1 }], [2, { value: 2 }]]);
if (bestOfIndicator(probe, probeValues).size !== 0) errors.push("rejected の定義に最良を返した");
if (bestOfIndicator({ ...probe, compare: { ...probe.compare, gold: "verified" } }, probeValues).size !== 1) errors.push("verified の定義に最良を返さない");
const values = new Map([1, 2, 3, 4, 5, 6].map((b) => [b, { value: b * 10, hidden: false }]));
for (const def of INDICATORS) {
  if (!def.compare?.direction) continue;
  const best = bestOfIndicator(def, values);
  const want = def.compare.gold === "rejected" ? [] : [def.compare.direction === "max" ? 6 : 1];
  if (JSON.stringify([...best]) !== JSON.stringify(want)) {
    errors.push(`${def.id}（${def.compare.gold}）: 最良が ${JSON.stringify([...best])}、期待 ${JSON.stringify(want)}`);
  }
}

if (errors.length > 0) {
  console.error(`❌ 金の枠の根拠（${errors.length}件）:\n${errors.join("\n")}`);
  process.exit(1);
}
console.log("✅ 金の根拠の欄は正しい値で、退けた指標には金を付けない");
