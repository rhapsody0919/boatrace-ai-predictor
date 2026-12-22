// スリット×コースの表の12通りの答えの作り直し（scripts/lib/slitCourseBoardRefresh.js）が、級4×期間3を1回ずつ集計して12行を1回で書き、失敗・jsonb でない戻りでは書かずに throw し、毎晩の回は日ごとの表が済んだ後だけ作り直して失敗を outcome:"error" に残すことを守る（docs/design/wt-all-venues-board/db-draft.md §7-3）
//   - compute は12回（all・A1・A2・B × 90・365・全期間 null）、upsert は1回・12行・キーは (board_class, period)・refreshed_at を比べない・failOnFetchError
//   - source_to は payload の window_to。dryRun は upsert に渡る
//   - compute の throw・null の戻り・upsert の error では書かない（throw）
//   - 毎晩の回: 日ごとが ok なら作り直して report.board に載せる、途中（incomplete）でも作る、error・止まった（stoppedAt）ときは作らない、作り直しの失敗は outcome:"error"
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  refreshSlitCourseBoard,
  runSlitCourseNightly,
  SC_CACHE_TABLE,
} from "../lib/slitCourseBoardRefresh.js";

const NOW = new Date("2026-12-22T00:00:00Z");
const fakeIo = ({ failAt = null, nullAt = null, upsertError = null } = {}) => {
  const computed = [];
  const upserts = [];
  return {
    computed,
    upserts,
    io: {
      computeBoard: async (_c, cls, days) => {
        const key = `${cls}-${days}`;
        computed.push(key);
        if (key === failAt) throw new Error("timeout");
        if (key === nullAt) return null;
        return { window_from: "2026-09-23", window_to: "2026-12-21", forms: [{ form: "all", races: days ?? 999 }], cls };
      },
      upsert: async (_c, table, rows, opts) => {
        upserts.push({ table, rows, opts });
        return { written: rows.length, error: upsertError };
      },
    },
  };
};

test("12通りを1回ずつ作り、12行を1回で書く", async () => {
  const f = fakeIo();
  const res = await refreshSlitCourseBoard({ client: {}, dryRun: false, now: NOW, io: f.io });
  assert.equal(f.computed.length, 12);
  assert.deepEqual(new Set(f.computed), new Set(["all", "A1", "A2", "B"].flatMap((c) => [`${c}-90`, `${c}-365`, `${c}-null`])));
  assert.equal(f.upserts.length, 1);
  const { table, rows, opts } = f.upserts[0];
  assert.equal(table, SC_CACHE_TABLE);
  assert.equal(rows.length, 12);
  assert.deepEqual(opts.keyColumns, ["board_class", "period"]);
  assert.equal(opts.onConflict, "board_class,period");
  assert.deepEqual(opts.ignoreColumns, ["refreshed_at"]);
  assert.equal(opts.failOnFetchError, true);
  assert.equal(opts.dryRun, false);
  const bAll = rows.find((r) => r.board_class === "B" && r.period === "all");
  assert.equal(bAll.payload.cls, "B");
  assert.equal(bAll.payload.forms[0].races, 999, "全期間は p_days に null を渡す");
  assert.equal(rows.find((r) => r.board_class === "A1" && r.period === "365").payload.forms[0].races, 365);
  assert.equal(bAll.source_to, "2026-12-21");
  assert.equal(bAll.refreshed_at, NOW.toISOString());
  assert.deepEqual([res.written, res.sourceTo, Object.keys(res.ms).length], [12, "2026-12-21", 12]);
  const dry = fakeIo();
  await refreshSlitCourseBoard({ client: {}, dryRun: true, now: NOW, io: dry.io });
  assert.equal(dry.upserts[0].opts.dryRun, true);
});

test("集計の失敗・jsonb でない戻り・書きの失敗では書かずに throw", async () => {
  const fail = fakeIo({ failAt: "A2-365" });
  await assert.rejects(refreshSlitCourseBoard({ client: {}, dryRun: false, io: fail.io }), /timeout/);
  assert.equal(fail.upserts.length, 0);
  const empty = fakeIo({ nullAt: "all-90" });
  await assert.rejects(refreshSlitCourseBoard({ client: {}, dryRun: false, io: empty.io }), /jsonb でない/);
  assert.equal(empty.upserts.length, 0);
  const bad = fakeIo({ upsertError: { message: "denied" } });
  await assert.rejects(refreshSlitCourseBoard({ client: {}, dryRun: false, io: bad.io }), /denied/);
});

test("毎晩の回: 日ごとが済んだ後だけ作り直し、失敗は outcome:error に残す", async () => {
  const opts = { client: {}, today: "2026-12-22", now: NOW, dryRun: false };
  const calls = [];
  const refresh = async (o) => {
    calls.push(o);
    return { written: 12, sourceTo: "2026-12-21", ms: {} };
  };
  const ok = await runSlitCourseNightly(opts, { runDaily: async () => ({ outcome: "ok", report: { to: "2026-12-21" } }), refresh });
  assert.equal(ok.outcome, "ok");
  assert.equal(ok.report.board.written, 12);
  assert.deepEqual([calls[0].dryRun, calls[0].now], [false, NOW]);
  const part = await runSlitCourseNightly(opts, { runDaily: async () => ({ outcome: "ok", incomplete: true, report: {} }), refresh });
  assert.equal(part.report.board.written, 12, "届き待ちの途中でも作る");
  assert.equal(calls.length, 2);
  const err = await runSlitCourseNightly(opts, { runDaily: async () => ({ outcome: "error", error: "x", report: {} }), refresh });
  const stop = await runSlitCourseNightly(opts, { runDaily: async () => ({ outcome: "ok", incomplete: true, report: { stoppedAt: "2026-12-20" } }), refresh });
  assert.equal(calls.length, 2, "error・止まった回は作らない");
  assert.deepEqual([err.outcome, stop.report.board], ["error", undefined]);
  const broken = await runSlitCourseNightly(opts, {
    runDaily: async () => ({ outcome: "ok", report: { to: "2026-12-21" } }),
    refresh: async () => {
      throw new Error("compute が無い");
    },
  });
  assert.equal(broken.outcome, "error");
  assert.match(broken.error, /要約の表の作り直し: compute が無い/);
  assert.equal(broken.report.to, "2026-12-21");
});
