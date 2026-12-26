// 会場の要約の分析の読みが、claude_ro の pg の道（pgReadClient）でも supabase の道と同じ行になり、1000行で切れず、READ ONLY の claude_ro でしか読まないことを守る
//   - 同じ材料を PGlite に入れて fetchVenueSummaryRacesFromFacts を通し、PostgREST の形の行から数えた結果と比べる（kb と本体、1000行を超える窓）
//   - venues の読み、facts が古い表を埋めていなければ止まること、表の読みの失敗が空でなくエラーになること
//   - beginReadOnly は claude_ro でなければ止まり、開いたトランザクションでは書けない
// 外部接続なし
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { pgReadClient, beginReadOnly } from "../lib/pgReadClient.js";
import { venueSummaryRacesFromFacts, fetchVenueSummaryRacesFromFacts } from "../lib/venueSummaryFacts.js";

const db = new PGlite();
const query = (text, values) => db.query(text, values);
const client = pgReadClient(query);

/** 1日24場×9R。kb は 2025-12-01、本体は 2026-10-01。どちらも艇の行が1000を超える */
const raceRows = [["2025-12-01", "kb"], ["2026-10-01", "main"]].flatMap(([date, era]) =>
  Array.from({ length: 216 }, (_, i) => {
    const venue = (i % 24) + 1, no = Math.floor(i / 24) + 1;
    const first = (i % 6) + 1;
    return {
      race_id: `${date}-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`,
      era, race_date: date, venue_code: venue, has_result: i !== 3, race_status: i === 4 ? "no_race" : null,
      technique: i === 5 ? null : ["逃げ", "差し", "まくり"][i % 3],
      finish_order: i === 6 ? null : [0, 1, 2, 3, 4, 5].map((k) => ((first - 1 + k) % 6) + 1),
    };
  }),
).sort((a, b) => a.race_id.localeCompare(b.race_id)); // PostgREST の道の .order("race_id") と同じ順
const runRows = raceRows.flatMap((r) =>
  [1, 2, 3, 4, 5, 6].map((b) => ({ race_id: r.race_id, boat_number: b, era: r.era, course: b === 6 ? null : (b % 6) + 1 })),
);

async function insert(table, rows) {
  const cols = Object.keys(rows[0]);
  await db.query(
    `INSERT INTO ${table} (${cols.join(",")}) SELECT ${cols.join(",")} FROM json_populate_recordset(NULL::${table}, $1::json)`,
    [JSON.stringify(rows)],
  );
}

before(async () => {
  await db.exec(`
    CREATE TABLE race_facts (race_id text PRIMARY KEY, era text, race_date date, venue_code smallint, has_result boolean,
      race_status text, technique text, finish_order smallint[]);
    CREATE TABLE run_facts (race_id text, boat_number smallint, era text, course smallint, PRIMARY KEY (race_id, boat_number));
    CREATE TABLE kb_archive_races (race_id text, race_date date);
    CREATE TABLE kb_archive_boats (race_id text);
    CREATE TABLE races (race_id text, race_date date);
    CREATE TABLE race_entries (race_id text);
    CREATE TABLE venues (code int, cluster text);
    INSERT INTO venues VALUES (2, 'balanced'), (1, 'in_strong');
    CREATE ROLE claude_ro;
    GRANT SELECT ON ALL TABLES IN SCHEMA public TO claude_ro;
  `);
  await insert("race_facts", raceRows);
  await insert("run_facts", runRows);
  await db.exec(`
    INSERT INTO kb_archive_races SELECT race_id, race_date FROM race_facts WHERE era = 'kb';
    INSERT INTO kb_archive_boats SELECT race_id FROM run_facts WHERE era = 'kb';
    INSERT INTO races SELECT race_id, race_date FROM race_facts WHERE era = 'main';
    INSERT INTO race_entries SELECT race_id FROM run_facts WHERE era = 'main';
  `);
});

test("pg の道は、同じ材料から PostgREST の形の行と同じレースを返す（1000行を超える）", async () => {
  assert.ok(runRows.length > 2000);
  const want = venueSummaryRacesFromFacts(raceRows, runRows);
  assert.ok(want.races.length > 400 && want.races.some((r) => r.wc == null));
  assert.deepEqual(await fetchVenueSummaryRacesFromFacts(client, "2025-12-01", "2026-10-01"), want);
});

test("venues は並び順どおりの行", async () => {
  const res = await client.from("venues").select("code,cluster").order("code");
  assert.deepEqual(res.data, [{ code: 1, cluster: "in_strong" }, { code: 2, cluster: "balanced" }]);
});

test("facts が古い表より少なければ読まずに throw", async () => {
  await db.exec("INSERT INTO races VALUES ('2026-10-01-24-12', '2026-10-01')");
  await assert.rejects(fetchVenueSummaryRacesFromFacts(client, "2026-10-01", "2026-10-01"), /埋めていない/);
  await db.exec("DELETE FROM races WHERE race_id = '2026-10-01-24-12'");
});

test("表の読みの失敗は、空の結果でなくエラー", async () => {
  const res = await client.from("no_such_table").select("race_id");
  assert.equal(res.data, null);
  assert.match(res.error.message, /no_such_table/);
});

test("claude_ro でなければ読み始めない", async () => {
  await assert.rejects(beginReadOnly(query), /claude_ro の READ ONLY でない/);
  await db.exec("ROLLBACK");
});

test("claude_ro の READ ONLY のトランザクションで読め、書けない", async () => {
  await db.exec("SET ROLE claude_ro");
  try {
    await beginReadOnly(query);
    assert.equal((await client.from("venues").select("code", { head: true })).count, 2);
    await assert.rejects(db.query("INSERT INTO venues VALUES (3, 'x')"), /read-only|permission denied/);
    await db.exec("ROLLBACK");
  } finally {
    await db.exec("RESET ROLE");
  }
});
