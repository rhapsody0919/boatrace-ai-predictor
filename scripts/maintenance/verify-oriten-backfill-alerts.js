// オリジナル展示の過去分（段1）が止まったことが朝に知らされることを守る（設計 oriten-backfill.md §5・§7 の PR 5、ADR-0101 の追記 2026-11-29）
// - ジョブが自分で off にしたときの返り値の last_report.alerts に self_stopped があり、監視（evaluateJobStates）は mode が off でも
//   selfStopped の印がある行だけ、その alerts を出す。印の無い off の行は今までどおり何も出さない
// - 429 で今夜を止めたら、同じ夜の後の起動（stopped_tonight）の返り値にも stopped_night の知らせが残る（last_report が上書きされても消えない）
// 外部接続なし（取得・DB は差し替え）
import { test } from "node:test";
import assert from "node:assert/strict";
import { ORITEN_BACKFILL_JOB, runOritenBackfill } from "../lib/boatcast/oritenBackfillJob.js";
import { evaluateJobStates } from "../lib/scrapeJobs/monitorAlerts.js";
import { THREE } from "./verifyData/oriten-backfill-fixtures.js";

const NIGHT = new Date("2026-11-29T15:00:00Z"); // JST 11/30 00:00
const MORNING = new Date("2026-11-29T23:00:00Z"); // JST 11/30 08:00

function run({ status = () => 200, canaryOk = true, cursor = { date: "2025-06-13" } } = {}) {
  const io = {
    countTriedSince: async () => 0,
    listRetries: async () => [],
    listTargets: async (_c, date) => ({ targets: date === "2025-06-13" ? [{ raceId: "2025-06-13-24-01", prev: null }] : [], raceCount: 1 }),
    hasMetaColumns: async () => false,
    upsertProgress: async () => {},
    writeKbExtra: async () => 1,
    setModeOff: async () => {},
  };
  const politeFetch = async (url) => ({
    status: url.includes("20250614_12_01") || url.includes("20240311_24_01") ? 200 : status(url),
    text: async () => THREE,
    headers: { get: () => null },
  });
  const ctx = { mode: "live", now: () => NIGHT, politeFetch, client: {}, state: { cursor, consecutive_failures: 0 }, shouldStop: () => false };
  return runOritenBackfill(ctx, { io, pacer: { wait: async () => {} }, canary: async () => ({ ok: canaryOk, detail: "canary 403" }) });
}

const reportKeys = (alerts) => alerts.filter((a) => a.kind === "job_report").map((a) => a.key);

test("自分で off にした知らせは、off の行でも監視が出す", async () => {
  const res = await run({ canaryOk: false });
  assert.ok(res.report.alerts.some((a) => a.key === "self_stopped"));
  const row = { job: ORITEN_BACKFILL_JOB, mode: "off", consecutive_failures: 0, last_report: res.report };
  assert.deepEqual(reportKeys(evaluateJobStates([row], MORNING)), [`report:${ORITEN_BACKFILL_JOB}:self_stopped`]);
  const plainOff = { job: ORITEN_BACKFILL_JOB, mode: "off", consecutive_failures: 0, last_report: { alerts: [{ key: "x", text: "y" }] } };
  assert.deepEqual(evaluateJobStates([plainOff], MORNING), [], "印の無い off の行は今までどおり何も出さない");
});

test("今夜を止めた知らせは、同じ夜の後の起動でも残る", async () => {
  const first = await run({ status: () => 429 });
  assert.ok(first.report.alerts.some((a) => a.key === "stopped_night"));
  const later = await run({ cursor: first.cursor });
  assert.equal(later.report.skipped, "stopped_tonight");
  assert.ok(later.report.alerts.some((a) => a.key === "stopped_night" && /429/.test(a.text)));
  const row = { job: ORITEN_BACKFILL_JOB, mode: "live", consecutive_failures: 0, last_tick_at: MORNING.toISOString(), last_report: later.report };
  assert.ok(reportKeys(evaluateJobStates([row], MORNING)).includes(`report:${ORITEN_BACKFILL_JOB}:stopped_night`));
});
