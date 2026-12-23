// 守るもの: 出走表の勝率の推移の「今期の途中」（案B）は出走前のレースだけに出し、集計の最後の日（前日）が必ずレース日より前であること
// （過去のレースにその後の成績が混ざらない。midTermStartForRace の振る舞いを呼んで確かめる）
import assert from "node:assert/strict";
import { dayBefore, lastAggregatedDay, midSteps, midTermsForRace, midTermStartForRace } from "../../src/pure/winRateMidTerm.js";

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
// 足す半年: 公式の最後の段の次の半年が今期ならそれだけ、取り込み前の直前の半年があればそれも（古い順）
assert.deepEqual(midTermsForRace("2026-10-31", "2026-12-23", "2026-12-23"), [{ start: "2026-11-01", current: true }]);
assert.deepEqual(midTermsForRace("2026-04-30", "2026-12-23", "2026-12-23"), [
  { start: "2026-05-01", current: false },
  { start: "2026-11-01", current: true },
]);
assert.deepEqual(midTermsForRace("2026-10-31", "2026-12-22", "2026-12-23"), [], "過去のレースには足さない");
assert.deepEqual(midTermsForRace("2025-10-31", "2026-12-23", "2026-12-23"), [], "公式の最後の段から離れていれば足さない（間が抜ける）");
assert.deepEqual(midTermsForRace(undefined, "2026-12-23", "2026-12-23"), []);

// 段の形: 1艇の6走（1着3・2着3、グレード ippan）。勝率の値そのものは termProgress の式に任せ、ここでは走数・mid の印・行の無い艇を見る
const rows = new Map([["2026-11-01", new Map([[1111, [{ race_grade: "ippan", is_final: false, p1: 3, p2: 3, p3: 0, p4: 0, p5: 0, p6: 0, f: 0, l0: 0, l1: 0, k0: 0, k1: 0, s0: 0, s1: 0, s2: 0 }]]])]]);
const out = midSteps([{ start: "2026-11-01", current: true }], rows, [1111, 2222], "2026-12-23");
assert.deepEqual(out.periods, [{ calcFrom: "2026-11-01", calcTo: "2026-12-22", mid: "current" }]);
assert.equal(out.byRacer.get(1111)[0].starts, 6);
assert.equal(out.byRacer.get(1111)[0].mid, true);
assert.ok(out.byRacer.get(1111)[0].winRate > 0);
assert.equal(out.byRacer.get(2222)[0], null, "行の無い艇は段を描かない（線を切る）");
const prev = midSteps([{ start: "2026-05-01", current: false }, { start: "2026-11-01", current: true }], new Map(), [1], "2026-12-23");
assert.deepEqual(prev.periods.map((p) => [p.calcFrom, p.calcTo, p.mid]), [["2026-05-01", "2026-10-31", "prev"], ["2026-11-01", "2026-12-22", "current"]]);
console.log("verify-win-rate-mid-term: OK");
