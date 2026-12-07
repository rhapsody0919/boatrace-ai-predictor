// 支部の新人の水神祭の集計（count-rookie-branch-first-win.mjs）が、番号の範囲・達成の分け方・Wilson の区間・期の中の並べ替え検定を定義どおりに出すことを守る
import assert from "node:assert/strict";
import {
  periodRanges,
  classify,
  wilson,
  chiSquare,
  permutationTest,
  summarize,
  registrationMonth,
  checkCohort,
  runsToWin,
  PERIODS,
} from "../analysis/rookie-branch-first-win/count-rookie-branch-first-win.mjs";

// 番号の範囲: [その期の最小, 次の期の最小−1]。名簿の最大と次の最小の間の番号（引退した人）も前の期に入る
const bounds = [];
for (let pn = PERIODS[0]; pn <= PERIODS[1] + 1; pn++) bounds.push({ pn, lo: 5000 + (pn - PERIODS[0]) * 30 });
const ranges = periodRanges(bounds);
assert.equal(ranges.length, PERIODS[1] - PERIODS[0] + 1);
assert.deepEqual(ranges[0], { pn: PERIODS[0], lo: 5000, hi: 5029 });
assert.throws(() => periodRanges(bounds.filter((b) => b.pn !== 130)), /名簿が無い/, "期が欠けたら範囲を作らない");
assert.throws(() => periodRanges(bounds.map((b) => (b.pn === 124 ? { ...b, max_id: 5030 } : b))), /重なる/, "名簿の最大が次の期に食い込めば止める");

// 期の登録の月と、範囲の確かめ: ベテランの混入と、月の合わない引退した人は止める。名簿にある人の遅れは出すだけ
assert.equal(registrationMonth(124), "2019-05");
assert.equal(registrationMonth(125), "2019-11");
assert.equal(registrationMonth(132), "2023-05");
const ok = { pn: 132, debutMonth: "2023-05", priorPeriods: 0, inProfiles: true };
const chk = checkCohort([ok, { ...ok, debutMonth: "2024-03" }, { ...ok, inProfiles: false, debutMonth: "2023-06" }]);
assert.equal(chk.late_debut.length, 1, "名簿にある人のデビューの遅れは出すだけ");
assert.equal(chk.unlisted, 1);
assert.throws(() => checkCohort([{ ...ok, priorPeriods: 1 }]), /前に出走のある人 1/, "範囲に戻ったベテランが混ざれば止める");
assert.throws(() => checkCohort([{ ...ok, inProfiles: false, debutMonth: "2024-03" }]), /月の合わない人 1/);

// 分け方: 線までの1着だけが達成。線に届かず辞めた人は未達、まだ走っている人は除外
const C = (total, firstWin, lastRun = "2026-12-01") => classify({ total, firstWin, lastRun }, 100, "2026-06-01");
assert.equal(C(300, 100), "achieved", "100走目ちょうどの1着は達成");
assert.equal(C(300, 101), "missed", "101走目の1着は100走の線では未達");
assert.equal(C(120, null), "missed");
assert.equal(C(60, null, "2026-01-26"), "retired", "100走の前に辞めた人を除かず未達に入れる");
assert.equal(C(60, 30, "2026-01-26"), "achieved");
assert.equal(C(60, null), "excluded", "まだ走っていて100走に届かない人は除く");

// Wilson: 0/10 でも下限0・上限は0より大きい。5/10 は 0.5 を挟んで対称
const w0 = wilson(0, 10);
assert.equal(w0[0], 0);
assert.ok(w0[1] > 0.2 && w0[1] < 0.35);
const w5 = wilson(5, 10);
assert.ok(Math.abs(w5[0] + w5[1] - 1) < 1e-12);
assert.equal(wilson(0, 0), null);

// カイ二乗: 支部の率が同じなら0、違えば正
const same = [...Array(10)].map((_, i) => ({ group: i < 5 ? "A" : "B", hit: i % 5 < 2 }));
assert.ok(Math.abs(chiSquare(same)) < 1e-12);
const diff = [...Array(20)].map((_, i) => ({ group: i < 10 ? "A" : "B", hit: i < 8 }));
assert.ok(chiSquare(diff) > 5);

// 並べ替え検定: 種で同じ結果。大きな差は小さな p、差が無ければ大きな p
const strat = (items) => items.map((x, i) => ({ ...x, stratum: i % 2 }));
const t1 = permutationTest(strat(diff), { reps: 500, seed: 3 });
const t2 = permutationTest(strat(diff), { reps: 500, seed: 3 });
assert.deepEqual(t1, t2);
assert.ok(t1.p < 0.05, `差のある組は p が小さい（${t1.p}）`);
assert.ok(permutationTest(strat(same), { reps: 500, seed: 3 }).p > 0.5);
// 期の中だけで入れ替える: 期と支部が完全に重なれば、入れ替えても表が変わらず p＝1
const confounded = [...Array(20)].map((_, i) => ({ group: i < 10 ? "A" : "B", stratum: i < 10 ? 1 : 2, hit: i < 8 }));
assert.equal(permutationTest(confounded, { reps: 200, seed: 1 }).p, 1);

// 要約: 除外は数えず、15人未満の支部は検定と順位に入れない
const racers = [
  ...[...Array(15)].map((_, i) => ({ pn: 124 + (i % 2), total: 200, firstWin: i < 9 ? 50 : null, lastRun: "2026-12-01", branch: "甲" })),
  ...[...Array(15)].map((_, i) => ({ pn: 124 + (i % 2), total: 200, firstWin: i < 3 ? 50 : null, lastRun: "2026-12-01", branch: "乙" })),
  ...[...Array(5)].map(() => ({ pn: 124, total: 200, firstWin: 20, lastRun: "2026-12-01", branch: "丙" })),
  { pn: 125, total: 40, firstWin: null, lastRun: "2026-12-01", branch: "甲" },
];
const s = summarize(racers, 100);
assert.equal(s.counts.excluded, 1);
assert.equal(s.national.n, 35);
assert.equal(s.national.achieved, 17);
const byName = Object.fromEntries(s.branches.map((b) => [b.branch, b]));
assert.equal(byName["甲"].rate, 0.6);
assert.equal(byName["丙"].ranked, false, "5人の支部は順位として見せない");
assert.equal(s.test_all_branches.branches, 3, "検定は人数で選ばず全支部");
assert.ok(s.test_all_branches.p < 0.1, "甲と乙の差を拾う");
// その他の支部: 甲を除いた20人のうち達成は 3+5=8
assert.equal(byName["甲"].others.n, 20);
assert.equal(byName["甲"].others.achieved, 8);

// 初1着までの走数: 平均・中央値は挙げた人だけ。まだの人と引退した人を数え、KM 中央値はまだの人を打ち切りとして含める
const rw = runsToWin([
  { branch: "甲", firstWin: 10, total: 300, lastRun: "2026-12-01" },
  { branch: "甲", firstWin: 30, total: 300, lastRun: "2026-12-01" },
  { branch: "甲", firstWin: null, total: 40, lastRun: "2026-01-01" },
  { branch: "甲", firstWin: null, total: 300, lastRun: "2026-12-01" },
  { branch: "乙", firstWin: 50, total: 300, lastRun: "2026-12-01" },
]);
const ko = rw.branches.find((b) => b.branch === "甲");
assert.deepEqual([ko.n, ko.won, ko.not_yet, ko.not_yet_retired], [4, 2, 2, 1]);
assert.deepEqual([ko.mean, ko.median, ko.min, ko.max], [20, 20, 10, 30]);
assert.equal(ko.km_median, 30, "40走で辞めた人を打ち切りにすると、生存は 30走目で 3/4×2/3＝0.5");
assert.equal(rw.national.n, 5);
assert.equal(rw.national.mean, 30);
assert.equal(runsToWin([{ branch: "丙", firstWin: null, total: 9, lastRun: "2026-12-01" }]).national.mean, null);

console.log("verify-rookie-branch-first-win: OK");
