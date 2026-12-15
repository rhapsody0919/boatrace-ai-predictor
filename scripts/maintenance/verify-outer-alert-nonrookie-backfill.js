// 5・6号艇アラートの過去の行を今の数え方で数え直す CLI（backfill-outer-alert-nonrookie-base.js）が、既にある行の boats の2つのキーと calib だけを書き、変わらない行は書かず、数えるレースの数のずれを出すこと
// - 書く行の boats は元の4つのキーを保ち、all_nonrookie_n・all_nonrookie_top3 を朝のジョブと同じ withNonrookieBase で足す
// - calib は朝のジョブと同じ summarizeDay の calib（古い数え方の行も作り直す）
// - 既に同じ値のある行は書かない（再実行で二重にならない）。行のある日の race_facts が無ければ throw
// 外部接続なし
import assert from "node:assert/strict";
import { planNonrookieBackfill } from "./backfill-outer-alert-nonrookie-base.js";
import { summarizeDay, withNonrookieBase } from "../daily/generate-rookie-daily.js";

const ids = (b5, b6) => [4001, 4002, 4003, 4004, b5, b6];
const f = (race_id, finish_order, racer_ids, extra = {}) => ({ race_id, has_result: true, finish_order, refund_boats: null, racer_ids, ...extra });
const first = new Map([[5100, "2025-06-01"]]);
const facts = [
  f("2026-12-10-01-01", [5, 1, 2, 3, 4, 6], ids(5100, 4006)),
  f("2026-12-10-01-02", [1, 6, 2, 3, 4, 5], ids(4005, 4006)),
  f("2026-12-11-01-01", [1, 2, 5, 3, 4, 6], ids(4005, 4006)),
  f("2026-12-11-01-02", [1, 2, 3, 4, 5, 6], ids(4005, 4006), { refund_boats: [4] }),
];
const dayFacts = (d) => facts.filter((x) => x.race_id.startsWith(d));
const p6 = (v) => [v, v, v, v, v, v];
const predictions = [{ race_id: "2026-12-10-01-01", p_win: p6(0.15), p_top2: p6(0.35), p_top3: p6(0.55), p_top3_rookie: [null, null, null, null, 0.05, null] }];
const dayPreds = (d) => predictions.filter((x) => x.race_id.startsWith(d));
const summaryOf = (d) => summarizeDay({ facts: dayFacts(d), predictions: dayPreds(d) });
const boatsOf = (d) => summaryOf(d).boats;
const calibNow = summaryOf("2026-12-10").calib;
const calibOld = { ...calibNow, top3: calibNow.top3.map((b, i) => (i === 0 ? { ...b, n: 1, hit: 1 } : i === 5 ? { ...b, n: 5, hit: 2 } : b)) };
const done11 = withNonrookieBase(boatsOf("2026-12-11"), dayFacts("2026-12-11"), first, "2026-12-11");
const existing = [
  { race_date: "2026-12-10", boats: boatsOf("2026-12-10"), calib: calibOld }, // 新人の艇を p_top3_rookie で数えた古い calib
  { race_date: "2026-12-11", boats: done11, calib: summaryOf("2026-12-11").calib }, // 今の朝のジョブが書いた行
];
const { toWrite, stats, nChanged } = planNonrookieBackfill({ facts, predictions, first, existing });
assert.deepEqual(toWrite.map((r) => r.race_date), ["2026-12-10"], "変わらない行は書かない");
assert.deepEqual(toWrite[0].boats["5"], { all_n: 2, all_top3: 1, alert_n: 0, alert_top3: 0, all_nonrookie_n: 1, all_nonrookie_top3: 0 });
assert.deepEqual(toWrite[0].boats["6"], { all_n: 2, all_top3: 1, alert_n: 0, alert_top3: 0, all_nonrookie_n: 2, all_nonrookie_top3: 1 });
assert.deepEqual(toWrite[0].calib, calibNow, "calib は今の calibOf で作り直す");
assert.deepEqual(toWrite[0].calib.top3.map((b) => [b.n, b.hit]).filter(([n]) => n), [[6, 3]], "新人の艇も p_top3 の帯");
assert.deepEqual(Object.keys(toWrite[0]).sort(), ["boats", "calib", "race_date"], "boats・calib の他の列は書かない");
assert.equal(stats.unchanged, 1);
assert.deepEqual(nChanged, []);

// 結果の訂正で数えるレースが変わった日は出す
const stale = [{ race_date: "2026-12-11", boats: { ...done11, 5: { ...done11["5"], all_n: 2 }, 6: { ...done11["6"], all_n: 2 } } }];
assert.deepEqual(planNonrookieBackfill({ facts, first, existing: stale }).nChanged, ["2026-12-11"]);

assert.throws(() => planNonrookieBackfill({ facts, first, existing: [{ race_date: "2026-12-12", boats: done11 }] }), /2026-12-12 の race_facts が0件/);

console.log("✅ verify-outer-alert-nonrookie-backfill: 過去の行へ新人を除いた母数を足す");
