/**
 * guards: /my のレースボード「直近10走」の recentRunsBefore が、開いているレース以後の走を混ぜず、race_id の古い→新しい順で最大10走を返すこと
 */
import assert from "node:assert/strict";
import { recentRunsBefore } from "../../src/pure/myRaceRecent10.js";

const raceId = "2026-12-05-02-05";
const ids = ["2026-12-05-02-06", "2026-12-05-02-05", "2026-12-05-02-04", "2026-12-04-01-12", "2026-12-04-01-03"];
const out = recentRunsBefore(ids.map((id) => ({ raceId: id })), raceId);
// そのレース自身と後の走は混ぜない。同じ日の走も R の古い順に並べ直す
assert.deepEqual(out.map((r) => r.raceId), ["2026-12-04-01-03", "2026-12-04-01-12", "2026-12-05-02-04"]);

const many = Array.from({ length: 15 }, (_, i) => ({ raceId: `2026-11-${String(i + 1).padStart(2, "0")}-02-01` }));
const ten = recentRunsBefore(many, raceId);
assert.equal(ten.length, 10);
assert.equal(ten[9].raceId, "2026-11-15-02-01"); // 切るのは古い側

assert.deepEqual(recentRunsBefore(null, raceId), []);
assert.deepEqual(recentRunsBefore([{ raceId: "2027-01-01-02-01" }], raceId), []);
console.log("verify-my-race-recent10: ok");
