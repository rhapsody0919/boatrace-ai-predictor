#!/usr/bin/env node
/**
 * /today「今日の注目レース」の選び方（src/pure/featuredRacePick.js）が、崩れやすい（high）レースだけから、締切前を優先して選び、
 * 同点の順を守り、崩れやすいが0件の日は何も選ばない（堅いレースを注目にしない）ことを守る。DB・ネットワークは使わない。
 *
 * 確かめること:
 *   - high が0件（low・mid だけ）の日は null。注意度が最大でも high でないレースは選ばない
 *   - 締切前の high があれば、締切済みのより注意度が低くても締切前から選ぶ。全部締切後なら締切後も含めて最大を選ぶ。時刻なしは絞らない
 *   - 同点の順: 優勝戦 → 準優勝戦 → その他、同じなら後ろのレース番号、同じならまくりの地力、同じなら締切が早い、最後は race_id
 *   - まくりの行は同じ race_id の最高 z だけを添える。z が無い行・別のレースの行は添えない
 *   - 行の形: 選手の無い日は racer_name=null・boat_number=1（結果は1号艇）、選手のある日は選手の欄と reason の無い detail
 */
import assert from "node:assert/strict";
import { featuredRowOf, pickStormRace, stormFeaturedRow } from "../../src/pure/featuredRacePick.js";

const race = (id, over = {}) => ({
  race_id: id, venue_code: 2, race_number: 5, start_time: "14:00", pct: 40, n: 1000, level: "high", round: "other", ...over,
});
const zOf = (r) => r.z ?? null;
const pickId = (races, makuri = [], now = null) => pickStormRace(races, makuri, zOf, now)?.race.race_id ?? null;

// 崩れやすいが0件の日は選ばない。high でなければ注意度が最大でも選ばない
assert.equal(pickId([]), null);
assert.equal(pickId([race("a", { level: "mid", pct: 60 }), race("b", { level: "low", pct: 70 })]), null);
assert.equal(pickId([race("a", { level: "mid", pct: 60 }), race("b", { pct: 30 })]), "b");

// 締切前を優先
const past = race("past", { pct: 50, start_time: "10:00" });
const next = race("next", { pct: 35, start_time: "15:00" });
assert.equal(pickId([past, next], [], "12:00"), "next");
assert.equal(pickId([past, next], [], "16:00"), "past", "全部締切後なら締切後も含めて最大");
assert.equal(pickId([past, next], [], null), "past", "時刻なし（過去日）は絞らない");
assert.equal(pickId([race("x", { start_time: "12:00" }), next], [], "12:00"), "next", "締切ちょうどは締切済み扱い");

// 同点の順
assert.equal(pickId([race("o"), race("j", { round: "junyu" }), race("y", { round: "yusho" })]), "y");
assert.equal(pickId([race("o"), race("j", { round: "junyu" })]), "j");
assert.equal(pickId([race("r5", { race_number: 5 }), race("r9", { race_number: 9 })]), "r9");
const t1 = race("t1", { start_time: "13:00" });
const t2 = race("t2", { start_time: "14:00" });
assert.equal(pickId([t2, t1]), "t1", "最後は締切が早い方");
assert.equal(pickId([t1, t2], [{ race_id: "t2", z: 3 }]), "t2", "まくりの地力が高い方が先");
assert.equal(pickId([race("b"), race("a")]), "a", "締切も同じなら race_id 順");
assert.equal(pickId([race("lo", { pct: 41 }), race("hi", { pct: 45, round: "other" })]), "hi", "注意度が先で優勝戦より優先");

// まくりの行
const makuri = [
  { race_id: "m", racer_name: "A", z: 1 },
  { race_id: "m", racer_name: "B", z: 2.5 },
  { race_id: "m", racer_name: "C", z: null },
  { race_id: "other", racer_name: "D", z: 9 },
];
assert.equal(pickStormRace([race("m")], makuri, zOf).makuri.racer_name, "B");
assert.equal(pickStormRace([race("n")], makuri, zOf).makuri, null);

// 行の形
const noRacer = stormFeaturedRow({ race: race("m", { pct: 44, n: 1234 }), makuri: null }, "2026-12-19", 45);
assert.equal(noRacer.in_caution_base_pct, 45);
assert.deepEqual(
  { s: noRacer.storm, name: noRacer.racer_name, boat: noRacer.boat_number, pct: noRacer.in_caution_pct, n: noRacer.in_caution_n, lv: noRacer.in_caution_level, d: noRacer.digest_date },
  { s: true, name: null, boat: 1, pct: 44, n: 1234, lv: "high", d: "2026-12-19" },
);
const withRacer = stormFeaturedRow({ race: race("m"), makuri: { race_id: "m", racer_name: "B", boat_number: 4, course: 4, detail: { from: "makuri", reason: "古い理由", baselineGrade: "ippan" } } }, "2026-12-19");
assert.equal(withRacer.racer_name, "B");
assert.equal(withRacer.boat_number, 4);
assert.equal(withRacer.detail.reason, undefined, "朝の保存の理由の文は持ち込まない");
assert.equal(withRacer.detail.baselineGrade, "ippan");

// 画面の入口: 注意度が使えない日は朝の保存の行のまま、使える日は選んだ行、崩れやすいが0件の日は null
const legacy = { race_id: "legacy" };
const notes = (races) => ({ inCaution: { version: 1, through: null, basePct: 45, racesTotal: races.length, counted: races.length, races } });
const full = (id, over = {}) => ({ ...race(id), pct: 60, ...over });
const env = { enabled: true, nowHHMM: null, zOf };
const view = (n) => ({ day: { digest_date: "2026-12-19", notes: n }, sections: {}, featured: legacy });
assert.equal(featuredRowOf(view(notes([full("a")])), { ...env, enabled: false }), legacy);
assert.equal(featuredRowOf({ ...view(null), day: null }, env), legacy);
assert.equal(featuredRowOf(view({}), env), legacy, "過去日でキーが無い");
assert.equal(featuredRowOf(view({ inCaution: { version: 1, races: "x" } }), env), legacy, "形が不正は朝の保存の行");
assert.equal(featuredRowOf(view(notes([full("a", { level: "mid" })])), env), null);
const picked = featuredRowOf(view(notes([full("a")])), env);
assert.deepEqual({ id: picked.race_id, storm: picked.storm, base: picked.in_caution_base_pct }, { id: "a", storm: true, base: 45 });

console.log("verify-featured-race-pick: OK");
