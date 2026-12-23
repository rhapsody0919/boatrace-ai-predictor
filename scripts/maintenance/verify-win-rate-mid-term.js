// 守るもの: 出走表の勝率の推移の「今期の途中」（案B）は出走前のレースだけに出し、集計の最後の日（前日）が必ずレース日より前であること
// （過去のレースにその後の成績が混ざらない。midTermStartForRace の振る舞いを呼んで確かめる）
import assert from "node:assert/strict";
import { dayBefore, lastAggregatedDay, midTermStartForRace } from "../../src/pure/winRateMidTerm.js";

assert.equal(dayBefore("2026-12-23"), "2026-12-22");
assert.equal(dayBefore("2026-11-01"), "2026-10-31");
assert.equal(dayBefore("2027-01-01"), "2026-12-31");
assert.equal(dayBefore("2028-03-01"), "2028-02-29");

// 出走前（今日・明日）は今期の初日を返す
assert.equal(midTermStartForRace("2026-12-23", "2026-12-23"), "2026-11-01");
assert.equal(midTermStartForRace("2026-12-24", "2026-12-23"), "2026-11-01");
// 過去のレースは出さない（昨日のレースでも、集計は前日＝そのレース当日の成績まで入る）
assert.equal(midTermStartForRace("2026-12-22", "2026-12-23"), null);
assert.equal(midTermStartForRace("2026-09-18", "2026-12-23"), null);
// 次の期の日のレースは出さない
assert.equal(midTermStartForRace("2027-05-01", "2027-04-30"), null);
// 期の初日は集計が無い
assert.equal(lastAggregatedDay("2026-11-01", "2026-11-01"), null);
assert.equal(midTermStartForRace("2026-11-01", "2026-11-01"), null);
assert.equal(lastAggregatedDay("2026-11-01", "2026-11-02"), "2026-11-01");
assert.equal(midTermStartForRace("2026-11-02", "2026-11-02"), "2026-11-01");

// 条件: 出す日は、集計の最後の日が期の初日以降かつレース日より前（総当たり）
const days = [];
for (let t = Date.parse("2026-04-20T00:00:00Z"); t <= Date.parse("2027-05-10T00:00:00Z"); t += 86400000) days.push(new Date(t).toISOString().slice(0, 10));
for (const today of days) {
  for (const raceDate of days) {
    const start = midTermStartForRace(raceDate, today);
    if (start === null) continue;
    const last = lastAggregatedDay(start, today);
    assert.ok(last !== null && last >= start && last < raceDate, `today=${today} raceDate=${raceDate}: 集計の最後の日 ${last} がレース日より前`);
    assert.ok(raceDate >= today, `today=${today} raceDate=${raceDate}: 過去のレースに出さない`);
  }
}
console.log("verify-win-rate-mid-term: OK");
