#!/usr/bin/env node
/**
 * 全国・全場の表の集計 src/pure/allVenuesBoard.js が、全国の分母を会場ごとに1回だけ足し、欠けた・合わない・止まった会場を全国に混ぜないことを守る。
 * 候補④（docs/design/wt-all-venues-board/spec.md）。DB 接続は不要。
 *
 * 守ること:
 *   - 全国の率は Σ件数 ÷ Σ(会場ごとの total_races を1回ずつ)。組・決まり手の行の数だけ分母を足さない
 *   - 1-2-3 の行が無い会場は 0%。1-2-3 以外の組が2つに満たない会場は others=null
 *   - 上位2つは件数の多い順、同数は組の昇順
 *   - 行の無い決まり手は 0。列は渡した順
 *   - 件数の和が total_races と合わない会場（書き直しの途中）・行の無い会場・最新の日より前で止まった会場は全国から外す
 *   - 決まり手の印は逃げ・まくり・まくり差しだけ、24会場の線で、30件未満は付けない
 */
import * as board from "../../src/pure/allVenuesBoard.js";

const ORDER = ["逃げ", "まくり", "差し", "まくり差し", "抜き", "恵まれ"];
const DAY = "2026-12-04T03:30:00+00:00";
const OLD = "2026-09-01T03:30:00+00:00";

// 会場 v の出目の行。combos は [組, 件数]、total は件数の和（ずらすと mismatch）
const oRows = (v, combos, { total, at = DAY } = {}) => {
  const sum = combos.reduce((s, [, k]) => s + k, 0);
  return combos.map(([c, k]) => {
    const [a, b, d] = c.split("-").map(Number);
    return { venue_code: v, first_boat: a, second_boat: b, third_boat: d, count_90days: k, total_races: total ?? sum, last_updated: at };
  });
};
const tRows = (v, counts, { total } = {}) => {
  const sum = Object.values(counts).reduce((s, k) => s + k, 0);
  return Object.entries(counts).map(([t, k]) => ({ venue_code: v, winning_technique: t, race_count: k, total_races: total ?? sum, period_to: "2026-12-03" }));
};

const venue = (b, v) => b.venues.find((x) => x.venueCode === v);
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);

function cases(m) {
  const out1 = m.buildOutcomeBoard([
    ...oRows(1, [["1-2-3", 10], ["1-3-2", 6], ["1-2-4", 6], ["2-1-3", 3]]),
    ...oRows(2, [["1-2-3", 30], ["1-2-4", 20], ["1-3-4", 50]]),
    ...oRows(3, [["1-3-2", 5]]),
    ...oRows(4, [["1-2-3", 9], ["1-2-4", 1]], { total: 40 }),
    ...oRows(5, [["1-2-3", 50], ["1-2-4", 50]], { at: OLD }),
  ]);
  const n = 25 + 100 + 5;
  const tec = (rowsByVenue) => m.buildTechniqueBoard(rowsByVenue.flat(), ORDER);
  const many = (v, nige, makuri, total) => tRows(v, { 逃げ: nige, まくり: makuri, 差し: total - nige - makuri });
  const big = Array.from({ length: 22 }, (_, i) => many(i + 3, 550, 130, 1000));
  const t1 = tec([many(1, 300, 400, 1000), many(2, 10, 10, 25), ...big]);
  return [
    ["全国の出目の分母は会場ごとの total を1回ずつ（ok の3会場）", () => out1.national.n, n],
    ["全国の 1-2-3 の率", () => r1(out1.national.rate123), r1((40 / n) * 100)],
    ["全国の上位2つは組ごとに会場を足した件数の順", () => out1.national.others.map((o) => o.combo), ["1-3-4", "1-2-4"]],
    ["使った会場の数", () => out1.national.venueCount, 3],
    ["会場の上位2つは同数なら組の昇順", () => venue(out1, 1).others.map((o) => o.combo), ["1-2-4", "1-3-2"]],
    ["1-2-3 の行が無い会場は 0%", () => venue(out1, 3).rate123, 0],
    ["1-2-3 以外の組が2つに満たない会場は null", () => venue(out1, 3).others, null],
    ["件数の和が total と合わない会場は mismatch", () => venue(out1, 4).status, "mismatch"],
    ["最新の日より前で止まった会場は stale", () => venue(out1, 5).status, "stale"],
    ["行の無い会場は missing", () => venue(out1, 6).status, "missing"],
    ["決まり手の全国の分母は会場ごとの total を1回ずつ", () => t1.national.n, 1000 + 25 + 22 * 1000],
    ["行の無い決まり手は 0、列は渡した順", () => venue(t1, 1).cells.map((c) => [c.technique, c.count]), [["逃げ", 300], ["まくり", 400], ["差し", 300], ["まくり差し", 0], ["抜き", 0], ["恵まれ", 0]]],
    ["逃げが全国より大きく低い会場に印 low", () => venue(t1, 1).cells[0].mark?.dir, "low"],
    ["まくりが全国より大きく高い会場に印 high", () => venue(t1, 1).cells[1].mark?.dir, "high"],
    ["差しには印を付けない", () => venue(t1, 1).cells[2].mark, null],
    ["30件未満の会場には印を付けない", () => venue(t1, 2).cells.map((c) => c.mark), [null, null, null, null, null, null]],
    ["件数の和が合わない会場は mismatch で全国から外す", () => {
      const t = tec([tRows(1, { 逃げ: 5 }, { total: 9 }), ...big]);
      return [venue(t, 1).status, t.national.venueCount];
    }, ["mismatch", 22]],
  ];
}

const list = cases(board);
const failures = list
  .map(([name, fn, expected]) => ({ name, expected, got: fn() }))
  .filter((c) => JSON.stringify(c.got) !== JSON.stringify(c.expected));
for (const c of failures) console.error(`  - ${c.name}: 期待 ${JSON.stringify(c.expected)} / 実際 ${JSON.stringify(c.got)}`);
if (failures.length > 0) throw new Error(`verify-all-venues-board: ${failures.length}件が失敗`);
console.log(`verify-all-venues-board: OK（${list.length}件）`);
