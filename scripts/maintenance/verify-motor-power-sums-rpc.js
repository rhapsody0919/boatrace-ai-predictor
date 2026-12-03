// 機力指数の材料の RPC get_motor_power_sums（案 docs/design/motor-power-index-rpc/db-draft.md）が、今の JS の読み（races→race_entries→race_results→computeMotorPowerIndex）と同じ走を数え、匿名が GET の形で呼べることを守る。
// PGlite に本番と同じ形の縮約の表（races・race_entries・race_results、RLS 有効）を作り、SQL を2回流す。
//   - 機ごとの走数・2着内・3着内・2連率の和から出す指数・率が、今の JS の読みと 1e-9 の幅で同じ（90日・世代全体・機の組・走の無い機）
//   - このレースより前だけを数える（同じ日のそれより後・そのレース自身・翌日を数えない）。日付だけの p_before_race_id も今の JS と同じ
//   - p_before_race_id を渡さない・NULL のときは期間の始めからの全部。会場違い・2連率 null・結果の行の無い走は数えない
//   - PostgREST の GET の形（引数がすべて文字列）で呼べ、匿名が EXECUTE できる。STABLE・SECURITY INVOKER・search_path 固定
// 外部接続なし
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { inspectMigration } from "../lib/dbApplySql.js";
import { computeMotorPowerIndex } from "../../src/utils/motorPowerIndex.js";
import { BEFORE, mainTables } from "./verifyData/motor-power-shared.js";
import { MOTOR_POWER_SUMS_SQL } from "./verifyData/motor-power-sums-sql.js";

const sql = MOTOR_POWER_SUMS_SQL;
const db = new PGlite();
const tables = mainTables([{ venue_code: 3, start_date: "2026-09-01" }]);
// 2機目（12）の走を足す（艇5が2着、2連率は小数）
tables.race_entries.push({ race_id: "2026-10-12-03-03", boat_number: 5, global_2rate: 35.5, motor_number: 12 });
tables.race_results = tables.race_results.map((r) =>
  r.race_id === "2026-10-10-03-02" ? { ...r, rank2: 5 } : r,
);

// 今の JS の読み（src/services/motorQueries.js の fetchRacesForVenueSince・getRacesForVenueSince と
// src/services/motorQueries2.js の getMotorPowerIndex の絞り）を表の行の上で再現する
function currentJsIndex(venue, motor, since, beforeRaceId) {
  const until = beforeRaceId === null ? "9999-12-31" : beforeRaceId.slice(0, 10);
  const raceIds = new Set(
    tables.races
      .filter((r) => r.venue_code === venue && r.race_date >= since && r.race_date <= until)
      .filter((r) => beforeRaceId === null || r.race_id < beforeRaceId)
      .map((r) => r.race_id),
  );
  const entries = tables.race_entries.filter((e) => raceIds.has(e.race_id) && e.motor_number === motor);
  const results = new Map(
    tables.race_results.filter((r) => entries.some((e) => e.race_id === r.race_id)).map((r) => [r.race_id, r]),
  );
  return computeMotorPowerIndex(entries, results);
}

// RPC の1行を今の形へ（画面の src/pure/motorPowerSums.js の powerIndexFromSums と同じ式）
function fromSums(row) {
  if (!row) return null;
  const n = row.sample_count;
  const sum = Number(row.baseline_sum);
  return {
    sample_count: n,
    actual_rate2: (row.hits2 / n) * 100,
    actual_rate3: (row.hits3 / n) * 100,
    avg_baseline_rate2: sum / n,
    power_index: (100 * row.hits2 - sum) / n,
  };
}

const call = async (motors, since, beforeRaceId, venue = 3) => {
  const args = [venue, `{${motors.join(",")}}`, since];
  const text =
    beforeRaceId === undefined
      ? "SELECT * FROM public.get_motor_power_sums($1::smallint, $2::smallint[], $3::date)"
      : "SELECT * FROM public.get_motor_power_sums($1::smallint, $2::smallint[], $3::date, $4)";
  const { rows } = await db.query(text, beforeRaceId === undefined ? args : [...args, beforeRaceId]);
  return rows;
};

const sameAsJs = (rows, motors, since, beforeRaceId, label) => {
  for (const m of motors) {
    const js = currentJsIndex(3, m, since, beforeRaceId ?? null);
    const got = fromSums(rows.find((r) => r.motor_number === m));
    if (js === null) {
      assert.equal(got, null, `${label}: 機${m} は走が無いので行を返さない`);
      continue;
    }
    for (const k of Object.keys(js)) {
      assert.ok(Math.abs(got[k] - js[k]) < 1e-9, `${label}: 機${m} の ${k} が違う（RPC ${got[k]} / JS ${js[k]}）`);
    }
  }
};

before(async () => {
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;");
  await db.exec(`
    CREATE TABLE races(race_id VARCHAR(20) PRIMARY KEY, race_date DATE NOT NULL, venue_code SMALLINT NOT NULL);
    CREATE TABLE race_entries(race_id VARCHAR(20) NOT NULL, boat_number SMALLINT NOT NULL, motor_number SMALLINT,
      global_2rate NUMERIC(5,2), PRIMARY KEY (race_id, boat_number));
    CREATE TABLE race_results(race_id VARCHAR(20) PRIMARY KEY, rank1 SMALLINT NOT NULL, rank2 SMALLINT NOT NULL, rank3 SMALLINT NOT NULL);
  `);
  for (const t of ["races", "race_entries", "race_results"]) {
    await db.exec(`
      ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;
      CREATE POLICY ${t}_read ON ${t} FOR SELECT TO anon, authenticated, service_role USING (true);
      GRANT SELECT ON ${t} TO anon, authenticated, service_role;`);
  }
  for (const r of tables.races) {
    await db.query("INSERT INTO races VALUES ($1,$2,$3)", [r.race_id, r.race_date, r.venue_code]);
  }
  for (const e of tables.race_entries) {
    await db.query("INSERT INTO race_entries VALUES ($1,$2,$3,$4)", [e.race_id, e.boat_number, e.motor_number, e.global_2rate]);
  }
  for (const r of tables.race_results) {
    await db.query("INSERT INTO race_results VALUES ($1,$2,$3,$4)", [r.race_id, r.rank1, r.rank2, r.rank3]);
  }
  await db.exec(sql);
  await db.exec(sql); // 2回流しても通る（CREATE OR REPLACE）
});

test("このレースより前（90日・30日）で、今の JS の読みと同じ値", async () => {
  sameAsJs(await call([11, 12, 99], "2026-07-22", BEFORE), [11, 12, 99], "2026-07-22", BEFORE, "90日");
  sameAsJs(await call([11, 12], "2026-09-20", BEFORE), [11, 12], "2026-09-20", BEFORE, "30日");
  const rows = await call([11, 12], "2026-09-01", BEFORE);
  assert.deepEqual(rows.map((r) => r.motor_number), [11, 12], "機の昇順で返す");
  assert.ok(rows.every((r) => r.sample_count > 0));
});

test("このレース自身・同じ日のそれより後・翌日を数えない", async () => {
  const [row] = await call([11], "2026-09-01", BEFORE);
  // 数えるのは 09-19・09-20・10-10・10-20-03-04 の4走（10-12 は2連率 null、10-13 は結果なし、BEFORE 以降は入らない）
  assert.equal(row.sample_count, 4);
  const [withAfter] = await call([11], "2026-09-01", "2026-10-22");
  // 上の4走に BEFORE・10-20-03-06・10-21 を足した7走
  assert.equal(withAfter.sample_count, 7, "日付だけの前なら、その日より前の全部（BEFORE と同じ日の後のレース・翌日も入る）");
  sameAsJs([withAfter], [11], "2026-09-01", "2026-10-22", "日付だけの前");
});

test("p_before_race_id を渡さない・NULL なら期間の始めからの全部", async () => {
  const omitted = await call([11, 12], "2026-09-01", undefined);
  const explicitNull = await call([11, 12], "2026-09-01", null);
  assert.deepEqual(explicitNull, omitted);
  sameAsJs(omitted, [11, 12], "2026-09-01", null, "前の指定なし");
});

test("会場違い・期間の外・2連率 null・結果の行の無い走は数えない", async () => {
  const [row] = await call([11], "2026-09-20", null);
  // 期間の外（09-19）・別の会場（04）・2連率 null（10-12）・結果なし（10-13）を除いた 09-20・10-10・10-20-03-04・BEFORE・10-20-03-06・10-21
  assert.equal(row.sample_count, 6);
  assert.deepEqual(await call([11], "2026-09-01", null, 5), [], "会場違いは0行");
  assert.deepEqual(await call([], "2026-09-01", BEFORE), [], "機が空なら0行");
});

test("PostgREST の GET の形（引数がすべて文字列）で、匿名が呼べる", async () => {
  await db.exec("SET ROLE anon");
  try {
    const { rows } = await db.query(
      "SELECT * FROM public.get_motor_power_sums(p_venue_code => '3', p_motor_numbers => '{12,11}', p_since => '2026-09-01', p_before_race_id => '2026-10-20-03-05')",
    );
    assert.deepEqual(rows.map((r) => r.motor_number), [11, 12]);
  } finally {
    await db.exec("RESET ROLE");
  }
});

test("STABLE・SECURITY INVOKER・search_path 固定・重なりが無い", async () => {
  const { rows } = await db.query(
    "SELECT provolatile, prosecdef, proconfig FROM pg_proc WHERE proname = 'get_motor_power_sums' AND pronamespace = 'public'::regnamespace",
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].provolatile, "s");
  assert.equal(rows[0].prosecdef, false);
  assert.deepEqual(rows[0].proconfig, ["search_path=public, pg_temp"]);
});

test("db-apply の検査で拒否が無い", () => {
  assert.deepEqual(inspectMigration(sql).rejections, []);
});
