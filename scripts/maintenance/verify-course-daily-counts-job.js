// 日ごとの数の表の毎朝の数え直し（scripts/lib/courseDailyCountsJob.js）と過去分の CLI が、窓14日を [始め, 終わり) で1回呼び、62日以下の月に分け、shadow で書かず、失敗・0走を成功にしないことを守る
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  COURSE_DAILY_MAX_SPAN_DAYS,
  COURSE_DAILY_RPC,
  COURSE_DAILY_WINDOW_DAYS,
  monthSpans,
  nightlyWindow,
  runCourseDailyCountsJob,
} from "../lib/courseDailyCountsJob.js";
import { parseArgs } from "./backfill-course-daily-counts.js";
import { KFILE_SYNC_LOOKBACK_DAYS } from "../lib/kfileSync.js";

const TODAY = "2026-12-13";
const ok = (runs = 1200) => ({ runs, course: { written: 3, deleted: 1 }, waku: { written: 2, deleted: 0 } });

function fakeClient(reply) {
  const calls = [];
  return { calls, rpc: async (name, args) => (calls.push({ name, args }), reply) };
}

const days = (a, b) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000;

test("窓は Kファイルの同期と中止の解除の大きい方の14日、今日を含まない", () => {
  // 直書きの 14 が、Kファイルの同期が進入を後から埋める範囲を下回ったら落とす（db-draft.md §4）。
  // 誤った中止を外す範囲（resultHandlers.js の CANCELLATION_CLEAR_LOOKBACK_DAYS＝14）は、import すると結果の取得の依存一式の
  // 変異を落とさない verify になる（guard-weakening）ので、ここでは照らさない
  assert.ok(COURSE_DAILY_WINDOW_DAYS >= KFILE_SYNC_LOOKBACK_DAYS);
  assert.equal(COURSE_DAILY_WINDOW_DAYS, 14);
  assert.deepEqual(nightlyWindow(TODAY), { from: "2026-11-29", to: TODAY });
});

test("live は RPC を窓で1回呼び、書いた・消した行と数えた走を返す", async () => {
  const client = fakeClient({ data: ok(), error: null });
  const res = await runCourseDailyCountsJob({ client, today: TODAY, dryRun: false, log: () => {} });
  assert.deepEqual(client.calls, [{ name: COURSE_DAILY_RPC, args: { p_from: "2026-11-29", p_to: TODAY } }]);
  assert.equal(res.outcome, "ok");
  assert.equal(res.rowsWritten, 6);
  assert.equal(res.rowsParsed, 1200);
  assert.equal(res.rowsExpected, 1);
});

test("値の変わらない日は書き込み0でも成功", async () => {
  const same = { runs: 1200, course: { written: 0, deleted: 0 }, waku: { written: 0, deleted: 0 } };
  const res = await runCourseDailyCountsJob({ client: fakeClient({ data: same, error: null }), today: TODAY, dryRun: false, log: () => {} });
  assert.equal(res.outcome, "ok");
  assert.equal(res.rowsWritten, 0);
});

test("shadow は RPC を呼ばない（呼ぶと書く）", async () => {
  const client = fakeClient({ data: ok(), error: null });
  const res = await runCourseDailyCountsJob({ client, today: TODAY, dryRun: true, log: () => {} });
  assert.equal(client.calls.length, 0);
  assert.equal(res.outcome, "ok");
  assert.equal(res.rowsWritten, 0);
});

test("RPC の失敗・想定外の返りは throw、0走は error", async () => {
  const run = (reply) => runCourseDailyCountsJob({ client: fakeClient(reply), today: TODAY, dryRun: false, log: () => {} });
  await assert.rejects(run({ data: null, error: { message: "timeout" } }), /timeout/);
  await assert.rejects(run({ data: null, error: null }), /想定と違う/);
  await assert.rejects(run({ data: { runs: 5 }, error: null }), /想定と違う/);
  const zero = await run({ data: ok(0), error: null });
  assert.equal(zero.outcome, "error");
  assert.match(zero.error, /0/);
});

test("過去分は暦の月で切れ目なく分け、どの組も RPC の上限以下", () => {
  const spans = monthSpans("2025-12-02", "2026-12-12");
  assert.equal(spans[0][0], "2025-12-02");
  assert.equal(spans.at(-1)[1], "2026-12-12");
  for (let i = 1; i < spans.length; i += 1) assert.equal(spans[i][0], spans[i - 1][1]);
  for (const [f, t] of spans) {
    assert.ok(days(f, t) >= 1 && days(f, t) <= COURSE_DAILY_MAX_SPAN_DAYS, `${f}〜${t}`);
  }
  assert.deepEqual(monthSpans("2026-12-05", "2026-12-05"), []);
});

test("CLI の引数: 無ければ既定、--to は含まない、誤りは throw", () => {
  assert.deepEqual(parseArgs([]), { from: null, to: null, apply: false });
  assert.deepEqual(parseArgs(["--from=2026-11-01", "--to=2026-12-01", "--apply"]), {
    from: "2026-11-01", to: "2026-12-01", apply: true,
  });
  assert.throws(() => parseArgs(["--from=2026-12-01", "--to=2026-12-01"]));
  assert.throws(() => parseArgs(["--from=20261201"]));
  assert.throws(() => parseArgs(["--force"]));
});
