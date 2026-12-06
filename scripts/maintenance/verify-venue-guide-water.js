#!/usr/bin/env node
/**
 * 会場ガイド（en・ko・zh-TW）の水質の文が、公式の正本 VENUE_WATER_PROFILES（水質・干満差）と食い違わないこと（L 組9）。
 *
 * 水質の事実は ja の会場ページが VENUE_WATER_PROFILES、多言語の会場ガイドが自由文の facts.water と2か所に出る。
 * 文は残し（言語ごとの説明を足しているため）、種類（淡水・汽水・海水）と干満の有無の言い切りだけを正本と照らす。
 */
import assert from "node:assert/strict";
import { VENUE_WATER_PROFILES } from "../../src/data/venueWaterProfiles.js";
import { VENUE_GUIDES_EN } from "../../src/data/venueGuidesEn.js";
import { VENUE_GUIDES_KO } from "../../src/data/venueGuidesKo.js";
import { VENUE_GUIDES_ZH_TW } from "../../src/data/venueGuidesZhTw.js";

// 先に「汽水」を見る（zh-TW の「鹹淡水」は淡水・海水の字を含む）
const TYPE_WORDS = [
  ["brackish", [/brackish/i, /기수/, /汽水/, /鹹淡水/]],
  ["fresh", [/freshwater/i, /담수/, /淡水/]],
  ["sea", [/seawater/i, /해수/, /海水/]],
];
const NO_TIDE = [/no tidal/i, /조수 영향 (없음|차단)/, /조수 영향 없/, /不受潮汐/, /阻隔/, /tidal effect\)/i];
const TIDE = [/tidal/i, /조수/, /潮汐/, /潮差/, /潮位/];

function waterTypeOf(text) {
  for (const [type, words] of TYPE_WORDS) if (words.some((w) => w.test(text))) return type;
  return null;
}

/** 干満を言い切っていれば true・false、触れていなければ null */
function tidalClaimOf(text) {
  if (NO_TIDE.some((w) => w.test(text))) return false;
  if (TIDE.some((w) => w.test(text))) return true;
  return null;
}

// 照らし方そのものの確かめ（言い切りを読み違えると、食い違いを見逃す）
assert.equal(waterTypeOf("鹹淡水（湖水，海水與淡水混合）"), "brackish");
assert.equal(waterTypeOf("Seawater pool (gated — no tidal effect)"), "sea");
assert.equal(tidalClaimOf("Seawater pool (gated — no tidal effect)"), false);
assert.equal(tidalClaimOf("해수／조수 영향 있음"), true);
assert.equal(tidalClaimOf("담수풀"), null);

const problems = [];
const checked = {};
for (const [lang, guides] of [["en", VENUE_GUIDES_EN], ["ko", VENUE_GUIDES_KO], ["zh-TW", VENUE_GUIDES_ZH_TW]]) {
  assert.ok(Array.isArray(guides) && guides.length > 0, `${lang} の会場ガイドが読めない`);
  for (const g of guides) {
    const text = g.facts?.water;
    if (!text) continue;
    checked[lang] = (checked[lang] ?? 0) + 1;
    const truth = VENUE_WATER_PROFILES[g.code];
    assert.ok(truth, `${lang} ${g.code}: 正本に無い会場コード`);
    const type = waterTypeOf(text);
    if (type !== truth.waterType) problems.push(`${lang} ${g.code}: 水質「${text}」→ ${type}、正本は ${truth.waterType}`);
    const tidal = tidalClaimOf(text);
    if (tidal !== null && tidal !== truth.tidal) problems.push(`${lang} ${g.code}: 干満「${text}」→ ${tidal}、正本は ${truth.tidal}`);
  }
}
for (const lang of ["en", "ko", "zh-TW"]) assert.ok(checked[lang] > 0, `${lang} の水質の文が1件も無い`);
assert.deepEqual(problems, [], `会場ガイドの水質が正本と食い違う:\n${problems.join("\n")}`);
console.log(`verify-venue-guide-water: OK（${JSON.stringify(checked)}）`);
