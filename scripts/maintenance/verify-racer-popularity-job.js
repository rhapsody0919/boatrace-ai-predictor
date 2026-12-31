// 「人気と実際の勝ち数」の書き手が、mode が off か行が無いときは何もせず、古い日から14日＋直近7日を数え、
// 走の無くなった行を 0 にし、shadow では書かず、オッズが全部無い日で止まることを守る。外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { countDay, pickDates, runRacerPopularityRecordJob } from "../lib/racerPopularityRecordJob.js";
import { runScrapeJob } from "../lib/scrapeJobs/cronWrapper.js";

const BOATS = [1, 2, 3, 4, 5, 6];
const TRIFECTA = Object.fromEntries(
  BOATS.flatMap((a) => BOATS.flatMap((b) => BOATS.filter((c) => a !== b && a !== c && b !== c).map((c) => [`${a}-${b}-${c}`, 100]))),
);
const day = (date, { odds = true } = {}) => ({
  odds: odds ? [{ race_id: `${date}-01-01`, trifecta_all: TRIFECTA }] : [],
  results: [{ race_id: `${date}-01-01`, rank1: 1, rank2: 2, rank3: 3, race_status: "normal", refund_boats: [] }],
  entries: BOATS.map((b) => ({ race_id: `${date}-01-01`, boat_number: b, racer_id: 4000 + b })),
  timings: [{ race_id: `${date}-01-01`, boat_number: 3, finish_mark: "転" }],
});
const fakeIo = ({ counted = [], missingOdds = [], existing = [] } = {}) => {
  const writes = [];
  return {
    writes,
    readCounted: async () => counted,
    readDay: async (_c, date) => day(date, { odds: !missingOdds.includes(date) }),
    readDayRacerIds: async () => existing,
    upsert: async (_c, table, rows, opts) => {
      if (!opts.dryRun) writes.push({ table, rows });
      return { written: opts.dryRun ? 0 : rows.length, error: null };
    },
  };
};

// レジストリへの登録は vercel.json の cron の行と同じ PR（行の無い登録は verify-scrape-monitor が拒む）。ここでは同じ形の定義を渡す
const DEFINITION = { kind: "daily", targetTimeJst: "08:20", leaseSec: 300, maxDurationSec: 300 };

test("mode が off か行が無ければ、書き手を呼ばない", async () => {
  for (const row of [null, { job: "racer_popularity_record", mode: "off" }]) {
    let called = 0;
    const store = { readState: async () => ({ available: true, row }), ensureRow: async () => {}, breakerStore: {} };
    const res = await runScrapeJob({
      job: "racer_popularity_record",
      definition: DEFINITION,
      store,
      run: async () => (called += 1),
    });
    assert.equal(res.body.skipped, "mode_off");
    assert.equal(called, 0);
  }
});

test("数える日は、古い順の未処理14日と、数え終えた直近7日", () => {
  const first = pickDates({ today: "2027-01-01", counted: [] });
  assert.deepEqual([first.dates[0], first.dates.at(-1), first.dates.length], ["2026-09-29", "2026-10-12", 14]);
  assert.equal(first.left, 94 - 14);
  const next = pickDates({ today: "2027-01-01", counted: first.dates });
  assert.deepEqual([next.dates[0], next.dates.at(-1), next.dates.length], ["2026-10-06", "2026-10-26", 21]);
  assert.equal(pickDates({ today: "2028-01-01", counted: [] }).dates[0], "2027-01-01", "初日は365日前より古くしない");
});

test("非完走の艇は走に数えて着に数えず、確率の合計は1着が1・3着内が3", () => {
  const { rows, races } = countDay("2026-10-01", day("2026-10-01"));
  assert.equal(races, 1);
  assert.deepEqual(rows.find((r) => r.racer_id === 4003), {
    racer_id: 4003, race_date: "2026-10-01", runs: 1, wins: 0, top3: 0, win_exp: 0.1667, top3_exp: 0.5,
  });
  assert.equal(rows.reduce((s, r) => s + r.top3_exp, 0), 3);
});

test("live は選手の行の後に日の行を書き、走の無くなった選手は 0。shadow は書かない", async () => {
  const io = fakeIo({ existing: [4001, 9999] });
  const res = await runRacerPopularityRecordJob({ client: {}, today: "2026-09-30", dryRun: false, io });
  assert.equal(res.outcome, "ok");
  assert.equal(res.incomplete, false);
  assert.deepEqual(io.writes.map((w) => w.table), ["racer_popularity_daily", "racer_popularity_days"]);
  assert.deepEqual(io.writes[0].rows.find((r) => r.racer_id === 9999).runs, 0);
  assert.equal(io.writes[0].rows.length, 7);

  const dry = fakeIo();
  await runRacerPopularityRecordJob({ client: {}, today: "2026-09-30", dryRun: true, io: dry });
  assert.deepEqual(dry.writes, []);
});

test("オッズが全部無い日で error にして、後の日へ進まない。時間切れと残りは incomplete", async () => {
  const io = fakeIo({ missingOdds: ["2026-09-30"] });
  const res = await runRacerPopularityRecordJob({ client: {}, today: "2026-10-03", dryRun: false, io });
  assert.equal(res.outcome, "error");
  assert.match(res.error, /2026-09-30/);
  assert.deepEqual(res.report.days, ["2026-09-29"]);

  const stopped = await runRacerPopularityRecordJob({ client: {}, today: "2026-10-03", dryRun: false, io: fakeIo(), shouldStop: () => true });
  assert.equal(stopped.incomplete, true);
  const behind = await runRacerPopularityRecordJob({ client: {}, today: "2027-01-01", dryRun: false, io: fakeIo() });
  assert.equal(behind.incomplete, true);
});

test("live の回の後で最後に数えた日が2日以上前なら alerts に出し、昨日まで数えたら出さない", async () => {
  const late = await runRacerPopularityRecordJob({ client: {}, today: "2027-01-01", dryRun: false, io: fakeIo() });
  assert.deepEqual(late.report.alerts.map((a) => a.key), ["stale"]);
  const fresh = await runRacerPopularityRecordJob({ client: {}, today: "2026-10-01", dryRun: false, io: fakeIo() });
  assert.equal(fresh.report.alerts, undefined);
});
