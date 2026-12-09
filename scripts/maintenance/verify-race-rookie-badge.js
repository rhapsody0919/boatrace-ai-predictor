// 出走6艇の新人の札（src/pure/raceRookie.js）が、登録番号5070以上・最初の出走から730日以内・2021-04-01以降のレースだけに付き、走数を公式の出走の扱いで数えることを守る
import assert from "node:assert/strict";
import {
  CAREER_START_CODES,
  ROOKIE_BADGE_FROM,
  ROOKIE_MIN_RACER_ID,
  ROOKIE_WINDOW_DAYS,
  raceDateOf,
  rookieBadgeOf,
  rookieCandidateIds,
} from "../../src/pure/raceRookie.js";
import { isCareerStart } from "../../src/pure/racerCareerStats.js";

// 定義は outer-boats-alert（plan §2）と同じ値
assert.equal(ROOKIE_MIN_RACER_ID, 5070);
assert.equal(ROOKIE_WINDOW_DAYS, 730);
assert.equal(ROOKIE_BADGE_FROM, "2021-04-01");

// 走数の着のコードは isCareerStart と同じ集合（選手ページの期別成績と同じ出走の扱い）
const ALL_CODES = ["01", "02", "03", "04", "05", "06", "F", "L0", "L1", "K0", "K1", "S0", "S1", "S2", "00"];
assert.deepEqual(
  [...CAREER_START_CODES].sort(),
  ALL_CODES.filter((c) => isCareerStart(c)).sort(),
);
for (const c of ["L0", "K0", "S0", "00"]) assert.ok(!CAREER_START_CODES.includes(c), c);

// race_id からレースの日
assert.equal(raceDateOf("2026-09-22-02-05"), "2026-09-22");
assert.equal(raceDateOf(null), null);
assert.equal(raceDateOf("bad"), null);

// 読む対象は登録番号5070以上だけ（境目を含む）。重複と空は除く
assert.deepEqual(
  rookieCandidateIds([5069, 5070, "5461", null, undefined, "", 5461, 3542], "2026-09-22"),
  ["5070", "5461"],
);
// 2021-04-01 より前のレースは読まない（境目の日は読む）
assert.deepEqual(rookieCandidateIds([5461], "2021-03-31"), []);
assert.deepEqual(rookieCandidateIds([5461], "2021-04-01"), ["5461"]);
assert.deepEqual(rookieCandidateIds([5461], null), []);

// 730日ちょうどは新人、731日は外れる
assert.deepEqual(rookieBadgeOf({ raceDate: "2026-12-08", firstDate: "2024-12-08", starts: 300 }), { starts: 300 });
assert.equal(rookieBadgeOf({ raceDate: "2026-12-09", firstDate: "2024-12-08", starts: 300 }), null);
assert.deepEqual(rookieBadgeOf({ raceDate: "2026-12-08", firstDate: "2026-11-10", starts: 87 }), { starts: 87 });
// 前日までの出走が0なら「初出走」（starts: 0）
assert.deepEqual(rookieBadgeOf({ raceDate: "2026-12-08", firstDate: null, starts: 0 }), { starts: 0 });
// 壊れた入力は黙って札にしない
assert.throws(() => rookieBadgeOf({ raceDate: "2026-12-08", firstDate: "2026-11-10", starts: -1 }));
assert.throws(() => rookieBadgeOf({ raceDate: "2026-12-08", firstDate: "x", starts: 3 }));

console.log("verify-race-rookie-badge: OK");
