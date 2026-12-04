// スリット隊形×コースの過去分の CLI（scripts/maintenance/slit-course-backfill.js）が、引数を検査し、済んだ日（会場ごとの races_total が race_facts と一致・今の版）だけを飛ばし、会場の欠け・結果の後着・古い版の日は数え直すことを守る（docs/design/wt-all-venues-board/db-draft.md §3-4）
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { isDayCurrent, parseArgs } from "./slit-course-backfill.js";
import { SLIT_COURSE_RULE_VERSION } from "../../src/pure/slitCourseTally.js";

const race = (venue, extra = {}) => ({ venue_code: venue, has_result: true, race_status: null, ...extra });
// 会場1: 3R、会場2: 2R＋不成立1、会場3: 結果なし1（races_total 0）
const RACES = [race(1), race(1), race(1), race(2), race(2), race(2, { race_status: "no_race" }), race(3, { has_result: false })];
const V = SLIT_COURSE_RULE_VERSION;
const DONE = [
  { venue_code: 1, races_total: 3, rule_version: V },
  { venue_code: 2, races_total: 2, rule_version: V },
  { venue_code: 3, races_total: 0, rule_version: V },
];

test("引数の検査", () => {
  assert.deepEqual(parseArgs(["--from=2019-04-01", "--to=2019-04-30", "--apply"]), { from: "2019-04-01", to: "2019-04-30", apply: true, force: false });
  assert.equal(parseArgs(["--from=2019-04-01", "--to=2019-04-01", "--force"]).force, true);
  assert.throws(() => parseArgs(["--from=2019-04-30", "--to=2019-04-01"]), /より後/);
  assert.throws(() => parseArgs(["--from=2019-04-01"]), /YYYY-MM-DD/);
  assert.throws(() => parseArgs(["--from=2019-4-1", "--to=2019-04-02"]), /YYYY-MM-DD/);
  assert.throws(() => parseArgs(["--from=2019-04-01", "--to=2019-04-02", "--zap"]), /知らない/);
});

test("済んだ日だけ飛ばす", () => {
  assert.equal(isDayCurrent(DONE, RACES), true, "不成立と結果なしは races_total に数えない");
  assert.equal(isDayCurrent(DONE.slice(0, 2), RACES), false, "会場が欠けた");
  assert.equal(isDayCurrent([{ ...DONE[0], races_total: 2 }, ...DONE.slice(1)], RACES), false, "結果が後から届いた");
  assert.equal(isDayCurrent([{ ...DONE[0], rule_version: V - 1 }, ...DONE.slice(1)], RACES), false, "古い版");
  assert.equal(isDayCurrent([], RACES), false, "まだ書いていない");
});
