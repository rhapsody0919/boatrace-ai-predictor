#!/usr/bin/env node
/**
 * トップと /today の「今日の AI予想」の組み立て（src/pure/todayAiPicks.js）が、6艇の1着の見込みを艇番の順に整数%で出し、いちばん高い艇（同じ値は艇番の小さい方）を示し、中止・欠場・不正な行を外し、締切の早い順に並べ、絞り込みが効くことを守る。
 * DB・ネットワークは使わない（純粋関数を直に呼ぶ）。
 */
import assert from "node:assert/strict";
import { filterPicks, listPicks, pickLineTail, pickVerdict, topBoats, venuesOf } from "../../src/pure/todayAiPicks.js";

const race = (venue_code, race_number, start_time, cancelled = false) => ({ venue_code, race_number, start_time, cancelled });
const day = {
  predictions: [
    { race_id: "r2", p_win: [0.27, 0.23, 0.05, 0.13, 0.18, 0.14] },
    { race_id: "r1", p_win: [0.3, 0.29, 0.08, 0.26, 0.05, 0.02] },
    { race_id: "r3", p_win: [0.2, 0.2, 0.2, 0.2, 0.1, 0.1] }, // 同じ値は艇番の小さい方
    { race_id: "rc", p_win: [0.5, 0.1, 0.1, 0.1, 0.1, 0.1] }, // 中止
    { race_id: "ra", p_win: [0.5, 0.1, 0.1, 0.1, 0.1, 0.1] }, // 欠場の艇がいる
    { race_id: "rb", p_win: [0.5, 0.1] }, // 形が違う
    { race_id: "rn", p_win: [0.5, 0.1, 0.1, 0.1, 0.1, null] },
  ],
  races: new Map([
    ["r1", race(2, 1, "12:14:00")],
    ["r2", race(5, 2, "12:41:00")],
    ["r3", race(2, 3, "13:08:00")],
    ["rc", race(2, 4, "13:30:00", true)],
    ["ra", race(2, 5, "13:50:00")],
    ["rb", race(2, 6, "14:10:00")],
    ["rn", race(2, 7, "14:30:00")],
  ]),
  absentRaceIds: new Set(["ra"]),
};

const list = listPicks(day);
assert.deepEqual(list.map((x) => x.race_id), ["r1", "r2", "r3"], "締切の早い順・除外");
assert.deepEqual(list[0].pcts, [30, 29, 8, 26, 5, 2], "艇番の順の整数%");
assert.equal(list[0].fav, 1);
assert.deepEqual(list[0].shown, ["30", "29", "8", "26", "5", "2"], "最大が1艇だけなら整数");
assert.deepEqual(list[2].shown, ["20.0", "20.0", "20.0", "20.0", "10.0", "10.0"], "丸めた最大が並ぶレースは小数1桁");
assert.equal(list[1].fav, 1);
assert.equal(list[2].fav, 1, "同じ値は艇番の小さい方");
assert.equal(list[0].start_time, "12:14");

assert.deepEqual(filterPicks(list, { onlyOpen: false, venue: null, nowHHMM: "12:30" }).map((x) => x.race_id), ["r1", "r2", "r3"]);
assert.deepEqual(filterPicks(list, { onlyOpen: true, venue: null, nowHHMM: "12:30" }).map((x) => x.race_id), ["r2", "r3"], "締切前だけ");
assert.deepEqual(filterPicks(list, { onlyOpen: true, venue: null, nowHHMM: "12:41" }).map((x) => x.race_id), ["r3"], "発走の時刻ちょうどは締切の後");
assert.deepEqual(filterPicks(list, { onlyOpen: false, venue: 2, nowHHMM: "00:00" }).map((x) => x.race_id), ["r1", "r3"], "会場の絞り");
assert.deepEqual(venuesOf(list), [2, 5]);
assert.deepEqual(listPicks({ predictions: [], races: new Map(), absentRaceIds: new Set() }), []);
assert.equal(pickLineTail(list[0]), "1R 1着の見込みが最も高いのは1号艇（30%）", "畳んだ行の文と生の本文の1行が読む同じ文字");
assert.equal(pickLineTail(list[2]), "3R 1着の見込みはほぼ横並び（1〜4号艇が20.0%）", "表示の%が最大と同じ艇が複数なら言い切らない");
assert.deepEqual(topBoats(list[2]), [1, 2, 3, 4]);
const lineOf = (shown) => pickVerdict({ race_number: 1, fav: 1, shown });
assert.equal(lineOf(["22", "20", "20", "18", "10", "10"]), "1着の見込みが最も高いのは1号艇（22%）");
assert.equal(lineOf(["20.0", "20.0", "15.0", "15.0", "15.0", "15.0"]), "1着の見込みはほぼ横並び（1・2号艇が20.0%）", "2艇は・で");
assert.equal(lineOf(["20.0", "10.0", "20.0", "10.0", "20.0", "10.0"]), "1着の見込みはほぼ横並び（1・3・5号艇が20.0%）", "飛びは・で");
assert.equal(lineOf(["16.7", "16.7", "16.7", "16.7", "16.7", "16.7"]), "1着の見込みはほぼ横並び（全艇が16.7%）", "6艇は全艇");
console.log("verify-today-ai-picks: OK");
