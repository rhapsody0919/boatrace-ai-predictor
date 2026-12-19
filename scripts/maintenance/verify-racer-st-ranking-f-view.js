// スタートの速さランキングの F の本数（src/pure/racerStRankingView.js の rankingFCount）の振る舞いを守る:
// 今期の出走表の値だけ出し、値なし・取り始め前・期をまたいだ行は null（0 と書かない）。
import assert from "node:assert/strict";
import { rankingFCount } from "../../src/pure/racerStRankingView.js";

const today = "2026-12-20"; // 公式の期は 11/1〜4/30
assert.equal(rankingFCount({ f_count: 1, f_count_date: "2026-12-14" }, today), 1);
assert.equal(rankingFCount({ f_count: "2", f_count_date: "2026-12-14" }, today), 2, "文字で来ても数にする");
assert.equal(rankingFCount({ f_count: 0, f_count_date: "2026-12-14" }, today), 0, "F0 は 0（印は画面が出さない）");
assert.equal(rankingFCount({ f_count: 1, f_count_date: "2026-11-01" }, today), 1, "期の初日は今期");
assert.equal(rankingFCount({ f_count: 1, f_count_date: "2026-10-31" }, today), null, "前の期の値は出さない");
assert.equal(rankingFCount({ f_count: 1, f_count_date: "2026-09-20" }, "2026-09-25"), null, "取り始め（9/21）より前は出さない");
assert.equal(rankingFCount({ f_count: 1, f_count_date: "2026-09-21" }, "2026-09-25"), 1);
assert.equal(rankingFCount({ f_count: null, f_count_date: null }, today), null, "値なしは null（0 にしない）");
assert.equal(rankingFCount({ f_count: 1, f_count_date: null }, today), null, "日付なしは期を判定できないので出さない");
assert.equal(rankingFCount({}, today), null, "列が無い行（古い表）も落ちない");
assert.equal(rankingFCount({ f_count: 1, f_count_date: "2027-01-10" }, "2027-02-01"), 1, "1月は前年の11月からの期");
assert.equal(rankingFCount({ f_count: 1, f_count_date: "2026-12-14" }, "2027-02-01"), 1);
assert.equal(rankingFCount({ f_count: 1, f_count_date: "2026-12-14" }, "2027-05-02"), null, "5/1 で期が替わる");
console.log("verify-racer-st-ranking-f-view: OK");
