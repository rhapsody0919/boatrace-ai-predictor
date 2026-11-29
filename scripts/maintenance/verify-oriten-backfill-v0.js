// オリジナル展示の過去分（段1）の V0（scripts/lib/boatcast/oritenBackfillV0.js と、ジョブの shadow の道）が、設計 oriten-backfill.md §6 どおりに数え、どのデータの表にも書かないことを守る
// - runV0 は書き込みの道具を受け取らない（どの表にも書かない）。V0 を終えた後は1件も取らない。夜が変われば今夜の数を0から
// - (a) 保存済みの content_hash と取り直しのハッシュを比べ、一致・不一致・403・版違いを分けて数える。300 件に届くまで合否を出さない
// - (a) を終えたら (b) kb の期間の抜き取り（月に2日・会場ごとに1レース）へ。日ごと・会場ごとの 200 の数と unrecognized を数える
// - 429 は今夜を止め、5xx はこの起動を止め、その日の途中の数は戻す（二重に数えない）
// - 純関数: pickSpread は端から端まで均等、kbSampleDates は 2024-03-11〜2025-12-02 の 11日・25日
// 外部接続なし（取得・DB は差し替え）
import { test } from "node:test";
import assert from "node:assert/strict";
import { V0_POLICY, kbSampleDates, pickSpread, runV0, v0Verdict } from "../lib/boatcast/oritenBackfillV0.js";
import { parseOritenText } from "../lib/boatcast/oritenParser.js";
import { THREE } from "./verifyData/oriten-backfill-fixtures.js";

// 多摩川1R の写しの、今の解析と computeOritenHash の値（固定。解析・ハッシュが変われば (a) の一致が崩れて落ちる）
const HASH = "738244c0f80f1b832aeb0b0c231b9fb756cf1c55cfdd150609627f477847c26b";
const VERSION = "boatcast-oriten-1";

// ジョブ（oritenBackfillJob.js）の env と同じ形を作り、runV0 を直に呼ぶ（ジョブの live の道はこの verify では見ない）
function harness({ stored = {}, targets = {}, status = () => 200, cursor = {}, canary = null } = {}) {
  const calls = { urls: [] };
  const io = {
    listStoredOriten: async (_c, date) => stored[date] ?? [],
    listTargets: async (_c, date) => ({ targets: (targets[date] ?? []).map((raceId) => ({ raceId, prev: null })), raceCount: 1 }),
  };
  const fetchOne = async (url) => {
    calls.urls.push(url);
    const s = status(url);
    return { status: s, parsed: s === 200 ? parseOritenText(THREE) : null, error: null };
  };
  const env = {
    ctx: { client: {}, shouldStop: () => false },
    io,
    cursor: { ...cursor },
    win: { inWindow: true, nightId: "2026-11-29" },
    lastDate: "2026-11-29",
    fetchDeps: {},
  };
  const canaryProblem = async () => canary;
  return { run: async () => ({ out: await runV0(env, { fetchOne, canaryProblem }), cursor: env.cursor }), calls };
}

const row = (raceId, hash = HASH, version = VERSION) => ({ race_id: raceId, content_hash: hash, parser_version: version });

test("純関数", () => {
  assert.deepEqual(pickSpread([1, 2, 3, 4, 5, 6, 7, 8, 9], 3), [1, 5, 9]);
  assert.deepEqual(pickSpread([1, 2], 5), [1, 2]);
  const dates = kbSampleDates();
  assert.equal(dates[0], "2024-03-11");
  assert.equal(dates.at(-1), "2025-11-25");
  assert.ok(dates.every((d) => /-(11|25)$/.test(d)));
  assert.equal(v0Verdict({ compared: 10, match: 10 }).pass, null);
  assert.equal(v0Verdict({ compared: 300, match: 297 }).pass, true);
  assert.equal(v0Verdict({ compared: 300, match: 290 }).pass, false);
});

test("(a) 比べて数え、書かない。保存の無い日を越えて (b) へ進む", async () => {
  const stored = {
    "2026-09-21": [row("2026-09-21-24-01"), row("2026-09-21-24-02", "x".repeat(64)), row("2026-09-21-24-03", HASH, "old"), row("2026-09-21-24-04")],
  };
  const h = harness({ stored, status: (u) => (u.endsWith("_24_04.txt") ? 403 : 200) });
  const res = await h.run();
  const a = res.cursor.v0.a;
  assert.equal(res.out.tried, 4);
  assert.deepEqual([a.compared, a.match, a.mismatch, a.otherVersion, a.missing], [2, 1, 1, 1, 1]);
  assert.deepEqual(a.mismatches, ["2026-09-21-24-02"]);
  assert.equal(res.cursor.v0.phase, "done", "前日までの保存の日を終えたら (b) へ進み、対象の無い (b) も終える");
});

test("(b) 会場ごとに1レース、日ごと・会場ごとに数える", async () => {
  const targets = { "2024-03-11": ["2024-03-11-24-01", "2024-03-11-24-02", "2024-03-11-23-01"] };
  const h = harness({ targets, cursor: { v0: { phase: "b", kbIndex: 0 } }, status: (u) => (u.includes("_23_") ? 403 : 200) });
  const res = await h.run();
  const b = res.cursor.v0.b;
  assert.deepEqual(b.dates["2024-03-11"], { targets: 2, ok: 1 });
  assert.deepEqual(b.venues["23"], { targets: 1, ok: 0 });
  assert.equal(h.calls.urls.filter((u) => u.includes("20240311_24_02")).length, 0, "会場ごとに1レースだけ");
  assert.equal(res.cursor.v0.phase, "done");
});

test("429 は今夜を止め、その日の途中の数を戻す", async () => {
  const stored = { "2026-09-21": [row("2026-09-21-24-01"), row("2026-09-21-24-02")] };
  const h = harness({ stored, status: (u) => (u.endsWith("_24_02.txt") ? 429 : 200) });
  const res = await h.run();
  assert.equal(res.out.stop, "stop_night");
  assert.equal(res.cursor.v0.a.compared, 0);
  assert.equal(res.cursor.v0.date, "2026-09-21", "同じ日を次に数え直す");
});

test("5xx はこの起動を止め、終えた段では取らない、夜が変われば数を0から", async () => {
  const stored = { "2026-09-21": [row("2026-09-21-24-01")] };
  const err = await harness({ stored, status: () => 500 }).run();
  assert.equal(err.out.stop, "error");
  const done = harness({ cursor: { v0: { phase: "done" } } });
  assert.equal((await done.run()).out.tried, 0);
  assert.equal(done.calls.urls.length, 0);
  const nextNight = await harness({ cursor: { v0: { phase: "done", night: { id: "2026-11-28", n: 999 } } } }).run();
  assert.deepEqual(nextNight.cursor.v0.night, { id: "2026-11-29", n: 0 });
  assert.equal(V0_POLICY.target, 300);
});
