/**
 * verify-ai-prediction-fav-list: /ai-prediction の「昨日の本命の着順（全レース）」の行の作り方（src/pure/aiPredictionFavList.js）を守る。
 * 結果の無いレースは行にしない・本命が完走しなかったら「着なし」（rank=null）・名前と見込みは本命の艇のもの・着ごとの件数の和が行数と一致する。
 */
import assert from "node:assert/strict";
import { favRows, isCountedResult, rankTally } from "../../src/pure/aiPredictionFavList.js";

const item = (race_id, fav, shown = ["10", "20", "30", "15", "15", "10"]) => ({
  race_id, venue_code: 2, race_number: 1, start_time: "10:40", fav, shown, pcts: shown.map(Number),
});
const names = (id) => new Map([[id, new Map([[1, { name: "山田 太郎", grade: "A1" }], [3, { name: "佐藤 次郎", grade: "B1" }]])]]);

// 結果のあるレースだけ。本命の艇の名前・級・見込みと、着を持つ
const finish = new Map([["R1", new Map([[3, 1], [1, 2]])]]);
const rows = favRows([item("R1", 3), item("R2", 1)], finish, names("R1"));
assert.equal(rows.length, 1, "結果の無いレース(R2)は行にしない");
assert.deepEqual([rows[0].boat, rows[0].name, rows[0].grade, rows[0].shown, rows[0].rank], [3, "佐藤 次郎", "B1", "30", 1]);

// 本命が着順に入っていない（完走しなかった）→ 着なし(null)。選手が分からなくても落ちない
const lost = favRows([item("R3", 5)], new Map([["R3", new Map([[1, 1]])]]), new Map());
assert.equal(lost[0].rank, null);
assert.equal(lost[0].name, "");

// 着ごとの件数: 1〜3着と、4着以下・着なし（rest）。和が行数と一致する
const mk = (rank) => ({ rank });
const t = rankTally([mk(1), mk(1), mk(2), mk(3), mk(4), mk(6), mk(null)]);
assert.deepEqual(t, { 1: 2, 2: 1, 3: 1, rest: 3 });
assert.equal(t[1] + t[2] + t[3] + t.rest, 7);
// 上のまとめ（朝の集計の isExcluded）と同じ条件で数える: 返還艇があるレース・1〜3着が揃わないレースは数えない。refund_boats が NULL（未判定）は数える
const res = (extra) => ({ rank1: 1, rank2: 2, rank3: 3, rank4: 4, rank5: 5, rank6: 6, refund_boats: null, ...extra });
assert.equal(isCountedResult(res()), true);
assert.equal(isCountedResult(res({ refund_boats: [] })), true, "空の配列は返還なし");
assert.equal(isCountedResult(res({ refund_boats: [3] })), false, "返還艇あり");
assert.equal(isCountedResult(res({ rank3: null })), false, "3着が欠けたレース");
assert.equal(isCountedResult(res({ rank1: null, rank2: null, rank3: null })), false, "結果なし");
assert.equal(isCountedResult(res({ rank4: null, rank5: null, rank6: null })), true, "4着以下が欠けても数える");
console.log("verify-ai-prediction-fav-list: すべて通った");
