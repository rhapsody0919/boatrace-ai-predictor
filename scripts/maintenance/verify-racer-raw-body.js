#!/usr/bin/env node
/**
 * 選手ページの生の HTML の本文と種（/api/page-head/v1/racer の bodyHtml・seed）が失敗しても head を失わず、値の中の `<` で HTML を抜けないこと。
 *
 * 材料を差し替えて関数を直に呼ぶ（ネットに出ない）。
 * 1. 本文を作る関数が投げても 200 で title・canonical が残り、bodyHtml と seed は null
 * 2. 名前に閉じタグと `<` があっても、本文と種の字に生の `<` の形で出ない
 * 3. 種は版・登録番号・最新の出走日・全ての期の行を持つ（期を間引かない）。表は直近4期だけ
 * 4. 版違い・壊れた JSON・別の選手の種は読まない
 */
import assert from "node:assert/strict";
import { respondRacerHead } from "../../api/_lib/pageHeadRacer.js";
import { parseRacerSeed, RACER_SEED_VERSION, serializeRacerSeed } from "../../src/pure/racerSeed.js";

const EVIL = "峰</script><img src=x>";
const period = (year, no) => ({
  period_year: year, period_no: no, calc_from: `${year - 1}-05-01`, calc_to: `${year - 1}-10-31`,
  grade: "A1", win_rate: 8.12, top2_rate: 60.5, starts: 100, finals: 6, wins: 3, avg_st: 0.14,
});
const material = (name = "峰　　竜太") => ({
  profile: { racer_id: 4320, name, birth_date: "1985-03-30", branch: "佐賀" },
  grade: "A1",
  latestRaceId: "2026-12-20-24-07",
  periodRows: [2022, 2023, 2024, 2025, 2026].flatMap((y) => [period(y, 1), period(y, 2)]),
});
const call = async (deps) => {
  const res = await respondRacerHead(
    { method: "GET", url: "/api/page-head/v1/racer/4320" },
    { today: () => "2026-12-29", ...deps },
  );
  return { status: res.status, json: JSON.parse(res.body) };
};

const keep = console.error;
console.error = () => {};
const broken = await call({
  getRacer: async () => material(),
  renderBody: () => {
    throw new Error("boom");
  },
});
console.error = keep;
assert.equal(broken.status, 200);
assert.match(broken.json.title, /^峰竜太/);
assert.equal(broken.json.canonical, "https://www.boat-ai.jp/racer/4320");
assert.deepEqual([broken.json.bodyHtml, broken.json.seed], [null, null]);

const evil = await call({ getRacer: async () => material(EVIL) });
assert.equal(evil.status, 200);
assert.ok(!evil.json.bodyHtml.includes("</script>") && !evil.json.bodyHtml.includes("<img"), "本文で抜けた");
assert.ok(evil.json.bodyHtml.includes("&lt;/script&gt;"));
const serialized = serializeRacerSeed(evil.json.seed);
assert.ok(!serialized.includes("<"), "種に生の < がある");
assert.equal(JSON.parse(serialized).profile.name, EVIL);

const { json } = await call({ getRacer: async () => material() });
assert.deepEqual(
  [json.seed.seedV, json.seed.racerId, json.seed.grade, json.seed.latestRaceDate, json.seed.periodRows.length],
  [RACER_SEED_VERSION, "4320", "A1", "2026-12-20", 10],
);
assert.equal(json.bodyHtml.match(/<th scope="row">/g).length, 4);
assert.ok(json.bodyHtml.includes("登録番号 4320・佐賀支部・A1"));

const text = serializeRacerSeed(json.seed);
assert.equal(parseRacerSeed(text, "4320").racerId, "4320");
assert.equal(parseRacerSeed(text, "3941"), null);
assert.equal(parseRacerSeed(serializeRacerSeed({ ...json.seed, seedV: RACER_SEED_VERSION + 1 }), "4320"), null);
for (const broken2 of ["{", "null", "[]", "", null]) assert.equal(parseRacerSeed(broken2, "4320"), null, String(broken2));

console.log("verify-racer-raw-body: OK");
