#!/usr/bin/env node
/**
 * 部品の置き場（item の欄 pc の x・y・w・h、12列×40px）を読んでも書き戻さず、古い保存から空きなく置き、古い版の書き込みで消えないこと（ADR-0108 の追記 2026-12-17）。
 *
 * 1. posOf: 形の版 v=1 で範囲の中の整数だけを置き場とし、ほかは null（計算で置く）。hasNewerPos は新しい形の版を見つける
 * 2. 古い保存（pc 無し）: span・rows から幅と段を作り、段ごとに左から詰めて右に空きを残さない（既定の並びも同じ）
 * 3. resolvePositions: 重なりが無く 12列の内に収まり、上へ詰める。もう一度解いても同じ。入力を変えない
 * 4. pc の無い部品（後から足した物）は、置いた部品の下に置き、置いた部品は動かさない
 * 5. 古い版の書き手（足す・外す・並べ替え・大きさ・ピン・＋気になる）は、触れない item の pc を残す
 * 6. setPositions: 渡した鍵の pc だけ書き、ほかの欄と並びを残す。範囲の外・知らない鍵は invalid で何も変えない
 * 7. drawOrder: 画面の並び（Tab の順）は (y, x) の順
 *
 *   node scripts/maintenance/verify-layout-pos.js
 */
import assert from "node:assert/strict";
import {
  posOf, hasNewerPos, rowsToH, resolvePositions, compact, drawOrder, setPositions,
  COLS, SPAN_W, DEFAULT_W, DEFAULT_H, H_MIN, H_MAX, POS_VERSION,
} from "../../src/pure/layoutPos.js";
import { addItem, moveItem, removeItem, itemKey } from "../../src/pure/indicatorLayout.js";
import { setItemSize } from "../../src/pure/layoutSize.js";
import { MY_RACE_CATALOG } from "../../src/pure/myRaceParts.js";
import { MY_CATALOG, togglePinItems, toggleSubjectItems } from "../../src/pure/myParts.js";

const C = MY_RACE_CATALOG;
const T = "2026-12-17";
const pc = (x, y, w, h, v = POS_VERSION) => ({ v, x, y, w, h });
const strip = (ps) => ps.map(({ x, y, w, h }) => ({ x, y, w, h }));

/** 重なりが無く、12列の内に収まる */
function assertSound(ps, label) {
  for (const p of ps) {
    assert.ok(p.x >= 0 && p.y >= 0 && p.w >= 1 && p.x + p.w <= COLS, `${label}: 列の内 ${JSON.stringify(p)}`);
    assert.ok(p.h >= H_MIN && p.h <= H_MAX, `${label}: 段の範囲 ${JSON.stringify(p)}`);
  }
  ps.forEach((a, i) => ps.slice(i + 1).forEach((b) => {
    const hit = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    assert.ok(!hit, `${label}: 重なり ${JSON.stringify(a)} ${JSON.stringify(b)}`);
  }));
}

/** 段（同じ y で始まる部品）ごとに幅の合計が 12 で、右に空きが無い */
function assertNoRightGap(ps, label) {
  const rows = new Map();
  for (const p of ps) rows.set(p.y, (rows.get(p.y) ?? 0) + p.w);
  for (const [y, sum] of rows) assert.equal(sum, COLS, `${label}: y=${y} の段の幅の合計`);
}

// 1. posOf・hasNewerPos
assert.deepEqual(posOf({ pc: pc(0, 0, 6, 8) }), { x: 0, y: 0, w: 6, h: 8 });
assert.deepEqual(posOf({ pc: pc(6, 3, 6, H_MAX) }), { x: 6, y: 3, w: 6, h: H_MAX });
for (const bad of [
  undefined, null, "x", [], { v: 2, x: 0, y: 0, w: 6, h: 8 }, { x: 0, y: 0, w: 6, h: 8 },
  pc(7, 0, 6, 8), pc(-1, 0, 6, 8), pc(0, -1, 6, 8), pc(0, 0, 0, 8), pc(0, 0, 13, 8),
  pc(0, 0, 6, H_MIN - 1), pc(0, 0, 6, H_MAX + 1), pc(0.5, 0, 6, 8), pc("0", 0, 6, 8),
]) assert.equal(posOf({ pc: bad }), null, `壊れた置き場 ${JSON.stringify(bad)} は計算で置く`);
assert.equal(posOf(undefined), null);
assert.equal(hasNewerPos([{ card: "a", pc: pc(0, 0, 6, 8, 2) }]), true, "新しい形の版");
assert.equal(hasNewerPos([{ card: "a", pc: pc(0, 0, 6, 8) }, { card: "b" }]), false);
assert.equal(hasNewerPos(null), false);

// 2. 古い保存（pc 無し）から置く
assert.deepEqual(Object.values(SPAN_W), [4, 6, 8, 12], "1/3・1/2・2/3・全幅の列数（12列）");
assert.deepEqual([1, 2, 3, 4].map(rowsToH), [3, 7, 10, 13], "案1.5 の段（160px）→ 40px の段");
const defaults = resolvePositions(C.defaults);
assertSound(defaults, "既定");
assertNoRightGap(defaults, "既定");
assert.deepEqual(strip(defaults), [
  { x: 0, y: 0, w: DEFAULT_W, h: DEFAULT_H }, { x: 6, y: 0, w: 6, h: DEFAULT_H },
  { x: 0, y: DEFAULT_H, w: 6, h: DEFAULT_H }, { x: 6, y: DEFAULT_H, w: 6, h: DEFAULT_H },
], "既定の4つは 1/2 の2段");
const mixed = [
  { card: "myRace.before", span: 1, rows: 2 }, { card: "myRace.period.winRate" },
  { card: "myRace.meet.score", span: 4 }, { card: "myRace.motor.top2Rate", span: 3, rows: 1 },
];
const mixedPos = resolvePositions(mixed);
assertSound(mixedPos, "大きさつき");
assertNoRightGap(mixedPos, "大きさつき");
assert.deepEqual(strip(mixedPos), [
  { x: 0, y: 0, w: 4, h: 8 }, { x: 4, y: 0, w: 8, h: 8 }, // 1/3＋1/2 の段は右端まで伸ばし、段の高さをそろえる
  { x: 0, y: 8, w: 12, h: DEFAULT_H },
  { x: 0, y: 16, w: 12, h: 3 }, // 2/3 だけの段は右端まで
]);
const odd = resolvePositions(C.defaults.slice(0, 3));
assertNoRightGap(odd, "3つ（最後が1つだけの段）");
assert.equal(odd[2].w, COLS, "1つだけの段は全幅");
const wide = resolvePositions(C.defaults, (card) => (card === "myRace.before" ? { minW: 8 } : {}));
assertNoRightGap(wide, "部品ごとの最小の幅");
assert.equal(wide[0].w, COLS, "最小の幅 8 の隣に 1/2 が入らないので、段の右端まで伸ばす");
const tall = resolvePositions(C.defaults, (card) => (card === "myRace.before" ? { defH: 12 } : {}));
assert.equal(tall[0].h, 12, "部品ごとの既定の段");
assert.equal(tall[1].h, 12, "同じ段の高さはそろえる");

// 3. 解く: 重なり・はみ出し・上へ詰める・もう一度解いても同じ・入力を変えない
const placed = [
  { card: "myRace.before", pc: pc(0, 5, 6, 8) }, // 上が空いている → 上へ詰まる
  { card: "myRace.period.winRate", pc: pc(3, 0, 6, 4) }, // before と列が重なる
  { card: "myRace.meet.score", pc: pc(0, 40, 12, 4) },
];
const snapshot = JSON.stringify(placed);
const solved = resolvePositions(placed);
assertSound(solved, "置き場つき");
assert.deepEqual(strip(solved), [
  { x: 0, y: 4, w: 6, h: 8 }, { x: 3, y: 0, w: 6, h: 4 }, { x: 0, y: 12, w: 12, h: 4 },
], "上へ詰め、重なる物は下へ");
assert.equal(JSON.stringify(placed), snapshot, "入力を変えない");
const again = resolvePositions(placed.map((it, i) => ({ ...it, pc: pc(solved[i].x, solved[i].y, solved[i].w, solved[i].h) })));
assert.deepEqual(again, solved, "もう一度解いても同じ");
assert.deepEqual(compact([{ x: 0, y: 9, w: 4, h: 4 }, { x: 4, y: 3, w: 8, h: 4 }]), [{ x: 0, y: 0, w: 4, h: 4 }, { x: 4, y: 0, w: 8, h: 4 }]);
assert.deepEqual(
  compact([{ x: 0, y: 0, w: 12, h: 4 }, { x: 0, y: 20, w: 6, h: 4 }]),
  [{ x: 0, y: 0, w: 12, h: 4 }, { x: 0, y: 4, w: 6, h: 4 }],
  "上の部品を飛び越えない",
);
const shrunk = resolvePositions([{ card: "myRace.before", pc: pc(10, 0, 2, 4) }], () => ({ minW: 6, minH: 6 }));
assert.deepEqual(strip(shrunk), [{ x: 6, y: 0, w: 6, h: 6 }], "最小より細い・低い置き場は広げ、はみ出す時は左へ寄せる（保存は変えない）");

// 4. pc の無い部品は置いた部品の下へ。置いた部品は動かさない
const withNew = resolvePositions([
  { card: "myRace.before", pc: pc(0, 0, 8, 6) }, { card: "myRace.period.winRate", pc: pc(8, 0, 4, 10) },
  { card: "myRace.meet.score" },
]);
assertSound(withNew, "後から足した");
assert.deepEqual(strip(withNew.slice(0, 2)), [{ x: 0, y: 0, w: 8, h: 6 }, { x: 8, y: 0, w: 4, h: 10 }], "置いた部品は動かさない");
assert.deepEqual(withNew[2], { x: 0, y: 10, w: 12, h: DEFAULT_H }, "足した物は一番下に全幅で");

// 5. 古い版の書き手が pc を残す
const K = (card) => itemKey({ card }, C);
const raw = [
  { card: "myRace.before", pc: pc(0, 0, 6, 8) }, { card: "myRace.period.winRate", span: 2, pc: pc(6, 0, 6, 8) },
  { card: "myRace.meet.score", pc: pc(0, 8, 12, 4) },
];
const keepsPc = (items, label) => {
  for (const it of raw) {
    const now = items.find((x) => x.card === it.card);
    if (now) assert.deepEqual(now.pc, it.pc, `${label}: ${it.card} の pc が残る`);
  }
};
keepsPc(addItem(raw, { card: "myRace.motor.top2Rate" }, C, T).items, "足す");
keepsPc(removeItem(raw, K("myRace.meet.score"), C, T).items, "外す");
keepsPc(moveItem(raw, K("myRace.meet.score"), K("myRace.before"), C, T).items, "並べ替え");
keepsPc(setItemSize(raw, K("myRace.before"), { span: 4 }, C, T).items, "大きさ（案1.5）");
const myRaw = [
  { card: "my.upcomingDeadline", pc: pc(0, 0, 12, 6) },
  { card: "racer.courseStats", params: { racerId: 4444 }, pc: pc(0, 6, 6, 8) },
  { card: "racer.courseStats", params: { racerId: 5555 }, pc: pc(6, 6, 6, 8) },
  { card: "race.pins", params: { raceIds: [`${T}-01-01`] }, pc: pc(0, 14, 12, 6) },
];
const pinned = togglePinItems(myRaw, `${T}-02-03`, T);
assert.equal(pinned.result, "added");
assert.deepEqual(pinned.items.map((it) => it.pc), myRaw.map((it) => it.pc), "ピンを足しても全部の pc が残る");
const followed = toggleSubjectItems(myRaw, { card: "venue.courseFirstRate", params: { venueCode: 3 } }, T);
assert.equal(followed.result, "added");
assert.deepEqual(followed.items.slice(0, 4).map((it) => it.pc), myRaw.map((it) => it.pc), "＋気になるでも pc が残る");
const racers = resolvePositions(myRaw);
assert.notDeepEqual(racers[1], racers[2], "同じ部品の別の選手は別の置き場");

// 6. setPositions
const before = JSON.stringify(raw);
const moved = setPositions(raw, { [K("myRace.meet.score")]: { x: 6, y: 0, w: 6, h: 4 } }, C, T);
assert.equal(moved.result, "placed");
assert.deepEqual(moved.items[2], { card: "myRace.meet.score", pc: pc(6, 0, 6, 4) });
assert.deepEqual(moved.items.slice(0, 2), raw.slice(0, 2), "ほかの item はそのまま（span も残る）");
assert.equal(JSON.stringify(raw), before, "入力を変えない");
for (const bad of [
  {}, { [K("myRace.meet.score")]: { x: 8, y: 0, w: 6, h: 4 } }, { [K("myRace.meet.score")]: { x: 0, y: 0, w: 6, h: 1 } },
  { [K("myRace.motor.top2Rate")]: { x: 0, y: 0, w: 6, h: 4 } },
]) {
  const r = setPositions(raw, bad, C, T);
  assert.equal(r.result, "invalid", `invalid: ${JSON.stringify(bad)}`);
  assert.deepEqual(r.items, raw);
}
const fromDefault = setPositions(null, { [K("myRace.before")]: { x: 0, y: 0, w: 12, h: 6 } }, C, T);
assert.equal(fromDefault.result, "placed", "保存が無ければ既定の上に書く");
assert.equal(fromDefault.items.length, C.defaults.length);
assert.equal(MY_CATALOG.defaults.every((it) => it.pc === undefined), true, "既定の item は置き場を持たない（最初の並びに戻すと置き場も消える）");

// 7. drawOrder
assert.deepEqual(drawOrder([{ x: 6, y: 0 }, { x: 0, y: 8 }, { x: 0, y: 0 }]), [2, 0, 1]);

console.log("verify-layout-pos: OK");
