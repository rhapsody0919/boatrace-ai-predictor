// 人気×枠番の着順の数の毎晩の集計（scripts/lib/popularityFinishDistributionJob.js）が、窓を月ごとに足して36行を 220 の表の型と CHECK のとおりに書き、窓の終わりを JST の昨日以前に限り、除いた数の期間を window_start にそろえ、0件・失敗・時間切れで書かないことを守る
import assert from "node:assert/strict";
import {
  runPopularityFinishDistributionJob,
  windowEndViolation,
  sumCells,
  buildRows,
  PF_RPC,
  PF_TABLE,
} from "../lib/popularityFinishDistributionJob.js";
import { monthRanges } from "../../src/pure/racerHistoryWindow.js";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { MIGRATION_220_SQL } from "./verifyData/popularity-finish-distribution-sql.js";
import { SCRAPE_JOBS } from "../lib/scrapeJobs/registry.js";

const quiet = () => {};
// JST 2026-12-03 08:00
const NOW = new Date("2026-12-02T23:00:00Z");
const TODAY = "2026-12-03";

// 窓の終わりの検査（ADR-0115 決定2）: JST の昨日は可、今日・先は不可
assert.equal(windowEndViolation("2026-12-02", NOW), null);
assert.match(windowEndViolation("2026-12-03", NOW), /ADR-0115/);
assert.match(windowEndViolation("2026-12-04", NOW), /ADR-0115/);
// UTC ではまだ 12/02 でも JST で 12/03 なら 12/02 は昨日
assert.equal(windowEndViolation("2026-12-02", new Date("2026-12-02T15:00:00Z")), null);
assert.match(windowEndViolation("2026-12-02", new Date("2026-12-02T14:59:00Z")), /ADR-0115/);

/** 1か月分の RPC の行。1番人気の1号艇と、同じオッズの 1/3 の重みのマスを返す */
const monthRows = (month) => [
  { popularity: 1, boat_number: 1, boats: "10", first_count: "6", second_count: "2", third_count: "1",
    races: 10, excluded: { no_odds: 1, not_six: 2 }, first_date: `2026-${String(month).padStart(2, "0")}-01`, last_date: "x" },
  { popularity: 2, boat_number: 2, boats: "0.33333333333333333333", first_count: "0.33333333333333333333",
    second_count: "0", third_count: "0", races: 10, excluded: { no_odds: 1, not_six: 2 }, first_date: `2026-${String(month).padStart(2, "0")}-01`, last_date: "x" },
];

function fakeClient({ failAt = null, emptyFrom = null } = {}) {
  const calls = [];
  return {
    calls,
    rpc: async (name, args) => {
      calls.push({ name, ...args });
      if (failAt !== null && calls.length === failAt) return { data: null, error: { message: "statement timeout" } };
      // 締切時のオッズが無い古い月は行を返さない
      if (emptyFrom !== null && calls.length <= emptyFrom) return { data: [], error: null };
      return { data: monthRows(Number(args.p_from.slice(5, 7))), error: null };
    },
  };
}

// 正常: 窓（365日前〜昨日）を月ごとに呼び、36行を書く。月の値は足し、無いマスは0
{
  const client = fakeClient({ emptyFrom: 10 });
  const writes = [];
  const upsert = async (c, table, rows, opts) => {
    writes.push({ table, rows, opts });
    return { written: rows.length, error: null };
  };
  const res = await runPopularityFinishDistributionJob({ client, today: TODAY, now: NOW, dryRun: false, upsert, log: quiet });
  assert.equal(res.outcome, "ok");
  const expected = monthRanges("2025-12-03", "2026-12-02");
  assert.deepEqual(client.calls.map((c) => [c.p_from, c.p_to]), expected, "窓を月ごとに呼ぶ");
  assert.ok(client.calls.every((c) => c.name === PF_RPC));
  const counted = expected.length - 10;
  assert.equal(writes.length, 1);
  const { table, rows, opts } = writes[0];
  assert.equal(table, PF_TABLE);
  assert.equal(rows.length, 36);
  assert.deepEqual(opts.keyColumns, ["scope", "popularity", "boat_number"]);
  const c11 = rows.find((r) => r.popularity === 1 && r.boat_number === 1);
  assert.equal(c11.boats, 10 * counted);
  assert.equal(c11.first_count, 6 * counted);
  assert.equal(c11.races, 10 * counted);
  assert.deepEqual(c11.excluded_races, { no_odds: counted, not_six: 2 * counted });
  assert.equal(c11.window_end, "2026-12-02");
  assert.equal(c11.window_start, "2026-10-01", "window_start は実際に数えた最も古い日");
  assert.equal(c11.window_days, 63);
  assert.equal(c11.last_updated, TODAY);
  assert.equal(c11.scope, "national");
  const c22 = rows.find((r) => r.popularity === 2 && r.boat_number === 2);
  assert.equal(c22.boats, 1, "1/3 を3か月足すと丸めの誤差なく1");
  assert.equal(c22.first_count, 1);
  const c66 = rows.find((r) => r.popularity === 6 && r.boat_number === 6);
  assert.deepEqual([c66.boats, c66.first_count, c66.second_count, c66.third_count], [0, 0, 0, 0], "無いマスは0");
  assert.equal(res.rowsParsed, 10 * counted, "rowsParsed はレースの数");
  // 36行の全部が同じ列を持ち（列の欠けで NULL に上書きしない）、220 の CHECK を満たす
  const cols = Object.keys(rows[0]).sort().join(",");
  for (const r of rows) {
    assert.equal(Object.keys(r).sort().join(","), cols);
    assert.ok(r.boats >= 0 && r.first_count + r.second_count + r.third_count <= r.boats);
    assert.ok(r.races > 0 && r.window_end >= r.window_start && r.excluded_races !== null);
  }
  assert.equal(opts.chunkColumn, "scope", "この表に race_id の列は無い");
}

// 丸めで CHECK (first+second+third <= boats) を破らない
{
  const sums = sumCells([[{ popularity: 3, boat_number: 4, boats: String(2 / 3), first_count: String(1 / 3),
    second_count: String(1 / 6), third_count: String(1 / 6), races: 1, excluded: {}, first_date: "2026-10-01" }]]);
  const row = buildRows(sums, { from: "2026-10-01", to: "2026-10-01", today: "2026-10-02" }).find((r) => r.popularity === 3 && r.boat_number === 4);
  assert.ok(row.first_count + row.second_count + row.third_count <= row.boats);
}

// 想定外のマスは throw（黙って捨てない）
assert.throws(() => sumCells([[{ popularity: 7, boat_number: 1, boats: "1", races: 1, excluded: {}, first_date: "2026-10-01" }]]), /想定外/);

// 窓の終わりが JST の今日以後になる today は error で書かない
{
  let wrote = false;
  const res = await runPopularityFinishDistributionJob({
    client: fakeClient(), today: "2026-12-04", now: NOW, dryRun: false, log: quiet,
    upsert: async () => { wrote = true; return { written: 0 }; },
  });
  assert.equal(res.outcome, "error");
  assert.match(res.error, /ADR-0115/);
  assert.equal(wrote, false);
}

// RPC の失敗は error にして書かない
{
  let wrote = false;
  const res = await runPopularityFinishDistributionJob({
    client: fakeClient({ failAt: 3 }), today: TODAY, now: NOW, dryRun: false, log: quiet,
    upsert: async () => { wrote = true; return { written: 0 }; },
  });
  assert.equal(res.outcome, "error");
  assert.match(res.error, /statement timeout/);
  assert.equal(wrote, false);
}

// 0件は error（期待は0でない）
{
  let wrote = false;
  const res = await runPopularityFinishDistributionJob({
    client: fakeClient({ emptyFrom: 99 }), today: TODAY, now: NOW, dryRun: false, log: quiet,
    upsert: async () => { wrote = true; return { written: 0 }; },
  });
  assert.equal(res.outcome, "error");
  assert.equal(wrote, false);
}

// 時間切れは数えかけを書かず incomplete（補足の起動が数え直す）
{
  let n = 0;
  let wrote = false;
  const res = await runPopularityFinishDistributionJob({
    client: fakeClient(), today: TODAY, now: NOW, dryRun: false, log: quiet,
    shouldStop: () => ++n > 3,
    upsert: async () => { wrote = true; return { written: 0 }; },
  });
  assert.equal(res.outcome, "ok");
  assert.equal(res.incomplete, true);
  assert.equal(wrote, false);
}

// dryRun はそのまま書き込みの関数に渡す（共通の upsertChangedRows が書かない）
{
  let seen = null;
  await runPopularityFinishDistributionJob({
    client: fakeClient(), today: TODAY, now: NOW, dryRun: true, log: quiet,
    upsert: async (c, t, rows, opts) => { seen = opts.dryRun; return { written: 0 }; },
  });
  assert.equal(seen, true);
}

// api の maxDuration はレジストリの maxDurationSec と同じ（Vercel はリテラルしか読まない）
{
  const api = await readFile(new URL("../../api/cron/popularity-finish-distribution.js", import.meta.url), "utf8");
  const def = SCRAPE_JOBS.popularity_finish_distribution;
  assert.ok(def, "registry に popularity_finish_distribution がある");
  assert.equal(Number(api.match(/maxDuration:\s*(\d+)/)[1]), def.maxDurationSec);
  assert.match(api, /now: ctx\.now\(\)/, "共通ラッパの時計を渡す");
}

// 本物の 220（PGlite）の RPC で数え、本物の表に書く。オッズは月の途中（09-29）から始まり、それより前の結果のあるレースは除いた数に入れない
{
  const db = new PGlite();
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;");
  await db.exec(`
    CREATE TABLE race_results(race_id VARCHAR PRIMARY KEY, rank1 SMALLINT, rank2 SMALLINT, rank3 SMALLINT, refund_boats SMALLINT[], race_status TEXT);
    CREATE TABLE race_odds_final(race_id VARCHAR PRIMARY KEY, win_all JSONB);
    CREATE TABLE race_start_timings(race_id VARCHAR, boat_number SMALLINT, finish_mark TEXT, PRIMARY KEY (race_id, boat_number));`);
  const odds = JSON.stringify({ 1: 1.5, 2: 3, 3: 3, 4: 8, 5: 12, 6: 20 });
  // 09-10 はオッズが無い（締切時のオッズが始まる前）。09-29・10-05 は数える。10-06 は取り逃し
  const races = [["2026-09-10-01-01", false], ["2026-09-29-01-01", true], ["2026-10-05-01-01", true], ["2026-10-06-01-01", false]];
  for (const [id, withOdds] of races) {
    await db.query("INSERT INTO race_results VALUES ($1, 1, 3, 2, null, 'normal')", [id]);
    if (withOdds) await db.query("INSERT INTO race_odds_final VALUES ($1, $2)", [id, odds]);
  }
  await db.exec(MIGRATION_220_SQL);
  const client = {
    rpc: async (name, args) => {
      const r = await db.query(`SELECT * FROM public.${name}($1::date, $2::date)`, [args.p_from, args.p_to]);
      return { data: r.rows, error: null };
    },
  };
  const upsert = async (c, table, rows) => {
    const keys = Object.keys(rows[0]);
    const params = keys.map((_, i) => "$" + (i + 1)).join(",");
    const sets = keys.map((k) => `${k} = EXCLUDED.${k}`).join(",");
    for (const row of rows) {
      const vals = keys.map((k) => (k === "excluded_races" ? JSON.stringify(row[k]) : row[k]));
      await db.query(
        `INSERT INTO public.${table} (${keys.join(",")}) VALUES (${params}) ON CONFLICT (scope, popularity, boat_number) DO UPDATE SET ${sets}`,
        vals,
      );
    }
    return { written: rows.length, error: null };
  };
  const res = await runPopularityFinishDistributionJob({ client, today: TODAY, now: NOW, dryRun: false, upsert, log: quiet });
  assert.equal(res.outcome, "ok", res.error);
  const t = await db.query(`SELECT count(*)::int n, max(races) races, sum(first_count)::float f, (sum(boats)/6)::float b,
    min(window_start)::text ws, max(excluded_races::text) ex FROM public.popularity_finish_distribution`);
  const got = t.rows[0];
  assert.equal(got.n, 36);
  assert.equal(got.races, 2);
  assert.equal(got.f, 2, "Σfirst = races");
  assert.equal(got.b, 2, "艇ごとの Σboats = races");
  assert.equal(got.ws, "2026-09-29");
  assert.deepEqual(JSON.parse(got.ex), { no_odds: 1, not_six: 0, zero_odds: 0 }, "09-10 は window_start より前なので数えない");
  // 2・3号艇が同じオッズ: 2番人気と3番人気に 0.5 ずつ。3号艇の2着
  const c = await db.query("SELECT second_count::float s, boats::float b FROM public.popularity_finish_distribution WHERE popularity = 3 AND boat_number = 3");
  assert.deepEqual(c.rows[0], { s: 1, b: 1 });
  await db.close();
}

console.log("verify-popularity-finish-distribution-job: OK");
