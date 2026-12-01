// モータ情報タブの推移の1着率（オーナー 2026-12-01）: 節ごとの点は節の初日より前の走の着順から finishRates で出す。欠場（counted=false）は分母に入れない
import assert from "node:assert/strict";
import { motorRateTrend } from "../../src/pure/motorGenerationTrend.js";

let id = 0;
const run = (date, rate2, finish, counted = true) => ({ raceId: `${date}-01-${String(++id).padStart(2, "0")}`, date, motor2Rate: rate2, motor3Rate: rate2 + 10, finish, counted });
// 節1（11/01〜02）: 1着・3着・欠場・失格（着なし）。節2（11/10）の初日に公式の率が変わる
const runs = [
  run("2026-11-01", 40, 1), run("2026-11-01", 40, 3), run("2026-11-02", 40, null, false), run("2026-11-02", 40, null),
  run("2026-11-10", 45, 2), run("2026-11-10", 45, 1),
  run("2026-11-20", 50, 4),
];
const pts = motorRateTrend(runs, "top1Rate", { today: "2026-11-25", minRuns: 1 });
// 節2の初日: 節1の4走のうち欠場を除く3走で1着が1 → 33.3%（3走）
assert.equal(pts[0].date, "2026-11-10");
assert.ok(Math.abs(pts[0].value - 100 / 3) < 1e-9);
assert.equal(pts[0].runs, 3);
// 節3の初日: 5走で1着が2 → 40%
assert.equal(pts[1].date, "2026-11-20");
assert.ok(Math.abs(pts[1].value - 40) < 1e-9);
// 右の端は今日まで延ばし、走数は最後の点のまま（欠場を含む全部の走の数にしない）
assert.deepEqual([pts[2].date, pts[2].value, pts[2].runs, pts[2].extended], ["2026-11-25", 40, 5, true]);
// 描き始めの走数（minRuns）は2連率と同じく前の節までの走数で切る
assert.equal(motorRateTrend(runs, "top1Rate", { today: "2026-11-25", minRuns: 5 })[0].date, "2026-11-20");
// 描き始めの線は1着率の分母（欠場を除く走）で切る: 節2の初日は全部で4走・分母は3走なので、minRuns 4 では描かない
assert.equal(motorRateTrend(runs, "top1Rate", { today: "2026-11-25", minRuns: 4 })[0].date, "2026-11-20");
// counted の無い走（古いキャッシュ）は分母に入れない＝点を出さない
assert.deepEqual(motorRateTrend(runs.map(({ counted, ...r }) => r), "top1Rate", { today: "2026-11-25", minRuns: 1 }), []);
// 2連率は今までどおり公式の値
assert.equal(motorRateTrend(runs, "top2Rate", { today: "2026-11-25", minRuns: 1 })[0].value, 45);
console.log("verify-motor-tab-first-rate: OK");
