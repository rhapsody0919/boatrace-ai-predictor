// 今節の前検の「N人中n位」の N は、その選手の行と同じ日の前検の表で順位のある行の数で、次の節の行が混ざらず、併催の節と順位が N を超えるときは N を出さず、比べる表の見出しの N が初日の写しの人数であること
import assert from "node:assert/strict";
import { pretestTableTotalOf, pretestTotalOf, rankedCountByDate } from "../../src/pure/pretestRankOf.js";

// 前検タイムは順位から作る（速い順に 6.50, 6.51, …）。順位が「速い人数＋1」と一致する1つの表
const row = (race_date, racer_id, pretest_rank) => ({ race_date, racer_id, pretest_rank, pretest_time: pretest_rank === null ? null : 6.49 + pretest_rank / 100 });
// 今節の初日の写し（47人、うち1人は前検タイム無し）＋2日目の写し＋過去のレースで引いた次の節の写し（40人）
const rows = [
  ...Array.from({ length: 46 }, (_, i) => row("2026-09-21", 1000 + i, i + 1)),
  row("2026-09-21", 1999, null),
  ...Array.from({ length: 46 }, (_, i) => row("2026-09-23", 1000 + i, i + 1)),
  ...Array.from({ length: 40 }, (_, i) => row("2026-09-29", 3000 + i, i + 1)),
];
const counts = rankedCountByDate(rows);
assert.deepEqual(counts, { "2026-09-21": 46, "2026-09-23": 46, "2026-09-29": 40 }, "日付ごとに、順位のある行だけを数える");

// 併催の初日（seriesBoards が無い日でも）: SG 34人と G2 21人が別々に1から順位を振った写しは、1つの表として通らない
const joint = [
  ...Array.from({ length: 34 }, (_, i) => row("2026-11-24", 5000 + i, i + 1)),
  ...Array.from({ length: 21 }, (_, i) => row("2026-11-24", 6000 + i, i + 1)),
];
assert.deepEqual(rankedCountByDate(joint), { "2026-11-24": null }, "2つの表が混ざった日は数えない（55人中にしない）");
// 同じタイムは同じ順位（公式と同じ）でも1つの表として通る
const tie = [row("d", 1, 1), row("d", 2, 2), { race_date: "d", racer_id: 3, pretest_rank: 2, pretest_time: 6.51 }, row("d", 4, 4)];
assert.deepEqual(rankedCountByDate(tie), { d: 4 }, "同タイムの同順位は1つの表として数える");

const cases = [
  [{ rank: 12, date: "2026-11-24", countByDate: rankedCountByDate(joint), joint: false }, null, "併催の初日に seriesBoards が無くても添えない"],
  [{ rank: 39, date: "2026-09-21", countByDate: counts, joint: false }, 46, "同じ日の写しの人数を添える（次の節の 40 は混ざらない）"],
  [{ rank: 46, date: "2026-09-21", countByDate: counts, joint: false }, 46, "最下位（順位＝人数）も添える"],
  [{ rank: 39, date: "2026-09-21", countByDate: counts, joint: true }, null, "併催の節は表の区別が行に無いので添えない"],
  [{ rank: 47, date: "2026-09-21", countByDate: counts, joint: false }, null, "順位が人数を超えるときは添えない"],
  [{ rank: 5, date: "2026-09-22", countByDate: counts, joint: false }, null, "その日の写しが無ければ添えない"],
  [{ rank: null, date: "2026-09-21", countByDate: counts, joint: false }, null, "順位が無ければ添えない"],
  [{ rank: "5", date: "2026-09-21", countByDate: counts, joint: false }, 46, "DB から文字で来た順位も数として読む"],
  [{ rank: 5, date: "2026-09-21", countByDate: null, joint: false }, null, "数が無ければ添えない（古いキャッシュ）"],
];
// 比べる表の見出しの N は節の最初の写しの人数（後の日・次の節の数でない）。最初の写しが1つの表でなければ出さない
assert.equal(pretestTableTotalOf(counts), 46, "見出しは初日の写しの人数");
assert.equal(pretestTableTotalOf(rankedCountByDate(joint)), null, "初日が併催の2つの表なら見出しに人数を出さない");
assert.equal(pretestTableTotalOf({}), null, "写しが無ければ出さない");
assert.equal(pretestTableTotalOf(undefined), null, "数が無ければ出さない（古いキャッシュ）");
for (const [arg, want, label] of cases) assert.equal(pretestTotalOf(arg), want, label);
console.log(`OK: verify-pretest-rank-of（${cases.length + 7}件）`);
