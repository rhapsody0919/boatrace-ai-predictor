#!/usr/bin/env node
/**
 * 配備の前の全件 E2E を定時ごとに数える関数（scripts/lib/e2ePrereleaseShadow.js、段 C2-2b）が、定時・間に合ったか・止めていたはずか・続いた最長を正しく出すことを守る。
 *
 * 守るもの:
 *   - run を作った時刻の後の最初の定時（UTC 02:45・08:45・20:45、日をまたぐ）
 *   - run-name の sha=、配備の前の全件でない run は数えない
 *   - 失敗ログの末尾の集計から赤と揺れの試験を取り、:行:列 を外した鍵にする（行の頭の job 名・時刻は外す）
 *   - 止めていたはず = 定時に間に合い、赤で、1つ前の完了した run に無かった赤がある。間に合わない回・前から続く赤だけの回は止めない
 *   - 出た先の配備は定時から1時間の内の最初の物。間の commit の本数と e2e-release の結論を添える
 *   - 続けて止めていたはずの最長
 * gh・ネットワークには触らない（材料は作って渡す）。
 */
import assert from "node:assert/strict";
import {
  preReleaseSha,
  shadowRows,
  shadowSummary,
  slotAfter,
  summaryTests,
  testKey,
} from "../lib/e2ePrereleaseShadow.js";

let n = 0;
function t(label, fn) {
  fn();
  n += 1;
  console.log(`ok   ${label}`);
}

const iso = (ms) => new Date(ms).toISOString();
t("定時は作った後の最初の UTC 02:45・08:45・20:45（日をまたぐ）", () => {
  assert.equal(
    iso(slotAfter(Date.parse("2026-12-23T01:45:10Z"))),
    "2026-12-23T02:45:00.000Z",
  );
  assert.equal(
    iso(slotAfter(Date.parse("2026-12-23T07:45:00Z"))),
    "2026-12-23T08:45:00.000Z",
  );
  assert.equal(
    iso(slotAfter(Date.parse("2026-12-23T19:45:00Z"))),
    "2026-12-23T20:45:00.000Z",
  );
  assert.equal(
    iso(slotAfter(Date.parse("2026-12-23T21:00:00Z"))),
    "2026-12-24T02:45:00.000Z",
  );
  assert.equal(
    iso(slotAfter(Date.parse("2026-12-23T08:45:00Z"))),
    "2026-12-23T20:45:00.000Z",
  );
});

t("run-name の sha= だけを数える", () => {
  assert.equal(
    preReleaseSha("E2E Nightly pre-release sha=ac74b6d9d0"),
    "ac74b6d9d0",
  );
  assert.equal(preReleaseSha("E2E Nightly (全件と網羅の表)"), null);
});

const LOG = [
  "e2e-shard (8/8)\tUNKNOWN STEP\t2026-12-22T20:29:00.6928736Z   1 failed",
  "e2e-shard (8/8)\tUNKNOWN STEP\t2026-12-22T20:29:00.6930000Z     [smoke] › a-page.spec.js:158:1 › 押すと一覧へ ──────",
  "e2e-shard (8/8)\tUNKNOWN STEP\t2026-12-22T20:29:00.6931000Z   1 flaky",
  "e2e-shard (8/8)\tUNKNOWN STEP\t2026-12-22T20:29:00.6932000Z     [layout-wide] › layout/b-card.spec.js:8:3 › 並び › はみ出さない ────",
  "e2e-shard (8/8)\tUNKNOWN STEP\t2026-12-22T20:29:00.6933000Z   222 skipped",
  "e2e-shard (8/8)\tUNKNOWN STEP\t2026-12-22T20:29:00.6934000Z     [smoke] › c-other.spec.js:1:1 › 数えない行",
  "e2e-shard (8/8)\tUNKNOWN STEP\t2026-12-22T20:29:00.6935000Z   1140 passed (23.7m)",
].join("\n");
t("失敗ログの末尾の集計から赤と揺れの鍵を取る", () => {
  assert.deepEqual(summaryTests(LOG), {
    failed: ["[smoke] › a-page.spec.js › 押すと一覧へ"],
    flaky: ["[layout-wide] › layout/b-card.spec.js › 並び › はみ出さない"],
  });
  assert.equal(
    testKey("  [smoke] › x.spec.js:12:3 › 題 ───"),
    "[smoke] › x.spec.js › 題",
  );
});

const run = (
  id,
  createdAt,
  updatedAt,
  conclusion,
  failed = [],
  status = "completed",
) => ({
  id,
  createdAt,
  updatedAt,
  status,
  conclusion,
  runName: `E2E Nightly pre-release sha=${String(id).repeat(7).slice(0, 7)}`,
  failed,
});
const RUNS = [
  run(3, "2026-12-23T19:45:00Z", "2026-12-23T20:10:00Z", "failure", ["A", "B"]),
  run(1, "2026-12-23T01:45:00Z", "2026-12-23T02:10:00Z", "failure", ["A"]),
  run(2, "2026-12-23T07:45:00Z", "2026-12-23T08:10:00Z", "failure", ["A"]),
  run(4, "2026-12-24T01:45:00Z", "2026-12-24T02:50:00Z", "failure", ["C"]),
  run(5, "2026-12-24T07:45:00Z", "2026-12-24T08:20:00Z", "failure", ["D"]),
  { ...run(6, "2026-12-24T07:50:00Z", "x", null), runName: "E2E Nightly" },
];
const DEPLOYS = [
  { sha: "dep1", createdAt: "2026-12-23T02:50:00Z" },
  { sha: "dep1b", createdAt: "2026-12-23T03:10:00Z" },
  { sha: "late", createdAt: "2026-12-23T10:00:00Z" },
];
const rows = shadowRows(
  RUNS,
  DEPLOYS,
  (base, head) => (base === "1111111" && head === "dep1" ? 3 : null),
  (sha) => (sha === "dep1" ? "success" : null),
);

t("作った順に並べ、配備の前の全件でない run を外す", () => {
  assert.deepEqual(
    rows.map((r) => r.runId),
    [1, 2, 3, 4, 5],
  );
});
t(
  "止めていたはず: 前に無かった赤がある回だけ（最初の回は全部が新しい）",
  () => {
    assert.deepEqual(
      rows.map((r) => r.wouldBlock),
      [true, false, true, false, true],
    );
    assert.deepEqual(rows[2].newReds, ["B"]);
  },
);
t("定時に間に合わない回は止めない（網なしで出る）", () => {
  assert.equal(rows[3].onTime, false);
  assert.deepEqual(rows[3].newReds, ["C"]);
});
t("出た先は定時から1時間の内の最初の配備・間の commit・e2e-release", () => {
  assert.deepEqual(
    [rows[0].deployedSha, rows[0].commitsAfter, rows[0].release],
    ["dep1", 3, "success"],
  );
  assert.deepEqual([rows[1].deployedSha, rows[1].commitsAfter], [null, null]);
});
t(
  "まとめ: 間に合った回・止めていたはずの回・続けて止めていたはずの最長",
  () => {
    assert.deepEqual(shadowSummary(rows), {
      slots: 5,
      onTime: 4,
      wouldBlock: 3,
      longestBlockStreak: 1,
    });
    const streak = shadowSummary([
      { wouldBlock: true, onTime: true },
      { wouldBlock: true, onTime: true },
      { wouldBlock: false, onTime: true },
    ]);
    assert.equal(streak.longestBlockStreak, 2);
  },
);

console.log(`verify-e2e-prerelease-shadow: ${n} 件 OK`);
