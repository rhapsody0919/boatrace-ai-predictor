// 全国・全場の表のスリット隊形×コース（src/pure/slitCourseBoard.js）が、RPC の件数から行・コースの率を出し、その形でないレースと |z|>3.24 で比べた所だけ色を付けて形を問わないとの差を添え、30R 未満・0R・まだ数えていない・書きかけ・止まった窓を書き分けることを守る（docs/design/wt-all-venues-board/db-draft.md §2）
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSlitCourseBoard, SLIT_BOARD_ROWS } from "../../src/pure/slitCourseBoard.js";

const six = (a) => a;
// 率は浮動小数（55.00000000000001 等）なので小数1桁（画面の字）で比べる
const r1 = (x) => Math.round(x * 10) / 10;
/** 形を問わない 1000R（1コースの1着 550）。イン凹み 200R（1着 80＝40%）、横一線 20R、2コース凹み 300R（全国並み） */
const RAW = {
  window_from: "2026-09-05",
  window_to: "2026-12-03",
  days_expected: 90,
  days_counted: 90,
  days_inconsistent: 0,
  rule_versions: [1],
  forms: [
    { form: "all", races: 1000, first: six([550, 140, 120, 100, 60, 30]), top2: six([720, 380, 330, 280, 180, 110]), top3: six([800, 500, 480, 450, 400, 370]) },
    { form: "d1", races: 200, first: six([80, 40, 30, 25, 15, 10]), top2: six([110, 90, 70, 60, 40, 30]), top3: six([130, 110, 100, 90, 80, 90]) },
    { form: "flat", races: 20, first: six([19, 1, 0, 0, 0, 0]), top2: six([20, 10, 5, 3, 1, 1]), top3: six([20, 15, 10, 8, 5, 2]) },
    { form: "d2", races: 300, first: six([165, 42, 36, 30, 18, 9]), top2: six([216, 114, 99, 84, 54, 33]), top3: six([240, 150, 144, 135, 120, 111]) },
  ],
};
const TODAY = "2026-12-04";

test("行の順・率・色の判定・差・30R 未満・0R", () => {
  const b = buildSlitCourseBoard(RAW, { metric: "first", today: TODAY });
  assert.deepEqual(b.rows.map((r) => r.form), SLIT_BOARD_ROWS);
  assert.equal(b.empty, false);
  assert.equal(b.stale, false);
  const all = b.rows[0];
  assert.equal(r1(all.cells[0].rate), 55);
  assert.equal(all.cells[0].mark, null, "形を問わないは比べる相手で色なし");
  const d1 = b.rows.find((r) => r.form === "d1");
  // 40% 対 その形でない 470/800＝58.75%。大きく低い
  assert.equal(r1(d1.cells[0].rate), 40);
  assert.equal(d1.cells[0].mark.dir, "low");
  assert.equal(r1(d1.cells[0].mark.diff), -15, "見せる差は形を問わない（55%）との差");
  // 2コース凹みは全国並み → 色なし
  assert.ok(b.rows.find((r) => r.form === "d2").cells.every((c) => c.mark === null));
  // 30R 未満は灰で色なし（95% でも）
  const flat = b.rows.find((r) => r.form === "flat");
  assert.equal(flat.cells[0].few, true);
  assert.equal(flat.cells[0].mark, null);
  // RPC に無い形は 0R で「—」
  const wall = b.rows.find((r) => r.form === "wall");
  assert.equal(wall.races, 0);
  assert.equal(wall.cells[0].rate, null);
  const h = b.headline;
  assert.deepEqual([h.form, h.course, r1(h.rate), r1(h.base), r1(h.diff)], ["d1", 1, 40, 55, -15]);
  // 率の切り替え: 2着以内
  const t2 = buildSlitCourseBoard(RAW, { metric: "top2", today: TODAY });
  assert.equal(r1(t2.rows[0].cells[0].rate), 72);
  assert.equal(r1(t2.rows.find((r) => r.form === "d1").cells[0].rate), 55);
});

test("まだ数えていない・書きかけ・版の混在・欠けた日・止まった窓・不正", () => {
  const empty = buildSlitCourseBoard({ window_from: null, window_to: null, days_expected: 0, days_counted: 0, days_inconsistent: 0, rule_versions: [], forms: [] }, { metric: "first", today: TODAY });
  assert.deepEqual([empty.empty, empty.rows, empty.updating], [true, [], false]);
  assert.equal(buildSlitCourseBoard({ ...RAW, days_inconsistent: 1 }, { metric: "first", today: TODAY }).updating, true);
  assert.equal(buildSlitCourseBoard({ ...RAW, rule_versions: [1, 2] }, { metric: "first", today: TODAY }).updating, true);
  assert.equal(buildSlitCourseBoard({ ...RAW, days_counted: 87 }, { metric: "first", today: TODAY }).missingDays, 3);
  assert.equal(buildSlitCourseBoard(RAW, { metric: "first", today: "2026-12-06" }).stale, false, "3日前までは止まっていない");
  assert.equal(buildSlitCourseBoard(RAW, { metric: "first", today: "2026-12-07" }).stale, true);
  assert.throws(() => buildSlitCourseBoard({ ...RAW, forms: [...RAW.forms, { form: "zigzag", races: 1 }] }, { metric: "first", today: TODAY }), /知らない形/);
  assert.throws(() => buildSlitCourseBoard(RAW, { metric: "top4", today: TODAY }), /知らない率/);
});
